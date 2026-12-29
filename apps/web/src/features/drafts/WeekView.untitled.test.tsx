// Several untitled drafts in one week have distinct accessible names, in English and in Hindi.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { weekView } from '@arzi/core/tracker';
import { WeekView } from './WeekView';

const meta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: '2026-12-29',
  orderNote: '', paperSize: 'A4', docType: 'petition',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false,
});

describe('untitled drafts in the week view', () => {
  it('names each untitled draft apart in English', () => {
    const t = translate.bind(null, 'en');
    render(<WeekView t={t} week={weekView([meta('a', 'Untitled draft'), meta('b', '')], '2026-12-28')} onOpen={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Untitled draft 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Untitled draft 2' })).toBeInTheDocument();
  });

  it('names each untitled draft apart in Hindi', () => {
    const hi = translate.bind(null, 'hi');
    render(<WeekView t={hi} week={weekView([meta('a', 'Untitled draft'), meta('b', '')], '2026-12-28')} onOpen={() => undefined} />);
    expect(screen.getByRole('button', { name: hi('tracker.untitled_draft_number', { number: 1 }) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('tracker.untitled_draft_number', { number: 2 }) })).toBeInTheDocument();
  });

  it('gives a single untitled draft the catalogue name instead of an empty one', () => {
    const t = translate.bind(null, 'en');
    render(<WeekView t={t} week={weekView([meta('a', '')], '2026-12-28')} onOpen={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Untitled draft' })).toBeInTheDocument();
  });
});
