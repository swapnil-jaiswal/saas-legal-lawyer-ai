// 3b review fixes (4, 7, 10) and the renewal number: a 404 on a renewal, a limits save or a reset says the true
// words and keeps what was typed for this opening; a lost answer offers Try again with the same id; Escape closes
// an open question and returns focus to its button; a repeat carries the first try's id and seenN, and a renewal
// with no number read sends nothing. Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse, AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { AdminApp } from './AdminApp';
import { MoreRequests } from './MoreRequests';
import { createPendingStore, RENEWAL_WENT_THROUGH_TEXT } from './adminPending';

const EMAIL = 'advocate@example.com';
const OTHER = ['second', 'advocate'].join('-') + '@' + 'example.com';
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const UUID = /^[0-9a-f-]{36}$/;
const GONE_TEXT = 'This page is not available. Nothing was changed.';
const FIGURES_TEXT = 'The spending figures must be read first. Refresh and try again.';
// Decision (admin-forms-9 M1): a list renewal with no readable answer may have gone through; retry with the kept
// id is safe. The list never says the renewal did not go through on such an answer.
const LIST_UNKNOWN_TEXT = 'The renewal may have gone through. Retry is safe; it is not applied twice.';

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
  notSplitMicroUsd: 0, days: [], periods: [entryOf(EMAIL, n), entryOf(OTHER, 1), entryOf(ASKER, n)],
});

const HISTORY = { email: EMAIL, periods: [{ ...periodOf(), endedMs: Date.UTC(2030, 0, 31), endedBy: 'renewed' as const }] };

interface LaterOptions {
  spend?: () => Promise<{ ok: true; value: AdminSpendResponse }>;
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  setAdvocatePlan?: (req: unknown) => Promise<AdminCall<unknown>>;
  resetCounter?: (req: unknown) => Promise<AdminCall<unknown>>;
}

const makeLater = (o: LaterOptions = {}) => {
  const renewPeriod = vi.fn(o.renewPeriod ?? (() => ok({ result: 'applied', before: null, after: periodOf(2) })));
  const setAdvocatePlan = vi.fn(o.setAdvocatePlan ?? (() => ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } })));
  const resetCounter = vi.fn(o.resetCounter ?? (() => ok({ result: 'applied', before: 3, after: 0 })));
  const spend = vi.fn(o.spend ?? (() => ok(spendOf())));
  const later: AdminLaterClient = {
    refusals: vi.fn(() => ok(REFUSALS)),
    errors: vi.fn(),
    setOverride: vi.fn(),
    announce: vi.fn(),
    spend,
    renewPeriod: renewPeriod as never,
    setAdvocatePlan: setAdvocatePlan as never,
    periodHistory: vi.fn((_req: Record<string, unknown>) => ok(HISTORY)) as never,
    resetCounter: resetCounter as never,
  };
  return { later, spend, renewPeriod, setAdvocatePlan, resetCounter };
};

const renderDrawer = (later: AdminLaterClient, row: AdvocateRow = ROW, extra: Record<string, unknown> = {}) =>
  render(
    <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} {...extra} />,
  );

const openRenewConfirm = async (): Promise<HTMLElement> => {
  const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
  await userEvent.click(within(card).getByRole('button', { name: /^Renew$/ }));
  return screen.getByRole('dialog', { name: 'Confirm renewal' });
};

describe('AdvocateDrawer: a 404 on a change says so in true words and keeps the part', () => {
  it('a renewal answered 404 shows the true words and keeps the card; the next opening hides it', async () => {
    const onClose = vi.fn();
    const { later } = makeLater({ renewPeriod: () => Promise.resolve({ ok: false, kind: 'gone' }) });
    const view = renderDrawer(later, ROW, { onClose });
    const dialog = await openRenewConfirm();
    await userEvent.click(within(dialog).getByRole('button', { name: /^Renew$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(GONE_TEXT);
    expect(screen.getByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={{} as unknown as AdminClient} onClose={onClose}
        onChanged={vi.fn()} laterClient={later} />,
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Drafting allowance' })).toBeNull());
  });

  it('a limits save answered 404 shows the true words and keeps what was typed', async () => {
    const { later } = makeLater({ setAdvocatePlan: () => Promise.resolve({ ok: false, kind: 'gone' }) });
    const view = renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    // Wait for the form's loaded values before clearing, so a late load never lands between clear and type.
    await waitFor(() => expect(input).toHaveValue('10'));
    await userEvent.clear(input);
    await waitFor(() => expect(input).toHaveValue(''));
    await userEvent.type(input, '7');
    await waitFor(() => expect(input).toHaveValue('7'));
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm safety limits' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, save these changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(GONE_TEXT);
    expect(screen.getByRole('heading', { name: 'Safety limits' })).toBeInTheDocument();
    expect(within(form).getByLabelText('Drafts in one day (India time)')).toHaveValue('7');

    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={{} as unknown as AdminClient} onClose={vi.fn()}
        onChanged={vi.fn()} laterClient={later} />,
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Safety limits' })).toBeNull());
  });

  it('a reset answered 404 shows the true words and keeps the choice and the form', async () => {
    const { later } = makeLater({ resetCounter: () => Promise.resolve({ ok: false, kind: 'gone' }) });
    const view = renderDrawer(later);
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm reset counter' }))
      .getByRole('button', { name: 'Yes, reset' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(GONE_TEXT);
    expect(screen.getByRole('heading', { name: 'Reset a counter' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Drafts in one day' })).toBeChecked();

    view.rerender(
      <AdvocateDrawer row={{ ...ROW, email: OTHER }} client={{} as unknown as AdminClient} onClose={vi.fn()}
        onChanged={vi.fn()} laterClient={later} />,
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Reset a counter' })).toBeNull());
  });
});

describe('AdvocateDrawer: a lost answer offers Try again with the same id', () => {
  it('a limits save with no answer retries the same idempotency id', async () => {
    let calls = 0;
    const { later, setAdvocatePlan } = makeLater({
      setAdvocatePlan: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' })
          : ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } });
      },
    });
    renderDrawer(later);
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await userEvent.type(input, '7');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm safety limits' }))
      .getByRole('button', { name: 'Yes, save these changes' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the relay. Try again.');
    const retry = within(alert).getByRole('button', { name: 'Try again' });
    await userEvent.click(retry);
    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(2));
    const ids = setAdvocatePlan.mock.calls.map((call) => (call[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[0]).toMatch(UUID);
    expect(ids[1]).toBe(ids[0]);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a reset with no answer retries the same idempotency id', async () => {
    let calls = 0;
    const { later, resetCounter } = makeLater({
      resetCounter: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' })
          : ok({ result: 'applied', before: 3, after: 0 });
      },
    });
    renderDrawer(later);
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm reset counter' }))
      .getByRole('button', { name: 'Yes, reset' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the relay. Try again.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(resetCounter).toHaveBeenCalledTimes(2));
    const ids = resetCounter.mock.calls.map((call) => (call[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[0]).toMatch(UUID);
    expect(ids[1]).toBe(ids[0]);
    expect(await screen.findByText('Drafts in one day is back to zero.')).toBeInTheDocument();
  });
});

describe('Escape closes an open question, not the drawer, and focus goes back to its button', () => {
  it('Escape in the safety limits question closes only the question and returns focus to Save', async () => {
    const onClose = vi.fn();
    const { later, setAdvocatePlan } = makeLater();
    renderDrawer(later, ROW, { onClose });
    const form = (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await userEvent.type(input, '7');
    const save = within(form).getByRole('button', { name: 'Save' });
    await userEvent.click(save);
    expect(screen.getByRole('dialog', { name: 'Confirm safety limits' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm safety limits' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(setAdvocatePlan).not.toHaveBeenCalled();
    await waitFor(() => expect(save).toHaveFocus());
  });

  it('Escape in the reset question closes only the question and returns focus to Reset counter', async () => {
    const onClose = vi.fn();
    const { later, resetCounter } = makeLater();
    renderDrawer(later, ROW, { onClose });
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    const ask = screen.getByRole('button', { name: 'Reset counter' });
    await userEvent.click(ask);
    expect(screen.getByRole('dialog', { name: 'Confirm reset counter' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(resetCounter).not.toHaveBeenCalled();
    await waitFor(() => expect(ask).toHaveFocus());
  });

  it('Escape in the renewal question closes only the question and returns focus to Renew', async () => {
    const onClose = vi.fn();
    const { later, renewPeriod } = makeLater();
    renderDrawer(later, ROW, { onClose });
    const form = await openRenewConfirm();
    expect(form).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm renewal' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(renewPeriod).not.toHaveBeenCalled();
    const card = (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    await waitFor(() => expect(within(card).getByRole('button', { name: /^Renew$/ })).toHaveFocus());
  });

  it('Escape with no question open still closes the drawer', async () => {
    const onClose = vi.fn();
    const { later } = makeLater();
    renderDrawer(later, ROW, { onClose });
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    fireEvent.keyDown(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape in a Requests for more question closes the question and returns focus to Renew', async () => {
    const onRenew = vi.fn(() => Promise.resolve());
    render(
      <MoreRequests
        rows={[{ email: ASKER, askedMs: NOW - 60_000, note: '', spent: '$1.50', drafts: '2 drafts', named: null, reached: null }]}
        busyEmail={null}
        error={null}
        onRenew={onRenew}
        onDecline={vi.fn()}
      />,
    );
    const opener = screen.getByRole('button', { name: `Renew for ${ASKER}` });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: `Confirm renew for ${ASKER}` })).toBeNull();
    expect(onRenew).not.toHaveBeenCalled();
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe('the renewal number: a repeat keeps the first try id and seenN', () => {
  // Decision (bug 58): a repeat proves the earlier renewal was applied; it is shown as that and never as a new
  // success, so the last assertion checks that text and not the absence of an alert.
  it('from the drawer after a Refresh that shows the next allowance: same id, same seenN, repeat says the earlier renewal went through', async () => {
    const pendingStore = createPendingStore();
    let currentN = 1;
    let calls = 0;
    const pending: Array<() => void> = [];
    const { later, spend, renewPeriod } = makeLater({
      spend: () => ok(spendOf(currentN)),
      renewPeriod: () => {
        calls += 1;
        if (calls === 1) return Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' });
        return new Promise<AdminCall<unknown>>((resolve) => {
          pending.push(() => resolve({ ok: true, value: { result: 'repeat', before: null, after: periodOf(2) } }));
        });
      },
    });
    const onChanged = vi.fn();
    const drawer = (row: AdvocateRow) => (
      <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={onChanged}
        laterClient={later} pending={pendingStore} />
    );
    const view = render(drawer(ROW));
    const firstDialog = await openRenewConfirm();
    await userEvent.click(within(firstDialog).getByRole('button', { name: /^Renew$/ }));
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    const first = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number };
    expect(first.seenN).toBe(1);

    // Refresh drops the stored ids and the period on screen now shows n = 2.
    pendingStore.settleAll();
    currentN = 2;
    view.rerender(drawer({ ...ROW, email: OTHER }));
    await screen.findByRole('heading', { name: 'Drafting allowance' });
    view.rerender(drawer(ROW));
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(3));
    const secondDialog = await openRenewConfirm();
    await userEvent.click(within(secondDialog).getByRole('button', { name: /^Renew$/ }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number };
    expect(second.idempotencyId).toBe(first.idempotencyId);
    expect(second.seenN).toBe(1);
    pending.forEach((finish) => finish());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await screen.findByText(RENEWAL_WENT_THROUGH_TEXT)).toBeInTheDocument();
    expect(screen.queryByText('Could not reach the relay. Try again.')).toBeNull();
  });

  it('from the list after a Refresh that shows the next allowance: same id, same seenN, repeat closes the row and says the earlier renewal went through', async () => {
    let currentN = 1;
    let open = [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Note' }];
    let calls = 0;
    const overview: AdminOverviewResponse = {
      refreshedAtMs: NOW,
      meters: {
        drafting: { used: 3_000_000, ceiling: 20_000_000 },
        ik: { used: 1_500_000, ceiling: 20_000_000 },
        dictation: { used: 300, ceiling: 12_000 },
      },
      paused: { drafting: false, ik: false, dictation: false },
      audit: [], advocates: [],
    };
    const errors: AdminErrorsResponse = { days: [] };
    const client: AdminClient = {
      nonce: vi.fn(), overview: vi.fn(() => ok(overview)), previewBonus: vi.fn(), giveBonus: vi.fn(),
      pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
      signOut: vi.fn(() => Promise.resolve()),
    };
    const { later, renewPeriod } = makeLater({
      spend: () => ok(spendOf(currentN)),
      renewPeriod: () => {
        calls += 1;
        if (calls === 1) return Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' });
        open = [];
        return ok({ result: 'repeat', before: null, after: periodOf(2) });
      },
    });
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    later.errors = vi.fn(() => ok(errors));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(LIST_UNKNOWN_TEXT);
    const first = renewPeriod.mock.calls[0]?.[0] as { idempotencyId: string; seenN: number };
    expect(first.seenN).toBe(1);

    // Refresh reads the overview (dropping kept ids) and the figures again, now showing n = 2.
    currentN = 2;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(later.moreRequests).toHaveBeenCalledTimes(2));
    const again = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(again).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const second = renewPeriod.mock.calls[1]?.[0] as { idempotencyId: string; seenN: number };
    expect(second.idempotencyId).toBe(first.idempotencyId);
    expect(second.seenN).toBe(1);
    // Decision (bug 58): a repeat proves the earlier renewal was applied; the list says so too and never shows it
    // as a new renewal this press made.
    expect(await screen.findByText(RENEWAL_WENT_THROUGH_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Requests for more (0)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Renew for ${ASKER}` })).toBeNull();
  });
});

describe('a renewal with no number read sends nothing', () => {
  it('the list says the figures must be read first, never that the allowance changed', async () => {
    const overview: AdminOverviewResponse = {
      refreshedAtMs: NOW,
      meters: {
        drafting: { used: 3_000_000, ceiling: 20_000_000 },
        ik: { used: 1_500_000, ceiling: 20_000_000 },
        dictation: { used: 300, ceiling: 12_000 },
      },
      paused: { drafting: false, ik: false, dictation: false },
      audit: [], advocates: [],
    };
    const errors: AdminErrorsResponse = { days: [] };
    const client: AdminClient = {
      nonce: vi.fn(), overview: vi.fn(() => ok(overview)), previewBonus: vi.fn(), giveBonus: vi.fn(),
      pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
      signOut: vi.fn(() => Promise.resolve()),
    };
    const { later, renewPeriod } = makeLater();
    later.spend = vi.fn(async (): Promise<AdminCall<AdminSpendResponse>> => (
      { ok: false, kind: 'refused', status: 500, code: 'internal' }
    ));
    later.moreRequests = vi.fn(() => ok({
      rows: [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more drafts' }],
    }));
    later.errors = vi.fn(() => ok(errors));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(FIGURES_TEXT);
    expect(screen.getByRole('alert')).not.toHaveTextContent('This allowance has changed');
    expect(renewPeriod).not.toHaveBeenCalled();
  });
});

describe('a Refresh mark drops only the ids kept before it was sent', () => {
  it('keeps an id kept after the mark and drops an id kept before it', () => {
    const pending = createPendingStore();
    pending.keep('before', 'id-before');
    const mark = pending.mark();
    pending.keep('after', 'id-after');
    pending.settleBefore(mark);
    expect(pending.get('before')).toBeNull();
    expect(pending.get('after')).toBe('id-after');
  });
});
