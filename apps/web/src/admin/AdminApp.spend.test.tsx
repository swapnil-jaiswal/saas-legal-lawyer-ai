// PLAN3 piece A9: the Spending section on the admin page. Closed at first, read only when opened, read again on
// Refresh while open; loading, empty and failed states; a failed read never closes the page or hides the rest.
// SpendTable and SpendChart are stand-ins that print the exact props they receive (piece A8 builds the real ones).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp, periodNoteLines } from './AdminApp';

vi.mock('./SpendTable', async () => {
  const React = await import('react');
  return {
    SpendTable: (props: unknown) => React.createElement('pre', { 'data-testid': 'spend-table' }, JSON.stringify(props)),
  };
});
vi.mock('./SpendChart', async () => {
  const React = await import('react');
  return {
    SpendChart: (props: unknown) => React.createElement('pre', { 'data-testid': 'spend-chart' }, JSON.stringify(props)),
  };
});

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const EMAIL = 'advocate@example.com';

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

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

const ERRORS: AdminErrorsResponse = { days: [{ day: '2030-01-15', counts: { internal: 2 } }] };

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

const SPEND: AdminSpendResponse = {
  month: '2030-01',
  fromMs: Date.UTC(2030, 0, 2, 5, 30),
  byAdvocate: [{ email: EMAIL, calls: 5, microUsd: 1_500_000, ikMicroUsd: 0 }],
  byPaper: [{ paper: 'petition', calls: 4, microUsd: 1_200_000 }],
  unreadable: { emails: [], split: false }, notSplitMicroUsd: 100_000,
  days: [{ day: '2030-01-02', microUsd: 1_200_000 }],
  periods: [{
    email: EMAIL, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
    draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7,
    papers: [{ paper: 'petition', calls: 4, microUsd: 1_200_000, drafts: 2 }],
  }],
};

const EMPTY_SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], periods: [],
};

type SpendFn = () => Promise<AdminCall<AdminSpendResponse>>;

const makeClient = (over: Partial<AdminClient> = {}): AdminClient => ({
  nonce: vi.fn(),
  overview: vi.fn(() => ok(OVERVIEW)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
  ...over,
});

const makeLater = (spend?: SpendFn): AdminLaterClient & { spend?: SpendFn } => ({
  refusals: vi.fn(),
  errors: vi.fn(() => ok(ERRORS)),
  setOverride: vi.fn(),
  announce: vi.fn(),
  ...(spend === undefined ? {} : { spend }),
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

describe('AdminApp: Spending section', () => {
  it('starts closed, reads nothing until opened, shows Loading… while it waits, then hands the mapped props to table and chart', async () => {
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => Promise.resolve({ ok: true, value: SPEND }));
    const d = deferred<AdminCall<AdminSpendResponse>>();
    spend.mockReturnValueOnce(d.promise);
    const c = makeClient();
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    expect(await screen.findByRole('heading', { name: 'Spending' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('spend-table')).toBeNull();
    expect(spend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(spend).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-expanded', 'true');

    d.resolve({ ok: true, value: SPEND });
    const table = await screen.findByTestId('spend-table');
    expect(JSON.parse(table.textContent ?? '')).toEqual({
      rows: [{
        email: EMAIL, spentMicroUsd: 1_500_000, calls: 5, drafts: 2,
        daysSince: 7, daysUsed: 2, reached: null, allowanceSpentMicroUsd: 900_000,
        allowanceMicroUsd: 25_000_000, averageMicroUsd: 450_000,
      }],
      papers: [{
        name: 'Writ petition', calls: 4, spentMicroUsd: 1_200_000, drafts: 2, allowanceSpentMicroUsd: 1_200_000,
        drafting: true,
      }],
      heading: false,
    });
    const chart = screen.getByTestId('spend-chart');
    expect(JSON.parse(chart.textContent ?? '')).toEqual({
      days: [{ day: '2030-01-02', spentMicroUsd: 1_200_000 }],
      notByDayMicroUsd: 100_000,
    });
    expect(screen.queryByText('No spending recorded this month.')).toBeNull();
  });

  it('reads again on Refresh while open, and never while closed', async () => {
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(SPEND));
    const c = makeClient();
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await screen.findByRole('heading', { name: 'Spending' });

    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    expect(spend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await screen.findByTestId('spend-table');
    expect(spend).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(3));
  });

  it('passes its now prop to the table mapping so Days is reached at the period endsMs', async () => {
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(SPEND));
    render(<AdminApp client={makeClient()} now={() => PERIOD.endsMs} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    const table = await screen.findByTestId('spend-table');
    const props = JSON.parse(table.textContent ?? '') as { rows: { reached: string | null }[] };
    expect(props.rows[0]?.reached).toBe('Days');
  });

  it('shows the empty state and no table or chart when there is nothing to show', async () => {
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(EMPTY_SPEND));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    expect(await screen.findByText('No spending recorded this month.')).toBeInTheDocument();
    expect(screen.queryByTestId('spend-table')).toBeNull();
    expect(screen.queryByTestId('spend-chart')).toBeNull();
  });

  it('shows only the chart for money not split by day, never the empty table text beside it', async () => {
    const unsplit: AdminSpendResponse = { ...EMPTY_SPEND, notSplitMicroUsd: 1_500_000 };
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(unsplit));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    const chart = await screen.findByTestId('spend-chart');
    expect(JSON.parse(chart.textContent ?? '')).toEqual({ days: [], notByDayMicroUsd: 1_500_000 });
    expect(screen.queryByTestId('spend-table')).toBeNull();
    expect(screen.queryByText('No spending recorded this month.')).toBeNull();
    expect(screen.queryByText('Nothing has been spent yet.')).toBeNull();
  });

  it('a failed read shows inside the section, keeps the rest of the page and never signs out; Try again reads it', async () => {
    const spend = vi.fn<SpendFn>()
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'internal' })
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: false, kind: 'gone' })
      .mockResolvedValueOnce({ ok: true, value: SPEND });
    const onSignOut = vi.fn();
    const c = makeClient();
    render(<AdminApp client={c} now={NOW_FN} onSignOut={onSignOut} laterClient={makeLater(spend)} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));

    // A refused spend read never says a change failed: it says the figures could not be read.
    expect(await screen.findByRole('alert')).toHaveTextContent('The spending figures could not be read. Try again.');
    expect(screen.queryByText('The change did not go through.')).toBeNull();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Errors' })).toBeInTheDocument();
    expect(onSignOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The spending figures could not be read.'));
    expect(onSignOut).not.toHaveBeenCalled();
    expect(screen.queryByText('This page is not available.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('spend-table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(spend).toHaveBeenCalledTimes(4);
  });

  it('keeps the earlier figures on screen when a later read fails, and still shows the failure', async () => {
    const spend = vi.fn<SpendFn>()
      .mockResolvedValueOnce({ ok: true, value: SPEND })
      .mockResolvedValueOnce({ ok: false, kind: 'network' });
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    await screen.findByTestId('spend-table');
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    expect(screen.getByTestId('spend-table')).toBeInTheDocument();
  });

  it('does not render the section or ask for anything when the later client has no spend read', async () => {
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByRole('heading', { name: 'Errors' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Spending' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull();
  });
});

describe('AdminApp: Spending limits reached and period notes', () => {
  it('shows a limit reached row with the advocate, plain limit name, count and India time when the rule is on', async () => {
    const withHits: AdminSpendResponse = {
      ...SPEND,
      ruleOn: true,
      limitHits: [{ email: EMAIL, limit: 'hour_dollars', count: 3, lastMs: Date.UTC(2030, 0, 14, 10, 0), dry: false }],
    };
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(withHits));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    await screen.findByTestId('spend-table');
    expect(screen.getByRole('heading', { name: 'Limits reached' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: EMAIL })).toBeInTheDocument();
    expect(screen.getByText('Dollars in one hour')).toBeInTheDocument();
    expect(screen.getByText('Stopped')).toBeInTheDocument();
    expect(screen.queryByText('Would have stopped')).toBeNull();
    expect(screen.queryByText('Only a trial count: nobody was stopped.')).toBeNull();
  });

  it('when the rule is off a hit reads Would have stopped with the trial line, and no hits is one plain line', async () => {
    const off: AdminSpendResponse = {
      ...SPEND,
      ruleOn: false,
      limitHits: [{ email: EMAIL, limit: 'period_drafts', count: 2, lastMs: Date.UTC(2030, 0, 14, 10, 0), dry: true }],
    };
    const spend = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok(off));
    const { unmount } = render(
      <AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spend)} />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    await screen.findByTestId('spend-table');
    expect(screen.getByText('Drafts of the allowance')).toBeInTheDocument();
    expect(screen.getByText('Would have stopped')).toBeInTheDocument();
    expect(screen.getByText('Only a trial count: nobody was stopped.')).toBeInTheDocument();
    unmount();

    const spendEmpty = vi.fn((): Promise<AdminCall<AdminSpendResponse>> => ok({ ...SPEND, ruleOn: true }));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(spendEmpty)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }));
    await screen.findByTestId('spend-table');
    expect(screen.getByText('No limit has been reached.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'By advocate and limit' })).toBeNull();
  });

  it('shows the period number and carries renewedBy only when it is in the answer', () => {
    // Decision: nothing sends historyCount (parsePeriodView rebuilds only its known fields), so the dead branch is
    // gone and only renewedBy is shown when the answer carries it.
    const plain = periodNoteLines(SPEND);
    expect(plain).toEqual([`${EMAIL}: Period 1.`]);
    const rich: AdminSpendResponse = {
      ...SPEND,
      periods: [{
        ...SPEND.periods[0]!,
        period: { ...PERIOD, renewedBy: 'auto' } as PeriodView,
      }],
    };
    expect(periodNoteLines(rich)).toEqual([`${EMAIL}: Period 1. Renewed by: auto.`]);
    // A historyCount in the answer (nothing sends one) is ignored: the dead branch is gone.
    const dead: AdminSpendResponse = {
      ...SPEND,
      periods: [{
        ...SPEND.periods[0]!,
        period: { ...PERIOD, renewedBy: 'auto', historyCount: 2 } as unknown as PeriodView,
      }],
    };
    expect(periodNoteLines(dead)).toEqual([`${EMAIL}: Period 1. Renewed by: auto.`]);
  });
});
