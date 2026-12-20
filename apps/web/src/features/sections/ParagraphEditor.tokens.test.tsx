// Final design check, item 2, through the paragraph editor: the box shows each citation as a short numbered token,
// numbered draft-wide (PR 77 round 3) and named by that number in "Citations in this paragraph" under it; Save puts the exact stored marks back, byte for byte; a token
// broken, deleted or numbered off the list goes through the guard on Save; Dictation's insert, Undo and Hindi typing
// keep working with tokens; and the notes are one 14 px block under the box.
import type { RefObject } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paragraph } from '@arzi/core/matter';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import { UiLangProvider } from '../../i18n/language';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

interface DictationProps {
  boxRef?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange(next: string): void;
}
const dictation = vi.hoisted(() => ({ props: null as DictationProps | null }));

// The Dictate bar's own tests cover it; here only its insert matters: it hands the box new words through onChange.
vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: DictationProps) => {
    dictation.props = props;
    return null;
  },
}));

const A = '{{cite:40ae1038-5834-4a6f-b5ec-af24cd54a64a#eb0aa9f1-77aa-4c1b-9d55-0b0d3e1f2a3b}}';
const B = '{{cite:au2#p23}}';
const NAMES: Record<string, string> = {
  [A]: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]',
  [B]: '[Second Invented Case, (2003) 2 INV 9]',
};
const renderText = (text: string): string =>
  text.replace(/\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\}/g, (mark) => NAMES[mark] ?? `[${mark}]`);
const STORED = `The Board held ${A} that the order was void, and again ${B}; see also ${A}.`;
// Numbered draft-wide by the authorities list (PR 77 round 3): A is 1, au2#p2 is 2 and B (au2#p23) is 3.
const BOXED = 'The Board held {{cite:1}} that the order was void, and again {{cite:3}}; see also {{cite:1}}.';

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: id, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
const AUTHORITIES: readonly AuthorityEntry[] = [
  entry('40ae1038-5834-4a6f-b5ec-af24cd54a64a', ['eb0aa9f1-77aa-4c1b-9d55-0b0d3e1f2a3b']), entry('au2', ['p2', 'p23']),
];

const saves: string[] = [];
const undos: ParagraphSnapshot[] = [];
const onSave = (_id: string, text: string): void => { saves.push(text); };
const onUndo = (_id: string, before: ParagraphSnapshot): void => { undos.push(before); };
const paragraph = (text: string): Paragraph => ({ id: 'p1', text, factIds: [], basis: null });

function Editor({ text = STORED, open = true }: { text?: string; open?: boolean }) {
  return (
    <ParagraphEditor paragraph={paragraph(text)} label="1" sectionId="facts" render={renderText} disabled={false}
      onSave={onSave} onUndo={onUndo} authorities={AUTHORITIES} {...(open ? { open: true } : {})} />
  );
}

const box = () => screen.getByRole('textbox', { name: /^(Paragraph text|अनुच्छेद का पाठ)$/ }) as HTMLTextAreaElement;
// fireEvent writes the braces as they are: userEvent would read {cite:...} as its own syntax.
const typeAll = (value: string): void => { fireEvent.change(box(), { target: { value } }); };
const CHECK = 'Not saved. Check the citations in this paragraph:';
const guard = () => within(screen.getByRole('group', { name: CHECK }));

beforeEach(() => {
  resetPendingParagraphEdits();
  saves.length = 0;
  undos.length = 0;
  dictation.props = null;
});

describe('the box shows short numbered tokens', () => {
  it('opens on {{cite:1}}, {{cite:3}}, numbered by the draft\'s authorities and named so in the list under the box, with no long code', () => {
    render(<Editor />);
    expect(box().value).toBe(BOXED);
    expect(box().value).not.toMatch(/\{\{cite:[A-Za-z0-9_-]+#/);
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    const items = within(list).getAllByRole('listitem') as HTMLLIElement[];
    expect(items.map((li) => [li.value, li.textContent])).toEqual([
      [1, `[1] ${NAMES[A] ?? ''}`], [3, `[3] ${NAMES[B] ?? ''}`],
    ]);
    expect(screen.getByText(/Each citation shows in the box as a short number, such as \{\{cite:1\}\}/)).toBeInTheDocument();
  });

  it('Save with no change writes nothing; Save after editing the prose puts the stored marks back byte for byte', async () => {
    render(<Editor />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();

    resetPendingParagraphEdits();
    render(<Editor />);
    const box2 = screen.getAllByRole('textbox', { name: 'Paragraph text' })[0] as HTMLTextAreaElement;
    fireEvent.change(box2, { target: { value: `Plainly, ${BOXED.replace('void', 'void ab initio')} Costs follow.` } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`Plainly, ${STORED.replace('void', 'void ab initio')} Costs follow.`]);
  });

  it('a token moved, repeated or written out in full still saves its exact mark', async () => {
    render(<Editor />);
    typeAll(`{{cite:3}} first. The Board held {{cite:1}}, again {{cite:1}} and ${B}.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`${B} first. The Board held ${A}, again ${A} and ${B}.`]);
  });

  it('a paragraph with no citation opens exactly as stored, with no list and no token note', () => {
    render(<Editor text="Plain words, see {{para:g2}}." />);
    expect(box().value).toBe('Plain words, see {{para:g2}}.');
    expect(screen.queryByRole('list', { name: 'Citations in this paragraph:' })).toBeNull();
    expect(screen.queryByText(/short number/)).toBeNull();
  });
});

describe('a token the advocate breaks or adds goes through the guard on Save', () => {
  it('deleting a token stops the save, names the citation, and Save without stores the rest byte for byte', async () => {
    render(<Editor />);
    const typed = BOXED.replace(', and again {{cite:3}}', '');
    typeAll(typed);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(box().value).toBe(typed);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent))
      .toEqual([`${NAMES[B]}: its citation code is no longer whole in the box.`]);
    await userEvent.click(guard().getByRole('button', { name: `Save without ${NAMES[B]}` }));
    expect(saves).toEqual([STORED.replace(`, and again ${B}`, '')]);
  });

  it('a cut token is broken code named by its citation, and Keep editing selects it in the box', async () => {
    render(<Editor />);
    const typed = BOXED.replace('{{cite:3}}', '{{cite:3}');
    typeAll(typed);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      `${NAMES[B]}: its citation code is no longer whole in the box.`,
      `${NAMES[B]}: broken citation code “{{cite:3}”.`,
    ]);
    expect(guard().queryByRole('button', { name: /^Save without/ })).toBeNull();
    await userEvent.click(guard().getByRole('button', { name: 'Keep editing' }));
    expect(box()).toHaveFocus();
    expect(box().value).toBe(typed);
    const at = typed.indexOf('{{cite:3}');
    expect([box().selectionStart, box().selectionEnd]).toEqual([at, at + '{{cite:3}'.length]);
  });

  it('a token numbered off the list is unknown, stops the save and is selected by Keep editing', async () => {
    render(<Editor />);
    const typed = `${BOXED} Also {{cite:4}}.`;
    typeAll(typed);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent))
      .toEqual(['“{{cite:4}}” is not a number on the list of citations in this paragraph.']);
    expect(guard().queryByRole('button', { name: /^Save without/ })).toBeNull();
    await userEvent.click(guard().getByRole('button', { name: 'Keep editing' }));
    const at = typed.indexOf('{{cite:4}}');
    expect([box().selectionStart, box().selectionEnd]).toEqual([at, at + 10]);
  });

  it('Undo my changes puts the tokens back as the box opened, and Save then writes nothing', async () => {
    render(<Editor />);
    typeAll(BOXED.replace('{{cite:1}}', '{{cite:1'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(guard().getByRole('button', { name: 'Undo my changes to this paragraph' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Undo all your changes to this paragraph?' }))
      .getByRole('button', { name: 'Undo' }));
    expect(box().value).toBe(BOXED);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
  });
});

describe('Dictation, Undo and Hindi typing keep working with tokens', () => {
  it('a dictated insert goes into the box beside the tokens, and Save puts the marks back', async () => {
    render(<Editor />);
    expect(dictation.props?.value).toBe(BOXED);
    const at = BOXED.indexOf(' that');
    act(() => { dictation.props?.onChange(`${BOXED.slice(0, at)} on appeal${BOXED.slice(at)}`); });
    expect(box().value).toBe(`${BOXED.slice(0, at)} on appeal${BOXED.slice(at)}`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const storedAt = STORED.indexOf(' that');
    expect(saves).toEqual([`${STORED.slice(0, storedAt)} on appeal${STORED.slice(storedAt)}`]);
  });

  it('the one step of Undo after a save sends back the stored words with their full marks', async () => {
    render(<Editor open={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(box().value).toBe(BOXED);
    typeAll(`${BOXED} More.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`${STORED} More.`]);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undos.map((snapshot) => snapshot.text)).toEqual([STORED]);
  });

  it('Hindi typed through an input method beside the tokens: Enter while composing saves nothing, Save keeps the marks', async () => {
    render(<UiLangProvider value="hi"><Editor /></UiLangProvider>);
    expect(box().value).toBe(BOXED);
    const hindi = `${BOXED} न्यायालय ने आदेश रद्द किया।`;
    fireEvent.compositionStart(box());
    fireEvent.change(box(), { target: { value: hindi } });
    fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true, keyCode: 229 });
    fireEvent.keyDown(box(), { key: 'Escape', keyCode: 229 });
    expect(saves).toEqual([]);
    expect(box().value).toBe(hindi);
    fireEvent.compositionEnd(box());
    await userEvent.click(screen.getByRole('button', { name: 'सहेजें' }));
    expect(saves).toEqual([`${STORED} न्यायालय ने आदेश रद्द किया।`]);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('reads the token note and the unknown number in Hindi', async () => {
    render(<UiLangProvider value="hi"><Editor /></UiLangProvider>);
    expect(screen.getByText(/बॉक्स में हर उद्धरण एक छोटे क्रमांक के रूप में दिखता है, जैसे \{\{cite:1\}\}/)).toBeInTheDocument();
    typeAll(`${BOXED} {{cite:7}}`);
    await userEvent.click(screen.getByRole('button', { name: 'सहेजें' }));
    expect(screen.getByText('“{{cite:7}}” इस अनुच्छेद के उद्धरणों की सूची का कोई क्रमांक नहीं है।')).toBeInTheDocument();
  });
});

describe('the notes under the box', () => {
  it('are one 14 px block under the box and the citation list, above Save', () => {
    render(<Editor />);
    const block = document.querySelector('[data-editor-notes]') as HTMLElement;
    expect(block).not.toBeNull();
    expect(block.style.fontSize).toBe('14px');
    const notes = [...block.querySelectorAll('p')];
    expect(notes.map((p) => p.textContent)).toEqual([
      'Each citation shows in the box as a short number, such as {{cite:1}}, from the list above. Save puts the full citation back.',
      'A blank line starts a new numbered paragraph.',
      'Marks of an authority and of a paragraph stay in the text.',
      'New words lapse the approval and the citation checks made on this paragraph.',
    ]);
    for (const note of notes) {
      expect(note.style.fontSize).toBe('14px');
      expect(note.className).toContain('paragraph-editor__note');
    }
    // No note is left anywhere else in the editor.
    expect(document.querySelectorAll('.paragraph-editor__note')).toHaveLength(notes.length + 1);
    expect(document.querySelectorAll('[data-cites].paragraph-editor__note')).toHaveLength(1);
    const follows = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    expect(follows(box(), list)).toBe(true);
    expect(follows(list, block)).toBe(true);
    expect(follows(block, screen.getByRole('button', { name: 'Save' }))).toBe(true);
  });
});
