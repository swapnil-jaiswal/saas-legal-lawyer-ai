// Review rev-forms5 fixes: a close token issued before the card mounted (an earlier applied renewal in the same
// drawer opening) never closes a form reopened with a kept plan+save, and cancelling a reopened form keeps the kept
// values for the next Renew with changes. Invented names and numbers only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore, openRenewals, renewKey } from './adminPending';

const A = 'advocate@example.com';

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

const entryOf = (n: number): AdvocatePeriod => ({
  email: A, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(n)],
});

const v1Client = () => ({
  nonce: vi.fn(), overview: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(), signOut: vi.fn(() => Promise.resolve()),
});

const conflict = (): Promise<AdminCall<unknown>> => Promise.resolve({
  ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
});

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

const drawerOf = (later: AdminLaterClient, pending: ReturnType<typeof createPendingStore>) => (
  <AdvocateDrawer row={rowOf(A) as never} client={v1Client() as never} onClose={vi.fn()} onChanged={vi.fn()}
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

/**
 * Drives the lost plan+save renewal (25_000_000 / 55 drafts / 30 days, save true, id 'lost-plan', seenN 1) whose
 * kept-id ask and moved confirm both get 409, the automatic spend re-read fails with a network error, and the
 * admin presses Try again. With withEarlier, a plain Renew was applied earlier in the same drawer opening.
 */
const reachReopenedForm = async (withEarlier: boolean) => {
  const pending = createPendingStore();
  const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: 30 };
  let n = 2;
  let calls = 0;
  const { later, spend, renewPeriod } = makeLater({
    n: () => n,
    renewPeriod: () => {
      calls += 1;
      if (withEarlier && calls === 1) {
        n = 3;
        return ok({ result: 'applied', before: periodOf(2), after: periodOf(3) });
      }
      return conflict();
    },
  });
  // The automatic re-read after the 409 confirm is the only failed spend read; Try again then succeeds.
  const failAt = withEarlier ? 4 : 3;
  let spendCalls = 0;
  spend.mockImplementation(() => {
    spendCalls += 1;
    if (spendCalls === failAt) return Promise.resolve({ ok: false as const, kind: 'network' as const });
    return ok(spendOf(n));
  });
  render(drawerOf(later, pending));

  if (withEarlier) {
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Renew with changes' })).toBeEnabled());
  }

  // The unanswered lost renewal enters the pending store after the earlier plain renewal in this same opening.
  openRenewals(pending).set(A, {
    key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
  });
  await renewWithPlan('55', true);
  await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(withEarlier ? 2 : 1));
  const shownN = withEarlier ? 3 : 2;
  expect(await screen.findByText(
    `An earlier renewal had no answer, and the allowance shown is now number ${shownN}.`,
  )).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: `Renew the allowance shown (number ${shownN})` }));
  await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(withEarlier ? 3 : 2));

  expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
  const alert = screen.getAllByRole('alert')
    .find((node) => node.textContent?.includes('Could not reach the relay')) as HTMLElement;
  expect(alert).toBeDefined();
  expect(alert).not.toHaveTextContent(PLAN_NOT_APPLIED_TEXT);
  await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

  const card = await cardOf();
  await waitFor(() => expect(within(card).getByLabelText('Drafts')).toHaveValue('55'));
  return { renewPeriod, card };
};

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('admin-forms-6: a close token from before the card mounted does not close a reopened kept plan', () => {
  it('after an earlier applied renewal, the form reopens with 55, 30 and keep ticked after Try again, and sends nothing', async () => {
    const { renewPeriod, card } = await reachReopenedForm(true);
    expect(within(card).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(card).getByLabelText('Drafts')).toBeEnabled();
    expect(within(card).getByLabelText('Days')).toHaveValue('30');
    expect(within(card).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(within(card).getByRole('button', { name: 'Renew with these values' })).toBeEnabled();
    // Nothing is sent by the reopen, before or after a short wait.
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
  });
});

describe('admin-forms-6: cancelling a reopened form keeps the kept values for the next Renew with changes', () => {
  it('Cancel closes the form, and Renew with changes opens again with 55, 30 and keep ticked', async () => {
    const { renewPeriod, card } = await reachReopenedForm(false);
    await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(within(card).queryByLabelText('Drafts')).toBeNull();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    // The alert still says the values are in Renew with changes, and reopening shows those kept values.
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    expect(within(card).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(card).getByLabelText('Days')).toHaveValue('30');
    expect(within(card).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });
});
