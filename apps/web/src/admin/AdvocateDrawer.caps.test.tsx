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

const EMAIL = 'advocate@example.com';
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
  endedMs: null, endedBy: null,
};

const ENTRY: AdvocatePeriod = {
  email: EMAIL, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
  draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
};

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [ENTRY],
};

const HISTORY = { email: EMAIL, periods: [{ ...PERIOD, n: 1, endedMs: Date.UTC(2030, 0, 31), endedBy: 'renewed' as const }] };

const makeLater = () => {
  const renewPeriod = vi.fn((_req: Record<string, unknown>) => ok({ result: 'applied', before: null, after: PERIOD }));
  const setAdvocatePlan = vi.fn((_req: Record<string, unknown>) => ok({ result: 'applied', before: {}, after: { perDayMicroUsd: 6_000_000 } }));
  const periodHistory = vi.fn((_req: Record<string, unknown>) => ok(HISTORY));
  const resetCounter = vi.fn((_req: Record<string, unknown>) => ok({ result: 'applied', before: 3, after: 0 }));
  const later: AdminLaterClient = {
    refusals: vi.fn(() => ok(REFUSALS)),
    errors: vi.fn(),
    setOverride: vi.fn(),
    announce: vi.fn(),
    spend: vi.fn(() => ok(SPEND)),
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: setAdvocatePlan as never,
    periodHistory: periodHistory as never,
    resetCounter: resetCounter as never,
  };
  return { later, renewPeriod, setAdvocatePlan, periodHistory, resetCounter };
};

const renderDrawer = (later: AdminLaterClient) => {
  const client = {} as unknown as AdminClient;
  return render(
    <AdvocateDrawer row={ROW} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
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
      plan: { microUsd: 25_000_000, drafts: 100, days: 30 },
      save: true,
    });
  });

  it('Save sends the changed cap to set-advocate-plan', async () => {
    const { later, setAdvocatePlan } = makeLater();
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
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
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day, used —' }));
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
});
