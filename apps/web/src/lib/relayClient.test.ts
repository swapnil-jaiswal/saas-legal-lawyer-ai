import { describe, expect, it, vi } from 'vitest';
import type { MeResponse } from '@arzi/core/api';
import { createRelayClient } from './relayClient';

const me: MeResponse = {
  email: 'advocate@example.com',
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const headerOf = (fetchImpl: ReturnType<typeof vi.fn>, name: string): string | null => {
  const [input, init] = fetchImpl.mock.calls[0] as [RequestInfo | URL, RequestInit | undefined];
  if (input instanceof Request) return input.headers.get(name);
  return new Headers(init?.headers).get(name);
};

const urlOf = (fetchImpl: ReturnType<typeof vi.fn>): string => {
  const input = fetchImpl.mock.calls[0]?.[0] as RequestInfo | URL;
  return input instanceof Request ? input.url : String(input);
};

describe('createRelayClient', () => {
  it('attaches the ID token as a Bearer header', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, me));
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => 't1', fetchImpl });
    await client.me();
    expect(headerOf(fetchImpl, 'Authorization')).toBe('Bearer t1');
  });

  it('sends no Authorization header when there is no token', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, me));
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => null, fetchImpl });
    await client.me();
    expect(headerOf(fetchImpl, 'Authorization')).toBeNull();
  });

  it('returns the parsed body on a 200 from /v1/me', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, me));
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => 't1', fetchImpl });
    await expect(client.me()).resolves.toEqual({ ok: true, data: me });
  });

  it('maps an ErrorBody to status and code', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(403, { error: { code: 'not_allowed', message: 'Not on the list' } }),
    );
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => 't1', fetchImpl });
    const result = await client.me();
    expect(result).toMatchObject({ ok: false, status: 403, code: 'not_allowed' });
  });

  it('maps a rejected fetch to the network code', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => 't1', fetchImpl });
    const result = await client.me();
    expect(result).toMatchObject({ ok: false, code: 'network' });
  });

  it('maps a non-JSON error response to internal', async () => {
    const fetchImpl = vi.fn(async () => new Response('Bad gateway', { status: 502 }));
    const client = createRelayClient({ baseUrl: 'https://relay.example', getIdToken: () => 't1', fetchImpl });
    const result = await client.me();
    expect(result).toMatchObject({ ok: false, status: 502, code: 'internal' });
  });

  it('joins a base URL with a trailing slash without a double slash', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, me));
    const client = createRelayClient({ baseUrl: 'https://relay.example/', getIdToken: () => 't1', fetchImpl });
    await client.me();
    expect(urlOf(fetchImpl)).toBe('https://relay.example/v1/me');
  });
});
