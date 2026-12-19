// Piece W2-DRAFTS: the drafts list takes its words from the catalogue. Without a `t` it reads exactly as version 1 did
// (English, the same labels the present tests name); with Hindi it says the same things in Devanagari. The five
// editing fields live behind the "Edit dates" fold, whose words come from the same catalogue.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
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

const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);

describe('DraftsList words', () => {
  it('reads in English when no translate is given, as version 1 did', async () => {
    render(<DraftsList drafts={[meta()]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />);
    const dates = screen.getByRole('button', { name: 'Dates', description: 'Invented writ petition' });
    expect(dates).toHaveAccessibleName('Dates');
    expect(dates).toHaveAccessibleDescription('Invented writ petition');
    await userEvent.click(dates);
    expect(screen.getByLabelText('Status')).toBeInTheDocument();
    expect(screen.getByLabelText('Due date')).toBeInTheDocument();
    expect(screen.getByLabelText('Urgent')).toBeInTheDocument();
    expect(screen.getByLabelText('Next date')).toBeInTheDocument();
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
  });

  it('reads in Hindi when the catalogue is bound to Hindi', async () => {
    render(
      <DraftsList
        drafts={[meta({ dueDate: '2026-12-01' })]}
        today="2026-12-12"
        onOpen={vi.fn()}
        onUpdateMeta={vi.fn()}
        statuses={statuses}
        t={hi}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: hi('polish_due_drafts.drafts.dates'), description: 'Invented writ petition' }));
    expect(screen.getByLabelText(hi('drafts.field.status'))).toBeInTheDocument();
    expect(screen.getByLabelText(hi('drafts.field.due_date'))).toBeInTheDocument();
    expect(screen.getByLabelText(hi('drafts.field.urgent'))).toBeInTheDocument();
    expect(screen.getByLabelText(hi('drafts.field.next_date'))).toBeInTheDocument();
    expect(screen.getByLabelText(hi('drafts.field.note'))).toBeInTheDocument();
    // The option labels follow the same catalogue, so a status never stays English inside a Hindi row.
    expect(screen.getByRole('option', { name: hi('status.in_progress') })).toBeInTheDocument();
    // A due date already gone says so in the chosen language too.
    expect(screen.getByText(hi('tracker.overdue'))).toBeInTheDocument();
  });

  it('writes the dates in words and says when the draft was edited, in both languages, and never as YYYY-MM-DD', () => {
    const draft = meta({ updatedAt: '2026-12-10T09:00:00.000Z', court: 'Invented High Court' });
    const { container } = render(
      <DraftsList drafts={[draft]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    const shown = { ignore: '[hidden], [hidden] *, script, style' };
    expect(screen.getByText('Edited 2 days ago', shown)).toBeInTheDocument();
    expect(screen.getByText('20 December 2026', shown)).toBeInTheDocument();
    expect(screen.getByText('5 January 2027', shown)).toBeInTheDocument();
    expect(container.querySelector('li')?.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    container.remove();

    // The same row on a Hindi catalogue: the relative words follow the catalogue bound to the list.
    render(
      <DraftsList drafts={[draft]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={hi} />,
    );
    expect(screen.getByText(hi('stagesix_home.edited.days_ago', { days: 2 }), shown)).toBeInTheDocument();
    expect(screen.queryByText(hi('stagesix_home.edited.today'), shown)).not.toBeInTheDocument();
  });

  it('says the list is empty in the chosen language', () => {
    render(<DraftsList drafts={[]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={hi} />);
    expect(screen.getByText(hi('drafts.empty'))).toBeInTheDocument();
  });

  it('writes Hindi to a Hindi screen but stores the same values', async () => {
    const onUpdateMeta = vi.fn();
    render(
      <DraftsList drafts={[meta()]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={onUpdateMeta} statuses={statuses} t={hi} />,
    );
    await userEvent.click(screen.getByRole('button', { name: hi('polish_due_drafts.drafts.dates'), description: 'Invented writ petition' }));
    // The words are translated; the values the store receives are not.
    expect(screen.getByLabelText(hi('drafts.field.status'))).toHaveValue('in_progress');
    expect(screen.getByLabelText(hi('drafts.field.note'))).toHaveValue('Invented note');
  });
});
