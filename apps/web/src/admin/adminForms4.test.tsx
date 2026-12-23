// Review rev-forms3 fixes: the confirm of a lost plan+save renewal that gets 409 keeps the chosen plan and save and
// says plainly that they were not applied; the list repeat is a status notice beside any failed re-read; the card's
// buttons say why they are off while the moved confirm is up; a repeat in the moved branch never says "had no
// answer". Invented names and numbers only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { adminWords } from '@arzi/core/i18n-areas/admin';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import {
  createPendingStore, openRenewals, RENEWAL_WENT_THROUGH_TEXT, renewKey,
} from './adminPending';

const A = 'advocate@example.com';
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const UUID = /^[0-9a-f-]{36}$/;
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
const PLAN_NOT_APPLIED_TEXT = 'The allowance has changed since the page was read, so the plan change was not applied. '
  + 'The values you chose are in Renew with changes.';
const MOVED_HINT_TEXT = 'The earlier renewal is being checked. Use the button below to renew the allowance shown.';

const conflict = (): Promise<AdminCall<unknown>> => Promise.resolve({
  ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
});

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('admin-forms-4: a plan not applied is said and kept for the next renewal', () => {
  it('the confirm of a lost plan+save renewal refused 409 keeps the plan and save, says why, reopens the form with them after the read, and sends nothing by itself', async () => {
    const pending = createPendingStore();
    const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: PLAN.days };
    openRenewals(pending).set(A, {
      key: renewKey(A, planChange, true), id: 'lost-plan', seenN: 1, inFlight: false,
    });
    const { later, spend, renewPeriod } = makeLater({ n: () => 2, renewPeriod: conflict });
    render(drawerOf(later, pending));
    await renewWithPlan('55', true);
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(renewPeriod.mock.calls[0]?.[0]).toMatchObject({ plan: planChange, save: true });

    expect(await screen.findByText(MOVE_TEXT)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: CONFIRM_NAME }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number; plan?: unknown };
    expect(second.idempotencyId).toMatch(UUID);
    expect(second.seenN).toBe(2);
    expect(second.plan).toEqual(planChange);

    // The plan change was not applied and the reason is said plainly.
    expect(await screen.findByText(PLAN_NOT_APPLIED_TEXT)).toBeInTheDocument();
    // After the allowance is read again, Renew with changes is open with the values the admin chose.
    const card = await cardOf();
    await waitFor(() => expect(within(card).getByLabelText('Drafts')).toHaveValue('55'));
    expect(within(card).getByLabelText('Days')).toHaveValue('30');
    expect(within(card).getByLabelText('Dollars')).toHaveValue('25.00');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    await waitFor(() => expect(spend.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByRole('button', { name: CONFIRM_NAME })).toBeNull();
    // The form opening sends nothing: only the two presses above were sent.
    expect(renewPeriod).toHaveBeenCalledTimes(2);
  });

  it('the block-keeping message exists in English and Hindi in the catalogue', () => {
    const entry = adminWords['admin.renew.plan_not_applied'];
    expect(entry?.en).toBe(PLAN_NOT_APPLIED_TEXT);
    expect(entry?.hi).toBeTruthy();
    expect(adminWords['admin.renew.moved_hint']?.hi).toBeTruthy();
    expect(adminWords['admin.renew.moved_repeat']?.hi).toBeTruthy();
  });
});

describe('admin-forms-4: while the moved confirm is up the card says why its buttons are off', () => {
  it('Renew, Renew with changes and the changes form are disabled with a reason and the kept plan stays visible', async () => {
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
    expect(screen.getByRole('button', { name: CONFIRM_NAME })).toBeEnabled();

    expect(screen.getByText(MOVED_HINT_TEXT)).toBeInTheDocument();
    const card = await cardOf();
    expect(within(card).getByRole('button', { name: 'Renew' })).toBeDisabled();
    expect(within(card).getByRole('button', { name: 'Renew with changes' })).toBeDisabled();
    expect(within(card).getByRole('button', { name: 'Renew with these values' })).toBeDisabled();
    // The typed plan and the tick are still on screen, never silently dropped.
    expect(within(card).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });
});

describe('admin-forms-4: a repeat in the moved branch does not say both went through and had no answer', () => {
  it('shows went through and that the allowance shown is the new one, and offers the confirm', async () => {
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
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(RENEWAL_WENT_THROUGH_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(MOVE_TEXT)).toBeNull();
    expect(await screen.findByText(REPEAT_MOVE_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: CONFIRM_NAME })).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });
});

describe('admin-forms-4: the list repeat is a notice and never hides a failed re-read', () => {
  const overview = (): AdminOverviewResponse => ({
    refreshedAtMs: NOW,
    meters: {
      drafting: { used: 3_000_000, ceiling: 20_000_000 },
      ik: { used: 1_500_000, ceiling: 20_000_000 },
      dictation: { used: 300, ceiling: 12_000 },
    },
    paused: { drafting: false, ik: false, dictation: false },
    audit: [], advocates: [],
  });

  const clientOf = (): AdminClient => ({
    nonce: vi.fn(), overview: vi.fn(() => ok(overview())), previewBonus: vi.fn(), giveBonus: vi.fn(),
    pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
    signOut: vi.fn(() => Promise.resolve()),
  });

  const listLater = (moreRequests: AdminLaterClient['moreRequests'], renew: () => Promise<AdminCall<unknown>>) => {
    const { later, renewPeriod } = makeLater({ renewPeriod: renew });
    later.moreRequests = moreRequests as never;
    later.errors = vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse));
    return { later, renewPeriod };
  };

  it('a repeat with no rows left shows in a status notice, not in an alert, with no Try again button', async () => {
    let rows = [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more' }];
    const moreRequests = vi.fn(() => {
      const value = { rows };
      rows = [];
      return ok(value);
    });
    const { later, renewPeriod } = listLater(moreRequests, () => ok({
      result: 'repeat', before: periodOf(1), after: periodOf(2),
    }));
    render(<AdminApp client={clientOf()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const notice = await screen.findByText(RENEWAL_WENT_THROUGH_TEXT);
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Requests for more (0)' })).toBeInTheDocument();
  });

  it('a repeat followed by a failed list re-read shows both the notice and the failure with Try again', async () => {
    let first = true;
    const moreRequests = vi.fn(() => {
      if (first) {
        first = false;
        return ok({ rows: [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more' }] });
      }
      return Promise.resolve({ ok: false as const, kind: 'network' as const });
    });
    const { later, renewPeriod } = listLater(moreRequests, () => ok({
      result: 'repeat', before: periodOf(1), after: periodOf(2),
    }));
    render(<AdminApp client={clientOf()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const notice = await screen.findByText(RENEWAL_WENT_THROUGH_TEXT);
    expect(notice.closest('[role="status"]')).not.toBeNull();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the relay. Try again.');
    expect(alert).not.toHaveTextContent(RENEWAL_WENT_THROUGH_TEXT);
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
