// The page takes the defaults and the advocate's own values from the relay's spend answer (`defaults`, `ownPlan`),
// never guessing them from PERIOD_DEFAULTS or the running allowance's plan. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';

const A = 'advocate@example.com';
const B = ['second', 'advocate'].join('-') + '@' + 'example.com';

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

const REFUSALS = (email: string) => ({
  email, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25,
});

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const periodOf = (plan: PeriodPlan, n = 1): PeriodView => ({
  n, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
});

const entryOf = (email: string, plan: PeriodPlan | null, n = 1, ownPlan: Partial<PeriodPlan> = {}): AdvocatePeriod => ({
  email, period: plan === null ? null : periodOf(plan, n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
  ownPlan,
});

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(A, PLAN), entryOf(B, PLAN)], defaults: PLAN,
};

const HISTORY_OF = (email: string) => ({
  email, periods: [{ ...periodOf(PLAN), endedMs: Date.UTC(2030, 0, 31), endedBy: 'renewed' as const }],
});

interface Overrides {
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  setAdvocatePlan?: (req: unknown) => Promise<AdminCall<unknown>>;
  spend?: () => Promise<AdminCall<AdminSpendResponse>>;
  moreRequests?: () => Promise<AdminCall<{ rows: { email: string; askedMs: number; limit: null; note: string }[] }>>;
}

const makeLater = (o: Overrides = {}) => {
  const spend = vi.fn(o.spend ?? (() => ok(SPEND)));
  const renewPeriod = vi.fn(o.renewPeriod ?? (() => ok({ result: 'applied', before: null, after: periodOf(PLAN) })));
  const setAdvocatePlan = vi.fn(o.setAdvocatePlan ?? (() => ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } })));
  const later: AdminLaterClient = {
    refusals: vi.fn((req: unknown) => ok(REFUSALS((req as { email: string }).email))),
    errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: spend as never,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: setAdvocatePlan as never,
    periodHistory: vi.fn((req: unknown) => ok(HISTORY_OF((req as { email: string }).email))) as never,
    resetCounter: vi.fn(() => ok({ result: 'applied', before: 3, after: 0 })) as never,
    ...(o.moreRequests === undefined ? {} : { moreRequests: o.moreRequests as never }),
  };
  return { later, spend, renewPeriod, setAdvocatePlan };
};

const v1Client = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

describe('own limits: the default is the one the relay uses, not the built-in one', () => {
  it('an advocate on the relay default of $9.00 a day is not shown as having their own $6.00 limit', async () => {
    // LIMITS_JSON draftPeriod.perDayMicroUsd = 9: the spend answer carries the resolved default and an empty ownPlan.
    const plan9: PeriodPlan = { ...PLAN, perDayMicroUsd: 9_000_000 };
    const { later } = makeLater({
      spend: () => ok({ ...SPEND, defaults: plan9, periods: [entryOf(A, plan9, 1, {}), entryOf(B, PLAN)] }),
    });
    render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const field = within(form).getByLabelText('Dollars in one day (India time)').closest('.caps-field') as HTMLElement;
    // 9 is the relay's default here, so the form must say so and must not offer Back to the default.
    expect(within(field).getByText('This is the default.')).toBeInTheDocument();
    expect(within(field).queryByRole('button', { name: 'Back to the default' })).toBeNull();
    expect(within(field).getByLabelText('Dollars in one day (India time)')).toHaveValue('9.00');
  });
});

describe('own limits: a saved limit after the drawer closes and opens again', () => {
  it('keeps showing the saved cap as this advocate\'s own after a close and reopen', async () => {
    let ownPlan: Partial<PeriodPlan> = {};
    const spendAnswer = (): AdminSpendResponse => ({
      ...SPEND, periods: [entryOf(A, PLAN, 1, ownPlan), entryOf(B, PLAN)],
    });
    const { later, spend, setAdvocatePlan } = makeLater({
      spend: () => ok(spendAnswer()),
      setAdvocatePlan: () => {
        ownPlan = { draftsPerDay: 7 };
        return ok({ result: 'applied', before: {}, after: ownPlan });
      },
    });
    const view = render(
      <AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
    );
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

    // The admin closes the drawer (row null, the page keeps the component mounted as main.tsx does) and opens it again.
    view.rerender(
      <AdvocateDrawer row={null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
    );
    view.rerender(
      <AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
    );
    const form2 = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(3));
    const field2 = within(form2).getByLabelText('Drafts in one day (India time)').closest('.caps-field') as HTMLElement;
    expect(within(field2).getByText('Set for this advocate. The default is 10.')).toBeInTheDocument();
  });
});
