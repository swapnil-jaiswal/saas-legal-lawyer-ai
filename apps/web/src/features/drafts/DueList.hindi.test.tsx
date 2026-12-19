// U11-FRAME and decision 6.13 (item 13): the due list in Hindi. The days-to-due signs are whole sentences in Hindi,
// the two labelled dates read in Hindi words ("काम पूरा करने की तारीख ...", "अगली पेशी: ...") and never as YYYY-MM-DD,
// the titles stay as they are, and a row opens the same draft whichever language it is read in.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dateInWords } from '@arzi/core/dateWords';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { DraftMeta } from '@arzi/core/types';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { DueList } from './DueList';

const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);

const ISO = /\d{4}-\d{2}-\d{2}/;

const meta = (id: string, title: string, dueDate: string | null, urgent = false, nextDate: string | null = null): DraftMeta => ({
  id,
  title,
  status: 'in_progress',
  dueDate,
  urgent,
  nextDate,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

const LATE = 'Zorvan Quillfeather appeal';
const TODAY = 'Mirel Tandakar reply';
const TOMORROW = 'Rovan Selk petition';
const LATER = 'Zorvan Quillfeather review';
const data = [LATE, TODAY, TOMORROW, LATER, hi('doctype.short.petition')];

describe('DueList in Hindi', () => {
  it('says nothing is due in Hindi', () => {
    const { container } = renderHindi(<DueList items={[]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText(hi('frame.due.nothing'))).toBeInTheDocument();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('leaves no English on any due sign, and gives both labelled dates in Hindi words', () => {
    const { container } = renderHindi(
      <DueList
        items={[
          meta('d1', LATE, '2026-12-10', false, '2027-02-10'),
          meta('d2', TODAY, '2026-12-12'),
          meta('d3', TOMORROW, '2026-12-13'),
          meta('d4', LATER, '2026-12-15', true),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    const badge = container.querySelector('.badge--danger');
    expect(badge?.textContent).toBe(hi('frame.due.overdue'));
    expect(screen.getByText(hi('frame.due.today'))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.due.tomorrow'))).toBeInTheDocument();
    // Three days is more than one, and the sentence says what it says in English, in Hindi.
    expect(screen.getByText(translate('hi', 'frame.due.in_days', { days: 3 }))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.due.urgent'))).toBeInTheDocument();
    // Item 13: both labelled dates are Hindi words, never YYYY-MM-DD.
    expect(screen.getByText(hi('stagesix_home.due.work_due_by', { date: dateInWords('2026-12-10', 'hi') ?? '' })))
      .toBeInTheDocument();
    expect(screen.getAllByText(/^काम पूरा करने की तारीख/)).toHaveLength(4);
    expect(screen.getByText(hi('stagesix_home.due.next_court_date', { date: dateInWords('2027-02-10', 'hi') ?? '' })))
      .toBeInTheDocument();
    expect(container.textContent).not.toMatch(ISO);
    // The group headings are Hindi words too.
    for (const key of ['design_d.due.group_overdue', 'design_d.due.group_today', 'design_d.due.group_this_week']) {
      expect(screen.getByRole('heading', { name: hi(key) })).toBeInTheDocument();
    }
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('opens the same draft in Hindi as in English', async () => {
    const onOpen = vi.fn();
    const items = [meta('d1', LATE, '2026-12-10')];
    const hindi = renderHindi(<DueList items={items} today="2026-12-12" onOpen={onOpen} />);
    const hindiButton = screen.getByRole('button', { name: LATE });
    await userEvent.click(hindiButton);
    // The clicked button is passed as the opener: a pointer click does not focus it in every browser.
    expect(onOpen).toHaveBeenCalledWith('d1', hindiButton);
    hindi.unmount();

    vi.mocked(onOpen).mockClear();
    render(<DueList items={items} today="2026-12-12" onOpen={onOpen} />);
    const englishButton = screen.getByRole('button', { name: LATE });
    await userEvent.click(englishButton);
    expect(onOpen).toHaveBeenCalledWith('d1', englishButton);
  });

  it('reads the same rows in the new language when the language changes', () => {
    const items = [meta('d1', LATE, '2026-12-10')];
    const Screen = ({ lang }: { lang: UiLang }) => (
      <UiLangProvider value={lang}>
        <DueList items={items} today="2026-12-12" onOpen={vi.fn()} />
      </UiLangProvider>
    );
    const { rerender } = render(<Screen lang="en" />);
    // The danger badge is the row's own word; the heading is the group's.
    expect(document.querySelector('.badge--danger')?.textContent).toBe('Overdue');
    expect(screen.getByText('Work due by 10 December 2026')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overdue' })).toBeInTheDocument();
    rerender(<Screen lang="hi" />);
    expect(document.querySelector('.badge--danger')?.textContent).toBe(hi('frame.due.overdue'));
    expect(screen.getByText(hi('stagesix_home.due.work_due_by', { date: dateInWords('2026-12-10', 'hi') ?? '' })))
      .toBeInTheDocument();
    expect(screen.getByRole('heading', { name: hi('design_d.due.group_overdue') })).toBeInTheDocument();
    // The row is the same row, with the same draft on it.
    expect(screen.getByRole('button', { name: LATE })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});
