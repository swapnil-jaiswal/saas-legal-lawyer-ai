// PLAN3 piece A9: the advocate drawer's own Spending block (period days, the counting window, money outside a
// period). spendText is built by piece A8; these tests use a stand-in with the agreed signatures.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';

vi.mock('./spendText', () => ({
  periodDaysText: (since: number, used: number) => `DAYS ${since} ${used}`,
  monthDaysText: (since: number, used: number) => `MONTH ${since} ${used}`,
  windowText: (startMs: number, endsMs: number, microUsd: number, drafts: number) =>
    `WINDOW ${startMs} ${endsMs} ${microUsd} ${drafts}`,
  outsideText: (microUsd: number) => `OUTSIDE ${microUsd}`,
  projectionText: () => 'PROJECTION',
  splitNoteText: () => 'SPLIT',
  overByText: () => 'OVER',
}));

const EMAIL = 'advocate@example.com';

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const ROW: AdvocateRow = {
  email: EMAIL,
  bound: true,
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
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const entry = (over: Partial<AdvocatePeriod> = {}): AdvocatePeriod => ({
  email: EMAIL, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
  draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ...over,
});

const answerOf = (period: AdvocatePeriod | null): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [],
  periods: period === null ? [] : [period],
});

type SpendFn = () => Promise<AdminCall<AdminSpendResponse>>;

const makeLater = (spend?: SpendFn): AdminLaterClient & { spend?: SpendFn } => ({
  refusals: vi.fn(() => ok(REFUSALS)),
  errors: vi.fn(),
  setOverride: vi.fn(),
  announce: vi.fn(),
  ...(spend === undefined ? {} : { spend }),
});

const renderDrawer = (later: AdminLaterClient, row: AdvocateRow | null = ROW) => {
  const client = {} as unknown as AdminClient;
  const view = render(
    <AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
  );
  return view;
};

describe('AdvocateDrawer: Spending block', () => {
  it('asks for nothing while closed, reads once the drawer opens and shows the days, window and outside lines', async () => {
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> =>
      ok(answerOf(entry({ outsideMicroUsd: 250_000 }))));
    const later = makeLater(spend);
    const view = renderDrawer(later, null);
    expect(spend).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Spending' })).toBeNull();

    view.rerender(
      <AdvocateDrawer row={ROW} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
    );
    expect(await screen.findByText('DAYS 7 2')).toBeInTheDocument();
    expect(screen.getByText(`WINDOW ${PERIOD.startMs} ${PERIOD.endsMs} 25000000 100`)).toBeInTheDocument();
    expect(screen.getByText('OUTSIDE 250000')).toBeInTheDocument();
    expect(spend).toHaveBeenCalledTimes(1);
    // The rest of the drawer stays.
    expect(screen.getByRole('heading', { name: EMAIL })).toBeInTheDocument();
    expect(screen.getByText('3 of 5')).toBeInTheDocument();
  });

  it('hides the window line when the period has ended and shows no outside line at zero', async () => {
    const ended: AdvocatePeriod = entry({ period: { ...PERIOD, endedMs: Date.UTC(2030, 0, 10), endedBy: 'renewed' } });
    renderDrawer(makeLater(() => ok(answerOf(ended))));
    expect(await screen.findByText('DAYS 7 2')).toBeInTheDocument();
    expect(screen.queryByText(/^WINDOW /)).toBeNull();
    expect(screen.queryByText(/^OUTSIDE /)).toBeNull();
  });

  it('says so when the answer has no period entry for this advocate', async () => {
    renderDrawer(makeLater(() => ok(answerOf(null))));
    expect(await screen.findByText('No spending recorded for this advocate this month.')).toBeInTheDocument();
  });

  it('shows the month\'s money outside an allowance when there is no period yet, not "no spending"', async () => {
    renderDrawer(makeLater(() => ok(answerOf(entry({ period: null, outsideMicroUsd: 250_000 })))));
    expect(await screen.findByText('OUTSIDE 250000')).toBeInTheDocument();
    expect(screen.queryByText('No spending recorded for this advocate this month.')).toBeNull();
    expect(screen.queryByText(/^DAYS /)).toBeNull();
    expect(screen.queryByText(/^WINDOW /)).toBeNull();
  });

  it('says no spending recorded when there is no period and no money outside it', async () => {
    renderDrawer(makeLater(() => ok(answerOf(entry({ period: null, outsideMicroUsd: 0 })))));
    expect(await screen.findByText('No spending recorded for this advocate this month.')).toBeInTheDocument();
  });

  it('a failed read stays in the block, keeps the drawer open and works again on Try again', async () => {
    const spend = vi.fn<SpendFn>()
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: true, value: answerOf(entry()) });
    const onClose = vi.fn();
    render(
      <AdvocateDrawer row={ROW} client={{} as unknown as AdminClient} onClose={onClose} onChanged={vi.fn()}
        laterClient={makeLater(spend)} />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: EMAIL })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('DAYS 7 2')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a 404 for the spend read hides the Spending part with no alert and leaves the drawer open', async () => {
    const onClose = vi.fn();
    render(
      <AdvocateDrawer row={ROW} client={{} as unknown as AdminClient} onClose={onClose} onChanged={vi.fn()}
        laterClient={makeLater(() => Promise.resolve({ ok: false as const, kind: 'gone' as const }))} />,
    );
    expect(await screen.findByRole('heading', { name: 'Refusals' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Spending' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: EMAIL })).toBeInTheDocument();
  });

  it('keeps a late spend answer out of the next advocate\'s drawer', async () => {
    const OTHER = ['second', 'advocate'].join('-') + '@' + 'example.com';
    const OTHER_ROW: AdvocateRow = { ...ROW, email: OTHER };
    let resolveLate!: (value: AdminCall<AdminSpendResponse>) => void;
    const late = new Promise<AdminCall<AdminSpendResponse>>((resolve) => { resolveLate = resolve; });
    const spend = vi.fn<SpendFn>()
      .mockReturnValueOnce(late)
      .mockReturnValueOnce(Promise.resolve({ ok: true, value: answerOf(null) }));
    const later = makeLater(spend);
    const ui = (row: AdvocateRow) => (
      <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
        laterClient={later} />
    );
    const view = render(ui(ROW));
    await act(async () => { await Promise.resolve(); });
    view.rerender(ui(OTHER_ROW));
    expect(await screen.findByText('No spending recorded for this advocate this month.')).toBeInTheDocument();
    await act(async () => { resolveLate({ ok: false, kind: 'network' }); await late; });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Could not reach the relay. Try again.')).toBeNull();
  });

  it('renders no Spending block and reads nothing without a spend method on the later client', async () => {
    const later = makeLater();
    renderDrawer(later);
    expect(await screen.findByRole('heading', { name: 'Refusals' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Spending' })).toBeNull();
    expect(vi.mocked(later.refusals)).toHaveBeenCalledWith({ email: EMAIL });
  });

  it('uses only counts and money: no matter id, token or grant appears', async () => {
    renderDrawer(makeLater(() => ok(answerOf(entry({ outsideMicroUsd: 250_000 })))));
    await screen.findByText('DAYS 7 2');
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
  });
});
