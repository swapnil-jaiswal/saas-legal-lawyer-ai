// PLAN3 3a: the six drafting-allowance paths on the later client. Each call POSTs JSON with the bearer token, is
// answered only after its limits.ts parser accepts the answer, and a damaged answer is the usual "could not be read"
// (network). A 404 answers gone WITHOUT calling onGone, so an older relay never ends the admin's session.
import { describe, expect, it, vi } from 'vitest';
import type { PeriodPlan, PeriodView } from '@arzi/core/period';
import { createAdminLaterClient } from './adminLaterClient';

const RELAY = 'https://relay.example.com';
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
const EMAIL = 'advocate@example.com';
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const make = (response: () => Response, token: string | null = 'id-token-x') => {
  const fetchImpl = vi.fn(async () => response());
  const onGone = vi.fn();
  const client = createAdminLaterClient({
    relayUrl: RELAY, getToken: () => token, fetchImpl: fetchImpl as unknown as typeof fetch, onGone,
  });
  return { client, fetchImpl, onGone };
};

const callOf = (client: ReturnType<typeof make>['client'], which: string) => {
  switch (which) {
    case 'renewPeriod':
      return client.renewPeriod?.({ email: EMAIL, seenN: 0, plan: { drafts: 5 }, idempotencyId: ID });
    case 'setAdvocatePlan':
      return client.setAdvocatePlan?.({ email: EMAIL, change: { draftsPerDay: 5 }, idempotencyId: ID });
    case 'periodHistory':
      return client.periodHistory?.({ email: EMAIL });
    case 'moreRequests':
      return client.moreRequests?.();
    case 'closeRequest':
      return client.closeRequest?.({ email: EMAIL, idempotencyId: ID });
    default:
      return client.resetCounter?.({ email: EMAIL, counter: 'day_drafts', idempotencyId: ID });
  }
};

const PATH: Record<string, string> = {
  renewPeriod: 'renew-period', setAdvocatePlan: 'set-advocate-plan', periodHistory: 'period-history',
  moreRequests: 'more-requests', closeRequest: 'close-request', resetCounter: 'reset-counter',
};

const GOOD: Record<string, unknown> = {
  renewPeriod: { result: 'applied', before: null, after: PERIOD },
  setAdvocatePlan: { result: 'applied', before: {}, after: { draftsPerDay: 5 } },
  periodHistory: { email: EMAIL, periods: [PERIOD] },
  moreRequests: { rows: [{ email: ASKER, askedMs: 1_000, limit: null, note: 'More drafts please' }] },
  closeRequest: { result: 'applied', before: 'open', after: 'done' },
  resetCounter: { result: 'applied', before: 3, after: 0 },
};

describe('createAdminLaterClient: drafting allowance paths', () => {
  for (const which of Object.keys(GOOD)) {
    it(`${which} POSTs to /v1/admin/${PATH[which]} and returns the accepted answer`, async () => {
      const { client, fetchImpl, onGone } = make(() => json(200, GOOD[which]));
      expect(await callOf(client, which)).toEqual({ ok: true, value: GOOD[which] });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe(`${RELAY}/v1/admin/${PATH[which]}`);
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
      expect(init.cache).toBe('no-store');
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer id-token-x');
      expect(onGone).not.toHaveBeenCalled();
    });

    it(`${which} refuses a damaged answer as could not be read`, async () => {
      const { client, onGone } = make(() => json(200, { result: 'applied', before: 'bad', after: 7 }));
      expect(await callOf(client, which)).toEqual({
        ok: false, kind: 'refused', status: 503, code: 'upstream_error',
      });
      expect(onGone).not.toHaveBeenCalled();
    });
  }

  it('a damaged renew answer (unknown end reason, missing plan field) is not accepted', async () => {
    const broken = { result: 'applied', before: null, after: { ...PERIOD, endedBy: 'bogus' } };
    const { client } = make(() => json(200, broken));
    expect(await callOf(client, 'renewPeriod')).toEqual({
      ok: false, kind: 'refused', status: 503, code: 'upstream_error',
    });
  });

  it('a damaged more-requests row is refused', async () => {
    const { client } = make(() => json(200, { rows: [{ email: ASKER, askedMs: 1_000, limit: 'nope', note: 'x' }] }));
    expect(await callOf(client, 'moreRequests')).toEqual({
      ok: false, kind: 'refused', status: 503, code: 'upstream_error',
    });
  });

  it('the drawer words a damaged answer as could not be read, with the retry-safe status', async () => {
    const { actFailure } = await import('./adminAct');
    const { client } = make(() => json(200, { rows: 'not a list' }));
    const answer = await callOf(client, 'moreRequests');
    expect(answer?.ok).toBe(false);
    if (answer === undefined || answer.ok) return;
    expect(actFailure(answer)).toEqual({ text: "The relay's answer could not be read. Try again.", retryable: true });
  });

  it('a 404 is gone and does NOT call onGone, so the admin stays signed in', async () => {
    const { client, onGone } = make(() => json(404, { error: { code: 'not_found', message: 'x' } }));
    for (const which of Object.keys(GOOD)) {
      expect(await callOf(client, which)).toEqual({ ok: false, kind: 'gone' });
    }
    expect(onGone).not.toHaveBeenCalled();
  });

  it('a refused answer carries its code', async () => {
    const { client } = make(() => json(409, { error: { code: 'bad_request', message: 'x' } }));
    expect(await callOf(client, 'setAdvocatePlan')).toEqual({
      ok: false, kind: 'refused', status: 409, code: 'bad_request',
    });
  });
});
