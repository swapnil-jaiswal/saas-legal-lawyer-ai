// Review rev-forms6 fixes (admin-forms-7): the confirm-409 reopen is fenced by the drawer visit, so a held plan
// from an earlier visit is never offered on a new visit or a new period (M2); a kept plan+save survives any later
// press that is not applied, and the message says the plan change was not applied (M1). Invented data only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { adminWords } from '@arzi/core/i18n-areas/admin';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore, openRenewals, renewKey } from './adminPending';

const A = 'advocate@example.com';
const B = ['second', 'advocate'].join('-') + '@' + 'example.com';

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const rowOf = (email: string) => ({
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

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(A, n), entryOf(B, n)],
});

const v1Client = () => ({
  nonce: vi.fn(), overview: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(), signOut: vi.fn(() => Promise.resolve()),
});

const conflict = (): Promise<AdminCall<unknown>> => Promise.resolve({
  ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
});

const network = (): Promise<AdminCall<unknown>> => Promise.resolve({ ok: false as const, kind: 'network' as const });

const makeLater = (o: { n?: () => number; renewPeriod: (req: unknown) => Promise<AdminCall<unknown>> }) => {
  const renewPeriod = vi.fn(o.renewPeriod);
  const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(spendOf((o.n ?? (() => 1))())));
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

const drawerOf = (later: AdminLaterClient, pending: ReturnType<typeof createPendingStore>, email = A) => (
  <AdvocateDrawer row={rowOf(email) as never} client={v1Client() as never} onClose={vi.fn()} onChanged={vi.fn()}
    laterClient={later} pending={pending} />
);

const cardOf = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;

const renewWithPlan = async (drafts: string, keep: boolean): Promise<void> => {
  const card = await cardOf();
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
  const box = within(card).getByLabelText('Drafts');
  await userEvent.clear(box);
  await userEvent.type(box, drafts);
  if (keep) await userEvent.click(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' }));
  await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
};

const PLAN_NOT_APPLIED_TEXT = 'The allowance has changed since the page was read, so the plan change was not applied. '
  + 'The values you chose are in Renew with changes.';
const PLAN_NOT_APPLIED_FAILED_TEXT = 'The renewal did not go through, so the plan change was not applied. '
  + 'The values you chose are in Renew with changes.';
const MOVE_TEXT = 'An earlier renewal had no answer, and the allowance shown is now number 2.';
const CONFIRM_NAME = 'Renew the allowance shown (number 2)';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

/**
 * Reaches the form reopened with the kept plan+save (25_000_000 / 55 drafts / 30 days, keep true, id 'lost-plan',
 * seenN 1): kept-id ask 409, confirm 409, the automatic spend re-read fails (spend call 3), Try again succeeds
 * (spend call 4) and the form opens with 55 and keep ticked. Returns the renewPeriod mock and the card.
 */
const reachReopenedForm = async (renewAfter: (call: number) => Promise<AdminCall<unknown>>) => {
  const pending = createPendingStore();
  const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: 30 };
  let calls = 0;
  const { later, spend, renewPeriod } = makeLater({
    n: () => 2,
    renewPeriod: () => {
      calls += 1;
      if (calls <= 2) return conflict();
      return renewAfter(calls);
    },
  });
  let spendCalls = 0;
  spend.mockImplementation(() => {
    spendCalls += 1;
    if (spendCalls === 3) return Promise.resolve({ ok: false as const, kind: 'network' as const });
    return ok(spendOf(2));
  });
  openRenewals(pending).set(A, {
    key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
  });
  render(drawerOf(later, pending));
  await renewWithPlan('55', true);
  await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
  await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
  await userEvent.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
  await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));

  expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
  const alert = screen.getAllByRole('alert')
    .find((node) => node.textContent?.includes('Could not reach the relay')) as HTMLElement;
  expect(alert).toBeDefined();
  await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  const card = await cardOf();
  await waitFor(() => expect(within(card).getByLabelText('Drafts')).toHaveValue('55'));
  return { renewPeriod, spend, card };
};

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('admin-forms-7 M2: the confirm-409 reopen is fenced by the drawer visit', () => {
  const drawerClosed = (later: AdminLaterClient, pending: ReturnType<typeof createPendingStore>) => (
    <AdvocateDrawer row={null} client={v1Client() as never} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} pending={pending} />
  );

  const reachPendingReopen = async (via: 'other' | 'closed') => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: 30 };
    const n = 2;
    const { later, spend, renewPeriod } = makeLater({ n: () => n, renewPeriod: conflict });
    const held = deferred<AdminCall<AdminSpendResponse>>();
    let spendCalls = 0;
    spend.mockImplementation(() => {
      spendCalls += 1;
      // The automatic re-read after the confirm 409 is held pending while the drawer is visited again.
      if (spendCalls === 3) return held.promise;
      return ok(spendOf(n));
    });
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    const view = render(drawerOf(later, pending, A));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    await userEvent.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(3));

    // While the re-read is pending: another advocate and back, or a closed drawer and A opened again.
    if (via === 'other') {
      view.rerender(drawerOf(later, pending, B));
      await waitFor(() => expect(spend).toHaveBeenCalledTimes(4));
      await screen.findByRole('heading', { name: 'Drafting allowance' });
      view.rerender(drawerOf(later, pending, A));
      await waitFor(() => expect(spend).toHaveBeenCalledTimes(5));
    } else {
      view.rerender(drawerClosed(later, pending));
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Drafting allowance' })).toBeNull());
      view.rerender(drawerOf(later, pending, A));
      await waitFor(() => expect(spend).toHaveBeenCalledTimes(4));
    }
    const card = await cardOf();
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Renew with changes' })).toBeEnabled());
    return { held, renewPeriod, n: () => n };
  };

  it('(a) back on A the earlier 55+keep form is not open, no plan-not-applied message is shown and Renew with changes shows the stored plan', async () => {
    const { held, renewPeriod } = await reachPendingReopen('other');
    held.resolve({ ok: true, value: spendOf(2) });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const card = await cardOf();
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    expect(screen.queryByText(PLAN_NOT_APPLIED_TEXT)).toBeNull();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    expect(within(card).getByLabelText('Drafts')).toHaveValue('100');
    expect(within(card).getByLabelText('Days')).toHaveValue('30');
    expect(within(card).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).not.toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });

  it('(a2) closing A and opening A again is a new visit: the held 55+keep form is not offered', async () => {
    const { held, renewPeriod } = await reachPendingReopen('closed');
    held.resolve({ ok: true, value: spendOf(2) });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const card = await cardOf();
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    expect(screen.queryByText(PLAN_NOT_APPLIED_TEXT)).toBeNull();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    expect(within(card).getByLabelText('Drafts')).toHaveValue('100');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).not.toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });

  it('(b) after a renewal applied on the new visit (n = 3), the old held read does not reopen 55+keep on the new period', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: 30 };
    let n = 2;
    let calls = 0;
    const { later, spend, renewPeriod } = makeLater({
      n: () => n,
      renewPeriod: () => {
        calls += 1;
        if (calls <= 2) return conflict();
        n = 3;
        return ok({ result: 'applied', before: periodOf(2), after: periodOf(3) });
      },
    });
    const held = deferred<AdminCall<AdminSpendResponse>>();
    let spendCalls = 0;
    spend.mockImplementation(() => {
      spendCalls += 1;
      if (spendCalls === 3) return held.promise;
      return ok(spendOf(n));
    });
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    const view = render(drawerOf(later, pending, A));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    await userEvent.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(3));

    view.rerender(drawerOf(later, pending, B));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(4));
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    view.rerender(drawerOf(later, pending, A));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(5));
    const cardBefore = await cardOf();
    await waitFor(() => expect(within(cardBefore).getByRole('button', { name: 'Renew' })).toBeEnabled());
    // Plain Renew on the new visit applies for the next period (n = 3).
    await userEvent.click(within(cardBefore).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(6));

    held.resolve({ ok: true, value: spendOf(3) });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const card = await cardOf();
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    expect(screen.queryByText(PLAN_NOT_APPLIED_TEXT)).toBeNull();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    expect(within(card).getByLabelText('Drafts')).toHaveValue('100');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).not.toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
  });
});

describe('admin-forms-7 M1: a kept plan+save survives any later press that is not applied', () => {
  it('(a) the reopened form press gets 409 and a failed re-read: the plan-not-applied message stays and after Try again the form opens with 55 and keep', async () => {
    const { renewPeriod, spend, card } = await reachReopenedForm(conflict);
    // The re-read after this 409 fails too (spend call 5).
    let spendCalls = 4;
    spend.mockImplementation(() => {
      spendCalls += 1;
      if (spendCalls === 5) return Promise.resolve({ ok: false as const, kind: 'network' as const });
      return ok(spendOf(2));
    });
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    const third = renewPeriod.mock.calls[2]?.[0] as { plan?: unknown; save?: boolean };
    expect(third.plan).toEqual({ microUsd: PLAN.microUsd, drafts: 55, days: 30 });
    expect(third.save).toBe(true);
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    const alert = (await screen.findAllByRole('alert'))
      .find((node) => node.textContent?.includes('Could not reach the relay')) as HTMLElement;
    expect(alert).toBeDefined();
    await waitFor(() => expect(spendCalls).toBe(5));
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    const again = await cardOf();
    await waitFor(() => expect(within(again).getByLabelText('Drafts')).toHaveValue('55'));
    expect(within(again).getByLabelText('Days')).toHaveValue('30');
    expect(within(again).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(again).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
  });

  it('(b) a plain Renew that gets 409 says the plan change was not applied and Renew with changes still offers 55 and keep', async () => {
    const { renewPeriod, card } = await reachReopenedForm(conflict);
    await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    const after = await cardOf();
    await userEvent.click(within(after).getByRole('button', { name: 'Renew with changes' }));
    expect(within(after).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(after).getByLabelText('Days')).toHaveValue('30');
    expect(within(after).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(after).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
  });

  it('(c) a plain Renew with no answer says the renewal may have gone through and Renew with changes still offers 55 and keep', async () => {
    const { renewPeriod, card } = await reachReopenedForm(network);
    await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    // Decision (admin-forms-9 M2): this press carried no plan (the earlier 409 refused it), so the no-answer
    // wording omits the plan-change clause and says the kept values are still in Renew with changes.
    expect(await screen.findByText('No answer came, so the renewal may have gone through. Retry is safe; '
      + 'it is not applied twice. The values you kept are still in Renew with changes.')).toBeInTheDocument();
    expect(screen.queryByText(/plan change/)).toBeNull();
    const after = await cardOf();
    await userEvent.click(within(after).getByRole('button', { name: 'Renew with changes' }));
    expect(within(after).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(after).getByLabelText('Days')).toHaveValue('30');
    expect(within(after).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(after).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
  });
});

describe('admin-forms-7: the new not-applied message is in the catalogue in English and Hindi', () => {
  it('has en and hi', () => {
    const entry = adminWords['admin.renew.plan_not_applied_failed'];
    expect(entry?.en).toBe(PLAN_NOT_APPLIED_FAILED_TEXT);
    // The Hindi waits for a native speaker, as every other key in this area does.
    expect(entry?.hi).toBeTruthy();
  });
});
