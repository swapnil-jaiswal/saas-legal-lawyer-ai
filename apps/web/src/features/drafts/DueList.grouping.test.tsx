// Grouping boundaries, deleted drafts, the Continue draft's place in Later, and the words a stored date gets.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DueList } from './DueList';

const meta = (id: string, title: string, dueDate: string | null, extra: Partial<DraftMeta> = {}): DraftMeta => ({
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
  ...extra,
});

const sectionOf = (heading: string): HTMLElement => {
  const h = screen.getByRole('heading', { name: heading });
  const section = h.closest('section');
  if (!section) throw new Error(`no section for ${heading}`);
  return section;
};

describe('DueList grouping and date words', () => {
  it('puts a due date seven days away under This week and eight days away under Later', () => {
    render(
      <DueList
        items={[
          meta('seven', 'Invented seven day plea', '2026-12-19'),
          meta('eight', 'Invented eight day plea', '2026-12-20'),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(sectionOf('This week')).toHaveTextContent('Invented seven day plea');
    expect(sectionOf('This week')).not.toHaveTextContent('Invented eight day plea');
    expect(sectionOf('Later')).toHaveTextContent('Invented eight day plea');
  });

  it('puts a due date of yesterday under Overdue with its word', () => {
    render(<DueList items={[meta('y', 'Invented yesterday plea', '2026-12-11')]} today="2026-12-12" onOpen={vi.fn()} />);
    const overdue = sectionOf('Overdue');
    expect(overdue).toHaveTextContent('Invented yesterday plea');
    expect(overdue.textContent).toContain('Work due 11 December 2026 · Overdue');
  });

  it('leaves a deleted draft out of the list', () => {
    render(
      <DueList
        items={[
          meta('live', 'Invented live plea', '2026-12-12'),
          meta('gone', 'Invented deleted plea', '2026-12-13', { deleted: true }),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Invented live plea' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Invented deleted plea' })).not.toBeInTheDocument();
  });

  it('takes the earlier-held draft on an edit-time tie for Continue, leaving the other under Later', () => {
    const stamp = '2026-12-02T10:00:00.000Z';
    render(
      <DueList
        items={[
          meta('first', 'Invented first writ', '2026-12-25', { updatedAt: stamp }),
          meta('second', 'Invented second writ', '2026-12-26', { updatedAt: stamp }),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
        continueDated
      />,
    );
    const later = sectionOf('Later');
    expect(later).not.toHaveTextContent('Invented first writ');
    expect(later).toHaveTextContent('Invented second writ');
  });

  it('ignores a deleted newer draft when leaving the Continue draft out of Later', () => {
    render(
      <DueList
        items={[
          meta('live', 'Invented live writ', '2026-12-26', { updatedAt: '2026-12-01T10:00:00.000Z' }),
          meta('gone', 'Invented gone writ', '2026-12-26', { updatedAt: '2026-12-05T10:00:00.000Z', deleted: true }),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
        continueDated
      />,
    );
    expect(screen.queryByRole('heading', { name: 'Later' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Invented live writ' })).not.toBeInTheDocument();
  });

  it('shows an impossible stored due date as it came', () => {
    render(<DueList items={[meta('bad', 'Invented impossible plea', '2026-02-30')]} today="2026-03-01" onOpen={vi.fn()} />);
    const row = screen.getByRole('button', { name: 'Invented impossible plea' }).closest('li');
    expect(row?.textContent).toContain('Work due 2026-02-30');
    expect(within(sectionOf('No date set')).getByRole('button', { name: 'Invented impossible plea' })).toBeInTheDocument();
  });

  it('shows no label for an unknown document type', () => {
    const { container } = render(
      <DueList
        items={[meta('d', 'Invented unknown type plea', '2026-12-12', { docType: 'invented_kind' } as Partial<DraftMeta>)]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.queryByText(/doctype\.short/)).toBeNull();
    expect(container.textContent).not.toContain('invented_kind');
    expect(container.textContent).not.toContain('doctype.short');
  });
});
