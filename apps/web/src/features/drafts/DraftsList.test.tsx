// Labels chosen for this test (not in the table): the controls of a draft row are labelled
// "Status", "Due date", "Urgent", "Next date" and "Note" inside the "Edit dates" fold; the row itself is
// opened by one button named with the draft title that covers the whole row; the read-only line of the row
// shows the same five facts as words.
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
  const folds = screen.getAllByRole('button', { name: 'Edit dates' });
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

  it('shows status, due date, urgent, next date and note as read-only words in the row', () => {
    renderList([meta({ urgent: true })]);
    // The row's own words, not the controls the closed Edit dates fold keeps mounted and hidden.
    const shown = { ignore: '[hidden], [hidden] *, script, style' };
    expect(screen.getByText('In progress', shown)).toBeInTheDocument();
    expect(screen.getByText('2026-12-20', shown)).toBeInTheDocument();
    expect(screen.getByText('20 December 2026', shown)).toBeInTheDocument();
    expect(screen.getByText('2027-01-05', shown)).toBeInTheDocument();
    expect(screen.getByText('5 January 2027', shown)).toBeInTheDocument();
    expect(screen.getAllByText('Urgent', shown).length).toBeGreaterThan(0);
    expect(screen.getByText('Invented note', shown)).toBeInTheDocument();
  });

  it('keeps the five editing controls behind the Edit dates fold', async () => {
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
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'Invented writ petition',
      null,
    ]);
    expect(screen.getByRole('button', { name: 'Edit dates' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the open button over the read-only line only, with the fold below it', () => {
    renderList([meta()]);
    const open = screen.getByRole('button', { name: 'Invented writ petition' });
    const box = open.parentElement;
    expect(box).not.toBeNull();
    expect(box?.style.position).toBe('relative');
    // The button's box holds the row's words and not the fold, so an open fold covers nothing.
    expect(box?.textContent).toContain('Invented writ petition');
    expect(box?.contains(screen.getByRole('button', { name: 'Edit dates' }))).toBe(false);
    expect(box?.parentElement?.tagName).toBe('LI');
    expect(box?.parentElement?.classList.contains('draft-row')).toBe(true);
    expect(box?.nextElementSibling?.contains(screen.getByRole('button', { name: 'Edit dates' }))).toBe(true);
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
    expect(screen.getAllByRole('button', { name: 'Edit dates' })[0]).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('button', { name: 'Edit dates' })[1]).toHaveAttribute('aria-expanded', 'true');
  });
});
