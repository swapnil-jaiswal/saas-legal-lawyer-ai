// U11-FRAME: the due list in Hindi. The days-to-due signs are whole sentences in Hindi, the titles stay as they are,
// and a row opens the same draft whichever language it is read in.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { DraftMeta } from '@arzi/core/types';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { DueList } from './DueList';

const hi = (key: string) => translate('hi', key);

const meta = (id: string, title: string, dueDate: string | null, urgent = false): DraftMeta => ({
  id,
  title,
  status: 'in_progress',
  dueDate,
  urgent,
  nextDate: null,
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
const data = [LATE, TODAY, TOMORROW, LATER];

describe('DueList in Hindi', () => {
  it('says nothing is due in Hindi', () => {
    const { container } = renderHindi(<DueList items={[]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText(hi('frame.due.nothing'))).toBeInTheDocument();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('leaves no English on any due sign', () => {
    const { container } = renderHindi(
      <DueList
        items={[
          meta('d1', LATE, '2026-12-10'),
          meta('d2', TODAY, '2026-12-12'),
          meta('d3', TOMORROW, '2026-12-13'),
          meta('d4', LATER, '2026-12-15', true),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText(`${hi('frame.due.overdue')} · 2026-12-10`)).toBeInTheDocument();
    expect(screen.getByText(hi('frame.due.today'))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.due.tomorrow'))).toBeInTheDocument();
    // Three days is more than one, and the sentence says what it says in English, in Hindi.
    expect(screen.getByText(translate('hi', 'frame.due.in_days', { days: 3 }))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.due.urgent'))).toBeInTheDocument();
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
    expect(screen.getByText('Overdue · 2026-12-10')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overdue' })).toBeInTheDocument();
    rerender(<Screen lang="hi" />);
    expect(screen.getByText(`${hi('frame.due.overdue')} · 2026-12-10`)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: hi('design_d.due.group_overdue') })).toBeInTheDocument();
    // The row is the same row, with the same draft on it.
    expect(screen.getByRole('button', { name: LATE })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});
