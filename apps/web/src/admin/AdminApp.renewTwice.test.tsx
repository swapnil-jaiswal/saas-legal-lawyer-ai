// A renewal never happens twice: the drawer and the requests list share the unanswered renewal, and when a second
// request comes under another key the page sends nothing, reads the list and the figures again, and only then lets
// it go and says to check the period. The fake relay keeps the period number n and refuses a renewal whose seenN is
// not the stored n (409), exactly as the real relay does; the first renewal is applied and its answer is lost.
// Both ways round: the drawer first, and the list first. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import { RENEWAL_CHECK_TEXT } from './adminPending';

const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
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

const entryOf = (n: number): AdvocatePeriod => ({
  email: ASKER, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(n)],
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

interface AppliedRenewal {
  idempotencyId: string;
  seenN: number;
  plan?: { microUsd: number; drafts: number; days: number };
}

/** A fake relay that keeps n, closes nothing (the request stays open, so the list's Renew is still offered), refuses
 *  a stale seenN with 409 and loses the answer to the first renewal after applying it. */
const fakeRelay = () => {
  let n = 1;
  let loseNext = true;
  const answers = new Map<string, unknown>();
  const applied: AppliedRenewal[] = [];
  const spend = vi.fn(() => ok(spendOf(n)));
  const moreRequests = vi.fn(() => ok({ rows: [{ ...ROW }] }));
  const closeRequest = vi.fn(() => ok({ result: 'applied', before: 'open', after: 'done' }));
  const renewPeriod = vi.fn((req: unknown): Promise<AdminCall<unknown>> => {
    const r = req as { idempotencyId: string; seenN: number; plan?: AppliedRenewal['plan'] };
    const earlierAnswer = answers.get(r.idempotencyId);
    if (earlierAnswer !== undefined) return ok(earlierAnswer);
    if (r.seenN !== n) {
      return Promise.resolve({
        ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const,
      });
    }
    applied.push({ idempotencyId: r.idempotencyId, seenN: r.seenN, ...(r.plan === undefined ? {} : { plan: r.plan }) });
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
    closeRequest: closeRequest as never,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
    periodHistory: vi.fn(() => ok({ email: ASKER, periods: [] })) as never,
    resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
  };
  return { later, spend, moreRequests, renewPeriod, closeRequest, applied, n: () => n };
};

const client = v1Client();

const renderApp = (later: AdminLaterClient) =>
  render(
    <AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
      renderAdvocates={({ rows }) => (
        <AdvocateDrawer row={rows[0] ?? null} client={client} onClose={vi.fn()} onChanged={vi.fn()}
          laterClient={later} />
      )}
    />,
  );

const cardOf = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;

/** Renew with changes from the drawer's card: type another drafts count and send those values. */
const renewWithChanges = async (card: HTMLElement, drafts: string): Promise<void> => {
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
  const box = within(card).getByLabelText('Drafts');
  await userEvent.clear(box);
  await userEvent.type(box, drafts);
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
};

const confirmRenew = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
  await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` }))
    .getByRole('button', { name: 'Yes, renew' }));
};

describe('one renewal applied at most once after a lost answer', () => {
  it('drawer first: the list sends nothing until the figures were read again, and the next press renews once', async () => {
    const relay = fakeRelay();
    renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    const card = await cardOf();

    // The drawer renews with changed values (key A, seenN 1): the relay applies it (n 1 -> 2), the answer is lost.
    await renewWithChanges(card, '55');
    expect(await within(card).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(relay.applied).toHaveLength(1);
    expect(relay.applied[0]).toMatchObject({ seenN: 1, plan: { microUsd: 25_000_000, drafts: 55, days: 30 } });
    expect(relay.n()).toBe(2);

    // Refresh clears the kept ids and reads the list and the figures again (n 2).
    const spendBefore = relay.spend.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(relay.moreRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(relay.spend).toHaveBeenCalledTimes(spendBefore + 1));

    // The list's plain Renew (key B) finds the open renewal under key A: nothing is sent on this press.
    await confirmRenew();
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(relay.renewPeriod).toHaveBeenCalledTimes(1);
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);

    // With the check text seen, the next press is a new renewal of the period just read (seenN 2, n 2 -> 3).
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(relay.applied).toHaveLength(2));
    expect(relay.applied[1]).toMatchObject({ seenN: 2 });
    expect(relay.applied[1]?.idempotencyId).not.toBe(relay.applied[0]?.idempotencyId);
    expect(relay.n()).toBe(3);
  });

  it('list first: the drawer sends nothing until the figures were read again, and the next press renews once', async () => {
    const relay = fakeRelay();
    renderApp(relay.later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    const card = await cardOf();

    // The list's plain Renew (key B, seenN 1) is applied by the relay (n 1 -> 2) and the answer is lost.
    await confirmRenew();
    // Decision (admin-forms-9 M1): the list says the renewal may have gone through and retry is safe.
    expect(await screen.findByText('The renewal may have gone through. Retry is safe; it is not applied twice.'))
      .toBeInTheDocument();
    expect(relay.applied).toHaveLength(1);
    expect(relay.applied[0]?.seenN).toBe(1);
    expect(relay.n()).toBe(2);

    // Refresh clears the kept ids and reads the list and the figures again (n 2).
    const spendBefore = relay.spend.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(relay.moreRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(relay.spend).toHaveBeenCalledTimes(spendBefore + 1));

    // The drawer's renewal with changes (key A) finds the open renewal under key B: nothing is sent; the period
    // is read again and shown, and the card says to check it.
    await renewWithChanges(card, '55');
    expect(await within(card).findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(relay.renewPeriod).toHaveBeenCalledTimes(1);
    expect(relay.applied).toHaveLength(1);
    expect(relay.n()).toBe(2);

    // With that in view, the next press is a new renewal of the period just read (seenN 2, n 2 -> 3).
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(relay.applied).toHaveLength(2));
    expect(relay.applied[1]).toMatchObject({ seenN: 2, plan: { microUsd: 25_000_000, drafts: 55, days: 30 } });
    expect(relay.applied[1]?.idempotencyId).not.toBe(relay.applied[0]?.idempotencyId);
    expect(relay.n()).toBe(3);
  });
});
