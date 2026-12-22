// An unanswered renewal survives sign-out and sign-in in the same tab: it lives in sessionStorage with a salted hash
// of the address (never the address in the clear or its unsalted hash), with a fixed random salt in the same entry,
// the renewal id, the period number and the time, plus the plan and save flag of requests that had them. It is
// dropped after 24 hours, once answered, or when the stored data is damaged or the storage throws. Only a stored
// PLAIN renewal is restored as the plain renewal of its advocate, so one press sends it again under its kept id and
// the relay applies it at most once; one that carried a plan change or asked to save takes the check-text path and
// is never re-sent by one press. Invented names and numbers only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import {
  createPendingStore, holdOpenRenewals, openRenewals, readStoredRenewals, RENEWAL_CHECK_TEXT, RENEWAL_STORAGE_KEY,
  RENEWAL_TTL_MS, renewKey, sha256Hex,
} from './adminPending';

const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const EMAIL = 'advocate@example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const SALT = 'ab'.repeat(32);
const hashFor = (email: string, salt: string = SALT): string => sha256Hex(`${salt}\n${email}`);
const fileJson = (renewals: unknown[], salt: string = SALT): string =>
  JSON.stringify({ v: 2, salt, renewals });
const v1Json = (renewals: unknown[]): string => JSON.stringify({ v: 1, renewals });
const v1Row = (email: string, id: string, atMs: number): Record<string, unknown> =>
  ({ emailSha256: sha256Hex(email), id, seenN: 2, atMs });

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const rowOf = (email: string): AdvocateRow => ({
  email, bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
});

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const periodOf = (n: number): PeriodView => ({
  n, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
});

const entryOf = (email: string, n: number): AdvocatePeriod => ({
  email, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (email: string, n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(email, n)],
});

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [], advocates: [rowOf(ASKER)],
};

const v1Client = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

const ROW = { email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more drafts' };

/** A fake relay that applies a renewal once and can lose the answer; the list keeps the request open. */
const fakeRelay = (loseNext = true) => {
  let n = 1;
  const answers = new Map<string, unknown>();
  const applied: Array<{ idempotencyId: string; seenN: number }> = [];
  const spend = vi.fn(() => ok(spendOf(ASKER, n)));
  const moreRequests = vi.fn(() => ok({ rows: [{ ...ROW }] }));
  const renewPeriod = vi.fn((req: unknown): Promise<AdminCall<unknown>> => {
    const r = req as { idempotencyId: string; seenN: number };
    const earlierAnswer = answers.get(r.idempotencyId);
    if (earlierAnswer !== undefined) return ok(earlierAnswer);
    if (r.seenN !== n) {
      return Promise.resolve({
        ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const,
      });
    }
    applied.push({ idempotencyId: r.idempotencyId, seenN: r.seenN });
    const before = periodOf(n);
    n += 1;
    const answer = { result: 'applied' as const, before, after: periodOf(n) };
    answers.set(r.idempotencyId, answer);
    if (loseNext) {
      loseNext = false;
      return Promise.resolve({ ok: false as const, kind: 'network' as const });
    }
    return ok(answer);
  });
  const later: AdminLaterClient = {
    refusals: vi.fn((req: unknown) => ok({
      email: (req as { email: string }).email, days: [], override: {}, base: {},
      overrideMaxFactor: 4, overrideAccountsMax: 25,
    })),
    errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: spend as never,
    moreRequests: moreRequests as never,
    closeRequest: vi.fn(() => ok({ result: 'applied', before: 'open', after: 'done' })) as never,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
    periodHistory: vi.fn(() => ok({ email: ASKER, periods: [] })) as never,
    resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
  };
  return { later, spend, renewPeriod, applied, n: () => n };
};

const renderApp = (later: AdminLaterClient) =>
  render(
    <AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
      renderAdvocates={({ rows }) => (
        <AdvocateDrawer row={rows[0] ?? null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
          laterClient={later} />
      )}
    />,
  );

const confirmRenew = async (email: string): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: `Renew for ${email}` }));
  await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${email}` }))
    .getByRole('button', { name: 'Yes, renew' }));
};

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('the renewal memory module', () => {
  it('salted-hashes the address with a fixed random salt in the same entry, never writing the address or its unsalted hash', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(EMAIL)).toBe('7c825aab3e60a10f87a97e435a609db06e26fdf55cd2e79a5845eed38605ca73');
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: 'renew|x', id: 'id-1', seenN: 3, inFlight: false });
    const raw = window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '';
    expect(raw).not.toContain(EMAIL);
    expect(raw).not.toContain('advocate');
    expect(raw).not.toContain(sha256Hex(EMAIL));
    const parsed = JSON.parse(raw) as { v: number; salt: string; renewals: Array<Record<string, unknown>> };
    expect(parsed.v).toBe(2);
    expect(parsed.salt).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.salt).not.toBe(SALT);
    expect(parsed.renewals).toMatchObject([
      { emailHash: sha256Hex(`${parsed.salt}\n${EMAIL}`), id: 'id-1', seenN: 3 },
    ]);
    // The salt is fixed for this session: a second renewal in the same entry keeps it.
    const other = ['other', 'advocate'].join('-') + '@' + 'example.com';
    open.set(other, { key: 'renew|y', id: 'id-2', seenN: 1, inFlight: false });
    const after = JSON.parse(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '') as { salt: string };
    expect(after.salt).toBe(parsed.salt);
  });

  it('restores the renewal for that address only, as the plain renewal so one press sends it, and drops it once deleted', () => {
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: renewKey(EMAIL, null, false), id: 'id-1', seenN: 3, inFlight: false });
    const afterSignIn = openRenewals(createPendingStore());
    expect(afterSignIn.get(ASKER)).toBeUndefined();
    expect(afterSignIn.get(EMAIL)).toMatchObject({ id: 'id-1', seenN: 3, inFlight: false });
    // A restored plain renewal carries the plain renewal key, so the next Renew sends it again under the kept id.
    expect(afterSignIn.get(EMAIL)?.key).toBe(renewKey(EMAIL, null, false));
    expect(afterSignIn.delete(EMAIL)).toBe(true);
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
  });

  it('restores a plan-change or save renewal under a check-first key, never as plain', () => {
    const PLAN_CHANGE = { microUsd: 25_000_000, drafts: 55, days: 30 };
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: renewKey(EMAIL, PLAN_CHANGE, true), id: 'id-plan', seenN: 4, inFlight: false });
    const raw = window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '';
    expect(JSON.parse(raw)).toMatchObject({
      renewals: [{ id: 'id-plan', seenN: 4, plan: PLAN_CHANGE, keep: true }],
    });
    expect(raw).not.toContain(EMAIL);
    // Decision: only a plain lost renewal may be re-sent by one press; a plan change or save must be re-confirmed.
    const restored = openRenewals(createPendingStore()).get(EMAIL);
    expect(restored).toMatchObject({ id: 'id-plan', seenN: 4, inFlight: false });
    expect(restored?.key).not.toBe(renewKey(EMAIL, null, false));
    expect(restored?.key).not.toBe(renewKey(EMAIL, PLAN_CHANGE, true));
  });

  it('round-trips an address with "|" as a plain renewal and as a plan+save renewal', () => {
    // RFC 5322 allows "|" in the local part; the key parser must read the fixed fields from the ends.
    // The one sample address with a '|' put inside its local part.
    const PIPE_EMAIL = EMAIL.replace('advocate', 'adv|ocate');
    const PLAN_CHANGE = { microUsd: 25_000_000, drafts: 55, days: 30 };
    const plainOpen = openRenewals(createPendingStore());
    plainOpen.set(PIPE_EMAIL, { key: renewKey(PIPE_EMAIL, null, false), id: 'pipe-plain', seenN: 3, inFlight: false });
    const plainStored = readStoredRenewals();
    expect(plainStored).toMatchObject([{ id: 'pipe-plain', plan: null, keep: false, requestKnown: true }]);
    const plainRestored = openRenewals(createPendingStore()).get(PIPE_EMAIL);
    expect(plainRestored).toMatchObject({ id: 'pipe-plain', seenN: 3, inFlight: false });
    expect(plainRestored?.key).toBe(renewKey(PIPE_EMAIL, null, false));

    window.sessionStorage.clear();
    const planOpen = openRenewals(createPendingStore());
    planOpen.set(PIPE_EMAIL, { key: renewKey(PIPE_EMAIL, PLAN_CHANGE, true), id: 'pipe-plan', seenN: 4, inFlight: false });
    expect(readStoredRenewals()).toMatchObject([
      { id: 'pipe-plan', plan: PLAN_CHANGE, keep: true, requestKnown: true },
    ]);
    const planRestored = openRenewals(createPendingStore()).get(PIPE_EMAIL);
    expect(planRestored).toMatchObject({ id: 'pipe-plan', seenN: 4, inFlight: false });
    // Decision: a lost plan+save renewal is never re-sent by one press; it takes the check-first key.
    expect(planRestored?.key).toMatch(/^renew-check\|/);
    expect(planRestored?.key).not.toBe(renewKey(PIPE_EMAIL, null, false));
  });

  it('still parses a key written in the old format for a plain address', () => {
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: `renew|${EMAIL}|stored|once`, id: 'old-plain', seenN: 2, inFlight: false });
    expect(readStoredRenewals()).toMatchObject([
      { id: 'old-plain', plan: null, keep: false, requestKnown: true },
    ]);
    expect(openRenewals(createPendingStore()).get(EMAIL)?.key).toBe(renewKey(EMAIL, null, false));

    window.sessionStorage.clear();
    const planOpen = openRenewals(createPendingStore());
    planOpen.set(EMAIL, { key: `renew|${EMAIL}|25000000|55|30|keep`, id: 'old-plan', seenN: 2, inFlight: false });
    expect(readStoredRenewals()).toMatchObject([
      { id: 'old-plan', plan: { microUsd: 25_000_000, drafts: 55, days: 30 }, keep: true, requestKnown: true },
    ]);
    const restored = openRenewals(createPendingStore()).get(EMAIL);
    expect(restored?.key).toMatch(/^renew-check\|/);
  });

  it('stores nothing when no secure random is available for the salt', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(() => {
      throw new Error('no secure random');
    });
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: renewKey(EMAIL, null, false), id: 'id-1', seenN: 1, inFlight: false });
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    spy.mockRestore();
  });

  it('a new hold after release re-opens the renewal memory', () => {
    const store = createPendingStore();
    const open = openRenewals(store);
    const release = holdOpenRenewals(store);
    release();
    open.set(EMAIL, { key: renewKey(EMAIL, null, false), id: 'dropped', seenN: 1, inFlight: false });
    expect(readStoredRenewals()).toEqual([]);
    open.delete(EMAIL);
    // Decision: releasing the last holder does not latch closed; a later hold remembers a lost renewal again.
    const releaseAgain = holdOpenRenewals(store);
    open.set(EMAIL, { key: renewKey(EMAIL, null, false), id: 'kept-again', seenN: 2, inFlight: false });
    expect(readStoredRenewals()).toMatchObject([{ id: 'kept-again', seenN: 2 }]);
    releaseAgain();
  });

  it('drops a stored renewal after 24 hours', () => {
    const atMs = Date.now() - RENEWAL_TTL_MS;
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, fileJson([
      { emailHash: hashFor(EMAIL), id: 'old', seenN: 1, atMs },
    ]));
    expect(readStoredRenewals()).toEqual([]);
    expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    // Just under 24 hours is still fresh.
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, fileJson([
      { emailHash: hashFor(EMAIL), id: 'fresh', seenN: 1, atMs: Date.now() - RENEWAL_TTL_MS + 1000 },
    ]));
    expect(readStoredRenewals()).toHaveLength(1);
  });

  it('converts a v1 entry as unknown kind under the check-first key, matched by its old unsalted hash, and drops it once answered', () => {
    const atMs = Date.now() - 1000;
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, v1Json([v1Row(EMAIL, 'v1-id', atMs)]));
    expect(readStoredRenewals()).toMatchObject([
      { emailHash: sha256Hex(EMAIL), legacyUnsalted: true, id: 'v1-id', seenN: 2, atMs, requestKnown: false },
    ]);
    const restored = openRenewals(createPendingStore()).get(EMAIL);
    expect(restored).toMatchObject({ id: 'v1-id', seenN: 2, inFlight: false });
    // Decision: a v1 entry never recorded plan or save, so it is unknown kind and must not be re-sent by one press.
    expect(restored?.key).toMatch(/^renew-check\|/);
    expect(restored?.key).not.toBe(renewKey(EMAIL, null, false));
    expect(openRenewals(createPendingStore()).get(ASKER)).toBeUndefined();
    // The next write stores everything in v2; the converted row keeps its old unsalted hash marked until answered.
    const open = openRenewals(createPendingStore());
    const other = ['other', 'advocate'].join('-') + '@' + 'example.com';
    open.set(other, { key: renewKey(other, null, false), id: 'id-2', seenN: 1, inFlight: false });
    const parsed = JSON.parse(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '') as {
      v: number; salt: string; renewals: Array<Record<string, unknown>>;
    };
    expect(parsed.v).toBe(2);
    expect(parsed.salt).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.renewals).toContainEqual(expect.objectContaining({
      emailHash: sha256Hex(EMAIL), legacyUnsalted: true, id: 'v1-id',
    }));
    expect(parsed.renewals.some((row) => row['legacyUnsalted'] === undefined && row['id'] === 'id-2')).toBe(true);
    // Once answered, the converted entry is forgotten: only the other advocate's renewal remains.
    const after = openRenewals(createPendingStore());
    expect(after.get(EMAIL)?.id).toBe('v1-id');
    expect(after.delete(EMAIL)).toBe(true);
    const remaining = JSON.parse(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '') as {
      renewals: Array<Record<string, unknown>>;
    };
    expect(remaining.renewals.map((row) => row['id'])).toEqual(['id-2']);
  });

  it('drops an expired v1 entry', () => {
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY,
      v1Json([v1Row(EMAIL, 'old-v1', Date.now() - RENEWAL_TTL_MS)]));
    expect(readStoredRenewals()).toEqual([]);
    expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    // Just under 24 hours is still fresh.
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY,
      v1Json([v1Row(EMAIL, 'fresh-v1', Date.now() - RENEWAL_TTL_MS + 1000)]));
    expect(readStoredRenewals()).toHaveLength(1);
  });

  it('drops a damaged v1 entry without throwing and keeps the valid one beside it', () => {
    const fresh = Date.now();
    const good = v1Row(EMAIL, 'good-v1', fresh);
    for (const bad of [
      JSON.stringify({ v: 1, renewals: [{ emailSha256: 'short', id: 'x', seenN: 1, atMs: fresh }] }),
      v1Json([{ emailSha256: sha256Hex(EMAIL), id: '', seenN: 1, atMs: fresh }]),
      v1Json([{ emailSha256: sha256Hex(EMAIL), id: 'x', seenN: -1, atMs: fresh }]),
      v1Json([{ emailSha256: sha256Hex(EMAIL), id: 'x', seenN: 1, atMs: 'soon' }]),
      v1Json([null]),
      JSON.stringify({ v: 1, renewals: 'none' }),
    ]) {
      window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, bad);
      expect(() => readStoredRenewals()).not.toThrow();
      expect(readStoredRenewals()).toEqual([]);
      expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    }
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, v1Json([{ emailSha256: 'short' }, good]));
    expect(readStoredRenewals()).toMatchObject([{ id: 'good-v1', legacyUnsalted: true }]);
  });

  it('ignores damaged data and storage that throws, and never breaks the page', () => {
    for (const bad of ['{not json', 'null', '[]', fileJson([{ emailHash: 'short' }]),
      JSON.stringify({ v: 2, renewals: [] }), JSON.stringify({ v: 2, salt: 'short', renewals: [] }),
      fileJson([{ emailHash: hashFor(EMAIL), id: 'old', seenN: 1, atMs: Date.now() - RENEWAL_TTL_MS }]),
      '{"v":99}']) {
      window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, bad);
      expect(readStoredRenewals()).toEqual([]);
      expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    }
    window.sessionStorage.clear();
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(readStoredRenewals()).toEqual([]);
    expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    getItem.mockRestore();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'QuotaExceededError');
    });
    const open = openRenewals(createPendingStore());
    expect(() => open.set(EMAIL, { key: 'renew|x', id: 'id-1', seenN: 1, inFlight: true })).not.toThrow();
    expect(() => open.delete(EMAIL)).not.toThrow();
    setItem.mockRestore();
  });
});

describe('an unanswered renewal across sign-out and sign-in in the same tab', () => {
  it('the next Renew in the list sends the restored renewal once on one press, then forgets it', async () => {
    const relay = fakeRelay();
    const first = renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await confirmRenew(ASKER);
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);

    // The lost renewal is in sessionStorage, with the address salted and hashed only.
    const raw = window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '';
    const salt = (JSON.parse(raw) as { salt: string }).salt;
    expect(raw).toContain(sha256Hex(`${salt}\n${ASKER}`));
    expect(raw).not.toContain(ASKER);
    expect(raw).not.toContain(sha256Hex(ASKER));
    expect(JSON.parse(raw)).toMatchObject({ renewals: [{ id: relay.applied[0]!.idempotencyId, seenN: 1 }] });

    // Sign out (the app unmounts) and sign in again in the same tab (a fresh app and a fresh pending store).
    first.unmount();
    const second = renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();

    // The decision behind the one-press restore: a restored renewal is sent again under its kept id, so the relay
    // answers the earlier change once and nothing is applied a second time.
    await confirmRenew(ASKER);
    await waitFor(() => expect(relay.renewPeriod).toHaveBeenCalledTimes(2));
    expect(relay.renewPeriod.mock.calls[1]?.[0]).toMatchObject({
      idempotencyId: relay.applied[0]!.idempotencyId, seenN: 1,
    });
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);
    await waitFor(() => expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull());

    // With the answer seen, a later press is a new renewal of the period just read.
    await confirmRenew(ASKER);
    await waitFor(() => expect(relay.applied).toHaveLength(2));
    expect(relay.applied[1]).toMatchObject({ seenN: 2 });
    expect(relay.applied[1]?.idempotencyId).not.toBe(relay.applied[0]?.idempotencyId);
    expect(relay.n()).toBe(3);
    second.unmount();
  });

  // Decision: the restored renewal was for allowance 1 while the figures now show allowance 2. A press of Renew is
  // its own request for the current allowance: a new id with seenN 2, never the old renewal again.
  it('the next Renew in the drawer renews the allowance shown, not the old restored renewal', async () => {
    const seed = openRenewals(createPendingStore());
    seed.set(EMAIL, { key: renewKey(EMAIL, null, false), id: 'lost-1', seenN: 1, inFlight: false });
    const renewPeriod = vi.fn((_req: unknown) => ok({ result: 'applied', before: null, after: periodOf(3) }));
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    render(<AdvocateDrawer row={rowOf(EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const sent = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number };
    expect(sent).toMatchObject({ seenN: 2 });
    expect(sent.idempotencyId).not.toBe('lost-1');
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
  });

  it('a plan+save renewal of the earlier allowance is not re-sent: the press sends its own plain renewal of the allowance shown', async () => {
    const seed = openRenewals(createPendingStore());
    seed.set(EMAIL, {
      key: renewKey(EMAIL, { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days }, true),
      id: 'lost-plan-1', seenN: 1, inFlight: false,
    });
    const renewPeriod = vi.fn((_req: unknown) => ok({ result: 'applied', before: null, after: periodOf(3) }));
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    render(<AdvocateDrawer row={rowOf(EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const sent = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number; plan?: unknown };
    expect(sent).toMatchObject({ seenN: 2 });
    expect(sent.idempotencyId).not.toBe('lost-plan-1');
    expect(sent.plan).toBeUndefined();
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
  });

  it('a v1 entry lost before this release restores under the check-first key and shows the check text', async () => {
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY,
      v1Json([v1Row(EMAIL, 'v1-lost-1', Date.now() - 1000)]));
    const renewPeriod = vi.fn((_req: unknown) => ok({ result: 'applied', before: null, after: periodOf(2) }));
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    render(<AdvocateDrawer row={rowOf(EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    // Decision: a v1 entry is of unknown kind, so one press sends nothing and the admin sees the check text.
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).not.toHaveBeenCalled();
  });

  // Decision: as with any address, the old renewal of allowance 1 is not sent again; the press renews allowance 2.
  it('an address with "|" restored as a plain renewal renews the allowance shown with a new id', async () => {
    // The one sample address with a '|' put inside its local part.
    const PIPE_EMAIL = EMAIL.replace('advocate', 'adv|ocate');
    const seed = openRenewals(createPendingStore());
    seed.set(PIPE_EMAIL, { key: renewKey(PIPE_EMAIL, null, false), id: 'lost-pipe-1', seenN: 1, inFlight: false });
    const renewPeriod = vi.fn((_req: unknown) => ok({ result: 'applied', before: null, after: periodOf(3) }));
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(PIPE_EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: PIPE_EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    render(<AdvocateDrawer row={rowOf(PIPE_EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const sent = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number };
    expect(sent).toMatchObject({ seenN: 2 });
    expect(sent.idempotencyId).not.toBe('lost-pipe-1');
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
  });

  it('a plan+save renewal with "|" in the address is not re-sent; the press renews the allowance shown', async () => {
    // The one sample address with a '|' put inside its local part.
    const PIPE_EMAIL = EMAIL.replace('advocate', 'adv|ocate');
    const seed = openRenewals(createPendingStore());
    seed.set(PIPE_EMAIL, {
      key: renewKey(PIPE_EMAIL, { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days }, true),
      id: 'lost-pipe-plan-1', seenN: 1, inFlight: false,
    });
    const renewPeriod = vi.fn((_req: unknown) => ok({ result: 'applied', before: null, after: periodOf(3) }));
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(PIPE_EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: PIPE_EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    render(<AdvocateDrawer row={rowOf(PIPE_EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const sent = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number; plan?: unknown };
    expect(sent).toMatchObject({ seenN: 2 });
    expect(sent.idempotencyId).not.toBe('lost-pipe-plan-1');
    expect(sent.plan).toBeUndefined();
  });

  it('a definite answer forgets the renewal at once', async () => {
    const relay = fakeRelay(false);
    renderApp(relay.later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await confirmRenew(ASKER);
    await waitFor(() => expect(relay.applied).toHaveLength(1));
    await waitFor(() => expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull());
  });

  it('a renewal answer that arrives as a 503 after the drawer unmounts for sign-out is not remembered', async () => {
    const answer = deferred<AdminCall<unknown>>();
    const renewPeriod = vi.fn((_req: unknown) => answer.promise);
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    const view = render(<AdvocateDrawer row={rowOf(EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    // Decision: a renewal still waiting when the admin signs out is not kept, so a late answer is not stored.
    view.unmount();
    answer.resolve({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
  });

  it('a renewal answer that arrives as a 503 after the app unmounts for sign-out is not remembered', async () => {
    const answer = deferred<AdminCall<unknown>>();
    const renewPeriod = vi.fn((_req: unknown) => answer.promise);
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(ASKER, 1))) as never,
      moreRequests: vi.fn(() => ok({ rows: [{ ...ROW }] })) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: ASKER, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    const view = render(<AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await confirmRenew(ASKER);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    // Decision: a renewal still waiting when the admin signs out is not kept, so a late answer is not stored.
    view.unmount();
    answer.resolve({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    expect(openRenewals(createPendingStore()).get(ASKER)).toBeUndefined();
  });

  it('a renewal that fails with a 503 before sign-out is still kept and restored', async () => {
    const answer = deferred<AdminCall<unknown>>();
    const renewPeriod = vi.fn((_req: unknown) => answer.promise);
    const later: AdminLaterClient = {
      refusals: vi.fn((req: unknown) => ok({
        email: (req as { email: string }).email, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      })),
      errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
      setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(spendOf(EMAIL, 2))) as never,
      renewPeriod: renewPeriod as never,
      setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
      periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
      resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
    };
    const view = render(<AdvocateDrawer row={rowOf(EMAIL)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} />);
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const id = (renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;
    answer.resolve({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' });
    await waitFor(() => expect(readStoredRenewals()).toMatchObject([{ id, seenN: 2 }]));
    view.unmount();
    expect(openRenewals(createPendingStore()).get(EMAIL)).toMatchObject({ id, seenN: 2, inFlight: false });
  });
});
