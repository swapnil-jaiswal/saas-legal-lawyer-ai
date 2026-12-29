// A stored due date that is not a real calendar date gets no relative words and no dated group.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DueList } from './DueList';

const meta = (id: string, title: string, dueDate: string | null): DraftMeta => ({
  id,
  title,
  status: 'in_progress',
  dueDate,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

describe('DueList with an impossible stored date', () => {
  it('gives an impossible stored due date no relative words', () => {
    render(<DueList items={[meta('d1', 'Invented impossible plea', '2026-02-30')]} today="2026-03-01" onOpen={vi.fn()} />);
    const row = screen.getByRole('button', { name: 'Invented impossible plea' }).closest('li');
    expect(row?.textContent).not.toContain('tomorrow');
  });

  it('does not put an impossible stored due date in a dated group', () => {
    render(<DueList items={[meta('d1', 'Invented impossible plea', '2026-02-30')]} today="2026-03-01" onOpen={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: 'This week' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'No date set' })).toBeInTheDocument();
  });

  it('groups a row by its valid next court date beside an impossible due date', () => {
    const item = {
      id: 'd1', title: 'Invented plea', status: 'in_progress', dueDate: '2026-02-30', nextDate: '2026-03-05',
      urgent: false, orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1, deleted: false,
    } as DraftMeta;
    render(<DueList items={[item]} today="2026-03-01" onOpen={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: 'No date set' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument();
  });

  it('does not list an archived draft whose stored next date is no real day', () => {
    const item = {
      id: 'd1', title: 'Invented archived plea', status: 'archived', dueDate: null, nextDate: '2026-02-30',
      urgent: false, orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1, deleted: false,
    } as DraftMeta;
    render(<DueList items={[item]} today="2026-02-28" onOpen={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Invented archived plea' })).toBeNull();
  });

  it('groups a row by its valid due date beside an impossible next court date', () => {
    const item = {
      id: 'd1', title: 'Invented plea', status: 'in_progress', dueDate: '2026-03-05', nextDate: '2026-02-30',
      urgent: false, orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1, deleted: false,
    } as DraftMeta;
    render(<DueList items={[item]} today="2026-03-01" onOpen={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: 'No date set' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument();
  });
});
