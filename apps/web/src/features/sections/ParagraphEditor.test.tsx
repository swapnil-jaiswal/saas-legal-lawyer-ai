// The advocate's own words in one paragraph, through the card that shows it (piece N1). What must hold: the box
// holds the draft's stored text, marks and real names intact, never the rendered form the card reads; Save sends
// exactly the words typed and nothing else; Cancel and Escape change nothing; blank words are refused on the screen;
// one step of undo appears after a save and sends back the words and the mark it replaced; and a model draft asks
// before it replaces the advocate's own words.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { SectionsScreen } from './SectionsScreen';
import type { SectionsScreenEditProps } from './SectionsScreen';
import { resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => {
  resetPendingParagraphEdits();
});

const at = '2026-02-01T10:00:00.000Z';
const STORED = 'Zorvan Quillfeather was dismissed as held {{cite:au1#p1}}, see {{para:g2}}.';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('grounds', 'Grounds'), spec('affidavit', 'Affidavit')];

const grounds = (over: Partial<SectionDraft> = {}): SectionDraft => ({
  sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: STORED, factIds: ['f1'], basis: null }] }],
  ...over,
});

const affidavit: SectionDraft = { sectionId: 'affidavit', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: null }] }] };

/** The screen as the workspace sends it: the rendered text differs from the stored text on purpose. */
function setup(over: Partial<SectionsScreenProps & SectionsScreenEditProps> = {}) {
  const props = {
    catalogue, document: 'petition' as const, onDocument: vi.fn(), sections: { grounds: grounds(), affidavit },
    labels: new Map([['g1', 'C']]), render: (text: string) => text
      .replace('{{cite:au1#p1}}', '(2001) 1 INV 1')
      .replace('{{para:g2}}', 'paragraph 4'),
    baseParagraphs: () => [], busy: null as SectionSpec['id'] | null, error: null,
    onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), onEditParagraph: vi.fn(), onUndoParagraphEdit: vi.fn(),
    ...over,
  };
  const view = render(<SectionsScreen {...props} />);
  return { ...props, unmount: view.unmount };
}

const card = (name: string) => within(screen.getByRole('region', { name }));
const box = () => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;

describe('editing a paragraph by hand', () => {
  it('opens the box on the draft\'s stored words, with the marks and the real name still in them', async () => {
    setup();
    // The card reads the citation and the cross-reference as a reader would.
    expect(card('Grounds').getByText(/\(2001\) 1 INV 1/)).toBeInTheDocument();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    expect(box().value).toBe(STORED);
    expect(box().value).toContain('{{cite:au1#p1}}');
    expect(box().value).toContain('{{para:g2}}');
    expect(box().value).toContain('Zorvan Quillfeather');
  });

  it('Save sends exactly the words typed, once, and closes the box', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    // fireEvent writes the braces as they are: userEvent would read {cite:...} as its own syntax.
    fireEvent.change(box(), { target: { value: 'The dismissal stands as held {{cite:au1#p1}}.' } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'The dismissal stands as held {{cite:au1#p1}}.');
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('shows under the box that a blank line starts a new numbered paragraph', async () => {
    setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    expect(screen.getByText('A blank line starts a new numbered paragraph.')).toBeInTheDocument();
  });

  it('sends the words with a blank line exactly as typed, so the core can make two paragraphs', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    // The words keep the paragraph's citation mark: Save stops one that drops it (citeGuard, tested below).
    fireEvent.change(box(), { target: { value: 'First paragraph {{cite:au1#p1}}.\n\nSecond paragraph.' } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'First paragraph {{cite:au1#p1}}.\n\nSecond paragraph.');
  });

  it('saves with Ctrl and Enter, and leaves with Escape changing nothing', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'Kept as I say {{{{cite:au1#p1}}.');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'Kept as I say {{cite:au1#p1}}.');

    // Stage 6 review: Escape is Cancel, so typed words raise the same choice instead of vanishing; Discard changes
    // is the answer that leaves, changing nothing.
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.type(box(), 'And this is dropped.');
    await userEvent.keyboard('{Escape}');
    expect(card('Grounds').getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    expect(box().value).toContain('And this is dropped.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Discard changes' }));
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('closes at once on Escape when nothing was changed', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(p.onEditParagraph).not.toHaveBeenCalled();
  });

  // Review 6b: while an input method is composing (Hindi typing), Escape and Ctrl+Enter belong to it. Neither raises
  // the choice, closes the box nor saves; once composing ends, Escape acts as before.
  it('leaves Escape and Ctrl+Enter to an input method that is composing', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.keyDown(box(), { key: 'Escape', isComposing: true });
    fireEvent.keyDown(box(), { key: 'Escape', keyCode: 229 });
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeInTheDocument();

    await userEvent.type(box(), ' Typed words.');
    fireEvent.keyDown(box(), { key: 'Escape', isComposing: true });
    fireEvent.keyDown(box(), { key: 'Escape', keyCode: 229 });
    fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true, isComposing: true });
    fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true, keyCode: 229 });
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(box().value).toContain('Typed words.');
    expect(p.onEditParagraph).not.toHaveBeenCalled();

    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(card('Grounds').getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
  });

  it('keeps the box and its words open when the core refuses the save', async () => {
    const p = setup({ onEditParagraph: vi.fn(() => null) });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.type(box(), ' Refused words.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(box().value).toContain('Refused words.');
  });

  it('Cancel changes nothing, even with words typed', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.type(box(), 'Words that are abandoned.');
    // Decision 6.6: Cancel with unfinished words asks first; Discard changes is the answer that changes nothing.
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    expect(card('Grounds').getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Discard changes' }));
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(card('Grounds').getByText(/\(2001\) 1 INV 1/)).toBeInTheDocument();
  });

  it('keeps unfinished words across a tab switch, ready to save or cancel', async () => {
    const first = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(box(), { target: { value: 'Unfinished words kept across tabs {{cite:au1#p1}}' } });
    first.unmount();
    const p = setup();
    expect(box().value).toBe('Unfinished words kept across tabs {{cite:au1#p1}}');
    expect(card('Grounds').getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(card('Grounds').getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'Unfinished words kept across tabs {{cite:au1#p1}}');
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('drops unfinished words on Cancel, so they do not come back after a tab switch', async () => {
    const first = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(box(), { target: { value: 'Abandoned words' } });
    // Decision 6.6: Cancel with unfinished words asks first; Discard changes drops them for good.
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Discard changes' }));
    first.unmount();
    setup();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('refuses blank words on the screen, so a paragraph is never emptied', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), '   ');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(card('Grounds').getByRole('alert')).toHaveTextContent(/An empty paragraph cannot be saved/);
    expect(box().value).toBe('   ');
  });

  it('writes nothing when the words are the ones already stored', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('offers one step of undo after a save, holding the words and the mark it replaced', async () => {
    const p = setup();
    const edit = card('Grounds').getByRole('button', { name: 'Edit' });
    await userEvent.click(edit);
    await userEvent.clear(box());
    await userEvent.type(box(), 'My own words {{{{cite:au1#p1}}.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Undo' }));
    expect(p.onUndoParagraphEdit).toHaveBeenCalledTimes(1);
    expect(p.onUndoParagraphEdit).toHaveBeenCalledWith('grounds', 'g1',
      { text: STORED, basis: null, editedBy: undefined, editedAt: undefined });
    // One step only: the undo is gone once it has been used.
    expect(card('Grounds').queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('offers undo after a split, holding the new parts the core returned', async () => {
    const coreBefore = {
      text: STORED, basis: null, editedBy: undefined, editedAt: undefined,
      added: [{ id: 'g1-part-2-invented-by-core', text: 'Second paragraph.' }],
    };
    const p = setup({ onEditParagraph: vi.fn(() => coreBefore) });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    fireEvent.change(box(), { target: { value: 'First paragraph {{cite:au1#p1}}.\n\nSecond paragraph.' } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Undo' }));
    expect(p.onUndoParagraphEdit).toHaveBeenCalledWith('grounds', 'g1', coreBefore);
  });

  it('offers no undo when the core refused the save', async () => {
    const p = setup({ onEditParagraph: vi.fn(() => null) });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'My own words {{{{cite:au1#p1}}.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    // The save reached the core, which refused it.
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(card('Grounds').queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });
});

describe('a save that drops a citation mark (phone round, item 6)', () => {
  it('stops Save, Ctrl+Enter and Save changes alike, until Save without is chosen', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'Kept as I say.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    box().focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save changes' }));
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(box().value).toBe('Kept as I say.');
    const guard = within(card('Grounds').getByRole('group', { name: 'Not saved. Check the citations in this paragraph:' }));
    expect(guard.getByRole('listitem')).toHaveTextContent(
      '(2001) 1 INV 1: its citation code is no longer whole in the box.');
    // Review 16: the guard never changes the words; Save without stores exactly what the box holds and closes it.
    await userEvent.click(guard.getByRole('button', { name: 'Save without (2001) 1 INV 1' }));
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'Kept as I say.');
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });
});

describe('an unfinished edit and Cancel (decision 6.6)', () => {
  it('shows the inline choice on Cancel with changes, and keeps the words on Keep editing', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'Words not yet saved.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    const choice = card('Grounds').getByRole('group', { name: 'You have an unfinished edit.' });
    expect(choice).toBeInTheDocument();
    // The box stays open with the words until an answer is given.
    expect(box().value).toBe('Words not yet saved.');
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(card('Grounds').getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Keep editing' }));
    expect(card('Grounds').queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(box().value).toBe('Words not yet saved.');
    expect(box()).toHaveFocus();
    expect(p.onEditParagraph).not.toHaveBeenCalled();
  });

  it('Discard changes restores the stored words and closes the box without saving', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'Words thrown away.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Discard changes' }));
    expect(p.onEditParagraph).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(card('Grounds').getByText(/\(2001\) 1 INV 1/)).toBeInTheDocument();
  });

  it('Save changes on the inline choice saves the words and closes the box', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.clear(box());
    await userEvent.type(box(), 'Words I keep {{{{cite:au1#p1}}.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save changes' }));
    expect(p.onEditParagraph).toHaveBeenCalledTimes(1);
    expect(p.onEditParagraph).toHaveBeenCalledWith('grounds', 'g1', 'Words I keep {{cite:au1#p1}}.');
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(card('Grounds').queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
  });

  it('closes at once on Cancel when the words are the ones already stored', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    expect(card('Grounds').queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    expect(p.onEditParagraph).not.toHaveBeenCalled();
  });
});

describe('the mark on the advocate\'s own words', () => {
  it('is shown on the paragraph it belongs to, and on no other', () => {
    setup({
      sections: {
        grounds: grounds({
          revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null, paragraphs: [
            { id: 'g1', text: 'Mine.', factIds: [], basis: null, editedBy: 'advocate', editedAt: at },
            { id: 'g2', text: 'The model\'s.', factIds: [], basis: null },
          ] }],
        }),
        affidavit,
      },
    });
    const items = card('Grounds').getAllByRole('listitem');
    expect(within(items[0]!).getByText('Edited by you')).toBeInTheDocument();
    expect(within(items[1]!).queryByText('Edited by you')).not.toBeInTheDocument();
  });
});

describe('a new draft by the model', () => {
  const mine = () => grounds({
    revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'My own words.', factIds: [], basis: null, editedBy: 'advocate', editedAt: at }] }],
  });

  it('asks before Draft this section replaces the advocate\'s words, and sends nothing until it is answered', async () => {
    const p = setup({ sections: { grounds: mine(), affidavit } });
    await userEvent.click(card('Grounds').getByRole('button', { name: /^Draft this section / }));
    expect(p.onGenerate).not.toHaveBeenCalled();
    const ask = within(card('Grounds').getByRole('group', { name: 'This section holds your own words' }));
    expect(ask.getByText(/will replace the paragraphs you wrote/)).toBeInTheDocument();
    await userEvent.click(ask.getByRole('button', { name: 'Keep my words' }));
    expect(p.onGenerate).not.toHaveBeenCalled();
    expect(card('Grounds').queryByText(/will replace the paragraphs you wrote/)).not.toBeInTheDocument();
    await userEvent.click(card('Grounds').getByRole('button', { name: /^Draft this section / }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Go ahead' }));
    expect(p.onGenerate).toHaveBeenCalledTimes(1);
  });

  it('asks before Revise as well, and sends the instruction only after the answer', async () => {
    const p = setup({ sections: { grounds: mine(), affidavit } });
    await userEvent.type(card('Grounds').getByRole('textbox', { name: 'Tell Arzi what to change' }), 'Make it shorter.');
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Redraft' }));
    expect(p.onRevise).not.toHaveBeenCalled();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Go ahead' }));
    expect(p.onRevise).toHaveBeenCalledWith('grounds', 'Make it shorter.');
  });

  it('never asks when the words are the model\'s own, as before', async () => {
    const p = setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: /^Draft this section / }));
    expect(p.onGenerate).toHaveBeenCalledTimes(1);
    expect(card('Grounds').queryByRole('group', { name: 'This section holds your own words' })).not.toBeInTheDocument();
  });
});

describe('a card with no one to save for', () => {
  it('draws every paragraph read only, as it did before', () => {
    setup({ onEditParagraph: undefined, onUndoParagraphEdit: undefined });
    expect(card('Grounds').queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(card('Grounds').getByText(/\(2001\) 1 INV 1/)).toBeInTheDocument();
  });
});

describe('the basis said beside the box', () => {
  const basisSection = (): SectionDraft => {
    const base = grounds();
    const revision = base.revisions[0]!;
    return { ...base, revisions: [{ ...revision,
      paragraphs: [{ ...revision.paragraphs[0]!, basis: 'records' }] }] };
  };

  it('says the words changed and the basis must be chosen again when words change, and not for punctuation alone', async () => {
    setup({ sections: { grounds: basisSection(), affidavit } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    expect(card('Grounds').queryByText('The words changed; choose the basis again.')).not.toBeInTheDocument();
    fireEvent.change(box(), { target: { value: `${STORED}!` } });
    expect(card('Grounds').queryByText('The words changed; choose the basis again.')).not.toBeInTheDocument();
    fireEvent.change(box(), { target: { value: `${STORED} Again.` } });
    expect(card('Grounds').getByText('The words changed; choose the basis again.')).toBeInTheDocument();
  });
});

// The Undo button goes once it has been used: the focus moves to Edit, not to the page.
describe('focus after Undo on the card', () => {
  it('goes to the Edit button of the paragraph', async () => {
    setup();
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(box(), { target: { value: 'Other words {{cite:au1#p1}}.' } });
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Save' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Undo' }));
    expect(card('Grounds').getByRole('button', { name: 'Edit' })).toHaveFocus();
  });
});
