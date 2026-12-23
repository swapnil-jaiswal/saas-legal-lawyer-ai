// Review rev-forms7 fixes (admin-forms-8): an unanswered renewal (network, 503) says no answer came and the
// renewal may have gone through, with the chosen values still in Renew with changes; "not applied" is said only
// after a definite refusal such as 409 (M1). The latest refused plan chosen in the reopened form replaces the older
// held plan, on Try again and on Cancel then Renew with changes, and the older plan is never offered or sent (M2).
// Invented data only.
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
const UNCONFIRMED_TEXT = 'No answer came, so the renewal may have gone through and the plan change may have been applied. '
  + 'Retry is safe; it is not applied twice. The values you chose are in Renew with changes.';
const MOVE_TEXT = 'An earlier renewal had no answer, and the allowance shown is now number 2.';
const CONFIRM_NAME = 'Renew the allowance shown (number 2)';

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

describe('admin-forms-8 M1: an unanswered renewal says no answer came and may have gone through', () => {
  it('(a) a network answer says the renewal may have gone through; the retry with the kept id shows it did', async () => {
    const { renewPeriod, card } = await reachReopenedForm((call) => (
      call === 3
        ? network()
        : ok({ result: 'repeat', before: null, after: periodOf(2) })
    ));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(UNCONFIRMED_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/did not go through/)).toBeNull();
    expect(screen.queryByText(/was not applied/)).toBeNull();
    // The same press again with the kept id: the relay answers repeat, so the first renewal had gone through.
    const again = await cardOf();
    await userEvent.click(within(again).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(4));
    expect(await screen.findByText('The earlier renewal had gone through.')).toBeInTheDocument();
  });

  it.each([
    ['503', { ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_error' as const }],
  ])('(b) a %s answer says the renewal may have gone through, not that it did not', async (_name, answer) => {
    const { renewPeriod, card } = await reachReopenedForm((call) => (
      call === 3 ? Promise.resolve(answer) : ok({ result: 'repeat', before: null, after: periodOf(2) })
    ));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(UNCONFIRMED_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/did not go through/)).toBeNull();
    expect(screen.queryByText(/was not applied/)).toBeNull();
  });

  // Decision (admin-forms-10): a 429 is a definite answer to this press, so nothing "may have gone through"; the kept
  // id still makes the next press the same change.
  it('(b) a 429 answer says there were too many changes, and the next press keeps the id', async () => {
    const { renewPeriod, card } = await reachReopenedForm((call) => (call === 3
      ? Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 429, code: 'rate_limited' as const })
      : ok({ result: 'renewed', before: null, after: periodOf(2) })
    ));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    expect(await screen.findByText('Too many changes in a short time. Wait a while, then try again.')).toBeInTheDocument();
    expect(screen.queryByText(/may have gone through|did not go through|was not applied/)).toBeNull();
    await userEvent.click(within(await cardOf()).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(4));
    const ids = renewPeriod.mock.calls.map((call) => ((call as unknown[])[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[3]).toBe(ids[2]);
  });

  it('has the unconfirmed message in the catalogue in English and Hindi', () => {
    const entry = adminWords['admin.renew.plan_change_unknown'];
    expect(entry?.en).toBe(UNCONFIRMED_TEXT);
    // The Hindi waits for a native speaker, as every other key in this area does.
    expect(entry?.hi).toBeTruthy();
  });
});

describe('admin-forms-8 M2: the latest refused plan replaces the older held plan', () => {
  it('(a) 60 drafts refused with 409 and a failed re-read: Try again opens 60 and keep, and the press sends 60, never 55', async () => {
    const { renewPeriod, spend, card } = await reachReopenedForm(conflict);
    let spendCalls = 4;
    spend.mockImplementation(() => {
      spendCalls += 1;
      if (spendCalls === 5) return Promise.resolve({ ok: false as const, kind: 'network' as const });
      return ok(spendOf(2));
    });
    const box = within(card).getByLabelText('Drafts');
    await userEvent.clear(box);
    await userEvent.type(box, '60');
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    const third = renewPeriod.mock.calls[2]?.[0] as { plan?: unknown; save?: boolean };
    expect(third.plan).toEqual({ microUsd: PLAN.microUsd, drafts: 60, days: 30 });
    expect(third.save).toBe(true);
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(spendCalls).toBe(5));
    const alert = (await screen.findAllByRole('alert'))
      .find((node) => node.textContent?.includes('Could not reach the relay')) as HTMLElement;
    expect(alert).toBeDefined();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    const again = await cardOf();
    await waitFor(() => expect(within(again).getByLabelText('Drafts')).toHaveValue('60'));
    expect(within(again).getByLabelText('Drafts')).not.toHaveValue('55');
    expect(within(again).getByLabelText('Days')).toHaveValue('30');
    expect(within(again).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(again).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    await userEvent.click(within(again).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(4));
    const fourth = renewPeriod.mock.calls[3]?.[0] as { plan?: unknown; save?: boolean };
    expect(fourth.plan).toEqual({ microUsd: PLAN.microUsd, drafts: 60, days: 30 });
    expect(fourth.save).toBe(true);
  });

  it('(b) 60 drafts refused with 409 and a good re-read: Cancel then Renew with changes offers 60 and keep, never 55', async () => {
    const { renewPeriod, card } = await reachReopenedForm(conflict);
    const box = within(card).getByLabelText('Drafts');
    await userEvent.clear(box);
    await userEvent.type(box, '60');
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    const after = await cardOf();
    await userEvent.click(within(after).getByRole('button', { name: 'Cancel' }));
    expect(within(after).queryByLabelText('Drafts')).toBeNull();
    await userEvent.click(within(after).getByRole('button', { name: 'Renew with changes' }));
    expect(within(after).getByLabelText('Drafts')).toHaveValue('60');
    expect(within(after).getByLabelText('Days')).toHaveValue('30');
    expect(within(after).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(after).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
    await userEvent.click(within(after).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(4));
    const fourth = renewPeriod.mock.calls[3]?.[0] as { plan?: unknown; save?: boolean };
    expect(fourth.plan).toEqual({ microUsd: PLAN.microUsd, drafts: 60, days: 30 });
    expect(fourth.save).toBe(true);
  });
});
