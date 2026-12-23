// U11-FRAME: the drafts list in Hindi. Every word on the list is Hindi, the draft's own words stay as they are, the
// values it hands back do not change with the language, and a change of the language keeps what was typed. The five
// fields sit behind the "Edit dates" fold, which opens in Hindi too.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dateInWords } from '@arzi/core/dateWords';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { MetaPatch } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { DraftsList } from './DraftsList';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const TITLE = 'Zorvan Quillfeather bail plea';
const NOTE = 'Mirel Tandakar note';
// What the advocate typed on the screen itself, in the language of the screen.
const TYPED = 'सुनवाई की तैयारी';

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: TITLE,
  status: 'in_progress',
  dueDate: '2026-12-20',
  urgent: false,
  nextDate: null,
  orderNote: NOTE,
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
});

const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);

// The words the test itself puts on the screen: the draft's title and its note. The short type label shows the usual
// Hindi word with the English term in brackets, so the English word inside the brackets is allowed.
const data = [TITLE, NOTE, TYPED, 'Writ'];

const openAllDates = async (): Promise<void> => {
  // Each row's Dates button is named by its one word and described by its draft's title.
  const fold = hi('polish_due_drafts.drafts.dates');
  expect(screen.getAllByRole('button', { name: fold })).toHaveLength(2);
  for (const button of screen.getAllByRole('button', { name: fold })) {
    expect(button).toHaveAccessibleName(fold);
    expect(button).not.toHaveAccessibleDescription('');
  }
  await userEvent.click(screen.getAllByRole('button', { name: fold })[0]!);
  await userEvent.click(screen.getAllByRole('button', { name: fold })[1]!);
};

describe('DraftsList in Hindi', () => {
  it('says the list is empty in Hindi', () => {
    const { container } = renderHindi(
      <DraftsList drafts={[]} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText(hi('drafts.empty'))).toBeInTheDocument();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('leaves no English on a filled row, with an overdue and an archived one too', async () => {
    const { container } = renderHindi(
      <DraftsList
        drafts={[meta({ dueDate: '2026-12-01' }), meta({ id: 'd2', title: 'Rovan Selk reply', status: 'archived', dueDate: null })]}
        today="2026-12-12"
        onOpen={vi.fn()}
        onUpdateMeta={vi.fn()}
        statuses={statuses}
      />,
    );
    await openAllDates();
    // Every field label, every status in the select, the overdue sign and the archived sign read in Hindi. There are
    // two rows, so each label is on the screen twice.
    for (const key of ['drafts.field.status', 'drafts.field.due_date', 'drafts.field.urgent', 'drafts.field.next_date', 'drafts.field.note']) {
      expect(screen.getAllByLabelText(hi(key))).toHaveLength(2);
    }
    for (const status of statuses) {
      expect(screen.getAllByRole('option', { name: hi(`status.${status}`) })).toHaveLength(2);
    }
    expect(screen.getByText(hi('tracker.overdue'))).toBeInTheDocument();
    // The archived word in the read-only line of the second row, beside its title, and in both status selects.
    expect(screen.getAllByText(hi('status.archived'))).toHaveLength(4);
    // The short label of the draft's type is Hindi with the English term in brackets.
    expect(screen.getAllByText(hi('doctype.short.petition'))).toHaveLength(2);
    expect(englishLeft(container, [...data, 'Rovan Selk reply'])).toEqual([]);
  });

  it('hands back the same values in Hindi as in English', async () => {
    const onUpdateMeta = vi.fn();
    const onOpen = vi.fn();
    const start = () =>
      renderHindi(
        <DraftsList drafts={[meta()]} today="2026-12-12" onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={statuses} />,
      );

    const hindi = start();
    await userEvent.click(screen.getByRole('button', { name: hi('polish_due_drafts.drafts.dates'), description: TITLE }));
    await userEvent.selectOptions(screen.getByLabelText(hi('drafts.field.status')), 'filed');
    const hindiButton = screen.getByRole('button', { name: TITLE });
    await userEvent.click(hindiButton);
    const hindiCalls = onUpdateMeta.mock.calls.slice();
    expect(hindiCalls).toEqual([['d1', { status: 'filed' }]]);
    // The clicked button is passed as the opener: a pointer click does not focus it in every browser.
    expect(onOpen).toHaveBeenCalledWith('d1', hindiButton);
    hindi.unmount();

    // The same clicks on the English screen reach the store with exactly the same values.
    vi.mocked(onUpdateMeta).mockClear();
    vi.mocked(onOpen).mockClear();
    render(
      <DraftsList drafts={[meta()]} today="2026-12-12" onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={statuses} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Dates', description: TITLE }));
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'filed');
    const englishButton = screen.getByRole('button', { name: TITLE });
    await userEvent.click(englishButton);
    expect(onUpdateMeta.mock.calls).toEqual(hindiCalls);
    expect(onOpen).toHaveBeenCalledWith('d1', englishButton);
  });
});

// The screen keeps the typed note and the row it belongs to when the interface language changes under it.
const Harness = ({ lang }: { lang: UiLang }) => {
  const [rows, setRows] = useState<DraftMeta[]>([meta()]);
  const update = async (id: string, patch: MetaPatch): Promise<boolean> => {
    setRows((all) => all.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    return true;
  };
  return (
    <UiLangProvider value={lang}>
      <DraftsList drafts={rows} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={update} statuses={statuses} />
    </UiLangProvider>
  );
};

describe('DraftsList language change', () => {
  it('keeps the typed text when the language changes', async () => {
    const { rerender } = render(<Harness lang="hi" />);
    await userEvent.click(screen.getByRole('button', { name: hi('polish_due_drafts.drafts.dates'), description: TITLE }));
    const note = screen.getByLabelText(hi('drafts.field.note'));
    await userEvent.clear(note);
    await userEvent.type(note, TYPED);
    expect(note).toHaveValue(TYPED);

    rerender(<Harness lang="en" />);
    expect(screen.getByLabelText('Note')).toHaveValue(TYPED);

    rerender(<Harness lang="hi" />);
    expect(screen.getByLabelText(hi('drafts.field.note'))).toHaveValue(TYPED);
  });
});

// Decision 6.13 (item 13): the dates of a row and the relative edit words read in Hindi, never as YYYY-MM-DD.
describe('DraftsList dates in Hindi', () => {
  it('writes both dates and "Edited 2 days ago" in Hindi words, never YYYY-MM-DD', () => {
    const { container } = renderHindi(
      <DraftsList
        drafts={[meta({ updatedAt: '2026-12-10T09:00:00.000Z', court: 'Invented High Court', nextDate: '2027-01-05' })]}
        today="2026-12-12"
        onOpen={vi.fn()}
        onUpdateMeta={vi.fn()}
        statuses={statuses}
      />,
    );
    const shown = { ignore: '[hidden], [hidden] *, script, style' };
    expect(screen.getByText(hi('stagesix_home.edited.days_ago', { days: 2 }), shown)).toBeInTheDocument();
    expect(screen.getByText(dateInWords('2026-12-20', 'hi') ?? '', shown)).toBeInTheDocument();
    expect(screen.getByText(dateInWords('2027-01-05', 'hi') ?? '', shown)).toBeInTheDocument();
    expect(container.querySelector('li')?.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // The court is the advocate's own words: shown as they came.
    expect(screen.getByText('Invented High Court')).toBeInTheDocument();
  });
});
