// Faults an independent review found on the allowance page, each kept as a test. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { AdminApp } from './AdminApp';
import { PENDING_CHANGE_TEXT, RENEWAL_CHECK_TEXT } from './adminPending';

const A = 'advocate@example.com';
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

const entryOf = (email: string, plan: PeriodPlan | null, n = 1): AdvocatePeriod => ({
  email, period: plan === null ? null : periodOf(plan, n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n: number): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(A, PLAN, n)],
});

const HISTORY_OF = (email: string) => ({
  email, periods: [{ ...periodOf(PLAN), endedMs: Date.UTC(2030, 0, 31), endedBy: 'renewed' as const }],
});

interface Overrides {
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  spend?: () => Promise<AdminCall<AdminSpendResponse>>;
  resetCounter?: (req: unknown) => Promise<AdminCall<unknown>>;
}

const makeLater = (o: Overrides = {}) => {
  const spend = vi.fn(o.spend ?? (() => ok(spendOf(1))));
  const renewPeriod = vi.fn(o.renewPeriod ?? (() => ok({ result: 'applied', before: null, after: periodOf(PLAN) })));
  const resetCounter = vi.fn(o.resetCounter ?? (() => ok({ result: 'applied', before: 3, after: 0 })));
  const later: AdminLaterClient = {
    refusals: vi.fn((req: unknown) => ok(REFUSALS((req as { email: string }).email))),
    errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: spend as never,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } })) as never,
    periodHistory: vi.fn((req: unknown) => ok(HISTORY_OF((req as { email: string }).email))) as never,
    resetCounter: resetCounter as never,
  };
  return { later, spend, renewPeriod, resetCounter };
};

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [], advocates: [rowOf(A)],
};

const v1Client = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

const cardOf = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;

type Arg = { idempotencyId: string; seenN?: number };

describe('review-3b: a renewal can still be applied twice after the advised Refresh', () => {
  it('H1: a lost Renew with changes in the drawer, then Renew in the list sends nothing until the figures were read again', async () => {
    let renews = 0;
    const { later, renewPeriod } = makeLater({
      moreRequests: undefined as never,
      spend: () => ok(spendOf(renews === 0 ? 1 : 2)),
      renewPeriod: () => {
        renews += 1;
        return renews === 1
          ? Promise.resolve({ ok: false as const, kind: 'network' as const })
          : ok({ result: 'applied', before: null, after: periodOf(PLAN, 3) });
      },
    } as never);
    (later as unknown as { moreRequests: unknown }).moreRequests =
      () => ok({ rows: [{ email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }] });
    render(
      <AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
        renderAdvocates={({ rows }) => (
          <AdvocateDrawer row={rows[0] ?? null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
            laterClient={later} />
        )}
      />,
    );
    // 1. The drawer renews with changes; the relay applies it but the answer is lost.
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    expect(await within(card).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    const first = renewPeriod.mock.calls[0]?.[0] as Arg;

    // 2. A press in the list sends nothing on top of it: the figures are read again and the check text is shown.
    await userEvent.click(await screen.findByRole('button', { name: `Renew for ${A}` }));
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${A}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);

    // 3. Only a press made after that is a new wish: a new id, with the number of the allowance now shown.
    if (screen.queryByRole('dialog', { name: `Confirm renew for ${A}` }) === null) {
      await userEvent.click(screen.getByRole('button', { name: `Renew for ${A}` }));
    }
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${A}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as Arg;
    expect(first.seenN).toBe(1);
    expect(second.seenN).toBe(2);
    expect(second.idempotencyId).not.toBe(first.idempotencyId);
  });

  it('H1b: a lost Renew with changes, then the page Refresh, then Renew in the list still sends nothing at first', async () => {
    let renews = 0;
    const { later, renewPeriod } = makeLater({
      spend: () => ok(spendOf(renews === 0 ? 1 : 2)),
      renewPeriod: () => { renews += 1; return Promise.resolve({ ok: false as const, kind: 'network' as const }); },
    });
    (later as unknown as { moreRequests: unknown }).moreRequests =
      () => ok({ rows: [{ email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }] });
    render(
      <AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
        renderAdvocates={({ rows }) => (
          <AdvocateDrawer row={rows[0] ?? null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
            laterClient={later} />
        )}
      />,
    );
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    expect(await within(card).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled());
    await userEvent.click(await screen.findByRole('button', { name: `Renew for ${A}` }));
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${A}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });
});

describe('review-3b: a control locked for ever by the same failure text', () => {
  it('M1: Reset counter is dead after the same pending message is answered twice', async () => {
    const { later } = makeLater({
      resetCounter: () => Promise.resolve({ ok: false as const, kind: 'network' as const }),
    });
    render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />);
    const form = (await screen.findByRole('heading', { name: 'Reset a counter' })).closest('.reset-counter') as HTMLElement;
    await userEvent.click(within(form).getByRole('radio', { name: 'Drafts in one day' }));
    const resetOnce = async () => {
      await userEvent.click(within(form).getByRole('button', { name: 'Reset counter' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm reset counter' }))
        .getByRole('button', { name: 'Yes, reset' }));
    };
    await resetOnce();
    expect(await within(form).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    await resetOnce();
    expect(await within(form).findByText(PENDING_CHANGE_TEXT)).toBeInTheDocument();
    await resetOnce();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull());
    // The button is enabled on screen, so it must open its question again (it does not).

    await userEvent.click(within(form).getByRole('button', { name: 'Reset counter' }));
    expect(screen.getByRole('dialog', { name: 'Confirm reset counter' })).toBeInTheDocument();
  });

  it('M2: the allowance card is locked for ever when the browser cannot make an id twice', async () => {
    const { later } = makeLater();
    render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} newId={() => { throw new Error('no crypto'); }} />);
    const card = await cardOf();
    const renew = async () => {
      await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
        .getByRole('button', { name: 'Renew' }));
    };
    await renew();
    expect(await within(card).findByText(/cannot generate a safe request id/)).toBeInTheDocument();
    await renew();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm renewal' })).toBeNull());
    expect(within(card).getByRole('button', { name: 'Renew' })).toBeEnabled();
  });
});

describe('review-3b: keyboard', () => {
  it('M3: Escape with a confirm question open closes that question, not the whole drawer', async () => {
    const { later } = makeLater();
    const onClose = vi.fn();
    render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={onClose} onChanged={vi.fn()} laterClient={later} />);
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    expect(screen.getByRole('dialog', { name: 'Confirm renewal' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Confirm renewal' })).toBeNull();
  });
});
