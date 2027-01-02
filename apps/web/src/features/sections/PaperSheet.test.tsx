// The paper sheet (decision 6.3, cut 1): every section of the current document in catalogue order, its heading and
// paragraphs with the labels map in the margin and the text passed through render; paragraphs are selectable text and
// each has a visible "Edit paragraph" button named with its label (review M5); an empty model section shows "Not
// drafted yet" and "Draft this section", an empty code-built section shows the placeholder note and no draft action
// (review Sol 8); the reading-view label stands at the top on a laptop; wide shows the outline rail and not wide draws
// one 48 px row above the sheet (the two-part "Reading | Edit" switch and the Outline button, which opens the outline
// in a sheet with "View citations" in it and the note on the layout at its foot; final design check, item 4). The view
// switch keeps aria-pressed, shows the short words and keeps its full name for a screen reader.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

describe('PaperSheet: the next section to draft', () => {
  it('presses the same Draft as the card: calls onDraftSection, not a switch to Edit sections, and offers the next one after', async () => {
    const onOpenSection = vi.fn();
    const onDraftSection = vi.fn();
    const { props, rerender } = setup({ sections: {}, onOpenSection, onDraftSection });
    await userEvent.click(screen.getByRole('button', { name: 'Draft the next section: Synopsis' }));
    expect(onDraftSection).toHaveBeenCalledWith('synopsis');
    expect(onOpenSection).not.toHaveBeenCalled();
    // Once Synopsis is drafted, the same place offers the next undrafted one.
    rerender(<PaperSheet {...props} sections={{ synopsis }} onOpenSection={onOpenSection} onDraftSection={onDraftSection} />);
    expect(screen.getByRole('button', { name: 'Draft the next section: Grounds' })).toBeInTheDocument();
  });

  it('the empty row\'s own "Draft <section>" opens the same sheet, not Edit sections', async () => {
    const onOpenSection = vi.fn();
    const onDraftSection = vi.fn();
    setup({ sections: {}, onOpenSection, onDraftSection });
    await userEvent.click(screen.getByRole('button', { name: 'Draft Synopsis' }));
    expect(onDraftSection).toHaveBeenCalledWith('synopsis');
    expect(onOpenSection).not.toHaveBeenCalled();
  });
});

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

  it('shows no draft action on an empty code-built section, says it is filled from the Brief and links to its place', async () => {
    const onOpenBriefStep = vi.fn();
    const { props } = setup({ onOpenBriefStep });
    const section = screen.getByRole('region', { name: 'Cause title' });
    expect(within(section).getByText('Filled from the Brief')).toBeInTheDocument();
    expect(within(section).queryByText('Not drafted')).not.toBeInTheDocument();
    // Final polish: no short rule under a heading.
    expect(section.querySelector('.paper-sheet__blank')).toBeNull();
    expect(within(section).queryByRole('button', { name: /^Draft this section / })).not.toBeInTheDocument();
    // The link goes to the Brief step the cause title is filled from.
    await userEvent.click(within(section).getByRole('button', { name: 'Parties' }));
    expect(onOpenBriefStep).toHaveBeenCalledWith('parties');
    expect(props.onOpenSection).not.toHaveBeenCalled();
  });

  it('shows an empty model section as one 56 px row "Grounds: not drafted yet" with "Draft Grounds", and opens that section', async () => {
    const { props } = setup({ sections: { synopsis } });
    const groundsSection = screen.getByRole('region', { name: 'Grounds' });
    expect(within(groundsSection).getByText('Grounds: not drafted yet')).toBeInTheDocument();
    // One row: no heading, no short rule, a 56 px row and a link that is 44 px on a laptop, 48 px on a phone.
    expect(groundsSection.querySelector('.paper-sheet__blank')).toBeNull();
    expect(within(groundsSection).queryByRole('heading')).not.toBeInTheDocument();
    expect(groundsSection).toHaveStyle({ minHeight: '56px' });
    expect(within(groundsSection).getAllByRole('button')).toHaveLength(1);
    expect((within(groundsSection).getByRole('button', { name: 'Draft Grounds' }) as HTMLElement).style.minHeight).toBe('var(--tap-target, 44px)');
    await userEvent.click(within(groundsSection).getByRole('button', { name: 'Draft Grounds' }));
    expect(props.onOpenSection).toHaveBeenCalledTimes(1);
    expect(props.onOpenSection).toHaveBeenCalledWith('grounds');
  });

  it('says on the row of the section being drafted that its answer is on its way', () => {
    setup({ sections: { synopsis }, busy: 'grounds' });
    expect(within(screen.getByRole('region', { name: 'Grounds' }))
      .getByText('Drafting Grounds. Keep this draft open until the answer arrives.')).toBeInTheDocument();
  });

  it('treats a draft with no text as not drafted', () => {
    setup({ sections: { grounds: { ...grounds, revisions: [rev(['   '])] }, synopsis } });
    const section = screen.getByRole('region', { name: 'Grounds' });
    expect(within(section).getByText('Grounds: not drafted yet')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Draft Grounds' })).toBeInTheDocument();
  });

  it('offers the next section to draft plain on top, so the header next line stays the one filled button', async () => {
    const { props, unmount } = setup({ sections: {} });
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    const next = within(sheet).getByRole('button', { name: 'Draft the next section: Synopsis' });
    expect(next).not.toHaveClass('btn-primary');
    expect((next as HTMLElement).style.minHeight).toBe('var(--tap-target, 44px)');
    expect(sheet.querySelectorAll('.btn-primary')).toHaveLength(0);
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
    expect((approve as HTMLElement).style.minHeight).toBe('var(--tap-target, 44px)');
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
    expect((select as HTMLElement).style.minHeight).toBe('var(--tap-target, 44px)');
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
    expect((add as HTMLElement).style.minHeight).toBe('var(--tap-target, 44px)');
    await userEvent.click(add);
    expect(onAddDates).toHaveBeenCalledTimes(1);
  });

  it('lists the outline with each section and its status word when wide', () => {
    setup();
    const outline = screen.getByRole('navigation', { name: 'Outline' });
    const items = within(outline).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([
      'Cause titleFilled from the Brief',
      'SynopsisApproved',
      'GroundsDrafted',
    ]);
    expect(screen.queryByRole('button', { name: 'Outline' })).not.toBeInTheDocument();
  });

  it('marks the list of dates Filled from the Brief in the outline, never Not drafted', () => {
    const withDates = [spec('list_of_dates', 'petition', 'List of dates', 'code'), ...catalogue.slice(1)];
    setup({ catalogue: withDates, chronology: [], onAddDates: vi.fn() });
    const outline = screen.getByRole('navigation', { name: 'Outline' });
    expect(within(outline).getAllByRole('listitem').map((li) => li.textContent)).toContain(
      'List of datesFilled from the Brief');
  });

  it('puts the outline in a sheet opened from the Outline button when not wide, with View citations and the note at its foot', async () => {
    const onViewCitations = vi.fn();
    const onView = vi.fn();
    render(<PaperSheet catalogue={catalogue} document="petition" sections={{ grounds, synopsis }} labels={labels}
      render={renderText} wide={false} onOpenParagraph={vi.fn()} onOpenSection={vi.fn()} view="sheet"
      onView={onView} onViewCitations={onViewCitations} />);
    // One row above the paper: the two-part switch ("Reading" pressed) and the Outline button.
    const bar = document.querySelector('.paper-sheet__bar');
    expect(bar).not.toBeNull();
    const barButtons = within(bar as HTMLElement).getAllByRole('button');
    expect(barButtons.map((b) => b.textContent)).toEqual(['Reading', 'Edit', 'Outline']);
    expect(barButtons[2]).toHaveAttribute('aria-haspopup', 'dialog');
    expect(barButtons[2]).toHaveAttribute('aria-expanded', 'false');
    const outlineSheetId = barButtons[2]!.getAttribute('aria-controls');
    expect(outlineSheetId).toBeTruthy();
    expect(barButtons[2]).toHaveStyle({ minHeight: '48px' });
    expect(document.querySelector('.paper-sheet-layout')?.getAttribute('data-wide')).toBe('false');
    // The note is no longer above the words: it waits at the foot of the outline sheet.
    expect(screen.queryByText('Reading view, not the final Word layout')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(barButtons[2] as HTMLElement);
    expect(barButtons[2]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Outline' })).toHaveAttribute('id', outlineSheetId!);
    const dialog = within(screen.getByRole('dialog', { name: 'Outline' }));
    const outline = dialog.getByRole('navigation', { name: 'Outline' });
    const rows = within(outline).getAllByRole('button');
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toHaveStyle({ minHeight: '48px' });
    expect(dialog.getByText('Reading view, not the final Word layout').closest('.side-sheet__foot')).not.toBeNull();
    expect(dialog.getByRole('button', { name: 'View citations' })).toBeInTheDocument();
    // A row closes the sheet and, once the closed sheet's step back over its entry has landed, lands on its
    // section, whose heading takes the focus.
    await userEvent.click(within(outline).getByRole('button', { name: /^Grounds/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Grounds' })).toHaveFocus());
    // Opened again, "View citations" is the way to the cited authorities.
    await userEvent.click(screen.getByRole('button', { name: 'Outline' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Outline' })).getByRole('button', { name: 'View citations' }));
    expect(onViewCitations).toHaveBeenCalledTimes(1);
    expect(onView).not.toHaveBeenCalled();
  });

  it('marks the layout wide when wide', () => {
    setup();
    expect(document.querySelector('.paper-sheet-layout')?.getAttribute('data-wide')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Outline' })).not.toBeInTheDocument();
    // No phone row on a laptop: the outline stands as the rail and the note above the words.
    expect(document.querySelector('.paper-sheet__bar')).toBeNull();
    expect(screen.getByText('Reading view, not the final Word layout')).toBeInTheDocument();
  });

  it('leaves no Review button at the top: the next line carries the review step', () => {
    const onApprove = vi.fn();
    setup({ sections: { grounds }, onApprove });
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    expect(within(sheet).queryByRole('button', { name: /^Review / })).not.toBeInTheDocument();
    const top = sheet.querySelector('.paper-sheet__top') as HTMLElement | null;
    if (top !== null) expect(within(top).queryByRole('button', { name: /^Review / })).toBeNull();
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

  it('is one two-part switch of 48 px halves with the short words on a phone, each half keeping its full name', async () => {
    const onView = vi.fn();
    const { rerender } = render(<DraftViewSwitch view="sheet" onView={onView} compact />);
    const reading = screen.getByRole('button', { name: 'Reading view' });
    const editing = screen.getByRole('button', { name: 'Edit sections' });
    // Final design check, item 4: the short words "Reading" and "Edit" over the full names a screen reader hears.
    expect(reading).toHaveTextContent(/^Reading$/);
    expect(editing).toHaveTextContent(/^Edit$/);
    expect(reading).toHaveStyle({ minHeight: '48px' });
    expect(editing).toHaveStyle({ minHeight: '48px' });
    expect(document.querySelector('.draft-view-switch')?.getAttribute('data-compact')).toBe('true');
    rerender(<DraftViewSwitch view="cards" onView={onView} compact />);
    expect(screen.getByRole('button', { name: 'Edit sections' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Reading view' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Reading view' }));
    expect(onView).toHaveBeenLastCalledWith('sheet');
  });
});

describe('PaperSheet on an out-of-date section', () => {
  it('says so beside Approve and in the outline, never only "Drafted"', () => {
    const stale: SectionDraft = { ...grounds, status: 'stale', staleBecause: 'A fact changed after this draft.' };
    setup({ sections: { grounds: stale, synopsis }, onApprove: vi.fn() });
    const section = within(screen.getByRole('article', { name: 'Reading view' })).getByRole('region', { name: 'Grounds' });
    expect(within(section).getByText('Stale')).toBeInTheDocument();
    expect(within(section).getByText('A fact changed after this draft.')).toBeInTheDocument();
    const row = screen.getByRole('navigation').querySelector('[data-outline="grounds"]');
    expect(row?.textContent).toBe('GroundsStale');
  });

  it('never shows the id of the question whose answer made it out of date', () => {
    const stale: SectionDraft = { ...grounds, status: 'stale',
      staleBecause: 'answered question 1ccd064f-a95f-4293-aba9-cf75e9cf1c42' };
    setup({ sections: { grounds: stale, synopsis }, onApprove: vi.fn() });
    const section = within(screen.getByRole('article', { name: 'Reading view' })).getByRole('region', { name: 'Grounds' });
    expect(within(section).getByText('Stale')).toBeInTheDocument();
    expect(within(section).queryByText(/1ccd064f|answered question/)).not.toBeInTheDocument();
  });
});

describe('PaperSheet: the basis box of the petition verification written by rule', () => {
  const clause = 'I, the deponent above named, do hereby verify that the contents are true.';
  const specOf = (id: SectionSpec['id'], title: string): SectionSpec => spec(id, 'petition', title, 'model');
  const draftOf = (id: SectionSpec['id'], text: string): SectionDraft => ({
    sectionId: id, status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev([text])],
  });
  const ruleVerification = (handEdited: boolean): SectionDraft => ({
    sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{
      rev: 1, createdAt: at, instruction: null, model: null, promptVersion: 'rule-verification:v1:invented',
      paragraphs: [{ id: 'p1', text: handEdited ? `${clause} Changed by hand.` : clause, factIds: [], basis: null,
        ...(handEdited ? { editedBy: 'advocate' as const, editedAt: at } : {}) }],
    }],
  });
  const withVerification = (verification: SectionDraft) => ({
    facts: draftOf('facts', 'Invented fact paragraph.'), grounds: draftOf('grounds', 'Invented grounds paragraph.'),
    prayer: draftOf('prayer', 'Invented prayer paragraph.'), affidavit: draftOf('affidavit', 'Invented affidavit paragraph.'),
    verification, synopsis: draftOf('synopsis', 'Invented synopsis paragraph.'),
  });
  const paperCatalogue: SectionSpec[] = [
    specOf('facts', 'Facts'), specOf('grounds', 'Grounds'), specOf('prayer', 'Prayer'),
    specOf('affidavit', 'Affidavit'), specOf('verification', 'Verification'), specOf('synopsis', 'Synopsis'),
  ];
  const boxIn = (section: string) => within(screen.getByRole('region', { name: section }))
    .queryByRole('combobox', { name: 'Basis of verification' });

  it('absent for the rule\'s clause, present for a clause changed by hand and for every other sworn paragraph', () => {
    const { rerender, props } = setup({
      catalogue: paperCatalogue, sections: withVerification(ruleVerification(false)), onSetBasis: vi.fn(),
    });
    expect(boxIn('Verification')).not.toBeInTheDocument();
    expect(boxIn('Facts')).toBeInTheDocument();
    expect(boxIn('Affidavit')).toBeInTheDocument();
    expect(boxIn('Grounds')).not.toBeInTheDocument();
    expect(boxIn('Prayer')).not.toBeInTheDocument();
    expect(boxIn('Synopsis')).not.toBeInTheDocument();
    rerender(<PaperSheet {...props} catalogue={paperCatalogue}
      sections={withVerification(ruleVerification(true))} onSetBasis={vi.fn()} />);
    expect(boxIn('Verification')).toBeInTheDocument();
  });
});
