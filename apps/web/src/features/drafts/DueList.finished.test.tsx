// A filed or archived draft waits on nothing: it is not on Due, as it is not in Week or the Tracker. Invented data only.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { DueList } from './DueList';

const TODAY = '2026-12-24';
const meta = (id: string, title: string, status: DraftStatus): DraftMeta => ({
  id, title, status, dueDate: '2026-12-01', urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1,
  deleted: false,
});
const Harness = () => {
  const [rows, setRows] = useState([meta('d1', 'Invented open plea', 'in_progress'), meta('d2', 'Invented other plea', 'ready')]);
  return (
    <>
      <h1 id="due-heading">Due</h1>
      <DueList items={rows} today={TODAY} onOpen={vi.fn()} statuses={['in_progress', 'ready', 'filed', 'archived']}
        onUpdateMeta={async (id, patch) => {
          setRows((held) => held.map((row) => (row.id === id ? { ...row, ...patch } : row)));
          return true;
        }} />
    </>
  );
};
const fileFirst = async (): Promise<void> => {
  await userEvent.click(screen.getAllByRole('button', { name: 'Change dates' })[0]!);
  const sheet = screen.getByRole('dialog');
  fireEvent.change(within(sheet).getByLabelText(/^Status/), { target: { value: 'filed' } });
};

describe('a finished draft on Due', () => {
  it.each(['filed', 'archived'] as const)('%s is not listed as overdue work', (status) => {
    render(<DueList items={[meta('d1', 'Invented open plea', 'in_progress'), meta('d2', 'Invented finished plea', status)]}
      today={TODAY} onOpen={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Invented open plea' })).toBeInTheDocument();
    expect(screen.queryByText('Invented finished plea')).toBeNull();
  });

  it('filed, with a hearing still to come, it stays under that date and is not called overdue', () => {
    const filed = (id: string, title: string, nextDate: string) => ({ ...meta(id, title, 'filed'), nextDate });
    render(<DueList items={[filed('d1', 'Invented heard plea', '2026-12-10'), filed('d2', 'Invented listed plea', '2026-12-28')]}
      today={TODAY} onOpen={vi.fn()} />);
    expect(screen.queryByText('Invented heard plea')).toBeNull();
    expect(screen.getByRole('button', { name: 'Invented listed plea' })).toBeInTheDocument();
    expect(screen.queryByText(/Overdue/)).toBeNull();
  });

  it('opened in its own sheet, a filed draft shows only its hearing, never its old due date as overdue', async () => {
    const filed = { ...meta('d1', 'Invented listed plea', 'filed'), nextDate: '2026-12-28' };
    render(<DueList items={[filed]} today={TODAY} onOpen={vi.fn()} statuses={['in_progress', 'ready', 'filed', 'archived']}
      onUpdateMeta={vi.fn()} />);
    expect(screen.queryByText(/Overdue/)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Change dates' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Invented listed plea' })).toBeInTheDocument();
    expect(screen.queryByText(/Overdue/)).toBeNull();
    expect(screen.queryByText(/Work due/)).toBeNull();
  });

  it('marked as filed in its own sheet, it leaves when the sheet closes and the keyboard goes to the heading', async () => {
    render(<Harness />);
    await fileFirst();
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByLabelText(/^Status/)).toHaveValue('filed'));
    expect(screen.getByText('Invented open plea', { selector: '[data-due-title]' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByText('Invented open plea', { selector: '[data-due-title]' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Invented other plea' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Due' })).toHaveFocus());
  });
});
