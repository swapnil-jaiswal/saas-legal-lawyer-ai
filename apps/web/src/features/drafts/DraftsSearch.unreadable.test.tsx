// The drafts list names above the drafts and also when there are none, the stored drafts on this device that could not be
// read. No such region when every draft reads. Made-up names only.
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

const damaged = (key: string) => ({ key, title: null, updatedAt: null, record: { body: { text: key } } });

describe('the drafts list and the drafts that cannot be read', () => {
  it('names them above an empty list, and above a list with drafts', () => {
    render(<DraftsSearch {...props} drafts={[]} damaged={[damaged('a'), damaged('b')]} />);
    expect(screen.getByText(/Their words are still stored here/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Save its words as a file' })).toHaveLength(2);
    cleanup();
    render(<DraftsSearch {...props} drafts={[meta('d1')]} damaged={[damaged('a')]} />);
    expect(screen.getAllByRole('button', { name: 'Save its words as a file' })).toHaveLength(1);
  });

  it('shows no such region when every stored draft reads', () => {
    render(<DraftsSearch {...props} drafts={[meta('d1')]} damaged={[]} />);
    expect(screen.queryByText(/damaged/)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
