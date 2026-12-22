// One renewal is sent once: the requests list and the drawer share one record of a renewal whose answer is not known.
// Invented names and numbers only.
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
import { createPendingStore, RENEWAL_CHECK_TEXT } from './adminPending';

const A = 'advocate@example.com';
const B = ['second', 'advocate'].join('-') + '@' + 'example.com';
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

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(A, PLAN), entryOf(B, PLAN)],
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

describe('one renewal, asked for in two places', () => {
  it('a renewal started in the requests list and then in the drawer uses one id, not two', async () => {
    let calls = 0;
    const { later, renewPeriod } = makeLater({
      moreRequests: () => ok({ rows: [{ email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }] }),
      renewPeriod: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve({ ok: false as const, kind: 'network' as const })
          : ok({ result: 'applied', before: null, after: periodOf(PLAN, 2) });
      },
    });
    render(
      <AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
        renderAdvocates={({ rows }) => (
          <AdvocateDrawer row={rows[0] ?? null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
            laterClient={later} />
        )}
      />,
    );
    // The request list: the admin answers the request; the answer is lost.
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${A}` }));
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${A}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    const listId = (renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    // Now the same renewal from the drawer's card. Its answer is still unknown, so it must be the same change.
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const drawerId = (renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(drawerId).toBe(listId);
  });

  const lostThenOk = () => {
    let calls = 0;
    return () => {
      calls += 1;
      return calls === 1 ? Promise.resolve({ ok: false as const, kind: 'network' as const })
        : ok({ result: 'applied', before: null, after: periodOf(PLAN, 2) });
    };
  };
  const renewPlain = async (card: HTMLElement) => {
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
  };
  const idOf = (call: readonly unknown[] | undefined): string => (call?.[0] as { idempotencyId: string }).idempotencyId;

  it('Renew with changes after a lost Renew sends nothing until the period was read again and shown', async () => {
    const pending = createPendingStore();
    const { later, renewPeriod, spend } = makeLater({ renewPeriod: lostThenOk() });
    render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} pending={pending} />);
    const card = await cardOf();
    await renewPlain(card);
    expect(await within(card).findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    // The lost renewal did go through: the next read of the period shows the new one.
    spend.mockImplementation(() => ok({ ...SPEND, periods: [entryOf(A, { ...PLAN, drafts: 55 }, 2)] }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(screen.getByText(/2 of 55 drafts/)).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    // With that in view, asking once more is a renewal of its own.
    await userEvent.click(within(await cardOf()).getByRole('button', { name: 'Renew with these values' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    expect(idOf(renewPeriod.mock.calls[1])).not.toBe(idOf(renewPeriod.mock.calls[0]));
  });

  it('a period that cannot be read again keeps the lost renewal, and the plain Renew still sends the same id', async () => {
    const pending = createPendingStore();
    const { later, renewPeriod, spend } = makeLater({ renewPeriod: lostThenOk() });
    const view = render(<AdvocateDrawer row={rowOf(A)} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} pending={pending} />);
    const card = await cardOf();
    await renewPlain(card);
    await within(card).findByText('Could not reach the relay. Try again.');
    spend.mockImplementationOnce(() => Promise.resolve({ ok: false as const, kind: 'network' as const }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    // Decision (item 55): a failed re-read keeps the card and shows the error beside the old figures.
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    const drawer = (email: string) => <AdvocateDrawer row={rowOf(email)} client={v1Client()} onClose={vi.fn()}
      onChanged={vi.fn()} laterClient={later} pending={pending} />;
    view.rerender(drawer(B));
    view.rerender(drawer(A));
    await renewPlain(await cardOf());
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    expect(idOf(renewPeriod.mock.calls[1])).toBe(idOf(renewPeriod.mock.calls[0]));
  });

  it('a lost Renew with changes in the drawer makes the requests list say to check the period, and the next press renews', async () => {
    const { later, renewPeriod } = makeLater({
      moreRequests: () => ok({ rows: [{ email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }] }),
      renewPeriod: lostThenOk(),
    });
    render(<AdminApp client={v1Client()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later}
      renderAdvocates={({ rows }) => (
        <AdvocateDrawer row={rows[0] ?? null} client={v1Client()} onClose={vi.fn()} onChanged={vi.fn()}
          laterClient={later} />
      )} />);
    const card = await cardOf();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Renew with these values' }));
    // Decision (item 55): the failed re-read keeps the card and shows the error while the lost renewal stands.
    expect(await screen.findByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect((await screen.findAllByText('Could not reach the relay. Try again.')).length).toBeGreaterThan(0);
    // The list's Renew finds the open renewal under another key: nothing is sent; the list and the figures are
    // read again and the page says to check the period.
    await userEvent.click(await screen.findByRole('button', { name: `Renew for ${A}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${A}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByText(RENEWAL_CHECK_TEXT)).toBeInTheDocument();
    expect(renewPeriod).toHaveBeenCalledTimes(1);
    // With that in view, the next press is a renewal of its own under a new id.
    await userEvent.click(within(screen.getByRole('dialog', { name: `Confirm renew for ${A}` }))
      .getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    expect(idOf(renewPeriod.mock.calls[1])).not.toBe(idOf(renewPeriod.mock.calls[0]));
  });
});
