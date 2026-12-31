// The drawer wiring of the honest line and raise button: N from the refusals read (base, override, factor, bonus),
// ruleOn from the Spending answer, one set-override body built from the stored fields that have a base, and the
// note beside "Drafts a month" while the daily rule is on.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 9_000_000,
  draftsPerDay: 40, autoRenew: false,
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

const makeLater = (o: {
  refusals?: AdminRefusalsResponse;
  ruleOn?: boolean;
} = {}) => {
  const refusals: AdminRefusalsResponse = o.refusals ?? {
    email: EMAIL, days: [], override: {}, base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
  };
  const spend: AdminSpendResponse = {
    month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
    notSplitMicroUsd: 0, days: [], periods: [ENTRY],
    ...(o.ruleOn === undefined ? {} : { ruleOn: o.ruleOn }),
  };
  const setOverride = vi.fn((_req: unknown): Promise<AdminCall<unknown>> => ok({
    result: 'applied', before: {}, after: { draftsPerMonth: 40 },
  }));
  const later: AdminLaterClient = {
    refusals: vi.fn(() => ok(refusals)),
    errors: vi.fn(),
    setOverride: setOverride as never,
    announce: vi.fn(),
    spend: vi.fn(() => ok(spend)),
    renewPeriod: vi.fn() as never,
    setAdvocatePlan: vi.fn() as never,
    periodHistory: vi.fn(() => ok({ email: EMAIL, periods: [] })) as never,
    resetCounter: vi.fn() as never,
  };
  return { later, setOverride, spend };
};

const renderDrawer = (later: AdminLaterClient, row: AdvocateRow = ROW) => {
  const client = {} as unknown as AdminClient;
  return render(<AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />);
};

describe('AdvocateDrawer: honest monthly line and raise button', () => {
  it("the owner's case: daily 40 saved, monthly 10: line, button, confirm, monthly 40, button gone", async () => {
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let reads = 0;
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(reads++ === 0 ? {} : { draftsPerMonth: 40 })));
    renderDrawer(later);
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 10.'))
      .toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    expect(screen.getByText('Drafts a month: 10 → 40')).toBeInTheDocument();
    expect(screen.getByText('The monthly limit stays at 40 every month until you change it.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    expect(setOverride.mock.calls[0]?.[0]).toEqual({
      email: EMAIL, override: { draftsPerMonth: 40 }, idempotencyId: expect.stringMatching(UUID),
    });
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.'))
      .toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull());
  });

  it('sends the stored fields that have a base plus draftsPerMonth, never a hidden dictation value', async () => {
    const { later, setOverride } = makeLater({
      ruleOn: false,
      refusals: {
        email: EMAIL, days: [],
        base: { draftsPerMonth: 10, summaryReviewPerMonth: 5, ikSpendCapMicroUsdPerAccount: 1_000_000 },
        override: { draftsPerMonth: 12, summaryReviewPerMonth: 6, ikSpendCapMicroUsdPerAccount: 2_000_000, secondsPerDayPerAccount: 999 },
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      },
    });
    renderDrawer(later);
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 12.'))
      .toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    expect(setOverride.mock.calls[0]?.[0]).toEqual({
      email: EMAIL,
      override: { summaryReviewPerMonth: 6, ikSpendCapMicroUsdPerAccount: 2_000_000, draftsPerMonth: 40 },
      idempotencyId: expect.stringMatching(UUID),
    });
  });

  it('ruleOn true: no line and no button, and the note beside Drafts a month', async () => {
    const { later } = makeLater({ ruleOn: true });
    renderDrawer(later);
    expect(await screen.findByText('Not used to stop new drafts while allowances are on.')).toBeInTheDocument();
    expect(screen.queryByText(/Only counted for now/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
  });

  it('a network failure shows OverrideForm wording and Retry resends the same change with the kept id', async () => {
    const refusals: AdminRefusalsResponse = {
      email: EMAIL, days: [], override: {}, base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
    };
    const { later, setOverride } = makeLater({ ruleOn: false, refusals });
    setOverride
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } } as never);
    renderDrawer(later);
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    expect(await screen.findByText('The connection failed. Retry is safe; the change is not applied twice.'))
      .toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    const first = setOverride.mock.calls[0]?.[0] as { idempotencyId: string };
    const second = setOverride.mock.calls[1]?.[0] as { idempotencyId: string };
    expect(second.idempotencyId).toBe(first.idempotencyId);
  });

  it('text typed but not saved in "Drafts a month" never undoes the raise; other typed fields stay', async () => {
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let reads = 0;
    const { later } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(reads++ === 0 ? {} : { draftsPerMonth: 40 })));
    renderDrawer(later);
    await screen.findByRole('heading', { name: "This advocate's own limits" });
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '99' } });
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '7' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.'))
      .toBeInTheDocument();
    await waitFor(() => expect((screen.getByLabelText('Drafts a month') as HTMLInputElement).value).toBe('40'));
    expect((screen.getByLabelText('Reviews a month') as HTMLInputElement).value).toBe('7');
  });

  it('with a bonus the line and the confirm carry it', async () => {
    const { later } = makeLater({ ruleOn: false });
    const row: AdvocateRow = { ...ROW, counts: { ...ROW.counts, drafts: { used: 3, limit: 5, bonus: 3 } } };
    renderDrawer(later, row);
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 13.'))
      .toBeInTheDocument();
    expect(screen.getByText('That includes 3 extra for this month.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 40' }));
    expect(screen.getByText('Drafts a month: 13 → 40')).toBeInTheDocument();
    expect(screen.getByText(/new total this month is 43/)).toBeInTheDocument();
  });

  it('ruleOn missing (older relay): no line and no button', async () => {
    const { later } = makeLater({});
    renderDrawer(later);
    expect(await screen.findByRole('heading', { name: "This advocate's own limits" })).toBeInTheDocument();
    expect(screen.queryByText(/Only counted for now/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
  });

  it('a raise after a saved Reviews override keeps that override in the whole replacement', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockResolvedValueOnce({ ok: true, value: refusals({}) })
      .mockResolvedValueOnce({ ok: true, value: refusals({ draftsPerMonth: 40 }) })
      .mockResolvedValue({ ok: true, value: refusals({ draftsPerMonth: 40, summaryReviewPerMonth: 7 }) });
    setOverride
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40, summaryReviewPerMonth: 7 } } })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 60, summaryReviewPerMonth: 7 } } });
    renderDrawer(later);
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.');
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '7' } });
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByLabelText('Reviews a month') as HTMLInputElement).value).toBe('7'));
    fireEvent.change(screen.getByLabelText('Drafts in one day (India time)'), { target: { value: '60' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 60' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(3));
    expect((setOverride.mock.calls[2]?.[0] as { override: Record<string, number> }).override)
      .toEqual({ draftsPerMonth: 60, summaryReviewPerMonth: 7 });
  });

  it('after a raise, a regular Save to 30 makes the line say 30 and shows Raise again', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockResolvedValueOnce({ ok: true, value: refusals({}) })
      .mockResolvedValueOnce({ ok: true, value: refusals({ draftsPerMonth: 40 }) })
      .mockResolvedValue({ ok: true, value: refusals({ draftsPerMonth: 30, summaryReviewPerMonth: 7 }) });
    setOverride
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 30, summaryReviewPerMonth: 7 } } });
    renderDrawer(later);
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.');
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '7' } });
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 30.'))
      .toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' })).toBeInTheDocument();
  });

  it('a late answer from an earlier opening does not clear what was typed after reopening', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let release: (v: unknown) => void = () => {};
    const held = new Promise((resolve) => { release = resolve; });
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockResolvedValueOnce({ ok: true, value: refusals({}) })
      .mockResolvedValue({ ok: true, value: refusals({ draftsPerMonth: 11 }) });
    setOverride.mockReturnValueOnce(held as never);
    const client = {} as unknown as AdminClient;
    const view = (row: AdvocateRow | null) => (
      <AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />
    );
    const { rerender } = render(view(ROW));
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    rerender(view(null));
    rerender(view(ROW));
    await screen.findByRole('heading', { name: "This advocate's own limits" });
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '31' } });
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '8' } });
    release({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } });
    await waitFor(() => expect((screen.getByLabelText('Drafts a month') as HTMLInputElement).value).toBe('31'));
    expect((screen.getByLabelText('Reviews a month') as HTMLInputElement).value).toBe('8');
  });

  it('after a failed Raise, a regular Save to 35 blocks the old Retry from lowering to 25', async () => {
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base: { draftsPerMonth: 10 }, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let reads = 0;
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(
      reads++ === 0 ? {} : { draftsPerMonth: 35 })));
    setOverride
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 35 } } });
    renderDrawer(later);
    fireEvent.change(await screen.findByLabelText('Drafts in one day (India time)'), { target: { value: '25' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 25' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    expect(await screen.findByText('The connection failed. Retry is safe; the change is not applied twice.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '35' } });
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull());
    expect(setOverride).toHaveBeenCalledTimes(2);
  });

  it('Escape closes the raise confirm and returns focus to the Raise button', async () => {
    const { later } = makeLater({ ruleOn: false });
    renderDrawer(later);
    const raise = await screen.findByRole('button', { name: 'Raise the monthly limit to 40' });
    fireEvent.click(raise);
    expect(screen.getByRole('button', { name: 'Yes, raise it' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Yes, raise it' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Raise the monthly limit to 40' })).toHaveFocus();
  });

  it('a held raise keeps the shared sender locked across close and reopen, then refreshes the new opening', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let release: (v: unknown) => void = () => {};
    const held = new Promise((resolve) => { release = resolve; });
    let stored: Record<string, number> = {};
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(stored)));
    setOverride.mockReturnValueOnce(held as never);
    const client = {} as unknown as AdminClient;
    const view = (row: AdvocateRow | null) => (
      <AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={later} />
    );
    const { rerender } = render(view(ROW));
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    rerender(view(null));
    rerender(view(ROW));
    const form = () => screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement;
    await waitFor(() => expect(within(form()).getByRole('button', { name: 'Save' })).toBeDisabled());
    stored = { draftsPerMonth: 40 };
    release({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } });
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 40.'))
      .toBeInTheDocument();
    expect(setOverride).toHaveBeenCalledTimes(1);
  });

  it('a fresh read that differs from the optimistic snapshot replaces it and feeds the next raise', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let reads = 0;
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(
      reads++ === 0 ? {} : { draftsPerMonth: 32, summaryReviewPerMonth: 7 })));
    setOverride
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 40 } } })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 60, summaryReviewPerMonth: 7 } } });
    renderDrawer(later);
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 32.'))
      .toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Drafts in one day (India time)'), { target: { value: '60' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 60' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    expect((setOverride.mock.calls[1]?.[0] as { override: Record<string, number> }).override)
      .toEqual({ draftsPerMonth: 60, summaryReviewPerMonth: 7 });
  });

  it('a late Save for one advocate does not restore its typed markers into another advocate', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const other = 'ADVOCATE@example.com';
    const rowB: AdvocateRow = { ...ROW, email: other };
    const refusalsFor = (email: string, override: Record<string, number>): AdminRefusalsResponse => ({
      email, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let release: (v: unknown) => void = () => {};
    const held = new Promise((resolve) => { release = resolve; });
    let storedB: Record<string, number> = { draftsPerMonth: 12 };
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusalsFor(EMAIL, {}) });
    vi.mocked(later.refusals).mockImplementation((req) => {
      const who = (req as { email: string }).email;
      return ok(refusalsFor(who, who === other ? storedB : {}));
    });
    setOverride.mockReturnValueOnce(held as never);
    const client = {} as unknown as AdminClient;
    const view = (row: AdvocateRow, l: AdminLaterClient = later) => (
      <AdvocateDrawer row={row} client={client} onClose={vi.fn()} onChanged={vi.fn()} laterClient={l} />
    );
    const { rerender } = render(view(ROW));
    await screen.findByRole('heading', { name: "This advocate's own limits" });
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '35' } });
    fireEvent.click(within(screen.getByLabelText('Drafts a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(screen.getByLabelText('Drafts a month').closest('.admin-override') as HTMLElement).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    rerender(view(rowB));
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 12.'))
      .toBeInTheDocument();
    expect((screen.getByLabelText('Drafts a month') as HTMLInputElement).value).toBe('12');
    release({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 35 } } });
    await new Promise((r) => setTimeout(r, 0));
    storedB = { draftsPerMonth: 11 };
    const later2: AdminLaterClient = {
      ...later,
      refusals: vi.fn((req) => ok(refusalsFor(
        (req as { email: string }).email,
        (req as { email: string }).email === other ? storedB : {}))),
    };
    rerender(view(rowB, later2));
    expect(await screen.findByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 11.'))
      .toBeInTheDocument();
    await waitFor(() => expect((screen.getByLabelText('Drafts a month') as HTMLInputElement).value).toBe('11'));
  });

  it('a Raise Retry after a regular Save changed another field asks for confirmation again', async () => {
    const base = { draftsPerMonth: 20, summaryReviewPerMonth: 5 };
    const refusals = (override: Record<string, number>): AdminRefusalsResponse => ({
      email: EMAIL, days: [], override, base, overrideMaxFactor: 4, overrideAccountsMax: 25,
    });
    let storedOverride: Record<string, number> = { summaryReviewPerMonth: 6 };
    const { later, setOverride } = makeLater({ ruleOn: false, refusals: refusals({}) });
    vi.mocked(later.refusals).mockImplementation(() => ok(refusals(storedOverride)));
    setOverride
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: {}, after: { summaryReviewPerMonth: 7 } } });
    renderDrawer(later);
    fireEvent.change(await screen.findByLabelText('Drafts in one day (India time)'), { target: { value: '25' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Raise the monthly limit to 25' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    expect(await screen.findByText('The connection failed. Retry is safe; the change is not applied twice.')).toBeInTheDocument();
    storedOverride = { summaryReviewPerMonth: 7 };
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '7' } });
    const form = screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement;
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Drafts a month: 20 → 25')).toBeInTheDocument();
    expect(setOverride).toHaveBeenCalledTimes(2);
  });

  it('while the Raise confirmation is open the override form behind it cannot open another question', async () => {
    const { later } = makeLater({ ruleOn: false });
    renderDrawer(later);
    await screen.findByRole('heading', { name: "This advocate's own limits" });
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '7' } });
    const form = screen.getByLabelText('Reviews a month').closest('.admin-override') as HTMLElement;
    expect(within(form).getByRole('button', { name: 'Save' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 40' }));
    expect(screen.getByRole('button', { name: 'Yes, raise it' })).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByLabelText('Reviews a month')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(within(form).getByRole('button', { name: 'Save' })).not.toBeDisabled();
  });

});
