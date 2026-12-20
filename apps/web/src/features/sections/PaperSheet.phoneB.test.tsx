// Phone round, piece B (items 4, 5 and 6) on the reading view, the paragraph editor and the section card:
// \"Review <section>\" takes the reader to the first section awaiting approval with the keyboard closed; each Outline
// row is a 48 px button that jumps to its section; Approve is quiet while an editor of its section is open and asks to
// save or cancel first; on a phone the box starts at six rows and its notes carry the 14 px class; and Save stops when
// a citation mark of the stored paragraph is gone or broken; review 16: the words never change unless the advocate
// chooses \"Undo my changes to this paragraph\", and \"Save without\" saves exactly the box.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paragraph, SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';
import { SectionCard } from './SectionCard';
import type { OpenParagraphEditor } from './SectionsScreen';
import { PHONE_MIN_ROWS, PHONE_QUERY, ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('synopsis', 'Synopsis'), spec('facts', 'Facts'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
const draftOf = (sectionId: SectionDraft['sectionId'], texts: readonly string[], status: SectionDraft['status'] = 'drafted'): SectionDraft => ({
  sectionId, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, index) => ({ id: `${sectionId}-p${String(index + 1)}`, text, factIds: [], basis: null })) }],
});
const labels = new Map<string, string>([['facts-p1', '1'], ['facts-p2', '2']]);
const MARK = '{{cite:au1#p1}}';
const renderText = (text: string): string => text.split(MARK).join('(2001) 1 INV 1');
const noop = (): void => {};
const approved: string[] = [];
const saves: string[] = [];
const scrolled: Element[] = [];
const scrollSpy = function scrollSpy(this: Element): void { scrolled.push(this); };

beforeEach(() => {
  resetPendingParagraphEdits();
  approved.length = 0;
  saves.length = 0;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = scrollSpy;
});

/** The workspace in small: the open editors on the paper and the sections, as PaperSheet.inPlace.test does. */
function Paper({ startOpen = [] }: { startOpen?: readonly OpenParagraphEditor[] }) {
  const [sections] = useState<Record<string, SectionDraft>>(() => ({
    synopsis: draftOf('synopsis', ['The synopsis.'], 'approved'),
    facts: draftOf('facts', ['First fact.', 'Second fact.']),
  }));
  const [editing, setEditing] = useState<readonly OpenParagraphEditor[]>(startOpen);
  return (
    <>
      <input aria-label="Somewhere else" />
      <PaperSheet
        catalogue={catalogue} document="petition" sections={sections} labels={labels} render={renderText} wide
        onOpenSection={noop} editing={editing} onApprove={(id) => approved.push(id)}
        onOpenParagraph={(sectionId, paragraphId) => setEditing((list) => [...list, { sectionId, paragraphId }])}
        onCloseParagraph={(sectionId, paragraphId) =>
          setEditing((list) => list.filter((e) => e.sectionId !== sectionId || e.paragraphId !== paragraphId))}
        onEditParagraph={(_s, _p, text) => { saves.push(text); }}
      />
    </>
  );
}

const sheet = () => within(screen.getByRole('article', { name: 'Reading view' }));

describe('the reading view: Review and the Outline', () => {
  it('offers "Review <section>" for the first section awaiting approval, which closes the keyboard and lands there', async () => {
    const user = userEvent.setup();
    render(<Paper />);
    const field = screen.getByRole('textbox', { name: 'Somewhere else' });
    field.focus();
    const review = sheet().getByRole('button', { name: 'Review Facts' });
    // A plain button: the section's Approve stays the one navy primary on the sheet.
    expect(review.className).not.toContain('btn-primary');
    expect(review.style.minHeight).toBe('48px');
    expect(sheet().getByRole('button', { name: 'Approve Facts' }).className).toContain('btn-primary');
    await user.click(review);
    const heading = sheet().getByRole('heading', { name: 'Facts' });
    expect(heading).toHaveFocus();
    expect(field).not.toHaveFocus();
    expect(scrolled).toContain(heading.closest('section'));
  });

  it('draws no Review button when nothing waits for approval', () => {
    render(
      <PaperSheet catalogue={catalogue} document="petition" sections={{ synopsis: draftOf('synopsis', ['S.'], 'approved') }}
        labels={labels} render={renderText} wide onOpenSection={noop} onOpenParagraph={noop} onApprove={noop} />,
    );
    expect(screen.queryByRole('button', { name: /^Review / })).toBeNull();
  });

  it('makes every Outline row a 48 px button with its words, that jumps to its section', async () => {
    const user = userEvent.setup();
    render(<Paper />);
    const outline = within(screen.getByRole('navigation', { name: 'Outline' }));
    const rows = outline.getAllByRole('button');
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.style.minHeight).toBe('48px');
    expect(rows[1]?.textContent).toContain('Facts');
    await user.click(outline.getByRole('button', { name: /^Facts/ }));
    expect(sheet().getByRole('heading', { name: 'Facts' })).toHaveFocus();
    // An empty section is one row with no heading: the section itself takes the focus.
    await user.click(outline.getByRole('button', { name: /^Grounds/ }));
    expect(screen.getByRole('region', { name: 'Grounds' })).toHaveFocus();
  });
});

describe('Approve while an editor of the section is open', () => {
  it('is a quiet button that asks to save or cancel first, and approves once the editor is closed', async () => {
    const user = userEvent.setup();
    render(<Paper startOpen={[{ sectionId: 'facts', paragraphId: 'facts-p1' }]} />);
    const approve = sheet().getByRole('button', { name: 'Approve Facts' });
    expect(approve.className).not.toContain('btn-primary');
    await user.click(approve);
    expect(approved).toEqual([]);
    expect(sheet().getByRole('alert')).toHaveTextContent(
      'Save or cancel the paragraph you are changing before you approve Facts.');
    await user.click(sheet().getByRole('button', { name: 'Go to the paragraph' }));
    expect(sheet().getByRole('textbox', { name: 'Paragraph text' })).toHaveFocus();
    await user.click(sheet().getByRole('button', { name: 'Cancel' }));
    expect(sheet().queryByRole('alert')).toBeNull();
    // An editor opened later does not bring the old question back.
    await user.click(sheet().getByRole('button', { name: 'Edit paragraph 1' }));
    expect(sheet().queryByRole('alert')).toBeNull();
    await user.click(sheet().getByRole('button', { name: 'Cancel' }));
    const again = sheet().getByRole('button', { name: 'Approve Facts' });
    expect(again.className).toContain('btn-primary');
    await user.click(again);
    expect(approved).toEqual(['facts']);
  });

  it('on the card too: quiet while one of its paragraphs is open, and asks first', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    render(
      <SectionCard spec={spec('facts', 'Facts')} draft={draftOf('facts', ['First fact.'])} labels={labels}
        render={renderText} busy={false} instruction="" onGenerate={noop} onRevise={noop} onInstruction={noop}
        onSelectRevision={noop} onApprove={onApprove} onSetBasis={noop} onEditParagraph={noop} />,
    );
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    expect(card.getByRole('button', { name: 'Approve' }).className).toContain('btn-primary');
    await user.click(card.getByRole('button', { name: 'Edit' }));
    const approve = card.getByRole('button', { name: 'Approve' });
    expect(approve.className).not.toContain('btn-primary');
    await user.click(approve);
    expect(onApprove).not.toHaveBeenCalled();
    expect(card.getByRole('alert')).toHaveTextContent('before you approve Facts');
    await user.click(card.getByRole('button', { name: 'Go to the paragraph' }));
    expect(card.getByRole('textbox', { name: 'Paragraph text' })).toHaveFocus();
    await user.click(card.getByRole('button', { name: 'Cancel' }));
    await user.click(card.getByRole('button', { name: 'Edit' }));
    expect(card.queryByRole('alert')).toBeNull();
    await user.click(card.getByRole('button', { name: 'Cancel' }));
    await user.click(card.getByRole('button', { name: 'Approve' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });
});

// ---- the paragraph editor on its own -----------------------------------------------------------------------------

const paragraph = (text: string): Paragraph => ({ id: 'p1', text, factIds: [], basis: null });
const onSave = (_id: string, text: string): void => { saves.push(text); };

function Editor({ text }: { text: string }) {
  return (
    <ParagraphEditor paragraph={paragraph(text)} label="1" sectionId="facts" render={renderText} disabled={false}
      onSave={onSave} open />
  );
}

const box = () => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;

const phoneMedia = (query: string): MediaQueryList => ({
  matches: query === PHONE_QUERY, media: query, onchange: null,
  addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop,
  dispatchEvent: () => false,
});

describe('the paragraph box on a phone', () => {
  const had = window.matchMedia;
  afterEach(() => { window.matchMedia = had; });

  it('starts at six rows below 640 px and its notes carry the class that reads 14 px there', () => {
    window.matchMedia = phoneMedia;
    render(<Editor text="Short." />);
    expect(box().rows).toBe(PHONE_MIN_ROWS);
    // The box is sized to its text by the page: a height is set on it.
    expect(box().style.height).not.toBe('');
    const note = screen.getByText(/Marks of an authority/);
    expect(note.className).toContain('paragraph-editor__note');
    // Final design check, item 2 changes this on purpose: the notes are one block at 14 px on a laptop and a phone.
    expect(note.style.fontSize).toBe('14px');
  });

  it('keeps the laptop rows as before (three for a short paragraph, no height of its own)', () => {
    render(<Editor text="Short." />);
    expect(box().rows).toBe(3);
    expect(box().style.height).toBe('');
  });
});

describe('the citation marks on Save', () => {
  const STORED = `The appeal failed as held ${MARK} and costs followed.`;

  it('lists the citations the box holds by their short names, each with its number', () => {
    render(<Editor text={STORED} />);
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    // PR 77 round 3: the list says the draft-wide number in its words.
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['[1] (2001) 1 INV 1']);
  });

  // Review 16: the guard never changes the words itself. It lists each problem; Keep editing selects the broken code,
  // Undo my changes puts the stored words back exactly, and Save without (only when nothing is broken) saves the box.
  it('stops a save that breaks a mark, keeps the box byte for byte, and Keep editing selects the broken code', async () => {
    const user = userEvent.setup();
    render(<Editor text={STORED} />);
    await user.clear(box());
    await user.type(box(), 'The appeal was lost as held {{{{cite:au1#p1} and costs followed.');
    const typed = 'The appeal was lost as held {{cite:au1#p1} and costs followed.';
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. Check the citations in this paragraph:');
    const guard = within(screen.getByRole('group', { name: 'Not saved. Check the citations in this paragraph:' }));
    expect(guard.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '(2001) 1 INV 1: its citation code is no longer whole in the box.',
      '(2001) 1 INV 1: broken citation code “{{cite:au1#p1}”.',
    ]);
    expect(guard.queryByRole('button', { name: /^Save without/ })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Citations in this paragraph:' })).toBeNull();
    expect(box().value).toBe(typed);
    await user.click(guard.getByRole('button', { name: 'Keep editing' }));
    expect(box()).toHaveFocus();
    expect(box().value).toBe(typed);
    expect([box().selectionStart, box().selectionEnd]).toEqual([28, 28 + '{{cite:au1#p1}'.length]);
    expect(saves).toEqual([]);
  });

  it('a mark deleted outright: nothing is put back, and Save without stores exactly the words of the box', async () => {
    const user = userEvent.setup();
    render(<Editor text={STORED} />);
    await user.clear(box());
    await user.type(box(), 'The appeal failed as held and costs were paid.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(box().value).toBe('The appeal failed as held and costs were paid.');
    await user.click(screen.getByRole('button', { name: 'Save without (2001) 1 INV 1' }));
    expect(saves).toEqual(['The appeal failed as held and costs were paid.']);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
  });

  it('Undo my changes to this paragraph puts the stored words back exactly, keeps the box open and saves nothing', async () => {
    const user = userEvent.setup();
    render(<Editor text={STORED} />);
    await user.clear(box());
    await user.type(box(), 'The appeal failed as held {{{{cite:au1#p1 and costs followed.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Save without/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo my changes to this paragraph' }));
    // Review 17: it asks once first, and the words stay until Undo there.
    expect(box().value).toBe('The appeal failed as held {{cite:au1#p1 and costs followed.');
    const ask = within(screen.getByRole('group', { name: 'Undo all your changes to this paragraph?' }));
    await user.click(ask.getByRole('button', { name: 'Undo' }));
    expect(saves).toEqual([]);
    // Final design check, item 2 changes this on purpose: the mark comes back as its short numbered token.
    expect(box().value).toBe(`The appeal failed as held {{cite:1}} and costs followed.`);
    expect(box()).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('The paragraph is back as it was saved.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
  });

  it('lets a save that keeps every mark go through at once', async () => {
    const user = userEvent.setup();
    render(<Editor text={STORED} />);
    await user.clear(box());
    await user.type(box(), `Costs followed. The appeal failed as held ${MARK.replace('{{', '{{{{')}`);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`Costs followed. The appeal failed as held ${MARK}`]);
  });
});
