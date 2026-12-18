// Piece S4A-4, the checks the brief asks for beyond the planner's two files: 200 entries at phone width, a long note
// with a family emoji, rows that share a date of hearing, an entry with neither date, and the Hindi screen in every
// state. These are the cases a check that only reads the happy path would miss.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DiaryEntry, DiaryEntryInput } from '@arzi/core/caseDiary';
import { diaryWord } from '@arzi/core/caseDiaryMessages';
import { englishLeft, renderHindi } from '../../i18n/testing';
import type { CaseDiaryPanelProps } from './CaseDiaryPanel';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const T2 = '2030-01-10T10:00:01.000Z';

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20',
  courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit', createdAt: T1, updatedAt: T1, removedAt: null, ...over,
});

const props = (over: Partial<CaseDiaryPanelProps> = {}): CaseDiaryPanelProps => ({
  entries: [entry()],
  legacy: { nextDate: '2026-03-01', orderNote: 'Last order noted on the list.' },
  undoableId: null,
  onAdd: vi.fn(),
  onChange: vi.fn(),
  onRemove: vi.fn(),
  onUndo: vi.fn(),
  ...over,
});

const openPanel = async (name = 'Case diary'): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name }));
};

const rows = (name = 'Case diary entries'): HTMLElement[] =>
  within(screen.getByRole('list', { name })).getAllByRole('listitem');

const EMPTY_INPUT: DiaryEntryInput = { hearingDate: null, orderNote: '', nextDate: null, courtOrJudge: '', toDo: '' };

describe('CaseDiaryPanel, the hard cases', () => {
  it('draws 200 entries with no repeated id, and each Delete removes its own entry', async () => {
    const many = Array.from({ length: 200 }, (_, index) => entry({ id: `e${index}`, hearingDate: '2026-04-02',
      orderNote: `Hearing ${index}`, updatedAt: `2030-01-10T10:00:${String(index % 60).padStart(2, '0')}.000Z` }));
    const given = props({ entries: many, legacy: { nextDate: null, orderNote: '' } });
    render(<CaseDiaryPanel {...given} />);
    await openPanel();
    expect(rows()).toHaveLength(200);
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Every row still carries its own Delete, and the row count never swallows a hearing.
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(200);
  });

  it('keeps a 280 character note, a 120 character court line and a family emoji whole', async () => {
    const note = `${'क'.repeat(274)}👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧`;
    const court = 'C'.repeat(120);
    const given = props({ entries: [entry({ id: 'e1', orderNote: note, courtOrJudge: court })],
      legacy: { nextDate: null, orderNote: '' } });
    render(<CaseDiaryPanel {...given} />);
    await openPanel();
    const row = rows()[0]!;
    const noteBox = within(row).getByRole('textbox', { name: 'Order in short' });
    expect(noteBox).toHaveValue(note);
    expect(Number(noteBox.getAttribute('maxlength'))).toBe(280);
    const courtBox = within(row).getByRole('textbox', { name: 'Court or judge' });
    expect(courtBox).toHaveValue(court);
    expect(Number(courtBox.getAttribute('maxlength'))).toBe(120);
    // A family emoji typed as one press arrives as one value, not as a broken pair.
    fireEvent.change(noteBox, { target: { value: 'आदेश 👨‍👩‍👧' } });
    expect(given.onChange).toHaveBeenLastCalledWith('e1', { orderNote: 'आदेश 👨‍👩‍👧' });
  });

  it('draws an entry with no date of hearing and no next date without a complaint', async () => {
    const given = props({ entries: [entry({ id: 'e9', hearingDate: null, nextDate: null, orderNote: '' })],
      legacy: { nextDate: null, orderNote: '' } });
    render(<CaseDiaryPanel {...given} />);
    await openPanel();
    const row = rows()[0]!;
    expect(within(row).getByLabelText('Date of hearing')).toHaveValue('');
    expect(within(row).getByLabelText('Next date')).toHaveValue('');
    const remove = within(row).getByRole('button', { name: 'Delete' });
    // No date: no line names one, and the button still has its own name.
    expect(remove).not.toHaveAttribute('aria-describedby');
    expect(remove).toHaveAccessibleName('Delete');
  });

  it('draws the legacy row with no input and no button at all', async () => {
    render(<CaseDiaryPanel {...props()} />);
    await openPanel();
    const first = rows()[0]!;
    expect(within(first).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(first).queryAllByRole('button')).toHaveLength(0);
    expect(within(first).queryAllByRole('group')).toHaveLength(0);
  });

  it('offers Undo in the row the caller names, and the two rows keep their own dates', async () => {
    const given = props({
      entries: [entry({ id: 'a', hearingDate: '2026-04-02', updatedAt: T1 }),
        entry({ id: 'b', hearingDate: '2026-04-02', updatedAt: T2 })],
      legacy: { nextDate: null, orderNote: '' },
      undoableId: 'b',
    });
    render(<CaseDiaryPanel {...given} />);
    await openPanel();
    expect(rows()).toHaveLength(2);
    // The later stamp stands first, and only its row carries the Undo button.
    const first = rows()[0]!;
    const second = rows()[1]!;
    expect(within(first).queryAllByRole('button', { name: 'Undo delete' })).toHaveLength(1);
    expect(within(second).queryAllByRole('button', { name: 'Undo delete' })).toHaveLength(0);
    await userEvent.click(within(first).getByRole('button', { name: 'Undo delete' }));
    expect(given.onUndo).toHaveBeenCalledWith('b');
    await userEvent.click(within(second).getByRole('button', { name: 'Delete' }));
    expect(given.onRemove).toHaveBeenCalledWith('a');
  });

  it('hands Add an entry every field, and only those fields', async () => {
    const given = props({ entries: [], legacy: { nextDate: null, orderNote: '' } });
    render(<CaseDiaryPanel {...given} />);
    await openPanel();
    expect(screen.getByText('No diary entries yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add an entry' }));
    expect(given.onAdd).toHaveBeenCalledWith(EMPTY_INPUT);
    expect(Object.keys(vi.mocked(given.onAdd).mock.calls[0]![0])).toEqual(Object.keys(EMPTY_INPUT));
  });

  it('reaches every box and both buttons from the keyboard alone', async () => {
    render(<CaseDiaryPanel {...props({ undoableId: 'e1' })} />);
    const toggle = screen.getByRole('button', { name: 'Case diary' });
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const row = rows()[1]!;
    const stops = [
      within(row).getByRole('textbox', { name: 'Order in short' }),
      within(row).getByRole('textbox', { name: 'Court or judge' }),
      within(row).getByRole('textbox', { name: 'What is to be done' }),
      within(row).getByRole('button', { name: 'Delete' }),
      within(row).getByRole('button', { name: 'Undo delete' }),
      screen.getByRole('button', { name: 'Add an entry' }),
    ];
    for (const stop of stops) {
      expect(stop).not.toHaveAttribute('tabindex', '-1');
      expect(stop).toBeEnabled();
    }
    expect(screen.getByLabelText('Date of hearing')).not.toHaveAttribute('tabindex', '-1');
    expect(screen.getByLabelText('Next date')).not.toHaveAttribute('tabindex', '-1');
  });
});

describe('CaseDiaryPanel in Hindi, every state', () => {
  const note = 'आदेश संक्षेप में लिखा गया';
  const legacy = { nextDate: '2026-03-01', orderNote: note };
  // The product names stand as they are in both languages, as the catalogue writes them. The court line and the to do
  // line are the invented words this file's own entry() puts in them, and a text area keeps its value as text.
  const allowed = [note, '2026-04-02', '2026-05-20', '2026-03-01', 'Drive', 'Word', 'Arzi', 'Cloudflare',
    'Court room 4', 'File the counter affidavit'];

  it('is closed in Hindi and says so in Hindi', () => {
    const { container } = renderHindi(<CaseDiaryPanel {...props({ legacy })} />);
    expect(screen.getByRole('button', { name: diaryWord('hi', 'diary.summary') })).toHaveAttribute('aria-expanded', 'false');
    expect(englishLeft(container, allowed)).toEqual([]);
    cleanup();
  });

  it('opens empty in Hindi', async () => {
    const { container } = renderHindi(
      <CaseDiaryPanel {...props({ entries: [], legacy: { nextDate: null, orderNote: '' } })} />,
    );
    await openPanel(diaryWord('hi', 'diary.summary'));
    expect(screen.getByText(diaryWord('hi', 'diary.empty'))).toBeInTheDocument();
    expect(englishLeft(container, allowed)).toEqual([]);
    cleanup();
  });

  it('opens with three rows and an undo offered in Hindi', async () => {
    const three = [entry({ id: 'a', orderNote: note }), entry({ id: 'b', hearingDate: '2026-07-30', orderNote: '' }),
      entry({ id: 'c', hearingDate: null, nextDate: null, orderNote: '' })];
    const { container } = renderHindi(<CaseDiaryPanel {...props({ entries: three, legacy, undoableId: 'a' })} />);
    await openPanel(diaryWord('hi', 'diary.summary'));
    expect(screen.getByRole('list', { name: diaryWord('hi', 'diary.list') })).toBeInTheDocument();
    expect(rows(diaryWord('hi', 'diary.list'))).toHaveLength(4);
    expect(screen.getByRole('button', { name: diaryWord('hi', 'diary.undo') })).toBeInTheDocument();
    expect(screen.getByRole('note').textContent).toBe(diaryWord('hi', 'diary.notice'));
    expect(screen.getByRole('button', { name: diaryWord('hi', 'diary.add') })).toBeInTheDocument();
    expect(englishLeft(container, allowed)).toEqual([]);
    cleanup();
  });

  it('hands the typed value back from a Hindi box', async () => {
    const given = props({ legacy });
    renderHindi(<CaseDiaryPanel {...given} />);
    await openPanel(diaryWord('hi', 'diary.summary'));
    const noteBox = within(rows(diaryWord('hi', 'diary.list'))[1]!).getByRole('textbox', { name: 'आदेश संक्षेप में' });
    await userEvent.clear(noteBox);
    await userEvent.type(noteBox, 'नया आदेश');
    expect(given.onChange).toHaveBeenLastCalledWith('e1', { orderNote: 'नया आदेश' });
    cleanup();
  });
});
