// Admin errors review fixes: a failed Refresh keeps the old figures and shows the error with their IST time; a
// failed drawer re-read keeps the forms and what was typed; typed text in the add form is kept; a stale requests
// error clears after a successful Refresh. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse, AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import { AdminAdvocates } from './main';

const EMAIL = 'advocate@example.com';
const NOW = Date.UTC(2026, 11, 19, 10, 15); // 3:45 pm IST
const NOW_FN = (): number => NOW;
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

const periodOf = (n = 1): PeriodView => ({
  n, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null, own: ['perDayMicroUsd'],
});

const entryOf = (email: string, n = 1): AdvocatePeriod => ({
  email, period: periodOf(n), outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
  draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const spendOf = (n = 1): AdminSpendResponse => ({
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [], periods: [entryOf(EMAIL, n)],
});

const ERRORS: AdminErrorsResponse = { days: [] };

const makeClient = (over: Partial<AdminClient> = {}): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(),
  pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()), ...over,
});

interface LaterOptions {
  spend?: () => Promise<AdminCall<AdminSpendResponse>>;
  refusals?: () => Promise<AdminCall<AdminRefusalsResponse>>;
  setOverride?: (req: unknown) => Promise<AdminCall<unknown>>;
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  moreRequests?: () => Promise<AdminCall<{ rows: Array<{ email: string; askedMs: number; limit: null; note: string }> }>>;
}

const makeLater = (o: LaterOptions = {}): AdminLaterClient => ({
  refusals: vi.fn(o.refusals ?? (() => ok(REFUSALS))),
  errors: vi.fn(() => ok(ERRORS)),
  setOverride: vi.fn(o.setOverride ?? (() => ok({ result: 'applied', before: {}, after: { draftsPerMonth: 20 } }))) as never,
  setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } })) as never,
  announce: vi.fn(),
  ...(o.spend === undefined ? {} : { spend: vi.fn(o.spend) }),
  ...(o.renewPeriod === undefined ? {} : { renewPeriod: vi.fn(o.renewPeriod) as never }),
  ...(o.moreRequests === undefined ? {} : { moreRequests: vi.fn(o.moreRequests) as never }),
});

const draw = (later: AdminLaterClient, client: AdminClient = makeClient()) =>
  render(
    <AdvocateDrawer row={ROW} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />,
  );

describe('item 51: a failed Refresh keeps the old figures and says what failed, with their IST time', () => {
  it('shows the error above the old figures and states the time of those figures in IST', async () => {
    const overview = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: OVERVIEW })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    render(<AdminApp client={makeClient({ overview })} now={NOW_FN} onSignOut={vi.fn()} />);
    const figures = await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the relay. Try again.');
    expect(alert).toHaveTextContent('3:45 pm IST');
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(alert.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('item 55: one failed re-read keeps the drawer forms and what was typed', () => {
  it('spend re-read failure keeps the limits form with its typed value and shows the error', async () => {
    let spendCalls = 0;
    const spend = (): Promise<AdminCall<AdminSpendResponse>> => {
      spendCalls += 1;
      return spendCalls === 1
        ? ok(spendOf())
        : Promise.resolve({ ok: false as const, kind: 'network' as const });
    };
    const later = makeLater({
      spend,
      renewPeriod: () => Promise.resolve({ ok: false, kind: 'refused', status: 409, code: 'bad_request' }),
    });
    draw(later);
    const form = await (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const drafts = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(drafts);
    await userEvent.type(drafts, '7');
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Drafts in one day (India time)')).toHaveValue('7');
  });

  it('refusals re-read failure keeps the override form with its typed value and shows the error', async () => {
    let refusalCalls = 0;
    const refusals = (): Promise<AdminCall<AdminRefusalsResponse>> => {
      refusalCalls += 1;
      return refusalCalls === 1
        ? ok(REFUSALS)
        : Promise.resolve({ ok: false as const, kind: 'network' as const });
    };
    const later = makeLater({ refusals });
    draw(later);
    const input = await screen.findByLabelText('Drafts a month');
    fireEvent.change(input, { target: { value: '20' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm override' }))
      .getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('20');
  });
});

describe('item 56: typed text in the add form is kept', () => {
  it('a failed add and a Refresh keep the typed email', async () => {
    const allowAdd = vi.fn((): Promise<AdminCall<never>> => Promise.resolve({ ok: false, kind: 'network' }));
    const c = makeClient({ allowAdd });
    render(
      <AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()}
        renderAdvocates={({ reload }) => <AdminAdvocates client={c} rows={[]} reload={reload} />} />,
    );
    await screen.findByRole('button', { name: /^refresh$/i });
    await userEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: EMAIL } });
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
  });
});

describe('item 60: a stale requests error clears after a successful Refresh', () => {
  it('clears the error when the next Refresh reads the requests list', async () => {
    const row = { email: EMAIL, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' };
    const rows = [row];
    let call = 0;
    const moreRequests = (): Promise<AdminCall<{ rows: typeof rows }>> => {
      call += 1;
      if (call === 2) return Promise.resolve({ ok: false as const, kind: 'refused', status: 500, code: 'internal' });
      return ok({ rows });
    };
    const later = makeLater({ moreRequests, spend: () => ok(spendOf()) });
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    expect(await screen.findByText('The change did not go through. Try again.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(later.moreRequests).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByText('The change did not go through. Try again.')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
  });
});
