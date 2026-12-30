// Piece FX5, Part B finding 6, the way the reviewer met it: the week was left open on Sunday 31 December 2023, the
// local date moved to Monday 1 January 2024, and focus and visibility events fired. The week still read 25 to 31
// December until another view was opened. Now the tracker and the week take one shared local day, read again on both
// events, so the week, the overdue list and the tracker agree without the advocate having to look somewhere else.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { IsoDate } from '@arzi/core/types';
import type { DraftStore } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const approvals = () => {
  const allowed = new Map<string, string>();
  const storage = {
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  };
  return createApprovalStore(storage);
};

/** The screen with a clock the test moves: `day` is what the app's today() reads. */
const renderOn = (store: DraftStore, day: () => IsoDate) => {
  let n = 0;
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={day}
      now={() => NOW}
      newId={() => `new-${n++}`}
      approval={approvals()}
    />,
  );
};

const goToDrafts = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

afterEach(() => {
  window.localStorage.clear();
});

describe('the shared local day of the tracker and the week', () => {
  it('moves the week and the tracker together when the day is read again overnight', async () => {
    let day: IsoDate = '2023-12-31';
    // Due on the Sunday of the week the screen opens in: that day is not overdue until Monday.
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented bail plea', dueDate: '2023-12-31' })]);
    renderOn(store, () => day);
    await goToDrafts();

    await userEvent.click(await screen.findByRole('button', { name: 'Week' }));
    expect(screen.getByText('Week of 25 Dec 2023 to 31 Dec 2023')).toBeInTheDocument();
    expect(screen.queryByText('Overdue drafts')).not.toBeInTheDocument();

    // Midnight passes while the week is open, and the advocate comes back to the window.
    day = '2024-01-01';
    act(() => {
      fireEvent(window, new Event('focus'));
      fireEvent(document, new Event('visibilitychange'));
    });

    // The same screen, no other view opened: the week is the week of the new day.
    expect(screen.getByText('Week of 1 Jan 2024 to 7 Jan 2024')).toBeInTheDocument();
    expect(screen.queryByText('Week of 25 Dec 2023 to 31 Dec 2023')).not.toBeInTheDocument();
    // The draft due on Sunday 31 December fell before the new Monday, so the week lists it as overdue.
    expect(screen.getByText('Overdue drafts')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);

    // The tracker takes the same day, so the row it shows is overdue there too.
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    expect(screen.getByText('Invented bail plea')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);
  });

  it('keeps the view and the filters the advocate chose when the day is read again', async () => {
    let day: IsoDate = '2024-01-03';
    const { store } = fakeStore([
      record({ id: 'd1', title: 'Invented bail plea', court: 'Invented District Court', dueDate: '2024-01-10' }),
      record({ id: 'd2', title: 'Invented stay plea', court: 'Invented Sessions Court', dueDate: '2024-01-11' }),
    ]);
    renderOn(store, () => day);
    await goToDrafts();

    await userEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    // The tracker's filters fold behind "Filters (0)" until opened (decision 13).
    await userEvent.click(within(screen.getByRole('region', { name: 'Filters' }))
      .getByRole('button', { name: 'Filters (0)' }));
    await userEvent.selectOptions(screen.getByLabelText('Court'), 'Invented District Court');
    expect(screen.queryByText('Invented stay plea')).not.toBeInTheDocument();

    // The week is the view the advocate chose, and the filter is the one they set.
    await userEvent.click(screen.getByRole('button', { name: 'Week' }));
    day = '2024-01-04';
    act(() => {
      fireEvent(window, new Event('focus'));
      fireEvent(document, new Event('visibilitychange'));
    });

    // The day is read again, and nothing the advocate chose was thrown away with it.
    expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    expect(screen.getByLabelText('Court')).toHaveValue('Invented District Court');
    expect(screen.getByText('Invented bail plea')).toBeInTheDocument();
    expect(screen.queryByText('Invented stay plea')).not.toBeInTheDocument();
  });

  it('leaves the day alone while the clock has not moved past midnight', async () => {
    const day: IsoDate = '2024-01-03';
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented bail plea', dueDate: '2024-01-10' })]);
    renderOn(store, () => day);
    await goToDrafts();
    await userEvent.click(await screen.findByRole('button', { name: 'Week' }));
    expect(screen.getByText('Week of 1 Jan 2024 to 7 Jan 2024')).toBeInTheDocument();

    act(() => {
      fireEvent(window, new Event('focus'));
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(screen.getByText('Week of 1 Jan 2024 to 7 Jan 2024')).toBeInTheDocument();
  });
});

// The open draft's "after today" check reads the app's live Indian day, not the clock frozen at the moment it was
// opened: a date that was after today yesterday is not after today once the day turns while the draft stays open.
describe('the open draft\'s date check follows the live Indian day', () => {
  const NOTICE = 'notice_tpa_106';
  const NOTICE_DATE = '2026-12-15';
  const AFTER_TODAY = 'This date is after today. Check it.';
  const fakeFetch = (async () =>
    new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch;

  it('clears the after-today message when the day moves at midnight while the draft is open', async () => {
    let day: IsoDate = '2026-12-14';
    const body = { ...emptyMatter(), docTypeId: NOTICE, dateValues: { notice_date: NOTICE_DATE } };
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: NOTICE }, body)]);
    render(
      <App
        auth={fakeAuth(sessionA).auth}
        relay={fakeRelay({ ok: true, data: meOk })}
        openStore={async () => store}
        deviceIdFor={() => DEVICE}
        startSync={fakeStartSync().startSync}
        clientId="test-client-id"
        today={() => day}
        now={() => NOW}
        newId={() => 'new-1'}
        approval={approvals()}
        workspace={{
          templates: [DEFAULT_TEMPLATE],
          relayBaseUrl: 'https://relay.example.com',
          getIdToken: () => sessionA.idToken,
          fetchImpl: fakeFetch,
        }}
      />,
    );
    await goToDrafts();
    await userEvent.click(await screen.findByRole('button', { name: 'Invented notice' }));
    expect(await screen.findByLabelText('Date of the notice')).toHaveValue(NOTICE_DATE);
    expect(screen.getByText(AFTER_TODAY)).toBeInTheDocument();

    // Midnight passes while the draft stays open, and the advocate comes back to the window.
    day = '2026-12-15';
    act(() => {
      fireEvent(window, new Event('focus'));
      fireEvent(document, new Event('visibilitychange'));
    });

    // The draft is still the same one, and its date is today now, so the message is gone without any input.
    expect(screen.getByLabelText('Date of the notice')).toHaveValue(NOTICE_DATE);
    expect(screen.queryByText(AFTER_TODAY)).not.toBeInTheDocument();
  });
});
