// Labels chosen for this test (not in the table): the controls of a draft row are labelled
// "Status", "Due date", "Urgent", "Next date" and "Note"; the title is a clickable element
// showing the draft title.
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

describe('DraftsList', () => {
  it('shows status, due date, urgent, next date and note', () => {
    renderList([meta()]);
    expect(screen.getByLabelText(/Status/)).toHaveValue('in_progress');
    expect(screen.getByLabelText(/Due date/)).toHaveValue('2026-12-20');
    expect(screen.getByLabelText(/Urgent/)).not.toBeChecked();
    expect(screen.getByLabelText(/Next date/)).toHaveValue('2027-01-05');
    expect(screen.getByLabelText(/Note/)).toHaveValue('Invented note');
  });

  it('opens a draft from its title', async () => {
    const props = renderList([meta()]);
    await userEvent.click(screen.getByText('Invented writ petition'));
    expect(props.onOpen).toHaveBeenCalledWith('d1');
  });

  it('toggles urgent', async () => {
    const props = renderList([meta()]);
    await userEvent.click(screen.getByLabelText(/Urgent/));
    expect(props.onUpdateMeta).toHaveBeenCalledWith('d1', { urgent: true });
  });

  it('changes status', async () => {
    const props = renderList([meta()]);
    await userEvent.selectOptions(screen.getByLabelText(/Status/), 'ready');
    expect(props.onUpdateMeta).toHaveBeenCalledWith('d1', { status: 'ready' });
  });

  it('limits the note to 280 characters', () => {
    renderList([meta()]);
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
});
