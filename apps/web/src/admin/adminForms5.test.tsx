// Review rev-forms4 fixes: after the moved confirm applies a carried plan+save renewal the changes form closes,
// a failed re-read after a 409 leaves the plan-not-applied message beside the failure, fields the moved confirm
// ignores are not editable while it is up, the drawer repeat is a status notice, and the repeat hint matches the
// repeat state. Invented names and numbers only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { adminWords } from '@arzi/core/i18n-areas/admin';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore, openRenewals, RENEWAL_WENT_THROUGH_TEXT, renewKey } from './adminPending';

// No timer between pointer steps: the checks wait on the screen itself, so a real delay only adds wait under load.
const user = userEvent.setup({ delay: null });

const A = 'advocate@example.com';
const UUID = /^[0-9a-f-]{36}$/;
const NOW = Date.UTC(2030, 0, 15, 10, 0);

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
  await user.click(within(card).getByRole('button', { name: 'Renew with changes' }));
  const box = within(card).getByLabelText('Drafts');
  await user.clear(box);
  await user.type(box, drafts);
  if (keep) await user.click(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' }));
  await user.click(within(card).getByRole('button', { name: 'Renew with these values' }));
};

const MOVE_TEXT = 'An earlier renewal had no answer, and the allowance shown is now number 2.';
const CONFIRM_NAME = 'Renew the allowance shown (number 2)';
const PLAN_NOT_APPLIED_TEXT = 'The allowance has changed since the page was read, so the plan change was not applied. '
  + 'The values you chose are in Renew with changes.';
const MOVED_HINT_TEXT = 'The earlier renewal is being checked. Use the button below to renew the allowance shown.';
const MOVED_REPEAT_HINT_TEXT = 'The earlier renewal went through. Use the button below to renew the allowance shown.';

const conflict = (): Promise<AdminCall<unknown>> => Promise.resolve({
  ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
});

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('admin-forms-5: the changes form closes once its renewal is applied', () => {
  it('after the moved confirm applies the carried plan+save, the form is gone and no further press sends another renewal', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days };
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    let n = 2;
    let calls = 0;
    const { later, renewPeriod } = makeLater({
      n: () => n,
      renewPeriod: () => {
        calls += 1;
        if (calls === 1) return conflict();
        n = 3;
        return ok({ result: 'applied', before: periodOf(2), after: periodOf(3) });
      },
    });
    render(drawerOf(later, pending));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(renewPeriod.mock.calls[0]?.[0]).toMatchObject({ plan: planChange, save: true });

    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number; plan?: unknown };
    expect(second.idempotencyId).toMatch(UUID);
    expect(second.seenN).toBe(2);
    expect(second.plan).toEqual(planChange);

    // The applied confirm consumed the carried plan: the form closes and its stale button is gone.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Renew with these values' })).toBeNull());
    expect(screen.queryByLabelText('Drafts')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeNull();

    // A further press on the card's visible actions sends nothing by itself.
    const card = await cardOf();
    await user.click(within(card).getByRole('button', { name: 'Renew' }));
    expect(screen.getByRole('dialog', { name: 'Confirm renewal' })).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
    await user.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Cancel' }));
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });
});

describe('admin-forms-5: a failed re-read after the 409 does not hide the plan-not-applied message', () => {
  it('shows the plan-not-applied message beside the failed read, then opens the form with the chosen values after Try again', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days };
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    const { later, spend, renewPeriod } = makeLater({ n: () => 2, renewPeriod: conflict });
    let spendCalls = 0;
    spend.mockImplementation(() => {
      spendCalls += 1;
      // The read right after the 409 confirm fails; the admin's Try again succeeds.
      if (spendCalls === 3) return Promise.resolve({ ok: false as const, kind: 'network' as const });
      return ok(spendOf(2));
    });
    render(drawerOf(later, pending));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));

    // Both the plan-not-applied message and the failed re-read are on screen.
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    const alerts = screen.getAllByRole('alert');
    const alert = alerts.find((node) => node.textContent?.includes('Could not reach the relay')) as HTMLElement;
    expect(alert).toBeDefined();
    expect(alert).not.toHaveTextContent(PLAN_NOT_APPLIED_TEXT);
    expect(renewPeriod).toHaveBeenCalledTimes(2);

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    const card = await cardOf();
    await waitFor(() => expect(within(card).getByLabelText('Drafts')).toHaveValue('55'));
    expect(within(card).getByLabelText('Days')).toHaveValue('30');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });
});

describe('admin-forms-5: fields the moved confirm ignores are not editable while it is up', () => {
  it('Drafts, Days, Dollars and the keep tick are disabled while the moved confirm is the only sender', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days };
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    const { later, renewPeriod } = makeLater({ n: () => 2, renewPeriod: conflict });
    render(drawerOf(later, pending));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    const card = await cardOf();
    expect(within(card).getByLabelText('Drafts')).toBeDisabled();
    expect(within(card).getByLabelText('Days')).toBeDisabled();
    expect(within(card).getByLabelText('Dollars')).toBeDisabled();
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeDisabled();
    expect(within(card).getByLabelText('Drafts')).toHaveValue('55');
  });
});

describe('admin-forms-5: the drawer repeat is a status notice and the moved repeat hint matches', () => {
  it('a repeat shows the went-through text in a status region, not in an alert', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'kept-1', seenN: 1, inFlight: false,
    });
    const { later, renewPeriod } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'repeat', before: periodOf(1), after: periodOf(2) }),
    });
    render(drawerOf(later, pending));
    const card = await cardOf();
    await user.click(within(card).getByRole('button', { name: 'Renew' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const notice = await screen.findByText(RENEWAL_WENT_THROUGH_TEXT);
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('in the moved repeat state the card hint says the earlier renewal went through', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(A, {
      key: renewKey(A, null, false), id: 'kept-1', seenN: 1, inFlight: false,
    });
    const { later } = makeLater({
      n: () => 2,
      renewPeriod: () => ok({ result: 'repeat', before: periodOf(1), after: periodOf(2) }),
    });
    render(drawerOf(later, pending));
    const card = await cardOf();
    await user.click(within(card).getByRole('button', { name: 'Renew' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    expect(await screen.findByText(MOVED_REPEAT_HINT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(MOVED_HINT_TEXT)).toBeNull();
  });

  it('the repeat hint exists in English and Hindi in the catalogue', () => {
    const entry = adminWords['admin.renew.moved_repeat_hint'];
    expect(entry?.en).toBe(MOVED_REPEAT_HINT_TEXT);
    expect(entry?.hi).toBeTruthy();
  });
});

void NOW;
