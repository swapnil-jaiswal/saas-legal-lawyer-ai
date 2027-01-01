// Review 7 on the paper sheet: the List of dates reads as the Word file prints it (the template's heading, columns and
// inclusion; rows waiting for a check are counted, never called "no dates"); Approve waits while its section is being
// drafted and the sheet holds one navy primary; the paper's way to a section is "Change this section"; the paper draws
// a paragraph editor only where the workspace holds one open (PaperSheet.inPlace.test.tsx) and gives the focus back to
// the paragraph it was left from; a citation carries its offset.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChronologyEntry, SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { emptyMatter } from '@arzi/core/matterOps';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { definitionFor } from '@arzi/core/buildDocument';
import { PAPER_CHOICES_KEY } from '@arzi/core/paperChoices';
import { PaperSheet, citedAt, paperListOfDates } from './PaperSheet';

const spec = (id: SectionSpec['id'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document: 'petition', title, source, requiresFacts: false, contextFrom: [] });
const withDates: SectionSpec[] = [
  spec('list_of_dates', 'List of dates', 'code'),
  spec('synopsis', 'Synopsis', 'model'),
  spec('grounds', 'Grounds', 'model'),
  spec('prayer', 'Prayer', 'model'),
];
const at = '2026-02-01T10:00:00.000Z';
const drafted = (sectionId: SectionDraft['sectionId'], texts: readonly string[], status: SectionDraft['status'] = 'drafted'): SectionDraft => ({
  sectionId, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, index) => ({ id: `${sectionId}-p${String(index + 1)}`, text, factIds: [], basis: null })) }],
});
const labels = new Map<string, string>([['grounds-p1', '1'], ['grounds-p2', '2']]);
const renderText = (text: string): string => text;
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const row = (id: string, over: Partial<ChronologyEntry>): ChronologyEntry => ({ id, date: null, dateText: '', event: '',
  factIds: [], annexureId: null, quote: null, status: 'confirmed', ...over });

function setup(over: Partial<Parameters<typeof PaperSheet>[0]> = {}) {
  const props = {
    catalogue: withDates, document: 'petition' as const, sections: {}, labels, render: renderText,
    wide: true, onOpenParagraph: vi.fn(), onOpenSection: vi.fn(), ...over,
  };
  return { props, ...render(<PaperSheet {...props} />) };
}

describe('PaperSheet: the List of dates as the Word file prints it', () => {
  it('draws the template heading and its Date, Event and Annexure columns, with the annexure label', () => {
    const matter = emptyMatter();
    matter.annexures = [{ id: 'x1', label: 'Annexure P-1', description: 'The order', date: null, attached: true, scanned: false }];
    matter.chronology = [
      row('c1', { dateText: '1 March 2024', event: 'The order was passed.', annexureId: 'x1' }),
      row('c2', { dateText: '5 April 2024', event: 'The appeal was filed.' }),
    ];
    const listOfDates = paperListOfDates(matter, template(), definitionFor('petition'));
    setup({ listOfDates, onAddDates: vi.fn() });
    const section = screen.getByRole('region', { name: 'List of dates' });
    expect(within(section).getByRole('heading', { level: 2 }).textContent).toBe('LIST OF DATES AND EVENTS');
    const rows = within(section).getAllByRole('row').map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['Date', 'Event', 'Annexure'],
      ['1 March 2024', 'The order was passed.', 'Annexure P-1'],
      ['5 April 2024', 'The appeal was filed.', ''],
    ]);
    expect(within(section).getAllByRole('columnheader').every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    expect(within(section).queryByText(/waiting for your check/)).not.toBeInTheDocument();
  });

  it('says how many dates wait for a check, with "Check dates", when every row is still proposed', async () => {
    const matter = emptyMatter();
    matter.chronology = [
      row('c1', { dateText: '1 March 2024', event: 'The order was passed.', status: 'proposed', quote: 'passed on 1 March' }),
      row('c2', { dateText: '5 April 2024', event: 'The appeal was filed.', status: 'proposed', quote: 'filed on 5 April' }),
    ];
    const onAddDates = vi.fn();
    setup({ listOfDates: paperListOfDates(matter, template(), definitionFor('petition')), onAddDates });
    const section = screen.getByRole('region', { name: 'List of dates' });
    expect(within(section).getByText('2 dates waiting for your check')).toBeInTheDocument();
    expect(within(section).queryByText('No dates to include')).not.toBeInTheDocument();
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
    const check = within(section).getByRole('button', { name: 'Check dates' });
    expect(check).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(check);
    expect(onAddDates).toHaveBeenCalledTimes(1);
  });

  it('counts one waiting row in the singular, below the rows that do print', () => {
    const matter = emptyMatter();
    matter.chronology = [
      row('c1', { dateText: '1 March 2024', event: 'The order was passed.' }),
      row('c2', { dateText: '5 April 2024', event: 'The appeal was filed.', status: 'proposed', quote: 'filed on 5 April' }),
    ];
    setup({ listOfDates: paperListOfDates(matter, template(), definitionFor('petition')), onAddDates: vi.fn() });
    const section = screen.getByRole('region', { name: 'List of dates' });
    expect(within(section).getAllByRole('row')).toHaveLength(2);
    expect(within(section).getByText('1 date waiting for your check')).toBeInTheDocument();
  });

  it('shows the calendar date the file prints for a row that has a date and no date text', () => {
    const matter = emptyMatter();
    matter.chronology = [row('c1', { date: '2030-01-02', dateText: '', event: 'Invented event.' })];
    Object.assign(matter, { [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_words' } });
    const listOfDates = paperListOfDates(matter, template(), definitionFor('petition'));
    expect(listOfDates.rows[0]?.cells[0]?.text).toBe('2 January 2030');
    expect(paperListOfDates(matter, null, definitionFor('petition')).rows[0]?.cells[0]?.text).toBe('2 January 2030');
    setup({ listOfDates, onAddDates: vi.fn() });
    const section = screen.getByRole('region', { name: 'List of dates' });
    const rows = within(section).getAllByRole('row').map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['Date', 'Event', 'Annexure'],
      ['2 January 2030', 'Invented event.', ''],
    ]);
  });

  it('shows no List of dates when the template leaves the table out', () => {
    const matter = emptyMatter();
    matter.chronology = [row('c1', { dateText: '1 March 2024', event: 'The order was passed.' })];
    const suppressed = template();
    suppressed.components = { ...suppressed.components, listOfDates: false };
    const listOfDates = paperListOfDates(matter, suppressed, definitionFor('petition'));
    expect(listOfDates.prints).toBe(false);
    setup({ listOfDates });
    expect(screen.queryByRole('region', { name: 'List of dates' })).not.toBeInTheDocument();
    expect(screen.queryByText('The order was passed.')).not.toBeInTheDocument();
  });
});

describe('PaperSheet: approval and the one primary', () => {
  const primaries = () => Array.from(document.querySelectorAll('.btn-primary'));

  it('disables Approve while that section is being drafted, and only that one', async () => {
    const onApprove = vi.fn();
    setup({ sections: { synopsis: drafted('synopsis', ['A short synopsis.']), grounds: drafted('grounds', ['First.']) },
      onApprove, busy: 'grounds' });
    const approveGrounds = screen.getByRole('button', { name: 'Approve Grounds' });
    expect(approveGrounds).toBeDisabled();
    await userEvent.click(approveGrounds);
    expect(onApprove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Approve Synopsis' })).toBeEnabled();
  });

  it('makes the first Approve the one navy primary while a section waits, not the drafting button', () => {
    setup({ sections: { synopsis: drafted('synopsis', ['A short synopsis.']), grounds: drafted('grounds', ['First.']) },
      onApprove: vi.fn() });
    // Prayer is empty, so the drafting button is there, but it is not navy while sections wait for approval.
    const next = screen.getByRole('button', { name: 'Draft the next section: Prayer' });
    expect(next).not.toHaveClass('btn-primary');
    expect(primaries()).toEqual([screen.getByRole('button', { name: 'Approve Synopsis' })]);
    expect(screen.getByRole('button', { name: 'Approve Grounds' })).not.toHaveClass('btn-primary');
  });

  it('makes the drafting button plain when nothing waits for approval, so the header next line is the one primary', () => {
    setup({ sections: { synopsis: drafted('synopsis', ['A short synopsis.'], 'approved') }, onApprove: vi.fn() });
    const next = screen.getByRole('button', { name: 'Draft the next section: Grounds' });
    expect(next).not.toHaveClass('btn-primary');
    expect(primaries()).toEqual([]);
  });

  it('names the way from a drafted section to its card "Change this section", never "Redraft"', async () => {
    const { props } = setup({ sections: { grounds: drafted('grounds', ['First.']) }, onApprove: vi.fn() });
    const grounds = within(screen.getByRole('region', { name: 'Grounds' }));
    expect(grounds.queryByRole('button', { name: 'Redraft' })).not.toBeInTheDocument();
    const change = grounds.getByRole('button', { name: 'Change this section' });
    expect(change).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(change);
    expect(props.onOpenSection).toHaveBeenCalledWith('grounds');
  });
});

describe('PaperSheet: editing a paragraph', () => {
  it('"Edit paragraph" asks the workspace to open it: the paper draws no editor the workspace does not hold open', async () => {
    const { props } = setup({ sections: { grounds: drafted('grounds', ['First.', 'Second.']) } });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit paragraph 2' }));
    expect(props.onOpenParagraph).toHaveBeenCalledWith('grounds', 'grounds-p2');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('gives the focus back to the paragraph it was left from when the paper opens again', () => {
    setup({ sections: { grounds: drafted('grounds', ['First.', 'Second.']) },
      returnTo: { sectionId: 'grounds', paragraphId: 'grounds-p2' } });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit paragraph 2' }));
  });

  it('gives the focus back to "Change this section" when it was left from a section', () => {
    setup({ sections: { grounds: drafted('grounds', ['First.']) }, onApprove: vi.fn(),
      returnTo: { sectionId: 'grounds', paragraphId: '' } });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change this section' }));
  });

  it('gives the focus to the paragraph itself when its Edit button is disabled while the section is drafted', () => {
    setup({ sections: { grounds: drafted('grounds', ['First.', 'Second.']) }, busy: 'grounds',
      returnTo: { sectionId: 'grounds', paragraphId: 'grounds-p2' } });
    expect(screen.getByRole('button', { name: 'Edit paragraph 2' })).toBeDisabled();
    const focused = document.activeElement;
    expect(focused).not.toBe(document.body);
    expect(focused?.tagName).toBe('P');
    expect(focused).toHaveTextContent('Second.');
    expect(focused).toHaveAttribute('tabindex', '-1');
  });

  it('gives the focus to the section heading when the paragraph is gone, busy or not', () => {
    const { unmount } = setup({ sections: { grounds: drafted('grounds', ['First.']) },
      returnTo: { sectionId: 'grounds', paragraphId: 'grounds-p9' } });
    const heading = within(screen.getByRole('region', { name: 'Grounds' })).getByRole('heading', { level: 2 });
    expect(document.activeElement).toBe(heading);
    expect(heading).toHaveAttribute('tabindex', '-1');
    unmount();
    setup({ sections: { grounds: drafted('grounds', ['First.']) }, busy: 'grounds',
      returnTo: { sectionId: 'grounds', paragraphId: 'grounds-p9' } });
    expect(document.activeElement).toBe(within(screen.getByRole('region', { name: 'Grounds' })).getByRole('heading', { level: 2 }));
  });
});

describe('citedAt', () => {
  it('reads the authority and passage of the marker at an offset, and nothing elsewhere', () => {
    const text = 'Void. {{cite:a1#ps1}} Also void. {{cite:a1#ps2}}';
    expect(citedAt(text, text.indexOf('{{cite:a1#ps2'))).toEqual({ authorityId: 'a1', passageId: 'ps2' });
    expect(citedAt(text, text.indexOf('{{cite:a1#ps1'))).toEqual({ authorityId: 'a1', passageId: 'ps1' });
    expect(citedAt(text, 0)).toBeNull();
  });
});
