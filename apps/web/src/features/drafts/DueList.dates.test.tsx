// The Due Dates sheet keeps what is typed (review 15). Each change is written through onUpdateMeta as it is made, as
// the Drafts list's form does, so the system Back and Close lose nothing; a write that is not stored keeps the sheet
// open with the typed values and says so, with Try again. "Change dates" opens the same sheet on a row that already
// has a date or a hearing. While the sheet is open its row keeps its place, so a date written from the sheet never
// unmounts the button the sheet returns to.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { DueList } from './DueList';
import { useDueDatesPending } from './dueDatesPending';
import type { DraftDatesPatch } from './DraftDatesFields';
import { isSheetEntry } from '../../app/navHistory';

const meta = (id: string, title: string, dueDate: string | null, nextDate: string | null = null): DraftMeta => ({
  id, title, status: 'in_progress', dueDate, urgent: false, nextDate, orderNote: '', paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1,
  deleted: false,
});

const TODAY = '2026-12-12';
const STATUSES: readonly DraftStatus[] = ['in_progress', 'filed'];
const NOTE = 'Invented order: reply in two weeks';
const NOT_SAVED = 'These dates were not saved. They are still in the boxes: try again before you close.';
const START: readonly DraftMeta[] = [
  meta('d1', 'Invented dated plea', '2026-12-14'),
  meta('d2', 'Invented undated plea', null),
  meta('d3', 'Invented hearing plea', null, '2026-12-30'),
];
const noOpen = vi.fn();

type Write = (id: string, patch: DraftDatesPatch) => Promise<boolean>;

/** The shell's part: the list's rows, changed only by a write that is stored, as useDrafts reloads them. */
const Harness = ({ write }: { write: Write }) => {
  const [rows, setRows] = useState<readonly DraftMeta[]>(START);
  const update = async (id: string, patch: DraftDatesPatch): Promise<boolean> => {
    const stored = await write(id, patch);
    if (stored) setRows((before) => before.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    return stored;
  };
  return <DueList items={[...rows]} today={TODAY} onOpen={noOpen} onUpdateMeta={update} statuses={STATUSES} />;
};

/**
 * The shell with its view switch: the holder of typed dates sits above it, as App holds it, keyed by the account in
 * front. "Settings" unmounts the Due list, as the shell's other views do.
 */
const Shell = ({ write, account = 'account-a' }: { write: Write; account?: string }) => {
  const [rows, setRows] = useState<readonly DraftMeta[]>(START);
  const [view, setView] = useState<'due' | 'settings'>('due');
  const update = async (id: string, patch: DraftDatesPatch): Promise<boolean> => {
    const stored = await write(id, patch);
    if (stored) setRows((before) => before.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    return stored;
  };
  const pending = useDueDatesPending(account, update);
  return (
    <>
      <button type="button" onClick={() => setView('due')}>Go to Due</button>
      <button type="button" onClick={() => setView('settings')}>Go to Settings</button>
      {view === 'due' ? (
        <DueList items={[...rows]} today={TODAY} onOpen={noOpen} onUpdateMeta={update} statuses={STATUSES} pending={pending} />
      ) : <p>Settings view</p>}
    </>
  );
};
// Review 17 (changed on purpose): the row's word is short, and the full sentence is read as its description.
const ROW_NOT_SAVED = 'Not saved';
const ROW_NOT_SAVED_SENTENCE = 'Not saved — open to try again';

const sectionOf = (heading: string): HTMLElement => {
  const section = screen.getByRole('heading', { name: heading }).closest('section');
  if (section === null) throw new Error(`no section for ${heading}`);
  return section;
};
const noteBox = (sheet: HTMLElement): HTMLElement => within(sheet).getByLabelText(/^Note/);

// Below 1024 px the sheet is full-screen and takes a history entry: the system Back closes it.
const NARROW_LIST = {
  matches: false, media: '', onchange: null, addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
} as unknown as MediaQueryList;
const NARROW = (() => NARROW_LIST) as typeof window.matchMedia;
const ORIGINAL_MEDIA = (window as unknown as Record<string, unknown>).matchMedia;

beforeEach(() => {
  (window as unknown as Record<string, unknown>).matchMedia = NARROW;
  window.history.replaceState(null, '', '#/due');
});

afterEach(async () => {
  cleanup();
  await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  (window as unknown as Record<string, unknown>).matchMedia = ORIGINAL_MEDIA;
  noOpen.mockClear();
});

describe('Due Dates sheet: nothing typed is lost', () => {
  it('keeps an order note through the system Back: it is written, and there when the sheet opens again', async () => {
    const write = vi.fn<Write>(async () => true);
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog', { name: 'Dates: Invented undated plea' });
    await userEvent.type(noteBox(sheet), NOTE);
    expect(noteBox(sheet)).toHaveValue(NOTE);

    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(true));
    act(() => { window.history.back(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(write).toHaveBeenLastCalledWith('d2', { orderNote: NOTE }));

    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const again = screen.getByRole('dialog', { name: 'Dates: Invented undated plea' });
    expect(noteBox(again)).toHaveValue(NOTE);
    expect(noOpen).not.toHaveBeenCalled();
  }, 20000);

  it('keeps the sheet open with the typed values when a write is not stored, says so, and Try again stores them', async () => {
    let answer = false;
    const write = vi.fn<Write>(async () => answer);
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(noteBox(sheet), { target: { value: NOTE } });
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent(NOT_SAVED);
    expect(noteBox(sheet)).toHaveValue(NOTE);
    expect(screen.getByRole('dialog')).toBe(sheet);
    expect(within(sheet).getByRole('status')).not.toHaveTextContent('Saved');

    answer = true;
    await userEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(sheet).queryByRole('alert')).toBeNull());
    expect(write).toHaveBeenLastCalledWith('d2', { orderNote: NOTE });
    expect(within(sheet).getByRole('status')).toHaveTextContent('Saved');
    expect(noteBox(sheet)).toHaveValue(NOTE);
  });

  it('treats a write that throws as not stored', async () => {
    const write = vi.fn<Write>(async () => { throw new Error('store unavailable'); });
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(noteBox(sheet), { target: { value: NOTE } });
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(noteBox(sheet)).toHaveValue(NOTE);
  });

  it('opens the sheet again with the typed values when a write still on its way after Close is not stored', async () => {
    let refuse: (stored: boolean) => void = () => undefined;
    const write = vi.fn<Write>(() => new Promise<boolean>((resolve) => { refuse = resolve; }));
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(noteBox(sheet), { target: { value: NOTE } });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => { refuse(false); });
    const back = await screen.findByRole('dialog', { name: 'Dates: Invented undated plea' });
    expect(noteBox(back)).toHaveValue(NOTE);
    expect(within(back).getByRole('alert')).toHaveTextContent(NOT_SAVED);
  });

  it('writes one change at a time, in the order typed, each with everything typed so far', async () => {
    const pending: ((stored: boolean) => void)[] = [];
    const write = vi.fn<Write>(() => new Promise<boolean>((resolve) => { pending.push(resolve); }));
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(noteBox(sheet), { target: { value: 'Invented' } });
    fireEvent.change(noteBox(sheet), { target: { value: 'Invented order' } });
    fireEvent.change(within(sheet).getByLabelText(/^Next date/), { target: { value: '2026-12-21' } });
    // The note shows what was typed, not the row's older value, while the first write is on its way.
    expect(noteBox(sheet)).toHaveValue('Invented order');
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenLastCalledWith('d2', { orderNote: 'Invented' });
    await act(async () => { pending[0]!(true); });
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write).toHaveBeenLastCalledWith('d2', { orderNote: 'Invented order', nextDate: '2026-12-21', nextDateFrom: 'advocate' });
    await act(async () => { pending[1]!(true); });
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('keeps the row in its place while the sheet is open, then moves it to its group with the focus on its title', async () => {
    const write = vi.fn<Write>(async () => true);
    render(<Harness write={write} />);
    const add = within(sectionOf('No date set')).getByRole('button', { name: 'Add date' });
    await userEvent.click(add);
    const sheet = screen.getByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText(/^Due date/), { target: { value: '2026-12-15' } });
    await waitFor(() => expect(write).toHaveBeenCalledWith('d2', { dueDate: '2026-12-15' }));
    await waitFor(() => expect(within(sheet).getByRole('status')).toHaveTextContent('Saved'));
    // The sheet is still open, and the button that opened it is still in the document, now reading Change dates.
    expect(screen.getByRole('dialog')).toBe(sheet);
    expect(add).toBeInTheDocument();
    expect(add).toHaveTextContent('Change dates');
    expect(within(sectionOf('No date set')).getByText('Invented undated plea')).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: 'No date set' })).toBeNull();
    const title = within(sectionOf('This week')).getByRole('button', { name: 'Invented undated plea' });
    await waitFor(() => expect(title).toHaveFocus());
  });

  it('offers Change dates on a row with a date and on a row with only a hearing, opening the same sheet', async () => {
    const write = vi.fn<Write>(async () => true);
    render(<Harness write={write} />);
    for (const [title, due, next] of [
      ['Invented dated plea', '2026-12-14', ''],
      ['Invented hearing plea', '', '2026-12-30'],
    ] as const) {
      const row = screen.getByRole('button', { name: title }).closest('li')!;
      const change = within(row).getByRole('button', { name: 'Change dates' });
      expect(change).toHaveAccessibleDescription(title);
      // Item 6 (changed on purpose): 44 px on a laptop, 48 px on a phone (--tap-target).
      expect(change.style.minHeight).toBe('var(--tap-target, 44px)');
      await userEvent.click(change);
      const sheet = screen.getByRole('dialog', { name: `Dates: ${title}` });
      expect(within(sheet).getByLabelText(/^Due date/)).toHaveValue(due);
      expect(within(sheet).getByLabelText(/^Next date/)).toHaveValue(next);
      await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' })).toBeInTheDocument();
    expect(noOpen).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('offers no Change dates without a way to write, as before: a dated row opens only by its title', () => {
    render(<DueList items={[...START]} today={TODAY} onOpen={noOpen} />);
    expect(screen.queryByRole('button', { name: 'Change dates' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Add date' })).toHaveLength(1);
  });
});

describe('Due Dates held above the view switch: Back and a move away lose nothing', () => {
  // Back closes the sheet, Settings unmounts the list, and only then the write fails.
  const typeThenLeave = async (): Promise<(stored: boolean) => void> => {
    let answer: (stored: boolean) => void = () => undefined;
    const write = vi.fn<Write>(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    render(<Shell write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog', { name: 'Dates: Invented undated plea' });
    fireEvent.change(noteBox(sheet), { target: { value: NOTE } });
    await waitFor(() => expect(write).toHaveBeenCalledWith('d2', { orderNote: NOTE }));
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(true));
    act(() => { window.history.back(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Go to Settings' }));
    expect(screen.getByText('Settings view')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No date set' })).toBeNull();
    return (stored) => answer(stored);
  };

  it('keeps a delayed failed write after Back and a move away: the row says so, and Dates shows the note and Try again', async () => {
    const answer = await typeThenLeave();
    await act(async () => { answer(false); });
    // Nothing opens on Settings, and nothing opens by itself on the way back to Due.
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Go to Due' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const rowButton = within(sectionOf('No date set')).getByRole('button', { name: ROW_NOT_SAVED });
    expect(rowButton).toHaveAccessibleDescription(`Invented undated plea ${ROW_NOT_SAVED_SENTENCE}`);
    expect(rowButton).toHaveTextContent(/^Not saved$/);
    // Item 6 (changed on purpose): 44 px on a laptop, 48 px on a phone (--tap-target).
    expect(rowButton.style.minHeight).toBe('var(--tap-target, 44px)');
    expect(within(sectionOf('No date set')).queryByRole('button', { name: 'Add date' })).toBeNull();

    await userEvent.click(rowButton);
    const sheet = screen.getByRole('dialog', { name: 'Dates: Invented undated plea' });
    expect(noteBox(sheet)).toHaveValue(NOTE);
    expect(within(sheet).getByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(within(sheet).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  }, 20000);

  it('stores the held note with Try again after coming back, and the row reads Add date again', async () => {
    let answerNow: (stored: boolean) => void = () => undefined;
    let calls = 0;
    const write = vi.fn<Write>(() => {
      calls += 1;
      if (calls === 1) return new Promise<boolean>((resolve) => { answerNow = resolve; });
      return Promise.resolve(true);
    });
    render(<Shell write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    fireEvent.change(noteBox(screen.getByRole('dialog')), { target: { value: NOTE } });
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(true));
    act(() => { window.history.back(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Go to Settings' }));
    await act(async () => { answerNow(false); });
    await userEvent.click(screen.getByRole('button', { name: 'Go to Due' }));
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: ROW_NOT_SAVED }));
    const sheet = screen.getByRole('dialog');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(sheet).queryByRole('alert')).toBeNull());
    expect(write).toHaveBeenLastCalledWith('d2', { orderNote: NOTE });
    expect(within(sheet).getByRole('status')).toHaveTextContent('Saved');
    expect(noteBox(sheet)).toHaveValue(NOTE);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ROW_NOT_SAVED })).toBeNull();
  }, 20000);

  it('lets go of the held values only when discarded: the stored values show again and nothing more is written', async () => {
    const answer = await typeThenLeave();
    await act(async () => { answer(false); });
    await userEvent.click(screen.getByRole('button', { name: 'Go to Due' }));
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: ROW_NOT_SAVED }));
    const sheet = screen.getByRole('dialog');
    expect(noteBox(sheet)).toHaveValue(NOTE);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Discard changes' }));
    expect(within(sheet).queryByRole('alert')).toBeNull();
    expect(noteBox(sheet)).toHaveValue('');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' })).toBeInTheDocument();
  }, 20000);

  it('never shows one account the values held for another', async () => {
    let answer: (stored: boolean) => void = () => undefined;
    const write = vi.fn<Write>(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    const { rerender } = render(<Shell write={write} account="account-a" />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    fireEvent.change(noteBox(screen.getByRole('dialog')), { target: { value: NOTE } });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await act(async () => { answer(false); });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: ROW_NOT_SAVED })).toBeInTheDocument();
    rerender(<Shell write={write} account="account-b" />);
    expect(screen.queryByRole('button', { name: ROW_NOT_SAVED })).toBeNull();
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    expect(noteBox(screen.getByRole('dialog'))).toHaveValue('');
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).toBeNull();
  }, 20000);

  it('says Change dates, not Add date, on a row given only a hearing while its write is on its way', async () => {
    const write = vi.fn<Write>(() => new Promise<boolean>(() => undefined));
    render(<Shell write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(/^Next date/), { target: { value: '2026-12-20' } });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    const row = screen.getByRole('button', { name: 'Invented undated plea' }).closest('li')!;
    expect(within(row).getByRole('button', { name: 'Change dates' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Add date' })).toBeNull();
  });
});

// Review 17, Major 3: Try again, then Discard changes before that retry comes back, could store the discarded note
// (retry stored) or bring the failure back with nothing typed behind it (retry failed). Discard now waits for the
// write on its way, saying Saving…, and is offered again only if that write was not stored.
describe('Due Dates: Discard waits for a Try again still on its way', () => {
  const failThenRetry = async (): Promise<{ write: ReturnType<typeof vi.fn<Write>>; sheet: HTMLElement; answer: (stored: boolean) => void }> => {
    const answers: ((stored: boolean) => void)[] = [];
    const write = vi.fn<Write>(() => new Promise<boolean>((resolve) => { answers.push(resolve); }));
    render(<Harness write={write} />);
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(noteBox(sheet), { target: { value: NOTE } });
    await act(async () => { answers[0]!(false); });
    expect(within(sheet).getByRole('alert')).toHaveTextContent(NOT_SAVED);
    const discard = within(sheet).getByRole('button', { name: 'Discard changes' });
    expect(discard).toBeEnabled();
    expect(within(sheet).getByRole('status')).toHaveTextContent('');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith('d2', { orderNote: NOTE });
    // The retry is on its way: Discard is held, and the sheet says why.
    expect(discard).toBeDisabled();
    expect(within(sheet).getByRole('status')).toHaveTextContent('Saving…');
    expect(discard).toHaveAccessibleDescription('Saving…');
    await userEvent.click(discard);
    expect(noteBox(sheet)).toHaveValue(NOTE);
    expect(within(sheet).getByRole('alert')).toHaveTextContent(NOT_SAVED);
    return { write, sheet, answer: (stored) => answers[1]!(stored) };
  };

  it('retry not stored: the note and the failure stay, Discard is offered again, and then lets go with nothing written', async () => {
    const { write, sheet, answer } = await failThenRetry();
    await act(async () => { answer(false); });
    expect(within(sheet).getByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(noteBox(sheet)).toHaveValue(NOTE);
    expect(within(sheet).getByRole('status')).toHaveTextContent('');
    const discard = within(sheet).getByRole('button', { name: 'Discard changes' });
    expect(discard).toBeEnabled();
    expect(discard).not.toHaveAccessibleDescription('Saving…');
    await userEvent.click(discard);
    expect(within(sheet).queryByRole('alert')).toBeNull();
    expect(noteBox(sheet)).toHaveValue('');
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(write).toHaveBeenCalledTimes(2);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    const row = within(sectionOf('No date set')).getByRole('button', { name: 'Add date' });
    expect(row).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ROW_NOT_SAVED })).toBeNull();
  });

  it('retry stored: the note is kept as stored, Saved is said, and there is nothing left to discard', async () => {
    const { write, sheet, answer } = await failThenRetry();
    await act(async () => { answer(true); });
    await waitFor(() => expect(within(sheet).queryByRole('alert')).toBeNull());
    expect(within(sheet).queryByRole('button', { name: 'Discard changes' })).toBeNull();
    expect(within(sheet).getByRole('status')).toHaveTextContent('Saved');
    expect(noteBox(sheet)).toHaveValue(NOTE);
    expect(write).toHaveBeenCalledTimes(2);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('button', { name: ROW_NOT_SAVED })).toBeNull();
    await userEvent.click(within(sectionOf('No date set')).getByRole('button', { name: 'Add date' }));
    expect(noteBox(screen.getByRole('dialog'))).toHaveValue(NOTE);
  });
});

// With the Dates sheet open, save 24 December, another tab saves 25 December, then toggle Urgent in the first sheet.
// The toggle sends Urgent alone: the stored 25 December stays, and nothing else in the list changes.
describe('Due Dates: a stored date is not written back over a newer one saved from another tab', () => {
  const elsewhere: { change: (id: string, patch: Partial<DraftMeta>) => void } = { change: () => undefined };
  const TwoTabs = ({ write }: { write: Write }) => {
    const [rows, setRows] = useState<readonly DraftMeta[]>(START);
    elsewhere.change = (id, patch) => setRows((before) => before.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    const update = async (id: string, patch: DraftDatesPatch): Promise<boolean> => {
      const stored = await write(id, patch);
      if (stored) setRows((before) => before.map((row) => (row.id === id ? { ...row, ...patch } : row)));
      return stored;
    };
    return (
      <>
        <DueList items={[...rows]} today={TODAY} onOpen={noOpen} onUpdateMeta={update} statuses={STATUSES} />
        <output data-testid="stored">
          {rows.map((row) => `${row.id}:${row.dueDate ?? ''}:${row.urgent ? 'urgent' : 'plain'}`).join('|')}
        </output>
      </>
    );
  };

  it('keeps 25 December and sends only Urgent when Urgent is toggled', async () => {
    const write = vi.fn<Write>(async () => true);
    render(<TwoTabs write={write} />);
    const row = screen.getByRole('button', { name: 'Invented dated plea' }).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Change dates' }));
    const sheet = screen.getByRole('dialog', { name: 'Dates: Invented dated plea' });
    fireEvent.change(within(sheet).getByLabelText(/^Due date/), { target: { value: '2026-12-24' } });
    await waitFor(() => expect(write).toHaveBeenCalledWith('d1', { dueDate: '2026-12-24' }));
    await waitFor(() => expect(within(sheet).getByRole('status')).toHaveTextContent('Saved'));
    expect(screen.getByTestId('stored')).toHaveTextContent('d1:2026-12-24:plain');

    // Another tab stores 25 December while this sheet is still open.
    act(() => { elsewhere.change('d1', { dueDate: '2026-12-25' }); });
    expect(screen.getByTestId('stored')).toHaveTextContent('d1:2026-12-25:plain');

    await userEvent.click(within(sheet).getByLabelText(/^Urgent/));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write).toHaveBeenLastCalledWith('d1', { urgent: true });
    // The date saved elsewhere is untouched, and no other row changed.
    expect(screen.getByTestId('stored')).toHaveTextContent('d1:2026-12-25:urgent');
    expect(screen.getByTestId('stored')).toHaveTextContent('|d2::plain|d3::plain');
    expect(within(sheet).getByRole('status')).toHaveTextContent('Saved');
  }, 20000);
});
