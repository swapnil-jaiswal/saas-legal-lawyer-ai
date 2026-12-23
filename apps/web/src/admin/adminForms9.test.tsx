// Review rv-af8 fixes (admin-forms-9): a no-answer renewal that carried no plan does not mention the plan change
// (M2); the Requests-for-more list's Renew on an unknown answer (503, the unreadable 200 as 503, network) says
// the renewal may have gone through and retry is safe, never that it did not go through (M1); LimitForm's reset
// confirm returns focus to "Back to the default", its own opener, on Escape and Cancel (L1). Invented data only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMeter, AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { SharedLimitInfo } from '@arzi/core/apiAdminLimits';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { adminWords } from '@arzi/core/i18n-areas/admin';
import { AdvocateDrawer } from './AdvocateDrawer';
import { LimitForm } from './LimitForm';
import { AdminApp } from './AdminApp';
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

const entryOf = (email: string, n: number): AdvocatePeriod => ({
  email, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(A, n)],
});

const v1Client = () => ({
  nonce: vi.fn(), overview: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(), signOut: vi.fn(() => Promise.resolve()),
});

const conflict = (): Promise<AdminCall<unknown>> => Promise.resolve({
  ok: false as const, kind: 'refused' as const, status: 409, code: 'bad_request' as const,
});

const network = (): Promise<AdminCall<unknown>> => Promise.resolve({ ok: false as const, kind: 'network' as const });

const makeLater = (o: { renewPeriod: (req: unknown) => Promise<AdminCall<unknown>> }) => {
  const renewPeriod = vi.fn(o.renewPeriod);
  const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(spendOf(2)));
  const later: AdminLaterClient = {
    refusals: vi.fn(() => ok({
      email: A, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25,
    })) as never,
    errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: spend as never,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: vi.fn(), periodHistory: vi.fn(() => ok({ email: A, periods: [] })) as never,
    resetCounter: vi.fn(),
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
const UNCONFIRMED_NO_PLAN_TEXT = 'No answer came, so the renewal may have gone through. Retry is safe; '
  + 'it is not applied twice. The values you kept are still in Renew with changes.';
const MOVE_TEXT = 'An earlier renewal had no answer, and the allowance shown is now number 2.';
const CONFIRM_NAME = 'Renew the allowance shown (number 2)';

/** Reaches the form reopened with the kept plan+save (25_000_000 / 55 drafts / 30 days, keep true, id 'lost-plan',
 *  seenN 1): kept-id ask 409, confirm 409, the automatic spend re-read fails, Try again succeeds and the form opens
 *  with 55 and keep ticked. Returns the renewPeriod mock and the card. */
const reachReopenedForm = async (renewAfter: (call: number) => Promise<AdminCall<unknown>>) => {
  const pending = createPendingStore();
  const planChange = { microUsd: PLAN.microUsd, drafts: 55, days: 30 };
  let calls = 0;
  const { later, spend, renewPeriod } = makeLater({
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

describe('admin-forms-9 M2: a press with no plan omits the plan-change clause from the no-answer wording', () => {
  it.each([
    ['network', network],
    ['503', () => Promise.resolve({
      ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_error' as const,
    })],
  ])('(a) a plain Renew (%s) says the renewal may have gone through, without the plan change, and keeps 55 + keep', async (_name, answer) => {
    const { renewPeriod, card } = await reachReopenedForm(answer);
    await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(3));
    const sent = renewPeriod.mock.calls[2]?.[0] as { plan?: unknown; save?: boolean };
    expect(sent.plan).toBeUndefined();
    expect(sent.save).toBeUndefined();
    expect(await screen.findByText(UNCONFIRMED_NO_PLAN_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/plan change/)).toBeNull();
    expect(screen.queryByText(/did not go through/)).toBeNull();
    const after = await cardOf();
    await userEvent.click(within(after).getByRole('button', { name: 'Renew with changes' }));
    expect(within(after).getByLabelText('Drafts')).toHaveValue('55');
    expect(within(after).getByRole('checkbox', { name: 'Keep these values for this advocate' })).toBeChecked();
    expect(renewPeriod).toHaveBeenCalledTimes(3);
  });

  it('has the no-plan unconfirmed message in the catalogue in English and Hindi', () => {
    const entry = adminWords['admin.renew.unknown_no_plan'];
    expect(entry?.en).toBe(UNCONFIRMED_NO_PLAN_TEXT);
    // The Hindi waits for a native speaker, as every other key in this area does.
    expect(entry?.hi).toBeTruthy();
  });
});

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
};

const appClient = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

const LIST_UNKNOWN_TEXT = 'The renewal may have gone through. Retry is safe; it is not applied twice.';

const listLater = (renewPeriod: (req: unknown) => Promise<AdminCall<unknown>>) => {
  const renewPeriodMock = vi.fn(renewPeriod);
  const later: AdminLaterClient = {
    refusals: vi.fn(), errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: vi.fn(() => ok(spendOf(1))) as never,
    moreRequests: vi.fn(() => ok({
      rows: [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }],
    })) as never,
    renewPeriod: renewPeriodMock as never,
  };
  return { later, renewPeriod: renewPeriodMock };
};

describe('admin-forms-9 M1: the requests list says a renewal may have gone through on an unknown answer', () => {
  it.each([
    ['503 upstream_unavailable', { ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_unavailable' as const }],
    ['503 upstream_error (an unreadable answer)', { ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_error' as const }],
    ['network', { ok: false as const, kind: 'network' as const }],
  ])('(a) a %s answer says the renewal may have gone through, never did not go through, and the kept id returns repeat', async (_name, answer) => {
    let calls = 0;
    const { later, renewPeriod } = listLater(() => {
      calls += 1;
      return calls === 1 ? Promise.resolve(answer as AdminCall<unknown>)
        : ok({ result: 'repeat', before: null, after: periodOf(1) });
    });
    render(<AdminApp client={appClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByText(LIST_UNKNOWN_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/did not go through/)).toBeNull();
    // The question stays open; the same press again sends the kept id and the relay answers repeat.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const ids = renewPeriod.mock.calls.map((call) => ((call as unknown[])[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[1]).toBe(ids[0]);
    expect(await screen.findByText('The earlier renewal had gone through.')).toBeInTheDocument();
  });

  // Decision (admin-forms-10): a 429 turned this press away, so the list never says it may have gone through.
  it('(b) a 429 answer says there were too many changes, and the kept id is sent again', async () => {
    let calls = 0;
    const { later, renewPeriod } = listLater(() => {
      calls += 1;
      return calls === 1
        ? Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 429, code: 'rate_limited' as const })
        : ok({ result: 'renewed', before: null, after: periodOf(1) });
    });
    render(<AdminApp client={appClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByText('Too many changes in a short time. Try again later.')).toBeInTheDocument();
    expect(screen.queryByText(/may have gone through|did not go through/)).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const ids = renewPeriod.mock.calls.map((call) => ((call as unknown[])[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[1]).toBe(ids[0]);
  });

  it('has the requests-list unknown message in the catalogue in English and Hindi', () => {
    const entry = adminWords['admin.renew.list_unknown'];
    expect(entry?.en).toBe(LIST_UNKNOWN_TEXT);
    // The Hindi waits for a native speaker, as every other key in this area does.
    expect(entry?.hi).toBeTruthy();
  });
});

describe('admin-forms-9 L1: the reset confirm returns focus to Back to the default', () => {
  const info: SharedLimitInfo = {
    default: 5_000_000, stored: 9_000_000, min: 0, max: 100_000_000,
    ownerAmount: null, microUsdPerRupee: null, perAccount: null,
  };
  const meter = (): AdminMeter => ({ used: 0, ceiling: 9_000_000, limit: info });

  const renderForm = () => {
    const onSave = vi.fn(async () => ({ ok: true as const }));
    render(<LimitForm name="drafting" meter={meter()} onSave={onSave} onClose={vi.fn()} />);
    return onSave;
  };

  it('(a) Escape on the reset confirm returns focus to Back to the default, not Change limit or the field', () => {
    const onSave = renderForm();
    fireEvent.change(screen.getByLabelText(/^New limit in/), { target: { value: '1' } });
    const opener = screen.getByRole('button', { name: 'Back to the default' });
    opener.focus();
    fireEvent.click(opener);
    const box = screen.getByRole('dialog', { name: 'Confirm Drafting limit' });
    expect(box).toHaveTextContent('Set the Drafting limit back to the default, $5.00?');
    fireEvent.keyDown(within(box).getByRole('button', { name: 'Change limit' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change limit' })).not.toHaveFocus();
    expect(opener).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('(b) Cancel on the reset confirm returns focus to Back to the default', () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^New limit in/), { target: { value: '1' } });
    const opener = screen.getByRole('button', { name: 'Back to the default' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('(c) the change confirm still returns focus to Change limit when it opened from there', () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^New limit in/), { target: { value: '1' } });
    const opener = screen.getByRole('button', { name: 'Change limit' });
    opener.focus();
    fireEvent.click(opener);
    const box = screen.getByRole('dialog', { name: 'Confirm Drafting limit' });
    fireEvent.keyDown(within(box).getByRole('button', { name: 'Change limit' }), { key: 'Escape' });
    expect(opener).toHaveFocus();
  });
});
