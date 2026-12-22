// One press of Renew never renews twice: a lost renewal announced itself under its kept id first, a repeat answer
// says the earlier renewal went through rather than a new success, and after the figures moved on a separate confirm
// button is the only path that sends a new id for the allowance shown. Invented names and numbers only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import {
  createPendingStore, openRenewals, RENEWAL_CHECK_TEXT, RENEWAL_WENT_THROUGH_TEXT, renewKey,
} from './adminPending';

const A = 'advocate@example.com';
const UUID = /^[0-9a-f-]{36}$/;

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

const makeLater = (o: { n?: () => number; renewPeriod: (req: unknown) => Promise<AdminCall<unknown>> }) => {
  const renewPeriod = vi.fn(o.renewPeriod);
  const spend = vi.fn(() => ok(spendOf((o.n ?? (() => 1))())));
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
  return { later, spend, renewPeriod };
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

const renewWithPlan = async (drafts: string, keep: boolean): Promise<void> => {
  const card = await cardOf();
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
  const box = within(card).getByLabelText('Drafts');
  await userEvent.clear(box);
  await userEvent.type(box, drafts);
  if (keep) await userEvent.click(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' }));
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
};

const MOVE_TEXT = 'An earlier renewal had no answer, and the allowance shown is now number 2.';
const REPEAT_MOVE_TEXT = 'The allowance shown is now number 2.';
const CONFIRM_NAME = 'Renew the allowance shown (number 2)';

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('one press of Renew never renews twice', () => {
  it('a lost renewal that was applied: the kept id answers repeat, no new renewal is sent, and the text says it went through', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'kept-1', seenN: 1, inFlight: false,
    });
    const { later, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'repeat', before: periodOf(1), after: periodOf(2) }),
    });
    render(drawerOf(later, pending));
    await renewPlain();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(renewPeriod.mock.calls[0]?.[0]).toMatchObject({ idempotencyId: 'kept-1', seenN: 1 });
    expect(await screen.findByText(RENEWAL_WENT_THROUGH_TEXT)).toBeInTheDocument();
    // Decision (review rev-forms3 L4): a repeat proves the earlier renewal went through, so the moved prompt says
    // the allowance shown is the new one and never says the earlier one had no answer.
    expect(await screen.findByText(REPEAT_MOVE_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(MOVE_TEXT)).toBeNull();
    // No new renewal was sent: one call only, under the kept id.
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
  });

  it('a lost renewal that was not applied: the kept id answers applied, one renewal happens and it succeeds', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'kept-2', seenN: 1, inFlight: false,
    });
    const { later, spend, renewPeriod } = makeLater({
      n: () => 1,
      renewPeriod: () => ok({ result: 'applied', before: periodOf(1), after: periodOf(2) }),
    });
    render(drawerOf(later, pending));
    await renewPlain();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(renewPeriod.mock.calls[0]?.[0]).toMatchObject({ idempotencyId: 'kept-2', seenN: 1 });
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(RENEWAL_WENT_THROUGH_TEXT)).toBeNull();
    expect(screen.queryByText(RENEWAL_CHECK_TEXT)).toBeNull();
  });

  it('figures moved by an automatic renewal with no lost renewal: a normal press renews once', async () => {
    const pending = createPendingStore();
    const { later, spend, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'applied', before: periodOf(2), after: periodOf(3) }),
    });
    render(drawerOf(later, pending));
    await renewPlain();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const sent = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number };
    expect(sent.seenN).toBe(2);
    expect(sent.idempotencyId).toMatch(UUID);
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the confirm path: the message and a separate confirm button; the confirm sends exactly one new id with the shown seenN', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'lost-confirm', seenN: 1, inFlight: false,
    });
    let calls = 0;
    const { later, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: (req) => {
        calls += 1;
        if (calls === 1) {
          expect(req).toMatchObject({ idempotencyId: 'lost-confirm', seenN: 1 });
          return ok({ result: 'repeat', before: periodOf(1), after: periodOf(2) });
        }
        return ok({ result: 'applied', before: periodOf(2), after: periodOf(3) });
      },
    });
    render(drawerOf(later, pending));
    await renewPlain();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(REPEAT_MOVE_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(MOVE_TEXT)).toBeNull();
    const confirm = await screen.findByRole('button', { name: CONFIRM_NAME });
    await userEvent.click(confirm);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const sent = renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number };
    expect(sent.seenN).toBe(2);
    expect(sent.idempotencyId).toMatch(UUID);
    expect(sent.idempotencyId).not.toBe('lost-confirm');
    // Exactly one new id, on top of the one ask under the kept id.
    const ids = renewPeriod.mock.calls.map((call) => (call[0] as { idempotencyId: string }).idempotencyId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.queryByText(MOVE_TEXT)).toBeNull();
  });

  it('a double press sends one request', async () => {
    const pending = createPendingStore();
    let resolveAnswer!: (value: { ok: true; value: { result: 'applied'; before: PeriodView; after: PeriodView } }) => void;
    const answer = new Promise<AdminCall<unknown>>((resolve) => {
      resolveAnswer = resolve;
    });
    const { later, renewPeriod } = makeLater({
      n: () => 1,
      renewPeriod: () => answer,
    });
    render(drawerOf(later, pending));
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    const send = within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    resolveAnswer({ ok: true, value: { result: 'applied', before: periodOf(1), after: periodOf(2) } });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });

  it('a lost plan+save renewal keeps the check text and is not sent by one press', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days }, true),
      id: 'lost-plan-1', seenN: 1, inFlight: false,
    });
    const { later, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'applied', before: periodOf(2), after: periodOf(3) }),
    });
    render(drawerOf(later, pending));
    await renewPlain();
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(0);
  });

  it('a kept renewal answered applied when the figures moved on is that press\'s renewal and offers no second one', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'kept-applied', seenN: 1, inFlight: false,
    });
    const { later, spend, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'applied', before: periodOf(1), after: periodOf(2) }),
    });
    render(drawerOf(later, pending));
    await renewPlain();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(renewPeriod.mock.calls[0]?.[0]).toMatchObject({ idempotencyId: 'kept-applied', seenN: 1 });
    expect(renewPeriod.mock.calls[0]?.[0]).not.toHaveProperty('plan');
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    // Decision: the kept-id ask applied the renewal, so it is this press's completed renewal; no prompt for another.
    expect(screen.queryByText(MOVE_TEXT)).toBeNull();
    expect(screen.queryByRole('button', { name: CONFIRM_NAME })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });

  it('a lost plan+save renewal refused with 409: the confirm carries the same plan and save', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days };
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    let calls = 0;
    const { later, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: (req) => {
        calls += 1;
        if (calls === 1) {
          expect(req).toMatchObject({ idempotencyId: 'lost-plan', seenN: 1, plan: planChange, save: true });
          return Promise.resolve({
            ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
          });
        }
        return ok({ result: 'applied', before: periodOf(2), after: periodOf(3) });
      },
    });
    render(drawerOf(later, pending));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    const confirm = await screen.findByRole('button', { name: CONFIRM_NAME });
    await userEvent.click(confirm);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as {
      idempotencyId: string; seenN: number; plan?: unknown; save?: boolean;
    };
    expect(second.seenN).toBe(2);
    expect(second.idempotencyId).toMatch(UUID);
    expect(second.idempotencyId).not.toBe('lost-plan');
    expect(second.plan).toEqual(planChange);
    expect(second.save).toBe(true);
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText(MOVE_TEXT)).toBeNull());
  });
});
