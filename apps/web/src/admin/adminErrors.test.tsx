// Admin errors review fixes: a failed Refresh keeps the old figures and shows the error with their IST time; a
// failed drawer re-read keeps the forms and what was typed; typed text in the add form is kept; a stale requests
// error clears after a successful Refresh. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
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

const OTHER = 'second.advocate' + '@' + 'example.com';

const spendWithDrafts = (draftsPerDay: number, email = EMAIL): AdminSpendResponse => {
  const base = spendOf();
  const entry = entryOf(email);
  return {
    ...base,
    periods: [{ ...entry, period: entry.period === null ? null : { ...entry.period, plan: { ...PLAN, draftsPerDay } } }],
  };
};

const draw = (later: AdminLaterClient, client: AdminClient = makeClient()) =>
  render(
    <AdvocateDrawer row={ROW} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} now={NOW_FN} />,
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

describe('review errors M1: the time line carries the date in IST', () => {
  it('shows the date of the kept figures across a date change in the alert and the header', async () => {
    const readAt = Date.UTC(2026, 11, 18, 10, 15); // 18 Dec 2026, 3:45 pm IST
    const dayLater = Date.UTC(2026, 11, 19, 10, 15); // 19 Dec 2026, 3:45 pm IST
    const overnight: AdminOverviewResponse = { ...OVERVIEW, refreshedAtMs: readAt };
    const overview = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: overnight })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    render(<AdminApp client={makeClient({ overview })} now={() => dayLater} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.getByText('refreshed 18 Dec 2026, 3:45 pm IST')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Showing the figures from 18 Dec 2026, 3:45 pm IST.');
    expect(screen.getByText('refreshed 18 Dec 2026, 3:45 pm IST')).toBeInTheDocument();
  });
});

describe('review errors H: a failed re-read locks Save and Renew until a read succeeds', () => {
  it('keeps the typed caps value, disables Save and Renew after a failed re-read, then enables them and shows the new figure', async () => {
    let spendCalls = 0;
    const spend = (): Promise<AdminCall<AdminSpendResponse>> => {
      spendCalls += 1;
      if (spendCalls === 1) return ok(spendWithDrafts(10));
      if (spendCalls === 2) return Promise.resolve({ ok: false as const, kind: 'network' as const });
      return ok(spendWithDrafts(9));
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
    expect(await within(form).findByText('The latest figures could not be read. Save and Renew are off until they are read again.'))
      .toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(within(card).getByRole('button', { name: 'Renew' })).toBeDisabled();
    expect(within(form).getByLabelText('Drafts in one day (India time)')).toHaveValue('7');
    expect(later.setAdvocatePlan).not.toHaveBeenCalled();
    const spending = screen.getByRole('region', { name: 'Spending' });
    expect(await within(spending).findByText('Not refreshed. Showing the figures from 19-12-2026 15:45 IST.'))
      .toBeInTheDocument();

    await userEvent.click(within(screen.getByText('Could not reach the relay. Try again.').closest('.admin-failure') as HTMLElement)
      .getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(form).getByRole('button', { name: 'Save' })).toBeEnabled());
    expect(within(form).getByLabelText('Drafts in one day (India time)')).toHaveValue('7');
    expect(within(form).getByText('Now: 9.')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Renew' })).toBeEnabled();
  });

  it('keeps the typed override value across a failed refusals re-read, then enables Save and shows the new figure', async () => {
    const withBase: AdminRefusalsResponse = { ...REFUSALS, base: { draftsPerMonth: 10 } };
    let refusalCalls = 0;
    let releaseSecond: (value: AdminCall<AdminRefusalsResponse>) => void = () => undefined;
    const refusals = (): Promise<AdminCall<AdminRefusalsResponse>> => {
      refusalCalls += 1;
      if (refusalCalls === 1) return ok(withBase);
      if (refusalCalls === 2) return new Promise((done) => { releaseSecond = done; });
      return ok({ ...withBase, override: { draftsPerMonth: 9 } });
    };
    const setOverride = (): Promise<AdminCall<unknown>> =>
      Promise.resolve({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 25 } } });
    const later = makeLater({ refusals, setOverride });
    draw(later);
    fireEvent.change(await screen.findByLabelText('Drafts a month'), { target: { value: '25' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm override' }))
      .getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(later.setOverride).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '30' } });
    releaseSecond({ ok: false, kind: 'network' });
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('30');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(later.setOverride).toHaveBeenCalledTimes(1);

    await userEvent.click(within(screen.getByText('Could not reach the relay. Try again.').closest('.admin-failure') as HTMLElement)
      .getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('30');
    expect(screen.getByText('Now: 9.')).toBeInTheDocument();
  });

  it('a failed re-read for one advocate leaves another advocate\'s forms enabled', async () => {
    let spendCalls = 0;
    const spend = (): Promise<AdminCall<AdminSpendResponse>> => {
      spendCalls += 1;
      if (spendCalls === 1) return ok(spendWithDrafts(10));
      if (spendCalls === 2) return Promise.resolve({ ok: false as const, kind: 'network' as const });
      return ok(spendWithDrafts(10, OTHER));
    };
    const later = makeLater({
      spend,
      renewPeriod: () => Promise.resolve({ ok: false, kind: 'refused', status: 409, code: 'bad_request' }),
    });
    const view = render(
      <AdvocateDrawer row={ROW} client={makeClient()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} now={NOW_FN} />,
    );
    const card = await screen.findByRole('heading', { name: 'Drafting allowance' });
    await userEvent.click(within(card.closest('section') as HTMLElement).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    expect((await screen.findAllByText('The latest figures could not be read. Save and Renew are off until they are read again.'))
      .length).toBeGreaterThan(0);
    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={makeClient()} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} now={NOW_FN} />,
    );
    const form = await (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const drafts = await within(form).findByLabelText('Drafts in one day (India time)');
    await waitFor(() => expect(drafts).toHaveValue('10'));
    await userEvent.clear(drafts);
    await userEvent.type(drafts, '30');
    expect(within(form).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(within(form).queryByText(/The latest figures could not be read/)).toBeNull();
  });

  it('shows the lock reason in English and Hindi through the catalogue', () => {
    const en = translate('en', 'admin.stale_figures.reason');
    const hi = translate('hi', 'admin.stale_figures.reason');
    expect(en).toBe('The latest figures could not be read. Save and Renew are off until they are read again.');
    expect(hi).not.toBe(en);
    expect(hi.length).toBeGreaterThan(0);
  });
});

describe('review errors M2: retained figures elsewhere say they are not refreshed', () => {
  it('marks the kept Spending table as not refreshed after a failed spend re-read', async () => {
    let spendCalls = 0;
    const spend = (): Promise<AdminCall<AdminSpendResponse>> => {
      spendCalls += 1;
      return spendCalls === 1 ? ok(spendWithDrafts(10)) : Promise.resolve({ ok: false as const, kind: 'network' as const });
    };
    const later = makeLater({ spend });
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect((await screen.findAllByText('advocate@example.com')).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    const spending = screen.getByRole('region', { name: 'Spending' });
    expect(await within(spending).findByText('Not refreshed. Showing the figures from 19 Dec 2026, 3:45 pm IST.'))
      .toBeInTheDocument();
  });

  it('marks the kept requests list as not refreshed and turns Renew off after a failed read', async () => {
    const row = { email: EMAIL, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' };
    const rows = [row];
    let call = 0;
    const moreRequests = (): Promise<AdminCall<{ rows: typeof rows }>> => {
      call += 1;
      if (call === 2) return Promise.resolve({ ok: false as const, kind: 'refused', status: 500, code: 'internal' });
      return ok({ rows });
    };
    const later = makeLater({ moreRequests, spend: () => ok(spendWithDrafts(10)) });
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    expect(await screen.findByText('The change did not go through. Try again.')).toBeInTheDocument();
    const requests = screen.getByRole('region', { name: 'Requests for more' });
    expect(await within(requests).findByText('Not refreshed. Showing the figures from 19 Dec 2026, 3:45 pm IST.'))
      .toBeInTheDocument();
    expect(within(requests).getByRole('button', { name: `Renew for ${EMAIL}` })).toBeDisabled();
  });
});

describe('LOW 3: pause, saveLimit and pauseAll report a failed overview re-read', () => {
  // Decision (rv2-adm LOW 3): a change that went through but whose overview re-read failed is reported as a
  // failure with no Retry (the change is already applied; the admin presses Refresh), never as a plain success.
  const RE_READ = 'The change went through, but the newest numbers could not be read. Press Refresh and try again.';
  const LIMIT = {
    default: 20_000_000, stored: null, min: 0, max: 100_000_000, ownerAmount: null, microUsdPerRupee: null, perAccount: null,
  };
  const WITH_LIMIT: AdminOverviewResponse = {
    ...OVERVIEW,
    meters: {
      ...OVERVIEW.meters,
      drafting: { ...OVERVIEW.meters.drafting, limit: LIMIT },
    },
  };
  const pauseOk = () => ok({ result: 'applied' as const, before: false, after: true });
  const setLimitOk = () => ok({
    result: 'applied' as const, before: { value: 20_000_000, stored: false }, after: { value: 35_500_000, stored: true },
  });

  it('pause: a failed overview re-read is shown as a failure and offers no Retry', async () => {
    const overview = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: OVERVIEW })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    const c = makeClient({ overview, pause: vi.fn(() => pauseOk()) });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause drafting' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause drafting' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes(RE_READ))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('saveLimit: a failed overview re-read is shown as a failure and offers no Retry', async () => {
    const overview = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: WITH_LIMIT })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    const setLimit = vi.fn(() => setLimitOk());
    const later = { ...makeLater(), setLimit } as AdminLaterClient;
    render(<AdminApp client={makeClient({ overview })} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    const meter = await screen.findByTestId('meter-drafting');
    fireEvent.click(within(meter).getByRole('button', { name: 'Change limit' }));
    const field = screen.getByRole('textbox', { name: /^New limit in/ });
    fireEvent.change(field, { target: { value: '35.50' } });
    fireEvent.click(within(field.closest('.lim-form') as HTMLElement).getByRole('button', { name: 'Change limit' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change limit' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes(RE_READ))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(setLimit).toHaveBeenCalledTimes(1);
  });

  it('pauseAll: a failed overview re-read is shown as a failure and offers no Retry', async () => {
    const overview = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: OVERVIEW })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    const pauseAll = vi.fn(() => ok({
      result: 'applied' as const, before: OVERVIEW.paused, after: { drafting: true, ik: true, dictation: true },
    }));
    const later = { ...makeLater(), pauseAll } as AdminLaterClient;
    render(<AdminApp client={makeClient({ overview })} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause all AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes(RE_READ))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
