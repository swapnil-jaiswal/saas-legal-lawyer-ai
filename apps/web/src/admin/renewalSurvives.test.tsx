// An unanswered renewal survives sign-out and sign-in in the same tab: it lives in sessionStorage with the address
// hashed (never in the clear), with the renewal id, the period number and the time, and is dropped after 24 hours,
// once answered, or when the stored data is damaged or the storage throws. Invented names and numbers only.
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
  createPendingStore, openRenewals, readStoredRenewals, RENEWAL_CHECK_TEXT, RENEWAL_STORAGE_KEY, RENEWAL_TTL_MS,
  sha256Hex,
} from './adminPending';

const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const EMAIL = 'advocate@example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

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
  it('hashes the address with SHA-256, never writing the address itself to sessionStorage', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(EMAIL)).toBe('7c825aab3e60a10f87a97e435a609db06e26fdf55cd2e79a5845eed38605ca73');
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: 'renew|x', id: 'id-1', seenN: 3, inFlight: false });
    const raw = window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '';
    expect(raw).not.toContain(EMAIL);
    expect(raw).not.toContain('advocate');
    expect(raw).toContain(sha256Hex(EMAIL));
    expect(JSON.parse(raw)).toMatchObject({
      v: 1,
      renewals: [{ emailSha256: sha256Hex(EMAIL), id: 'id-1', seenN: 3 }],
    });
  });

  it('restores the renewal for that address only, and drops it once deleted', () => {
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: 'renew|x', id: 'id-1', seenN: 3, inFlight: false });
    const afterSignIn = openRenewals(createPendingStore());
    expect(afterSignIn.get(ASKER)).toBeUndefined();
    expect(afterSignIn.get(EMAIL)).toMatchObject({ id: 'id-1', seenN: 3, inFlight: false });
    // The restored renewal does not share a new request's key, so the next Renew reads again and asks to check.
    expect(afterSignIn.get(EMAIL)?.key).not.toMatch(/^renew\|/);
    expect(afterSignIn.delete(EMAIL)).toBe(true);
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
  });

  it('drops a stored renewal after 24 hours', () => {
    const atMs = Date.now() - RENEWAL_TTL_MS;
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, JSON.stringify({
      v: 1, renewals: [{ emailSha256: sha256Hex(EMAIL), id: 'old', seenN: 1, atMs }],
    }));
    expect(readStoredRenewals()).toEqual([]);
    expect(openRenewals(createPendingStore()).get(EMAIL)).toBeUndefined();
    expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull();
    // Just under 24 hours is still fresh.
    window.sessionStorage.setItem(RENEWAL_STORAGE_KEY, JSON.stringify({
      v: 1, renewals: [{ emailSha256: sha256Hex(EMAIL), id: 'fresh', seenN: 1, atMs: Date.now() - RENEWAL_TTL_MS + 1000 }],
    }));
    expect(readStoredRenewals()).toHaveLength(1);
  });

  it('ignores damaged data and storage that throws, and never breaks the page', () => {
    for (const bad of ['{not json', 'null', '[]', '{"v":1,"renewals":[{"emailSha256":"short"}]}', '{"v":99}']) {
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
  it('the next Renew in the list shows the check text and sends no second renewal, then forgets it', async () => {
    const relay = fakeRelay();
    const first = renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await confirmRenew(ASKER);
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);

    // The lost renewal is in sessionStorage, with the address hashed only.
    const raw = window.sessionStorage.getItem(RENEWAL_STORAGE_KEY) ?? '';
    expect(raw).toContain(sha256Hex(ASKER));
    expect(raw).not.toContain(ASKER);
    expect(JSON.parse(raw)).toMatchObject({ renewals: [{ id: relay.applied[0]!.idempotencyId, seenN: 1 }] });

    // Sign out (the app unmounts) and sign in again in the same tab (a fresh app and a fresh pending store).
    first.unmount();
    const second = renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();

    await confirmRenew(ASKER);
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(relay.renewPeriod).toHaveBeenCalledTimes(1);
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);
    await waitFor(() => expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull());

    // With the check text seen, a later press is a new renewal of the period just read.
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(relay.applied).toHaveLength(2));
    expect(relay.applied[1]).toMatchObject({ seenN: 2 });
    expect(relay.applied[1]?.idempotencyId).not.toBe(relay.applied[0]?.idempotencyId);
    expect(relay.n()).toBe(3);
    second.unmount();
  });

  it('the next Renew in the drawer shows the check text and sends no second renewal', async () => {
    const open = openRenewals(createPendingStore());
    open.set(EMAIL, { key: 'renew|plain', id: 'lost-1', seenN: 1, inFlight: false });
    const renewPeriod = vi.fn(() => ok({ result: 'applied', before: null, after: periodOf(2) }));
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
    expect(await within(card).findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).not.toHaveBeenCalled();
  });

  it('a definite answer forgets the renewal at once', async () => {
    const relay = fakeRelay(false);
    renderApp(relay.later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await confirmRenew(ASKER);
    await waitFor(() => expect(relay.applied).toHaveLength(1));
    await waitFor(() => expect(window.sessionStorage.getItem(RENEWAL_STORAGE_KEY)).toBeNull());
  });
});
