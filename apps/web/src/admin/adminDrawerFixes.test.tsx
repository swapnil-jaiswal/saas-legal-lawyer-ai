// Q-DRAWER: buttons that go dead in the drawer's children. A child whose parent answers at once, without going busy
// and with the same error text as before, frees itself; a 409 renewal reads the figures again; after a lost reset or
// limits save and a Refresh the form is usable again; Escape closes one open question only and keeps what was typed.
// Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { CapsForm, type CapsValues } from './CapsForm';
import { PeriodCard, type PeriodInfo } from './PeriodCard';
import { ResetCounter } from './ResetCounter';
import { createPendingStore, openRenewals, PENDING_CHANGE_TEXT } from './adminPending';

const EMAIL = 'advocate@example.com';
const OTHER = ['second', 'advocate'].join('-') + '@' + 'example.com';
const UUID = /^[0-9a-f-]{36}$/;
const FIGURES_TEXT = 'The spending figures must be read first. Refresh and try again.';
const ID_ERROR = 'This browser cannot generate a safe request id. Use a current browser and try again.';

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
  notSplitMicroUsd: 0, days: [], periods: [entryOf(EMAIL, n), entryOf(OTHER, 1)],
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
    setNote: vi.fn(() => ok({ result: 'applied', before: { text: '' }, after: { text: 'Court 32' } })) as never,
  };
  return { later, spend, renewPeriod, setAdvocatePlan, resetCounter };
};

const renderDrawer = (later: AdminLaterClient, extra: Record<string, unknown> = {}) =>
  render(
    <AdvocateDrawer row={ROW} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
      laterClient={later} {...extra} />,
  );

const capsForm = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Safety limits' })).closest('.caps-form') as HTMLElement;

const periodCard = async (): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;

describe('Q-DRAWER 1: a child frees itself when the parent answers at once without going busy', () => {
  it('PeriodCard: the same error twice leaves both Renew buttons on and a second press sends again', async () => {
    const onRenew = vi.fn(() => false);
    const period: PeriodInfo = {
      startMs: Date.UTC(2030, 0, 1), spentMicroUsd: 1_000_000, drafts: 2, day: 7, activeDays: 2,
      ended: null, endedMs: null,
    };
    render(
      <PeriodCard email={EMAIL} period={period} plan={{ microUsd: 25_000_000, drafts: 100, days: 30 }}
        autoRenew={false} busy={false} error={FIGURES_TEXT} onRenew={onRenew} />,
    );
    for (let i = 1; i <= 2; i += 1) {
      await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renew' }));
      expect(onRenew).toHaveBeenCalledTimes(i);
      expect(screen.getByRole('button', { name: 'Renew' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Renew with changes' })).toBeEnabled();
    }
  });

  it('the drawer: while a renewal of the list is on its way, Renew says so twice, sends nothing and stays usable', async () => {
    const pending = createPendingStore();
    openRenewals(pending).set(EMAIL, { key: 'renew|other', id: 'x', seenN: 1, inFlight: true });
    const { later, renewPeriod } = makeLater();
    renderDrawer(later, { pending });
    const card = await periodCard();
    for (let i = 1; i <= 2; i += 1) {
      await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
        .getByRole('button', { name: 'Renew' }));
      expect(await within(card).findByText(PENDING_CHANGE_TEXT)).toBeInTheDocument();
      expect(within(card).getByRole('button', { name: 'Renew' })).toBeEnabled();
    }
    expect(renewPeriod).not.toHaveBeenCalled();
  });

  it('the drawer: making an id fails twice and the renewal buttons stay usable', async () => {
    // The drawer's own path: making an id throws each time, the error text does not change.
    const newId = vi.fn(() => { throw new Error('no crypto'); });
    const { later, renewPeriod } = makeLater();
    renderDrawer(later, { newId });
    const card = await periodCard();
    for (let i = 1; i <= 2; i += 1) {
      await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
        .getByRole('button', { name: 'Renew' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(ID_ERROR);
      expect(newId).toHaveBeenCalledTimes(i);
      expect(within(card).getByRole('button', { name: 'Renew' })).toBeEnabled();
    }
    expect(renewPeriod).not.toHaveBeenCalled();
  });

  it('ResetCounter: the same parent error twice leaves Reset counter able to ask again', async () => {
    const onReset = vi.fn(() => false);
    render(
      <ResetCounter email={EMAIL} counters={[{ id: 'day_drafts', name: 'Drafts in one day' }]}
        busy={false} error={PENDING_CHANGE_TEXT} done={null} onReset={onReset} />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Drafts in one day' }));
    for (let i = 1; i <= 2; i += 1) {
      await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
      const dialog = screen.getByRole('dialog', { name: 'Confirm reset counter' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, reset' }));
      expect(onReset).toHaveBeenCalledTimes(i);
      expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Reset counter' })).toBeEnabled();
    }
  });

  it('CapsForm: an onSave that answers false at once leaves the form able to save again', async () => {
    const values: CapsValues = {
      perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 9_000_000,
      draftsPerDay: 10, autoRenew: false,
    };
    const onSave = vi.fn(() => false);
    render(
      <CapsForm who={EMAIL} values={values} defaults={values} own={[]} busy={false} error={PENDING_CHANGE_TEXT}
        onSave={onSave} onBackToDefault={vi.fn()} />,
    );
    const drafts = screen.getByLabelText('Drafts in one day (India time)');
    fireEvent.change(drafts, { target: { value: '7' } });
    for (let i = 1; i <= 2; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      const dialog = screen.getByRole('dialog', { name: 'Confirm safety limits' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, save these changes' }));
      expect(onSave).toHaveBeenCalledTimes(i);
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    }
  });
});

describe('Q-DRAWER 2: a 409 renewal reads the figures again', () => {
  it('reads the spend again after a 409, keeps the message, and the next press carries the new number', async () => {
    let n = 4;
    let renews = 0;
    const { later, spend, renewPeriod } = makeLater({
      spend: () => ok(spendOf(n)),
      renewPeriod: () => {
        renews += 1;
        if (renews === 1) {
          n = 5; // the allowance changed on the relay while the page still showed n = 4
          return Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'refused', status: 409, code: 'bad_request' });
        }
        return ok({ result: 'applied', before: null, after: periodOf(6) });
      },
    });
    renderDrawer(later);
    const card = await periodCard();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(1));
    expect((renewPeriod.mock.calls[0]?.[0] as { seenN: number }).seenN).toBe(4);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This allowance has changed since the page was read. Refresh and look again.');
    await waitFor(() => expect(spend).toHaveBeenCalledTimes(2));
    expect(alert).toHaveTextContent('This allowance has changed since the page was read. Refresh and look again.');

    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Confirm renewal' }))
      .getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    expect((renewPeriod.mock.calls[1]?.[0] as { seenN: number }).seenN).toBe(5);
  });
});

describe('Q-DRAWER 3: after a lost reset or limits save and a Refresh the form is usable again', () => {
  it('reset: after the pending message twice and a Refresh, Reset counter asks again and sends a new id', async () => {
    const pendingStore = createPendingStore();
    let calls = 0;
    const { later, resetCounter } = makeLater({
      resetCounter: () => {
        calls += 1;
        if (calls === 1) return Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' });
        return ok({ result: 'applied', before: 3, after: 0 });
      },
    });
    renderDrawer(later, { pending: pendingStore });
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    const ask = (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    const yes = async (): Promise<void> => {
      const dialog = await screen.findByRole('dialog', { name: 'Confirm reset counter' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, reset' }));
    };
    await ask();
    await yes();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(resetCounter).toHaveBeenCalledTimes(1);
    const firstId = (resetCounter.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    // While the lost id is kept: the parent answers the pending words, twice.
    await ask();
    await yes();
    expect(await screen.findByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    await ask();
    await yes();
    expect(await screen.findByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(resetCounter).toHaveBeenCalledTimes(1);

    // The page's Refresh drops the kept id; the form must ask and send again, with a new id.
    pendingStore.settleAll();
    await ask();
    await yes();
    await waitFor(() => expect(resetCounter).toHaveBeenCalledTimes(2));
    const secondId = (resetCounter.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(secondId).toMatch(UUID);
    expect(secondId).not.toBe(firstId);
    expect(await screen.findByText('Drafts in one day is back to zero.')).toBeInTheDocument();
  });

  it('limits: after a lost save and a Refresh, Save asks and sends again with a new id', async () => {
    const pendingStore = createPendingStore();
    let calls = 0;
    const { later, setAdvocatePlan } = makeLater({
      setAdvocatePlan: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve<AdminCall<unknown>>({ ok: false, kind: 'network' })
          : ok({ result: 'applied', before: {}, after: { draftsPerDay: 7 } });
      },
    });
    renderDrawer(later, { pending: pendingStore });
    const form = await capsForm();
    const input = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(input);
    await userEvent.type(input, '7');
    const save = async (): Promise<void> => {
      await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
      const dialog = await screen.findByRole('dialog', { name: 'Confirm safety limits' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, save these changes' }));
    };
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    expect(setAdvocatePlan).toHaveBeenCalledTimes(1);
    const firstId = (setAdvocatePlan.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    pendingStore.settleAll(); // the page's Refresh
    await save();
    await waitFor(() => expect(setAdvocatePlan).toHaveBeenCalledTimes(2));
    const secondId = (setAdvocatePlan.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(secondId).toMatch(UUID);
    expect(secondId).not.toBe(firstId);
    expect(within(form).getByLabelText('Drafts in one day (India time)')).toHaveValue('7');
  });
});

describe('Q-DRAWER 4: Escape closes only one open question and keeps what was typed', () => {
  const typeElsewhere = async (): Promise<void> => {
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.type(screen.getByLabelText('Type the email to remove'), EMAIL);
    await userEvent.type(screen.getByLabelText('Note'), 'Court 32');
  };
  const expectElsewhereKept = (): void => {
    expect(screen.getByLabelText('Extra amount')).toHaveValue('3');
    expect(screen.getByLabelText('Type the email to remove')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('Note')).toHaveValue('Court 32');
  };

  it('renewal question: Escape closes only the question, keeps the drawer and typed values', async () => {
    const onClose = vi.fn();
    const { later, renewPeriod } = makeLater();
    renderDrawer(later, { onClose });
    const card = await periodCard();
    await typeElsewhere();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    expect(screen.getByRole('dialog', { name: 'Confirm renewal' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm renewal' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(renewPeriod).not.toHaveBeenCalled();
    expectElsewhereKept();
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Renew' })).toHaveFocus());
  });

  it('limits question: Escape closes only the question and keeps the typed limit', async () => {
    const onClose = vi.fn();
    const { later, setAdvocatePlan } = makeLater();
    renderDrawer(later, { onClose });
    const form = await capsForm();
    const drafts = within(form).getByLabelText('Drafts in one day (India time)');
    await userEvent.clear(drafts);
    await userEvent.type(drafts, '7');
    await typeElsewhere();
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('dialog', { name: 'Confirm safety limits' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm safety limits' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(setAdvocatePlan).not.toHaveBeenCalled();
    expect(drafts).toHaveValue('7');
    expectElsewhereKept();
    await waitFor(() => expect(within(form).getByRole('button', { name: 'Save' })).toHaveFocus());
  });

  it('reset question: Escape closes only the question and keeps the choice and typed values', async () => {
    const onClose = vi.fn();
    const { later, resetCounter } = makeLater();
    renderDrawer(later, { onClose });
    await userEvent.click(await screen.findByRole('radio', { name: 'Drafts in one day' }));
    await typeElsewhere();
    const ask = screen.getByRole('button', { name: 'Reset counter' });
    await userEvent.click(ask);
    expect(screen.getByRole('dialog', { name: 'Confirm reset counter' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(resetCounter).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Drafts in one day' })).toBeChecked();
    expectElsewhereKept();
    await waitFor(() => expect(ask).toHaveFocus());
  });

  it('give extra, remove and note: Escape with a question open keeps each typed value', async () => {
    const onClose = vi.fn();
    const { later } = makeLater();
    renderDrawer(later, { onClose });
    await periodCard();
    await typeElsewhere();
    // A question is open in the drawer; Escape takes only that question.
    const card = await periodCard();
    await userEvent.click(within(card).getByRole('button', { name: 'Renew' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm renewal' })).toBeNull();
    // Each of the three sections still holds what was typed, and the drawer is still open.
    expectElsewhereKept();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with two questions open, Escape closes the one that has the focus and leaves the other open', async () => {
    const onClose = vi.fn();
    const { later } = makeLater();
    renderDrawer(later, { onClose });
    const form = await capsForm();
    const drafts = within(form).getByLabelText('Drafts in one day (India time)');
    fireEvent.change(drafts, { target: { value: '7' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('dialog', { name: 'Confirm safety limits' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Drafts in one day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    const resetDialog = screen.getByRole('dialog', { name: 'Confirm reset counter' });
    expect(resetDialog).toBeInTheDocument();
    expect(within(resetDialog).getByRole('button', { name: 'Yes, reset' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm reset counter' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Confirm safety limits' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(drafts).toHaveValue('7');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Confirm safety limits' })).toBeNull();
    expect(screen.getByRole('dialog', { name: `Advocate ${EMAIL}` })).toBeInTheDocument();
  });
});
