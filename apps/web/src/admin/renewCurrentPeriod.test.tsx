// Each Renew sends its own request for the current allowance: a lost renewal from an earlier period is never resent
// once the figures show the next period, and a repeated answer is not shown as a fresh success. Invented names and
// numbers only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore, RENEWAL_CHECK_TEXT } from './adminPending';

const A = 'advocate@example.com';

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
  email: A, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(n)],
});

const v1Client = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(), signOut: vi.fn(() => Promise.resolve()),
});

interface AppliedRenewal {
  idempotencyId: string;
  seenN: number;
}

const fakeRelay = (o: { repeatReply?: boolean } = {}) => {
  let n = 1;
  let loseNext = true;
  const answers = new Map<string, unknown>();
  const applied: AppliedRenewal[] = [];
  const spend = vi.fn(() => ok(spendOf(n)));
  const renewPeriod = vi.fn((req: unknown): Promise<AdminCall<unknown>> => {
    const r = req as { idempotencyId: string; seenN: number };
    const earlierAnswer = answers.get(r.idempotencyId);
    if (earlierAnswer !== undefined) return ok(earlierAnswer);
    if (r.seenN !== n) {
      return Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const });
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
    if (o.repeatReply === true) {
      return ok({ ...answer, result: 'repeat' as const });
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
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
    periodHistory: vi.fn(() => ok({ email: A, periods: [] })) as never,
    resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
  };
  return { later, spend, renewPeriod, applied, n: () => n, setN: (next: number) => { n = next; } };
};

const drawerOf = (later: AdminLaterClient, pending: ReturnType<typeof createPendingStore>) => (
  <AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
    laterClient={later} pending={pending} />
);

const cardOf = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;

const renewPlain = async (): Promise<void> => {
  const card = await cardOf();
  await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
    .getByRole('button', { name: 'Renew' }));
};

describe('Renew sends its own request for the current allowance', () => {
  it('never resends a lost renewal from the previous allowance: the next press renews the current period with a new id', async () => {
    const pending = createPendingStore();
    const relay = fakeRelay();
    const view = render(drawerOf(relay.later, pending));
    await cardOf();
    await renewPlain();
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(relay.applied).toHaveLength(1);
    expect(relay.applied[0]?.seenN).toBe(1);
    const firstId = relay.applied[0]?.idempotencyId;

    // The figures are read again (the drawer reopens) and now show the next allowance n = 2.
    view.rerender(<div />);
    view.rerender(drawerOf(relay.later, pending));
    await waitFor(() => expect(relay.spend).toHaveBeenCalledTimes(2));
    await renewPlain();
    await waitFor(() => expect(relay.applied).toHaveLength(2));
    expect(relay.applied[1]?.seenN).toBe(2);
    expect(relay.applied[1]?.idempotencyId).not.toBe(firstId);
    expect(relay.n()).toBe(3);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('an old pending renewal whose seenN is below the allowance shown is never sent again', async () => {
    const pending = createPendingStore();
    const relay = fakeRelay();
    const view = render(drawerOf(relay.later, pending));
    await cardOf();
    await renewPlain();
    await screen.findByText('Could not reach the relay. Try again.');
    const firstId = relay.applied[0]?.idempotencyId;
    // The page now shows n = 2 while the earlier renewal (seenN 1) is still kept as unanswered for that period.
    view.rerender(<div />);
    view.rerender(drawerOf(relay.later, pending));
    await waitFor(() => expect(relay.spend).toHaveBeenCalledTimes(2));
    await renewPlain();
    await waitFor(() => expect(relay.renewPeriod).toHaveBeenCalledTimes(2));
    const second = relay.renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number };
    expect(second.seenN).toBe(2);
    expect(second.idempotencyId).not.toBe(firstId);
  });

  it('a repeated answer is not shown as a fresh success', async () => {
    const pending = createPendingStore();
    const relay = fakeRelay({ repeatReply: true });
    // No lost answer first: the relay answers the current period with repeat.
    relay.setN(1);
    const laterWithRepeat: AdminLaterClient = {
      ...relay.later,
      renewPeriod: vi.fn(async () => ok({ result: 'repeat', before: periodOf(1), after: periodOf(2) })) as never,
    };
    render(drawerOf(laterWithRepeat, pending));
    await cardOf();
    await renewPlain();
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
  });
});
