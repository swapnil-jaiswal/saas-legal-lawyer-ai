// PLAN3 3a: the advocate drawer's allowance parts: the period card (renew, with save only when kept), the safety
// limits form (a change; back to the default sends null), the past allowances and the counter reset. The fakes are
// the later client alone; the drawer's own words and controls are real.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore } from './adminPending';

const EMAIL = 'advocate@example.com';
const LARGEST_UNKNOWN_EN = "Largest call unknown, so the low-limit warning can't be checked.";
const WARN_BELOW_LARGEST_CALL = 'At this limit even one long call can be refused. You can still save.';
const OTHER = ['second', 'advocate'].join('-') + '@' + 'example.com';
const UUID = /^[0-9a-f-]{36}$/;

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const ROW: AdvocateRow = {
  email: EMAIL, bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const REFUSALS: AdminRefusalsResponse = {
  email: EMAIL, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25,
};

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 9_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null, own: ['perDayMicroUsd'],
};

// What the relay's `defaults` says without any own value: settings over built-in (here perDay is the built-in $6.00).
const DEFAULTS: PeriodPlan = { ...PLAN, perDayMicroUsd: 6_000_000 };

const ENTRY: AdvocatePeriod = {
  email: EMAIL, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
  draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ownPlan: { perDayMicroUsd: 9_000_000 },
};

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [ENTRY], defaults: DEFAULTS,
};

const HISTORY = { email: EMAIL, periods: [{ ...PERIOD, n: 1, endedMs: Date.UTC(2030, 0, 31), endedBy: 'renewed' as const }] };

const periodOf = (plan: PeriodPlan, n = 1): PeriodView => ({ ...PERIOD, n, plan });

const entryOf = (email: string, plan: PeriodPlan | null, n = 1): AdvocatePeriod => ({
  ...ENTRY, email, period: plan === null ? null : periodOf(plan, n),
});

interface LaterOptions {
  spend?: () => Promise<AdminCall<AdminSpendResponse>>;
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  setAdvocatePlan?: (req: unknown) => Promise<AdminCall<unknown>>;
}

const makeLater = (o: LaterOptions = {}) => {
  const renewPeriod = vi.fn(o.renewPeriod ?? ((_req: Record<string, unknown>) => ok({ result: 'applied', before: null, after: PERIOD })));
  const setAdvocatePlan = vi.fn(o.setAdvocatePlan ?? ((_req: Record<string, unknown>) => ok({ result: 'applied', before: {}, after: { perDayMicroUsd: 6_000_000 } })));
  const periodHistory = vi.fn((_req: Record<string, unknown>) => ok(HISTORY));
  const resetCounter = vi.fn((_req: Record<string, unknown>) => ok({ result: 'applied', before: 3, after: 0 }));
  const spend = vi.fn(o.spend ?? (() => ok(SPEND)));
  const later: AdminLaterClient = {
    refusals: vi.fn(() => ok(REFUSALS)),
    errors: vi.fn(),
    setOverride: vi.fn(),
    announce: vi.fn(),
    spend,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: setAdvocatePlan as never,
    periodHistory: periodHistory as never,
    resetCounter: resetCounter as never,
  };
  return { later, spend, renewPeriod, setAdvocatePlan, periodHistory, resetCounter };
};

const renderDrawer = (later: AdminLaterClient, row: AdvocateRow = ROW, extra: Record<string, unknown> = {}) => {
  const client = {} as unknown as AdminClient;
  return render(
    <AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} {...extra} />,
  );
};

describe('AdvocateDrawer: allowance wiring', () => {
  it('shows the period card and the past allowances from the spend and history answers', async () => {
    const { later } = makeLater();
    renderDrawer(later);
    expect(await screen.findByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Past allowances' })).toBeInTheDocument();
    await waitFor(() => expect(later.periodHistory).toHaveBeenCalledWith({ email: EMAIL }));
  });

  it('heads the monthly-extra part "Extra for this month", never "Limits", apart from "Safety limits"', async () => {
    const { later } = makeLater();
    renderDrawer(later);
    expect(await screen.findByRole('heading', { name: 'Safety limits' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Extra for this month' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Limits' })).toBeNull();
  });

  it('renew sends no explicit plan and no save when the values are not kept', async () => {
    const { later, renewPeriod } = makeLater();
    renderDrawer(later);
    const heading = await screen.findByRole('heading', { name: 'Drafting allowance' });
    const card = heading.closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm renewal' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Renew' }));

    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const body = renewPeriod.mock.calls[0]?.[0] as Record<string, unknown>;
    // Plain Renew omits plan so the relay keeps the advocate's own saved caps over the defaults.
    expect(body).toEqual({
      email: EMAIL,
      idempotencyId: expect.stringMatching(UUID),
      seenN: 1,
    });
    expect(body).not.toHaveProperty('save');
  });

  it('renew with changes sends save true only when kept', async () => {
    const { later, renewPeriod } = makeLater();
    renderDrawer(later);
    const heading = await screen.findByRole('heading', { name: 'Drafting allowance' });
    const card = heading.closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));

    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const body = renewPeriod.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toEqual({
      email: EMAIL,
      idempotencyId: expect.stringMatching(UUID),
      seenN: 1,
      plan: { microUsd: 25_000_000, drafts: 100, days: 30 },
      save: true,
    });
  });

  it('sends the n the drawer showed as seenN, and says the allowance changed on a 409', async () => {
    const spend = () => ok({ ...SPEND, periods: [entryOf(EMAIL, PLAN, 4)] });
    const { later, renewPeriod } = makeLater({
      spend,
      renewPeriod: () => Promise.resolve({ ok: false, kind: 'refused', status: 409, code: 'bonus_cap_reached' }),
    });
    renderDrawer(later);
    const heading = await screen.findByRole('heading', { name: 'Drafting allowance' });
    const card = heading.closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm renewal' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect((renewPeriod.mock.calls[0]?.[0] as { seenN: number }).seenN).toBe(4);
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('This allowance has changed since the page was read. Refresh and look again.');
  });

  it('Save sends the changed cap to set-advocate-plan', async () => {
    const { later, setAdvocatePlan } = makeLater();
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await waitFor(() => expect(input).toHaveValue(''));
    await userEvent.type(input, '7');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm safety limits' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, save these changes' }));

    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(1));
    expect(setAdvocatePlan.mock.calls[0]?.[0]).toEqual({
      email: EMAIL, change: { draftsPerDay: 7 }, idempotencyId: expect.stringMatching(UUID),
    });
  });

  it('Back to the default sends null for that cap', async () => {
    const { later, setAdvocatePlan } = makeLater();
    renderDrawer(later);
    const back = await screen.findByRole('button', { name: 'Back to the default' });
    await userEvent.click(back);

    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(1));
    expect(setAdvocatePlan.mock.calls[0]?.[0]).toEqual({
      email: EMAIL, change: { perDayMicroUsd: null }, idempotencyId: expect.stringMatching(UUID),
    });
  });

  it('Reset a counter sends the chosen counter and shows the success line', async () => {
    const { later, resetCounter } = makeLater();
    renderDrawer(later);
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm reset counter' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, reset' }));

    await waitFor(() => expect(resetCounter).toHaveBeenCalledTimes(1));
    expect(resetCounter.mock.calls[0]?.[0]).toEqual({
      email: EMAIL, counter: 'day_drafts', idempotencyId: expect.stringMatching(UUID),
    });
    expect(await screen.findByText('Drafts in one day is back to zero.')).toBeInTheDocument();
  });

  it('a 404 on the period history hides that part and closes nothing', async () => {
    const { later } = makeLater();
    later.periodHistory = vi.fn(async (): Promise<AdminCall<never>> => ({ ok: false, kind: 'gone' }));
    renderDrawer(later);
    expect(await screen.findByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    await waitFor(() => expect(later.periodHistory).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Past allowances' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
  });

  it('a renewal answered after the drawer moved to another advocate keeps the second card and its figures', async () => {
    let finishRenew: (v: AdminCall<unknown>) => void = () => undefined;
    const pendingRenew = new Promise<AdminCall<unknown>>((res) => { finishRenew = res; });
    const both: AdminSpendResponse = { ...SPEND, periods: [entryOf(EMAIL, PLAN), entryOf(OTHER, { ...PLAN, drafts: 40 })] };
    const { later, spend } = makeLater({ spend: () => ok(both), renewPeriod: () => pendingRenew });
    const onChanged = vi.fn();
    const view = renderDrawer(later, ROW, { onChanged });
    const cardA = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(cardA).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(later.renewPeriod).toHaveBeenCalledTimes(1));

    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={{} as unknown as AdminClient} onClose={vi.fn()}
        onChanged={onChanged} laterClient={later} />,
    );
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();

    finishRenew({ ok: true, value: { result: 'applied', before: null, after: PERIOD } });
    // The first advocate's answer refreshes the list and changes nothing in the second one's drawer.
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(spend).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect(screen.getByText(/2 of 40 drafts/)).toBeInTheDocument();
  });

  it('after a Refresh drops the kept id, Renew retries the same renewal under the same id', async () => {
    const pendingStore = createPendingStore();
    let calls = 0;
    const { later, spend, renewPeriod } = makeLater({
      renewPeriod: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' })
          : ok({ result: 'applied', before: null, after: periodOf(PLAN, 2) });
      },
    });
    renderDrawer(later, ROW, { pending: pendingStore });
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    expect(await within(card).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    const firstId = (renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(firstId).toMatch(UUID);

    pendingStore.settleAll();
    const spendsBefore = spend.mock.calls.length;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    expect((renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId).toBe(firstId);
    // The period shown afterwards is read again from the relay.
    await waitFor(() => expect(spend.mock.calls.length).toBeGreaterThan(spendsBefore));
  });

  it('a lost renewal keeps its id after a look at another advocate and a Refresh', async () => {
    const pendingStore = createPendingStore();
    let calls = 0;
    const { later, renewPeriod } = makeLater({
      spend: () => ok({ ...SPEND, periods: [ENTRY, entryOf(OTHER, PLAN)] }),
      renewPeriod: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' })
          : ok({ result: 'applied', before: null, after: periodOf(PLAN, 2) });
      },
    });
    const drawer = (row: AdvocateRow) => (
      <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
        laterClient={later} pending={pendingStore} />
    );
    const renewNow = async () => {
      const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
      await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
        .getByRole('button', { name: 'Renew' }));
    };
    const view = render(drawer(ROW));
    await renewNow();
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    view.rerender(drawer({ ...ROW, email: OTHER }));
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    pendingStore.settleAll();
    view.rerender(drawer(ROW));
    await renewNow();
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const ids = renewPeriod.mock.calls.map((call) => call[0] as { email: string; idempotencyId: string });
    expect(ids[1]).toEqual(ids[0]);
  });

  it('a saved plan never changes the figures of the period in force', async () => {
    const { later, setAdvocatePlan } = makeLater({
      setAdvocatePlan: () => ok({ result: 'applied', before: {}, after: { drafts: 5, draftsPerDay: 7 } }),
    });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await userEvent.type(input, '7');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm safety limits' }))
      .getByRole('button', { name: 'Yes, save these changes' }));
    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(1));
    expect(await within(form).findByText('Set for this advocate. The default is 10.')).toBeInTheDocument();
    expect(screen.getByText(/2 of 100 drafts/)).toBeInTheDocument();
    expect(screen.queryByText(/of 5 drafts/)).toBeNull();
  });

  it('the cap just saved shows as this advocate\'s own, not "This is the default."', async () => {
    const { later, spend, setAdvocatePlan } = makeLater({
      setAdvocatePlan: () => ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } }),
    });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await waitFor(() => expect(input).toHaveValue(''));
    await userEvent.type(input, '7');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm safety limits' }))
      .getByRole('button', { name: 'Yes, save these changes' }));
    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    const field = within(form).getByLabelText('Drafts in one day (India time)').closest('.caps-field') as HTMLElement;
    expect(within(field).getByText('Set for this advocate. The default is 10.')).toBeInTheDocument();
  });

  it('a cap stored as 0 (no limit) does not show a bad-amount error and does not lock Save', async () => {
    const plan0: PeriodPlan = { ...PLAN, perDocumentMicroUsd: 0 };
    const spend0: AdminSpendResponse = { ...SPEND, periods: [entryOf(EMAIL, plan0), entryOf(OTHER, PLAN)] };
    const { later } = makeLater({ spend: () => ok(spend0) });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    expect(within(form).queryByText('Enter dollars with at most two decimals, for example 12.50.')).toBeNull();
    const drafts = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(drafts);
    await waitFor(() => expect(drafts).toHaveValue(''));
    await userEvent.type(drafts, '7');
    expect(within(form).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('the reset-counter question closes when the drawer moves to another advocate', async () => {
    const { later, resetCounter } = makeLater();
    const view = renderDrawer(later);
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    expect(screen.getByRole('dialog', { name: 'Confirm reset counter' })).toBeInTheDocument();

    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={{} as unknown as AdminClient} onClose={vi.fn()}
        onChanged={vi.fn()} laterClient={later} />,
    );
    expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull();
    expect(resetCounter).not.toHaveBeenCalled();
  });

  it('marks only the fields of the spend answer ownPlan as the advocate own', async () => {
    const plan: PeriodPlan = { ...PLAN, perDayMicroUsd: 9_000_000, draftsPerDay: 7 };
    const period: PeriodView = { ...PERIOD, plan, own: ['draftsPerDay'] };
    const spend: AdminSpendResponse = {
      ...SPEND, periods: [{ ...ENTRY, period, ownPlan: { draftsPerDay: 7 } }],
    };
    const { later } = makeLater({ spend: () => ok(spend) });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const draftsField = within(form).getByLabelText('Drafts in one day (India time)').closest('.caps-field') as HTMLElement;
    const dayField = within(form).getByLabelText('Dollars in one day (India time)').closest('.caps-field') as HTMLElement;
    expect(within(draftsField).getByText('Set for this advocate. The default is 10.')).toBeInTheDocument();
    expect(within(dayField).getByText('This is the default.')).toBeInTheDocument();
    expect(within(form).getAllByRole('button', { name: 'Back to the default' })).toHaveLength(1);
  });

  it('without defaults or ownPlan in the answer claims nothing about defaults', async () => {
    const { defaults: _defaults, ...noDefaults } = SPEND;
    const { ownPlan: _ownPlan, ...plainEntry } = ENTRY;
    const spend: AdminSpendResponse = { ...noDefaults, periods: [plainEntry] };
    const { later } = makeLater({ spend: () => ok(spend) });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    expect(within(form).queryByText(/Set for this advocate\./)).toBeNull();
    expect(within(form).queryByText('This is the default.')).toBeNull();
    expect(within(form).queryByText(/The default is/)).toBeNull();
    expect(within(form).queryByRole('button', { name: 'Back to the default' })).toBeNull();
    expect(within(form).getByLabelText('Drafts in one day (India time)')).toHaveValue('10');
  });

  it('uses the PLAN3 limit name "Dollars on one document"', async () => {
    const { later } = makeLater();
    renderDrawer(later);
    expect(await screen.findByText('Dollars on one document')).toBeInTheDocument();
  });

  it('while Spending is still loading it shows no largest-call note', async () => {
    let finish: (v: AdminCall<AdminSpendResponse>) => void = () => undefined;
    const pending = new Promise<AdminCall<AdminSpendResponse>>((resolve) => { finish = resolve; });
    const { later } = makeLater({ spend: () => pending });
    renderDrawer(later);
    const spendSection = (await screen.findByRole('heading', { name: 'Spending' })).closest('section') as HTMLElement;
    expect(within(spendSection).getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
    finish({ ok: true, value: SPEND });
    expect(await screen.findByRole('heading', { name: 'Safety limits' })).toBeInTheDocument();
  });

  it('after the Spending read failed it shows no largest-call note, only the Spending load error', async () => {
    const { later } = makeLater({
      spend: () => Promise.resolve({ ok: false, kind: 'network' } as AdminCall<AdminSpendResponse>),
    });
    renderDrawer(later);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Safety limits' })).toBeNull();
  });

  it('passes largestCallMicroUsd down to the safety limits form and warns below it, with no unknown note', async () => {
    // The hour limit ($2.00) is below the relay's largest call ($2.50); the document ($3.00) and day ($9.00) are not.
    const spend: AdminSpendResponse = { ...SPEND, largestCallMicroUsd: 2_500_000 };
    const { later } = makeLater({ spend: () => ok(spend) });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const hourField = within(form).getByLabelText('Dollars in one hour').closest('.caps-field') as HTMLElement;
    expect(within(hourField).getByText(WARN_BELOW_LARGEST_CALL)).toBeInTheDocument();
    expect(within(form).getAllByText(WARN_BELOW_LARGEST_CALL)).toHaveLength(1);
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
  });

  it('a loaded Spending answer without largestCallMicroUsd shows the unknown note and no warning', async () => {
    const { largestCallMicroUsd: _largest, ...withoutFigure } = SPEND;
    const { later } = makeLater({ spend: () => ok(withoutFigure) });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    expect(within(form).getByText(LARGEST_UNKNOWN_EN)).toBeInTheDocument();
    expect(within(form).queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
  });
});

describe('AdvocateDrawer: the card says when the allowance is used up', () => {
  // Decision (admin-allowance-2, M2): the used-up line follows the draft check a claim runs, so the rule must be on
  // (`ruleOn: true`) and the period enforced. The old fixture was an unenforced counting period.
  const RULE_ON = { ruleOn: true } as const;
  const ENFORCED: PeriodView = { ...PERIOD, enforced: true };

  it('shows the used-up line when the period has spent its dollar cap', async () => {
    const spent = { ...ENFORCED, spentMicroUsd: PLAN.microUsd };
    const spend = () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: spent }] });
    const { later } = makeLater({ spend });
    renderDrawer(later);
    expect(await screen.findByText('This allowance is used up.')).toBeInTheDocument();
  });

  it('shows no used-up line one micro-dollar before the cap', async () => {
    const spent = { ...ENFORCED, spentMicroUsd: PLAN.microUsd - 1 };
    const spend = () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: spent }] });
    const { later } = makeLater({ spend });
    renderDrawer(later);
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    expect(screen.queryByText('This allowance is used up.')).toBeNull();
  });

  it('the dollar part is used up only when spent + the smallest draft reserve is above the cap, on both sides', async () => {
    // Decision (admin-allowance-3, M2): the same rule as a draft claim, spent + smallestDraftCallMicroUsd > cap.
    const RESERVE = 40_000;
    const cases = [
      // One micro less than the smallest reserve left: spent + reserve is above the cap, used up.
      ['less than a reserve left', PLAN.microUsd - RESERVE + 1, true],
      ['exactly one reserve below', PLAN.microUsd - RESERVE, false],
      ['above one reserve left', PLAN.microUsd - RESERVE - 1, false],
      ['at the cap', PLAN.microUsd, true],
    ] as const;
    for (const [name, spentMicroUsd, usedUp] of cases) {
      const spent = { ...ENFORCED, spentMicroUsd };
      // A larger largest call is present too: only the smallest draft reserve decides the used-up line.
      const spend = () => ok({
        ...SPEND, ...RULE_ON, largestCallMicroUsd: 5_000_000, smallestDraftCallMicroUsd: RESERVE,
        periods: [{ ...ENTRY, period: spent }],
      });
      const { later } = makeLater({ spend });
      const { unmount } = renderDrawer(later);
      await screen.findByRole('heading', { name: 'Drafting allowance' });
      if (usedUp) expect(screen.getByText('This allowance is used up.'), name).toBeInTheDocument();
      else expect(screen.queryByText('This allowance is used up.'), name).toBeNull();
      unmount();
    }
  });

  it('shows the used-up line when the period has used its draft cap', async () => {
    const spent = { ...ENFORCED, drafts: PLAN.drafts };
    const spend = () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: spent }] });
    const { later } = makeLater({ spend });
    renderDrawer(later);
    expect(await screen.findByText('This allowance is used up.')).toBeInTheDocument();
  });

  it('(a) shows no used-up line when the rule is off or the period is not enforced', async () => {
    const atCap = { ...ENFORCED, spentMicroUsd: PLAN.microUsd };
    for (const answer of [
      { ...SPEND, periods: [{ ...ENTRY, period: atCap }] },
      { ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: { ...atCap, enforced: false } }] },
    ]) {
      const { later } = makeLater({ spend: () => ok(answer) });
      const { unmount } = renderDrawer(later);
      await screen.findByRole('heading', { name: 'Drafting allowance' });
      expect(screen.queryByText('This allowance is used up.')).toBeNull();
      unmount();
    }
  });

  it('(b) shows no used-up line when autoRenew would renew the period', async () => {
    const spent = { ...ENFORCED, plan: { ...PLAN, autoRenew: true }, drafts: PLAN.drafts };
    const spend = () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: spent }] });
    const { later } = makeLater({ spend });
    renderDrawer(later);
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    expect(screen.queryByText('This allowance is used up.')).toBeNull();
  });

  it('(c) counts days from the exact start: not used up until start + days x 24 h', async () => {
    const oneDay = { ...ENFORCED, plan: { ...PLAN, days: 1 } };
    const early = { ...oneDay, startMs: Date.now() - 23 * 3_600_000 };
    const exact = { ...oneDay, startMs: Date.now() - 24 * 3_600_000 - 1000 };
    const { later: earlyLater } = makeLater({
      spend: () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, daysSince: 1, period: early }] }),
    });
    const earlyRender = renderDrawer(earlyLater);
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    expect(screen.queryByText('This allowance is used up.')).toBeNull();
    earlyRender.unmount();
    const { later: exactLater } = makeLater({
      spend: () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, daysSince: 1, period: exact }] }),
    });
    renderDrawer(exactLater);
    expect(await screen.findByText('This allowance is used up.')).toBeInTheDocument();
  });

  it('(d) counts open places with the drafts: 9 drafts and 1 open place of 10 is used up', async () => {
    const ten = { ...PLAN, drafts: 10 };
    const open = { ...ENFORCED, plan: ten, drafts: 9, openDrafts: 1 };
    const { later } = makeLater({ spend: () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: open }] }) });
    const first = renderDrawer(later);
    expect(await screen.findByText('This allowance is used up.')).toBeInTheDocument();
    first.unmount();
    const none = { ...ENFORCED, plan: ten, drafts: 9, openDrafts: 0 };
    const { later: laterNone } = makeLater({
      spend: () => ok({ ...SPEND, ...RULE_ON, periods: [{ ...ENTRY, period: none }] }),
    });
    renderDrawer(laterNone);
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    expect(screen.queryByText('This allowance is used up.')).toBeNull();
  });
});
