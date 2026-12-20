// The paper sheet (decision 6.3, cut 1): every section of the current document in catalogue order, its heading and
// paragraphs with the labels map in the margin and the text passed through render; paragraphs are selectable text and
// each has a visible "Edit paragraph" button named with its label (review M5); an empty model section shows "Not
// drafted yet" and "Draft this section", an empty code-built section shows the placeholder note and no draft action
// (review Sol 8); the reading-view label stands at the top; wide shows the outline rail and not wide folds the
// outline above the sheet. The view switch keeps aria-pressed.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet, DraftViewSwitch } from './PaperSheet';

const spec = (id: SectionSpec['id'], document: SectionSpec['document'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document, title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [
  spec('cause_title', 'petition', 'Cause title', 'code'),
  spec('synopsis', 'petition', 'Synopsis', 'model'),
  spec('grounds', 'petition', 'Grounds', 'model'),
  spec('stay_application', 'stay', 'Stay application', 'model'),
];
const at = '2026-02-01T10:00:00.000Z';
const rev = (texts: readonly string[]) => ({ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
  paragraphs: texts.map((text, index) => ({ id: `p${String(index + 1)}`, text, factIds: [], basis: null })) });
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [rev(['The notice was served.', 'The order was not complied with.'])] };
const synopsis: SectionDraft = { sectionId: 'synopsis', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [rev(['The petitioner seeks relief.'])] };

const labels = new Map<string, string>([['p1', '1'], ['p2', '2']]);
const renderText = (text: string): string => text.replace('{{para:x}}', 'paragraph 4');

function setup(over: Partial<Parameters<typeof PaperSheet>[0]> = {}) {
  const props = {
    catalogue, document: 'petition' as const, sections: { grounds, synopsis }, labels, render: renderText,
    wide: true, onOpenParagraph: vi.fn(), onOpenSection: vi.fn(), ...over,
  };
  return { props, ...render(<PaperSheet {...props} />) };
}

describe('PaperSheet', () => {
  it('shows the reading-view label at the top', () => {
    setup();
    expect(screen.getByText('Reading view, not the final Word layout')).toBeInTheDocument();
  });

  it('lists every section of the document in catalogue order and none of another document', () => {
    setup();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Cause title', 'Synopsis', 'Grounds']);
    expect(screen.queryByRole('heading', { name: 'Stay application' })).not.toBeInTheDocument();
  });

  it('draws each paragraph as selectable text with its label from the map and an Edit paragraph button', () => {
    setup();
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const groundsSection = within(sheet).getByRole('region', { name: 'Grounds' });
    // The paragraph is text, never a button: it can be selected and copied (review M5).
    const text = within(groundsSection).getByText('The notice was served.');
    expect(text.closest('button')).toBeNull();
    expect(text.closest('.paper-sheet__para')?.textContent).toBe('1 The notice was served.');
    expect(within(groundsSection).getByText('The order was not complied with.').closest('button')).toBeNull();
    expect(within(groundsSection).getByText('The order was not complied with.').closest('.paper-sheet__para')?.textContent)
      .toBe('2 The order was not complied with.');
    // A visible button beside each paragraph carries its label in its name; no hover-only control.
    const buttons = within(groundsSection).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(within(groundsSection).getByRole('button', { name: 'Edit paragraph 1' })).toBeInTheDocument();
    expect(within(groundsSection).getByRole('button', { name: 'Edit paragraph 2' })).toBeInTheDocument();
  });

  it('names the Edit paragraph button without a label when the paragraph has none', () => {
    setup({ labels: new Map<string, string>() });
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const groundsSection = within(sheet).getByRole('region', { name: 'Grounds' });
    expect(within(groundsSection).getAllByRole('button', { name: 'Edit paragraph' })).toHaveLength(2);
    expect(within(groundsSection).getByText('The notice was served.').closest('button')).toBeNull();
  });

  it('passes a paragraph text through render and opens it from its Edit paragraph button', async () => {
    const { props } = setup({ sections: { grounds: { ...grounds, revisions: [rev(['See {{para:x}}.', 'Second.'])] }, synopsis } });
    expect(screen.getByText('See paragraph 4.').closest('button')).toBeNull();
    expect(screen.getByText('See paragraph 4.').closest('.paper-sheet__para')?.textContent).toBe('1 See paragraph 4.');
    await userEvent.click(screen.getByRole('button', { name: 'Edit paragraph 2' }));
    expect(props.onOpenParagraph).toHaveBeenCalledTimes(1);
    expect(props.onOpenParagraph).toHaveBeenCalledWith('grounds', 'p2');
  });

  it('shows no draft action on an empty code-built section and says the app fills it in', async () => {
    const { props } = setup();
    const section = screen.getByRole('region', { name: 'Cause title' });
    expect(within(section).getByText('The app fills this in when the file is made.')).toBeInTheDocument();
    // Final polish: no short rule under a heading.
    expect(section.querySelector('.paper-sheet__blank')).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Draft this section' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
    expect(props.onOpenSection).not.toHaveBeenCalled();
  });

  it('shows an empty model section as one 56 px row "Grounds: not drafted yet" with "Draft Grounds", and opens that section', async () => {
    const { props } = setup({ sections: { synopsis } });
    const groundsSection = screen.getByRole('region', { name: 'Grounds' });
    expect(within(groundsSection).getByText('Grounds: not drafted yet')).toBeInTheDocument();
    // One row: no heading, no short rule, a 56 px row and a 44 px link.
    expect(groundsSection.querySelector('.paper-sheet__blank')).toBeNull();
    expect(within(groundsSection).queryByRole('heading')).not.toBeInTheDocument();
    expect(groundsSection).toHaveStyle({ minHeight: '56px' });
    expect(within(groundsSection).getAllByRole('button')).toHaveLength(1);
    expect(within(groundsSection).getByRole('button', { name: 'Draft Grounds' })).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(within(groundsSection).getByRole('button', { name: 'Draft Grounds' }));
    expect(props.onOpenSection).toHaveBeenCalledTimes(1);
    expect(props.onOpenSection).toHaveBeenCalledWith('grounds');
  });

  it('treats a draft with no text as not drafted', () => {
    setup({ sections: { grounds: { ...grounds, revisions: [rev(['   '])] }, synopsis } });
    const section = screen.getByRole('region', { name: 'Grounds' });
    expect(within(section).getByText('Grounds: not drafted yet')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Draft Grounds' })).toBeInTheDocument();
  });

  it('offers one primary at the top for the next section to draft, in page order, and none when all are drafted', async () => {
    const { props, unmount } = setup({ sections: {} });
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const next = within(sheet).getByRole('button', { name: 'Draft the next section: Synopsis' });
    expect(next).toHaveClass('btn-primary');
    expect(next).toHaveStyle({ minHeight: '44px' });
    expect(sheet.querySelectorAll('.btn-primary')).toHaveLength(1);
    await userEvent.click(next);
    expect(props.onOpenSection).toHaveBeenCalledWith('synopsis');
    unmount();
    setup();
    expect(screen.queryByRole('button', { name: /^Draft the next section/ })).not.toBeInTheDocument();
  });

  it('shows on paper the same List of dates rows the Word file prints', () => {
    const withDates = [...catalogue.slice(0, 1), spec('list_of_dates', 'petition', 'List of dates', 'code'), ...catalogue.slice(1)];
    setup({ catalogue: withDates, chronology: [
      { id: 'c1', dateText: '1 March 2024', event: 'The order was passed.' },
      { id: 'c2', dateText: '5 April 2024', event: 'The appeal was filed.' },
    ], onAddDates: vi.fn() });
    const section = screen.getByRole('region', { name: 'List of dates' });
    const rows = within(section).getAllByRole('row').map((row) => row.textContent);
    expect(rows).toEqual(['DateEvent', '1 March 2024The order was passed.', '5 April 2024The appeal was filed.']);
    expect(within(section).queryByText('The app fills this in when the file is made.')).not.toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
  });

  it('puts "Approve <section>" beside "Change this section" at the end of a drafted section, and Approved once approved', async () => {
    const onApprove = vi.fn();
    const { props } = setup({ onApprove });
    const groundsSection = screen.getByRole('region', { name: 'Grounds' });
    const approve = within(groundsSection).getByRole('button', { name: 'Approve Grounds' });
    expect(approve).toHaveClass('btn-primary');
    expect(approve).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(approve);
    expect(onApprove).toHaveBeenCalledWith('grounds');
    await userEvent.click(within(groundsSection).getByRole('button', { name: 'Change this section' }));
    expect(props.onOpenSection).toHaveBeenCalledWith('grounds');
    const synopsisSection = screen.getByRole('region', { name: 'Synopsis' });
    expect(within(synopsisSection).queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(within(synopsisSection).getByText('Approved')).toBeInTheDocument();
  });

  it('offers no approval on paper without onApprove', () => {
    setup();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it('puts Basis of verification below each paragraph of a section that asks for one, and sets it', async () => {
    const facts: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [rev(['The petitioner was appointed.'])] };
    const onSetBasis = vi.fn();
    setup({ catalogue: [spec('facts', 'petition', 'Facts', 'model'), ...catalogue.slice(1)], sections: { facts, grounds, synopsis }, onSetBasis });
    const factsSection = screen.getByRole('region', { name: 'Facts' });
    const select = within(factsSection).getByRole('combobox', { name: 'Basis of verification' });
    expect(select).toHaveStyle({ minHeight: '44px' });
    // Final design check, item 2: its label has its own line above the list, as every other field has.
    const basisLabel = within(factsSection).getByText('Basis of verification', { selector: 'label' });
    expect(basisLabel.style.flexBasis).toBe('100%');
    expect(basisLabel.parentElement).toBe(select.parentElement);
    expect(basisLabel.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Below the text, not above it.
    const text = within(factsSection).getByText('The petitioner was appointed.');
    expect(text.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.selectOptions(select, 'Records');
    expect(onSetBasis).toHaveBeenCalledWith('facts', 'p1', 'records');
    // Grounds is not sworn: no basis there.
    expect(within(screen.getByRole('region', { name: 'Grounds' })).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('disables Basis of verification while Arzi drafts that section, and leaves it alone otherwise', () => {
    const facts: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [rev(['The petitioner was appointed.'])] };
    const onSetBasis = vi.fn();
    const base = { catalogue: [spec('facts', 'petition', 'Facts', 'model'), ...catalogue.slice(1)], sections: { facts, grounds, synopsis }, onSetBasis };
    const { unmount } = setup({ ...base, busy: 'facts' });
    expect(within(screen.getByRole('region', { name: 'Facts' })).getByRole('combobox', { name: 'Basis of verification' })).toBeDisabled();
    unmount();
    setup({ ...base, busy: 'grounds' });
    expect(within(screen.getByRole('region', { name: 'Facts' })).getByRole('combobox', { name: 'Basis of verification' })).toBeEnabled();
  });

  it('says "No dates to include" with an "Add dates" link when the List of dates has no row', async () => {
    const withDates = [spec('list_of_dates', 'petition', 'List of dates', 'code'), ...catalogue.slice(1)];
    const onAddDates = vi.fn();
    setup({ catalogue: withDates, chronology: [], onAddDates });
    const section = screen.getByRole('region', { name: 'List of dates' });
    expect(within(section).getByText('No dates to include')).toBeInTheDocument();
    expect(within(section).queryByText('The app fills this in when the file is made.')).not.toBeInTheDocument();
    const add = within(section).getByRole('button', { name: 'Add dates' });
    expect(add).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(add);
    expect(onAddDates).toHaveBeenCalledTimes(1);
  });

  it('lists the outline with each section and its status word when wide', () => {
    setup();
    const outline = screen.getByRole('navigation', { name: 'Outline' });
    const items = within(outline).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([
      'Cause titleNot drafted',
      'SynopsisApproved',
      'GroundsDrafted',
    ]);
    expect(screen.queryByRole('button', { name: 'Outline' })).not.toBeInTheDocument();
  });

  it('puts the outline in a fold above the sheet when not wide', async () => {
    setup({ wide: false });
    const fold = screen.getByRole('button', { name: 'Outline' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Outline' })).toBeInTheDocument();
    expect(document.querySelector('.paper-sheet-layout')?.getAttribute('data-wide')).toBe('false');
  });

  it('marks the layout wide when wide', () => {
    setup();
    expect(document.querySelector('.paper-sheet-layout')?.getAttribute('data-wide')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Outline' })).not.toBeInTheDocument();
  });
});

describe('DraftViewSwitch', () => {
  it('shows both choices with aria-pressed on the current view and reports a press', async () => {
    const onView = vi.fn();
    const { rerender } = render(<DraftViewSwitch view="sheet" onView={onView} />);
    const reading = screen.getByRole('button', { name: 'Reading view' });
    const editing = screen.getByRole('button', { name: 'Edit sections' });
    expect(reading).toHaveAttribute('aria-pressed', 'true');
    expect(editing).toHaveAttribute('aria-pressed', 'false');
    expect(reading).toHaveStyle({ minHeight: '44px' });
    expect(editing).toHaveStyle({ minHeight: '44px' });
    await userEvent.click(editing);
    expect(onView).toHaveBeenCalledWith('cards');
    rerender(<DraftViewSwitch view="cards" onView={onView} />);
    expect(screen.getByRole('button', { name: 'Edit sections' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Reading view' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    expect(onView).toHaveBeenLastCalledWith('sheet');
  });
});
