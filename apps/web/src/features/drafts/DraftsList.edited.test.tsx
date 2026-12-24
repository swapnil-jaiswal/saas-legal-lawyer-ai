// "Edited today" is read on India's clock: a save at 01:00 on 13 December in India is 19:30 UTC on 12 December, and
// the row must still say it was edited today when the list's day is 13 December.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { DraftsList } from './DraftsList';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: 'Invented writ petition',
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-12T19:30:00.000Z',
  updatedAt: '2026-12-12T19:30:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
});

const shown = { ignore: '[hidden], [hidden] *, script, style' };

describe('when the drafts list says a draft was edited', () => {
  it('reads a save made at 01:00 in India as today, not yesterday', () => {
    render(
      <DraftsList drafts={[meta({ updatedAt: '2026-12-12T19:30:00.000Z' })]} today="2026-12-13"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText('Edited today', shown)).toBeInTheDocument();
    expect(screen.queryByText('Edited yesterday', shown)).not.toBeInTheDocument();
  });

  it('reads a save made at 23:30 in India on the day before as yesterday', () => {
    render(
      <DraftsList drafts={[meta({ updatedAt: '2026-12-12T18:00:00.000Z' })]} today="2026-12-13"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText('Edited yesterday', shown)).toBeInTheDocument();
  });

  it('reads a save made at 00:30 in India on the same day as today', () => {
    render(
      <DraftsList drafts={[meta({ updatedAt: '2026-12-12T19:00:00.000Z' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText('Edited today', shown)).toBeInTheDocument();
  });
});
