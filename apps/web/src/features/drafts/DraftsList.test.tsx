// Labels chosen for this test (not in the table): the controls of a draft row are labelled
// "Status", "Due date", "Urgent", "Next date" and "Note" inside the "Edit dates" fold; the row itself is
// opened by one button named with the draft title that covers the whole row; the read-only line of the row
// shows the same five facts as words. Decision 6.13 (item 13): the row is at least 64 px tall, the title is in the
// serif face at 17px, and after the title come the type, the court and "Edited 2 days ago"; the dates on the row
// are words, never YYYY-MM-DD.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { DraftsListProps } from '../../contract';
import { DraftsList } from './DraftsList';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: 'Invented writ petition',
  status: 'in_progress',
  dueDate: '2026-12-20',
  urgent: false,
  nextDate: '2027-01-05',
  orderNote: 'Invented note',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
});

const renderList = (drafts: DraftMeta[]) => {
  const props: DraftsListProps = {
    drafts,
    today: '2026-12-12',
    onOpen: vi.fn(),
    onUpdateMeta: vi.fn(),
    statuses,
  };
  render(<DraftsList {...props} />);
  return props;
};

const openDates = async (index = 0): Promise<void> => {
  const folds = screen.getAllByRole('button', { name: 'Dates' });
  await userEvent.click(folds[index]!);
};

describe('DraftsList', () => {
  const idsOf = (element: Element): string[] =>
    (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

  // The line of words a box points at, or null when it points at none.
  const wordsUnder = (input: Element): string | null => {
    const lines = idsOf(input).map((id) => document.getElementById(id)).filter((line) => line?.id.endsWith('-words') === true);
    return lines.length === 0 ? null : lines.map((line) => line!.textContent).join(' ');
  };

  const idsAreThereAndUnique = (): void => {
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const input of Array.from(document.querySelectorAll('input'))) {
      for (const id of idsOf(input)) expect(document.getElementById(id), id).not.toBeNull();
    }
  };

  it('shows title, type, court, edited words, status, dates, urgent and note as read-only words in the row', () => {
    renderList([meta({ urgent: true, court: 'Invented High Court' })]);
    // The row's own words, not the controls the closed Dates fold keeps mounted and hidden.
    const shown = { ignore: '[hidden], [hidden] *, script, style' };
    expect(screen.getByText('Invented writ petition', shown)).toBeInTheDocument();
    expect(screen.getByText('Writ', shown)).toBeInTheDocument();
    expect(screen.getByText('Invented High Court', shown)).toBeInTheDocument();
    expect(screen.getByText('Edited 11 days ago', shown)).toBeInTheDocument();
    expect(screen.getByText('In progress', shown)).toBeInTheDocument();
    expect(screen.getByText('20 December 2026', shown)).toBeInTheDocument();
    expect(screen.getByText('5 January 2027', shown)).toBeInTheDocument();
    expect(screen.getAllByText('Urgent', shown).length).toBeGreaterThan(0);
    expect(screen.getByText('Invented note', shown)).toBeInTheDocument();
    // Item 13: never YYYY-MM-DD on the row; the dates are words.
    expect(screen.getByRole('listitem').textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('gives the row an 80 px minimum height and its title in the serif face at 18px in navy', () => {
    renderList([meta()]);
    const row = screen.getByRole('listitem');
    expect(row.style.minHeight).toBe('80px');
    // A minimum, never a fixed height that would cut a long title or a long court short (owner default).
    expect(row.style.height).toBe('');
    const title = screen.getByText('Invented writ petition');
    expect(title.style.fontFamily).toBe('var(--font-serif)');
    expect(title.style.fontSize).toBe('1.125rem');
    expect(title.style.color).toBe('var(--accent)');
  });

  it('says Edited today, Edited yesterday and Edited 2 days ago from the India day of the updated time', () => {
    renderList([
      meta({ id: 'd1', title: 'Invented today writ', updatedAt: '2026-12-11T18:30:00.000Z' }),
      meta({ id: 'd2', title: 'Invented yesterday writ', updatedAt: '2026-12-11T18:29:00.000Z' }),
      meta({ id: 'd3', title: 'Invented old writ', updatedAt: '2026-12-10T18:29:00.000Z', court: '' }),
    ]);
    const shown = { ignore: '[hidden], [hidden] *, script, style' };
    expect(screen.getByText('Edited today', shown)).toBeInTheDocument();
    expect(screen.getByText('Edited yesterday', shown)).toBeInTheDocument();
    expect(screen.getByText('Edited 2 days ago', shown)).toBeInTheDocument();
    // No court stored: no court words, and no empty gap in their place.
    expect(screen.getAllByText(/^Edited /, shown)).toHaveLength(3);
  });

  it('keeps the five editing controls behind the Dates fold', async () => {
    renderList([meta()]);
    expect(screen.getByLabelText(/Status/)).not.toBeVisible();
    expect(screen.getByLabelText(/Due date/)).not.toBeVisible();
    expect(screen.getByLabelText(/Urgent/)).not.toBeVisible();
    expect(screen.getByLabelText(/Next date/)).not.toBeVisible();
    expect(screen.getByLabelText(/Note/)).not.toBeVisible();
    await openDates();
    for (const label of [/Status/, /Due date/, /Urgent/, /Next date/, /Note/]) expect(screen.getByLabelText(label)).toBeVisible();
    expect(screen.getByLabelText(/Status/)).toHaveValue('in_progress');
    expect(screen.getByLabelText(/Due date/)).toHaveValue('2026-12-20');
    expect(screen.getByLabelText(/Urgent/)).not.toBeChecked();
    expect(screen.getByLabelText(/Next date/)).toHaveValue('2027-01-05');
    expect(screen.getByLabelText(/Note/)).toHaveValue('Invented note');
  });

  it('covers the whole row with one real button, with no control nested in it', () => {
    renderList([meta()]);
    const open = screen.getByRole('button', { name: 'Invented writ petition' });
    expect(open).toHaveClass('draft-row__open');
    expect(open.style.position).toBe('absolute');
    expect(open.style.inset).toBe('0px');
    expect(open.querySelector('button, input, select, a')).toBeNull();
    // The button is the only press that opens the draft; the fold is a control beside it, not inside it.
    expect(screen.getAllByRole('button')).toHaveLength(2);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('Invented writ petition');
    expect(buttons[1]).toHaveAccessibleName('Dates');
    const dates = screen.getByRole('button', { name: 'Dates', description: 'Invented writ petition' });
    expect(dates).toHaveAccessibleDescription('Invented writ petition');
    expect(dates).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the open button over the read-only line only, with the fold below it', () => {
    renderList([meta()]);
    const open = screen.getByRole('button', { name: 'Invented writ petition' });
    const box = open.parentElement;
    expect(box).not.toBeNull();
    expect(box?.style.position).toBe('relative');
    // The button's box holds the row's words and the quiet Dates link; the dates region sits below it, so an open
    // region covers nothing.
    expect(box?.textContent).toContain('Invented writ petition');
    const dates = screen.getByRole('button', { name: 'Dates', description: 'Invented writ petition' });
    expect(box?.contains(dates)).toBe(true);
    // The Dates link stays above the open button, never under it.
    expect(dates.style.zIndex).toBe('1');
    expect(box?.parentElement?.tagName).toBe('LI');
    expect(box?.parentElement?.classList.contains('draft-row')).toBe(true);
    expect(box?.nextElementSibling?.getAttribute('role')).toBe('region');
    expect(box?.nextElementSibling?.hasAttribute('hidden')).toBe(true);
    expect(open.style.position).toBe('absolute');
    expect(open.style.inset).toBe('0px');
  });

  it('opens a draft with one press on the row', async () => {
    const props = renderList([meta()]);
    const button = screen.getByRole('button', { name: 'Invented writ petition' });
    await userEvent.click(button);
    // The clicked button is passed as the opener: a pointer click does not focus it in every browser.
    expect(props.onOpen).toHaveBeenCalledWith('d1', button);
  });

  it('toggles urgent', async () => {
    const props = renderList([meta()]);
    await openDates();
    await userEvent.click(screen.getByLabelText(/Urgent/));
    expect(props.onUpdateMeta).toHaveBeenCalledWith('d1', { urgent: true });
  });

  it('changes status', async () => {
    const props = renderList([meta()]);
    await openDates();
    await userEvent.selectOptions(screen.getByLabelText(/Status/), 'ready');
    expect(props.onUpdateMeta).toHaveBeenCalledWith('d1', { status: 'ready' });
  });

  it('limits the note to 280 characters', async () => {
    renderList([meta()]);
    await openDates();
    expect(screen.getByLabelText(/Note/)).toHaveAttribute('maxLength', '280');
  });

  it('says No drafts yet when empty', () => {
    renderList([]);
    expect(screen.getByText('No drafts yet')).toBeInTheDocument();
  });

  it('hides deleted drafts', () => {
    renderList([meta({ deleted: true })]);
    expect(screen.queryByText('Invented writ petition')).not.toBeInTheDocument();
  });

  it('writes the due date and the next date in words under their own boxes', async () => {
    renderList([meta()]);
    await openDates();
    expect(wordsUnder(screen.getByLabelText(/Due date/))).toBe('20 December 2026');
    expect(wordsUnder(screen.getByLabelText(/Next date/))).toBe('5 January 2027');
    idsAreThereAndUnique();
  });

  it('writes no line for the dates a draft does not carry', async () => {
    renderList([meta({ dueDate: null, nextDate: null })]);
    await openDates();
    expect(wordsUnder(screen.getByLabelText(/Due date/))).toBeNull();
    expect(wordsUnder(screen.getByLabelText(/Next date/))).toBeNull();
    expect(screen.queryAllByText(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)).toHaveLength(0);
  });

  it('opens each row on its own fold', async () => {
    renderList([meta(), meta({ id: 'd2', title: 'Invented appeal' })]);
    await openDates(1);
    // Both rows keep their note box mounted; only the opened row's is shown.
    const noteBoxes = screen.getAllByLabelText(/Note/).filter((box) => box.closest('[hidden]') === null);
    expect(noteBoxes).toHaveLength(1);
    expect(noteBoxes[0]).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Dates' })[0]).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('button', { name: 'Dates' })[1]).toHaveAttribute('aria-expanded', 'true');
  });

  it('describes each row\'s Dates button with its draft, so two rows never sound the same', () => {
    renderList([meta(), meta({ id: 'd2', title: 'Invented stay application' })]);
    const buttons = screen.getAllByRole('button', { name: 'Dates' });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('Dates');
    expect(buttons[1]).toHaveAccessibleName('Dates');
    expect(buttons[0]).toHaveAccessibleDescription('Invented writ petition');
    expect(buttons[1]).toHaveAccessibleDescription('Invented stay application');
    // The name is the visible word only, so a title looked up by name finds the row's open button and nothing else.
    expect(buttons.every((button) => !button.hasAttribute('aria-label'))).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Invented stay application' })).toHaveLength(1);
    // The words on the button stay the one word "Dates"; the region it opens is named by it.
    expect(screen.getByRole('button', { name: 'Dates', description: 'Invented stay application' })).toHaveTextContent(/^Dates$/);
    expect(screen.getAllByRole('region', { hidden: true }).some((region) =>
      region.getAttribute('aria-labelledby') !== null)).toBe(true);
  });
});
