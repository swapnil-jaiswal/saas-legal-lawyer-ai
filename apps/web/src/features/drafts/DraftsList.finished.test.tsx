import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { DraftsList } from './DraftsList';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];
describe('a finished draft', () => {
  it.each(['filed', 'archived'] as const)('%s is not called Overdue (Due and Tracker leave it out)', (status) => {
    const draft = { id: 'd1', title: 'Invented writ', status, dueDate: '2026-12-01', urgent: false, nextDate: null,
      orderNote: '', paperSize: 'A4', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
      revision: 1, deleted: false } as unknown as DraftMeta;
    render(<DraftsList drafts={[draft]} today="2026-12-23" statuses={statuses} onOpen={() => undefined}
      onUpdateMeta={async () => true} />);
    expect(screen.queryByText('Overdue')).toBeNull();
  });
});
