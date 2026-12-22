// PLAN3 piece A9: the 'spend' read on the later client. POST /v1/admin/spend with {} and the bearer token; a 404
// answers gone WITHOUT calling onGone (an older relay without the path must not end the admin's session).
import { describe, expect, it, vi } from 'vitest';
import type { AdminSpendResponse } from '@arzi/core/period';
import { createAdminLaterClient } from './adminLaterClient';

const RELAY = 'https://relay.example.com';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], periods: [],
};

const make = (response: () => Response, token: string | null = 'id-token-x') => {
  const fetchImpl = vi.fn(async () => response());
  const onGone = vi.fn();
  const client = createAdminLaterClient({
    relayUrl: RELAY, getToken: () => token, fetchImpl: fetchImpl as unknown as typeof fetch, onGone,
  }) as ReturnType<typeof createAdminLaterClient> & { spend?: () => Promise<unknown> };
  return { client, fetchImpl, onGone };
};

describe('createAdminLaterClient: spend', () => {
  it('POSTs {} to /v1/admin/spend with the bearer token and returns the answer', async () => {
    const { client, fetchImpl } = make(() => json(200, SPEND));
    expect(typeof client.spend).toBe('function');
    expect(await client.spend?.()).toEqual({ ok: true, value: SPEND });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${RELAY}/v1/admin/spend`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer id-token-x');
    expect(JSON.parse(String(init.body))).toEqual({});
  });

  it('a 404 is gone and does NOT call onGone, unlike the older paths', async () => {
    const { client, onGone } = make(() => json(404, { error: { code: 'not_found', message: 'x' } }));
    expect(await client.spend?.()).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).not.toHaveBeenCalled();
    expect(await client.errors()).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('a refused answer carries its code and a throw is network', async () => {
    const refused = make(() => json(503, { error: { code: 'internal', message: 'x' } }));
    expect(await refused.client.spend?.()).toEqual({ ok: false, kind: 'refused', status: 503, code: 'internal' });
    expect(refused.onGone).not.toHaveBeenCalled();
    const down = make(() => { throw new Error('offline'); });
    expect(await down.client.spend?.()).toEqual({ ok: false, kind: 'network' });
  });

  it('no token held: gone without a request and without onGone', async () => {
    const { client, fetchImpl, onGone } = make(() => json(200, SPEND), null);
    expect(await client.spend?.()).toEqual({ ok: false, kind: 'gone' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onGone).not.toHaveBeenCalled();
  });

  it('accepts defaults and ownPlan, ignores an unknown key, and refuses a damaged known field as unreadable', async () => {
    const plan = {
      microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
      perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
    };
    const newer: AdminSpendResponse = {
      ...SPEND, defaults: plan,
      periods: [{
        email: 'advocate@example.com', period: null, outsideMicroUsd: 0, averagePerDraftMicroUsd: null,
        draftsPer25: { tooEarly: true, drafts: 0 }, daysSince: 1, papers: [], ownPlan: { draftsPerDay: 7 },
      }],
    };
    const good = make(() => json(200, newer));
    expect(await good.client.spend?.()).toEqual({ ok: true, value: newer });
    // Decision (docs/RELEASES.md, Answer parsers): an unknown key in defaults is ignored, so the parsed value is the
    // same as without it.
    const clean = make(() => json(200, { ...SPEND, defaults: plan }));
    const unknownKey = make(() => json(200, { ...SPEND, defaults: { ...plan, zq: 1 } }));
    expect(await unknownKey.client.spend?.()).toEqual({ ok: true, value: { ...SPEND, defaults: plan } });
    expect(await unknownKey.client.spend?.()).toEqual(await clean.client.spend?.());
    // A known key with the wrong type is still refused as unreadable.
    const bad = make(() => json(200, { ...SPEND, defaults: { ...plan, drafts: 'x' } }));
    expect(await bad.client.spend?.()).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
    // So are a missing known key, a null where a number belongs, a fraction, a negative number and a number too
    // large to be exact (JSON has no NaN: a NaN sent by mistake arrives as null).
    const refused = { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
    const { drafts: _dropped, ...withoutDrafts } = plan;
    for (const defaults of [
      withoutDrafts,
      { ...plan, drafts: null },
      { ...plan, drafts: 2.5 },
      { ...plan, microUsd: -1 },
      { ...plan, microUsd: 2 ** 60 },
    ]) {
      const damaged = make(() => json(200, { ...SPEND, defaults }));
      expect(await damaged.client.spend?.(), JSON.stringify(defaults)).toEqual(refused);
    }
  });
});
