// The 'models' read on the later client (piece M1, screen half): POST /v1/admin/models with {} and the bearer
// token; a 404 is gone WITHOUT calling onGone; a damaged answer is 503 upstream_error. Values are invented.
import { describe, expect, it, vi } from 'vitest';
import type { AdminModelsResponse } from '@arzi/core/limits';
import { createAdminLaterClient } from './adminLaterClient';

const RELAY = 'https://relay.example.com';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const MODELS: AdminModelsResponse = {
  month: '2030-01', source: 'settings_file',
  rows: [{ fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
    answeredModel: 'model-answered-a' }],
  otherModels: [{ fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: null }],
};

const make = (response: () => Response, token: string | null = 'id-token-x') => {
  const fetchImpl = vi.fn(async () => response());
  const onGone = vi.fn();
  const client = createAdminLaterClient({
    relayUrl: RELAY, getToken: () => token, fetchImpl: fetchImpl as unknown as typeof fetch, onGone,
  }) as ReturnType<typeof createAdminLaterClient> & { models?: () => Promise<unknown> };
  return { client, fetchImpl, onGone };
};

describe('createAdminLaterClient: models', () => {
  it('POSTs {} to /v1/admin/models with the bearer token and returns the answer', async () => {
    const { client, fetchImpl } = make(() => json(200, MODELS));
    expect(typeof client.models).toBe('function');
    expect(await client.models?.()).toEqual({ ok: true, value: MODELS });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${RELAY}/v1/admin/models`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer id-token-x');
    expect(JSON.parse(String(init.body))).toEqual({});
  });

  it('a 404 is gone and does NOT call onGone, unlike the older paths', async () => {
    const { client, onGone } = make(() => json(404, { error: { code: 'not_found', message: 'x' } }));
    expect(await client.models?.()).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).not.toHaveBeenCalled();
    expect(await client.errors()).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('a refused answer carries its code and a throw is network', async () => {
    const refused = make(() => json(503, { error: { code: 'internal', message: 'x' } }));
    expect(await refused.client.models?.()).toEqual({ ok: false, kind: 'refused', status: 503, code: 'internal' });
    expect(refused.onGone).not.toHaveBeenCalled();
    const down = make(() => { throw new Error('offline'); });
    expect(await down.client.models?.()).toEqual({ ok: false, kind: 'network' });
  });

  it('a damaged answer is 503 upstream_error, an unknown source stays readable, unknown keys are ignored', async () => {
    const bad = make(() => json(200, { ...MODELS, rows: 'x' }));
    expect(await bad.client.models?.()).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
    const newer = make(() => json(200, { ...MODELS, source: 'elsewhere' }));
    expect(await newer.client.models?.()).toEqual({ ok: true, value: { ...MODELS, source: 'elsewhere' } });
    const unknownKey = make(() => json(200, { ...MODELS, extra: 1 }));
    expect(await unknownKey.client.models?.()).toEqual({ ok: true, value: MODELS });
  });

  it('no token held: gone without a request and without onGone', async () => {
    const { client, fetchImpl, onGone } = make(() => json(200, MODELS), null);
    expect(await client.models?.()).toEqual({ ok: false, kind: 'gone' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onGone).not.toHaveBeenCalled();
  });
});
