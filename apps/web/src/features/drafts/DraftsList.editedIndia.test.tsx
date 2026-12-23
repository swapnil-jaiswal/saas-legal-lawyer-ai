// The drafts list's "Edited ..." words are Indian calendar days: an edit at 2 am IST on the 13th (still the 12th
// on the UTC clock) reads "Edited today", not yesterday. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsList } from './DraftsList';

const meta = (updatedAt: string): DraftMeta => ({
  id: 'd1',
  title: 'Invented writ petition',
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt,
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

describe('DraftsList edited words follow the Indian day', () => {
  it('reads Edited today for an edit at 2 am IST on the given day', () => {
    render(
      <DraftsList drafts={[meta('2026-12-12T20:30:00.000Z')]} today="2026-12-13"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} />,
    );
    expect(screen.getByText('Edited today')).toBeInTheDocument();
    expect(screen.queryByText('Edited yesterday')).toBeNull();
  });

  it('reads Edited yesterday for an edit at 11:59 pm IST the day before', () => {
    render(
      <DraftsList drafts={[meta('2026-12-12T18:29:00.000Z')]} today="2026-12-13"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} />,
    );
    expect(screen.getByText('Edited yesterday')).toBeInTheDocument();
  });
});
