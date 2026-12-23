// The drafts list says above the drafts and also when there are none, how many stored drafts on this device could not be
// read and so are not listed. No such line when every draft reads. Made-up names only.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsSearch } from './DraftsSearch';

afterEach(cleanup);

const meta = (id: string): DraftMeta => ({
  id, title: `Invented ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 }, revision: 1, deleted: false,
} as unknown as DraftMeta);

const props = {
  today: '2026-12-12' as never,
  store: null,
  onOpen: vi.fn(),
  onUpdateMeta: vi.fn(async () => true),
  statuses: [],
};

describe('the drafts list and the drafts that cannot be read', () => {
  it('says how many cannot be read, above an empty list', () => {
    render(<DraftsSearch {...props} drafts={[]} unreadable={2} />);
    expect(screen.getByRole('status')).toHaveTextContent('2 drafts on this device could not be read, so they are not listed.');
    expect(screen.getByRole('status')).toHaveTextContent('Do not clear this browser');
  });

  it('says it in the singular for one draft', () => {
    render(<DraftsSearch {...props} drafts={[meta('d1')]} unreadable={1} />);
    expect(screen.getByRole('status')).toHaveTextContent('1 draft on this device could not be read, so it is not listed.');
  });

  it('shows no such line when every stored draft reads', () => {
    render(<DraftsSearch {...props} drafts={[meta('d1')]} unreadable={0} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
