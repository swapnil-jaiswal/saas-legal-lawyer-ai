// Piece S4A-4: the case diary panel. Closed by default, the draft's own next date and note drawn first and read only,
// entries newest first, and every change through the caller's own callback.
//
// Expects export CaseDiaryPanel (apps/web/src/features/diary/CaseDiaryPanel.tsx) taking CaseDiaryPanelProps from the
// same file. Words on the screen: a button "Case diary" that opens the panel (aria-expanded), a list named "Case diary
// entries", a line "No diary entries yet." when it is empty, a button "Add an entry", and in every entry a date box
// "Date of hearing", a text box "Order in short", a date box "Next date", a text box "Court or judge", a text box
// "What is to be done" and a button "Delete". The entry whose id is undoableId also has a button "Undo delete". The
// draft's own values stand in a first row with the words "Next date and note saved with the draft" and no input.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import type { CaseDiaryPanelProps } from './CaseDiaryPanel';

const modPath = './CaseDiaryPanel';
const { CaseDiaryPanel } = (await import(/* @vite-ignore */ modPath)) as { CaseDiaryPanel: ComponentType<CaseDiaryPanelProps> };

const T1 = '2030-01-10T10:00:00.000Z';
const T2 = '2030-01-10T10:00:01.000Z';

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20', courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit', createdAt: T1, updatedAt: T1, removedAt: null, ...over,
});

const EMPTY_INPUT = { hearingDate: null, orderNote: '', nextDate: null, courtOrJudge: '', toDo: '' };

function setup(over: Partial<CaseDiaryPanelProps> = {}) {
  const props: CaseDiaryPanelProps = {
    entries: [entry()],
    legacy: { nextDate: '2026-03-01', orderNote: 'Last order noted on the list.' },
    undoableId: null,
    onAdd: vi.fn(),
    onChange: vi.fn(),
    onRemove: vi.fn(),
    onUndo: vi.fn(),
    ...over,
  };
  const view = render(<CaseDiaryPanel {...props} />);
  return { props, view };
}

const open = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
};

const rows = (): HTMLElement[] => within(screen.getByRole('list', { name: 'Case diary entries' })).getAllByRole('listitem');

describe('CaseDiaryPanel', () => {
  it('is closed by default, so nothing on the Entry tab moves until it is opened', () => {
    setup();
    const toggle = screen.getByRole('button', { name: 'Case diary' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Case diary entries' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Order in short' })).not.toBeInTheDocument();
  });

  it('opens on a press and closes again', async () => {
    setup();
    await open();
    expect(screen.getByRole('button', { name: 'Case diary' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list', { name: 'Case diary entries' })).toBeInTheDocument();
    await open();
    expect(screen.queryByRole('list', { name: 'Case diary entries' })).not.toBeInTheDocument();
  });

  it('draws the draft own next date and note as the first row, with no input to rewrite them', async () => {
    setup();
    await open();
    const first = rows()[0]!;
    expect(within(first).getByText('Next date and note saved with the draft')).toBeInTheDocument();
    expect(first.textContent).toContain('2026-03-01');
    expect(first.textContent).toContain('Last order noted on the list.');
    expect(within(first).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(first).queryAllByRole('button', { name: 'Delete' })).toHaveLength(0);
  });

  it('draws no legacy row when the draft holds neither a next date nor a note', async () => {
    setup({ legacy: { nextDate: null, orderNote: '   ' } });
    await open();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).not.toContain('Next date and note saved with the draft');
  });

  it('shows the entries with their words, and hides a removed one', async () => {
    setup({ entries: [entry({ id: 'e1', hearingDate: '2026-04-02' }), entry({ id: 'e2', hearingDate: '2026-06-11',
      orderNote: 'Evidence taken.', nextDate: '2026-07-30' }), entry({ id: 'e3', removedAt: T2, updatedAt: T2 })] });
    await open();
    const live = rows().slice(1);
    expect(live).toHaveLength(2);
    expect(live[0]!.textContent).toContain('Evidence taken.');
    expect(live[1]!.textContent).toContain('Matter adjourned.');
    expect(screen.getAllByText('Matter adjourned.')).toHaveLength(1);
  });

  it('says so when there is no entry at all', async () => {
    setup({ entries: [], legacy: { nextDate: null, orderNote: '' } });
    await open();
    expect(screen.getByText('No diary entries yet.')).toBeInTheDocument();
  });

  it('adds an empty entry and lets the workspace name it', async () => {
    const p = setup({ entries: [] });
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Add an entry' }));
    expect(p.props.onAdd).toHaveBeenCalledTimes(1);
    expect(p.props.onAdd).toHaveBeenCalledWith(EMPTY_INPUT);
  });

  it('hands each typed value to onChange for its own entry, one field at a time', async () => {
    const p = setup();
    await open();
    const row = rows()[1]!;
    const note = within(row).getByRole('textbox', { name: 'Order in short' });
    await userEvent.clear(note);
    await userEvent.type(note, 'Adjourned to 20 May');
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { orderNote: 'Adjourned to 20 May' });

    fireEvent.change(within(row).getByLabelText('Next date'), { target: { value: '2026-06-01' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { nextDate: '2026-06-01' });
    fireEvent.change(within(row).getByLabelText('Next date'), { target: { value: '' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { nextDate: null });

    fireEvent.change(within(row).getByLabelText('Date of hearing'), { target: { value: '2026-04-09' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { hearingDate: '2026-04-09' });
    fireEvent.change(within(row).getByLabelText('Date of hearing'), { target: { value: '' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { hearingDate: null });

    fireEvent.change(within(row).getByLabelText('Court or judge'), { target: { value: 'The Registrar' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { courtOrJudge: 'The Registrar' });

    fireEvent.change(within(row).getByLabelText('What is to be done'), { target: { value: 'Serve notice' } });
    expect(p.props.onChange).toHaveBeenLastCalledWith('e1', { toDo: 'Serve notice' });
  });

  it('keeps the typed text inside the box limit of the note', async () => {
    setup();
    await open();
    const note = within(rows()[1]!).getByRole('textbox', { name: 'Order in short' });
    expect(Number(note.getAttribute('maxlength'))).toBe(280);
  });

  it('removes an entry and offers one step of undo', async () => {
    const p = setup();
    await open();
    await userEvent.click(within(rows()[1]!).getByRole('button', { name: 'Delete' }));
    expect(p.props.onRemove).toHaveBeenCalledWith('e1');
    expect(screen.queryByRole('button', { name: 'Undo delete' })).not.toBeInTheDocument();
  });

  it('offers undo only for the entry the caller names, and brings it back through onUndo', async () => {
    const p = setup({ undoableId: 'e1' });
    await open();
    const undo = screen.getByRole('button', { name: 'Undo delete' });
    await userEvent.click(undo);
    expect(p.props.onUndo).toHaveBeenCalledWith('e1');
  });

  it('says that the saved entries stay with the draft and that dictated speech goes to Cloudflare', async () => {
    setup();
    await open();
    const notice = screen.getByRole('note');
    expect(notice.textContent).toContain('your own Drive');
    expect(notice.textContent).toContain('The saved text is not sent to the service.');
    expect(notice.textContent).toContain("Speech you dictate into them is sent through Arzi's server to Cloudflare's speech service");
    expect(notice.textContent).not.toContain('never sent to the service');
  });

  it('gives every box and label a unique id, and reaches every control from the keyboard', async () => {
    setup({ undoableId: 'e1' });
    await open();
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const element of [screen.getByRole('button', { name: 'Case diary' }),
      within(rows()[1]!).getByRole('textbox', { name: 'Order in short' }),
      within(rows()[1]!).getByRole('button', { name: 'Delete' }),
      screen.getByRole('button', { name: 'Add an entry' })]) {
      expect(element).not.toHaveAttribute('tabindex', '-1');
    }
    screen.getByRole('button', { name: 'Case diary' }).focus();
    await userEvent.tab();
    expect(document.activeElement).not.toBe(document.body);
  });
});
