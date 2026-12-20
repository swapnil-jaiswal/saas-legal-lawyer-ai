// Review 22 (B1, B2, Sol 1, m4), through the paragraph editor: the words of an open box are held read back, so another
// stored text under an open box (or under the words kept across a tab switch) re-numbers the tokens and Save writes
// the advocate's own marks byte for byte, or the guard stops; a copy or a cut carries full marks, a paste shows the
// marks on this paragraph's list as its tokens, and a bare token pasted or typed is unknown, never this paragraph's.
import type { RefObject } from 'react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paragraph } from '@arzi/core/matter';
import type { AuthorityEntry } from '@arzi/core/citations';
import { DictationBarContext } from '../dictation/dictationBar';
import type { DictationBar } from '../dictation/dictationBar';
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
const C = '{{cite:au2#p2}}';
const NAMES: Record<string, string> = {
  [A]: '[Invented Board v. Invented Clerk, (2001) 1 INV 1]',
  [B]: '[Second Invented Case, (2003) 2 INV 9]',
  [C]: '[Second Invented Case, (2003) 2 INV 4]',
};
const renderText = (text: string): string =>
  text.replace(/\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\}/g, (mark) => NAMES[mark] ?? `[${mark}]`);
const STORED = `The Board held ${A} that the order was void, and again ${B}; see also ${A}.`;
const BOXED = 'The Board held {{cite:1}} that the order was void, and again {{cite:2}}; see also {{cite:1}}.';
// Another revision under the same paragraph id: the same marks, B now first.
const REORDERED = `Now ${B} comes first, then ${A}.`;
// Another revision that holds neither mark.
const REPLACED = `Other words ${C}.`;
const OTHER = `Elsewhere ${C} and ${A}.`;

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: id, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
const AUTHORITIES: readonly AuthorityEntry[] = [
  entry('40ae1038-5834-4a6f-b5ec-af24cd54a64a', ['eb0aa9f1-77aa-4c1b-9d55-0b0d3e1f2a3b']), entry('au2', ['p2', 'p23']),
];

const saves: string[] = [];
const onSave = (_id: string, text: string): void => { saves.push(text); };
const paragraph = (text: string, id = 'p1'): Paragraph => ({ id, text, factIds: [], basis: null });

function Editor({ text = STORED, sectionId = 'facts', id = 'p1' }: { text?: string; sectionId?: string; id?: string }) {
  return (
    <ParagraphEditor paragraph={paragraph(text, id)} label="1" sectionId={sectionId} render={renderText} disabled={false}
      onSave={onSave} authorities={AUTHORITIES} open />
  );
}

const boxes = () => screen.getAllByRole('textbox', { name: /^(Paragraph text|अनुच्छेद का पाठ)$/ }) as HTMLTextAreaElement[];
const box = () => boxes()[0] as HTMLTextAreaElement;
const typeAll = (value: string, into: HTMLTextAreaElement = box()): void => { fireEvent.change(into, { target: { value } }); };
const CHECK = 'Not saved. Check the citations in this paragraph:';
const guard = () => within(screen.getByRole('group', { name: CHECK }));
const FOREIGN = (code: string): string =>
  `“${code}” was typed or pasted as a number, so Arzi cannot tell which citation it is. Copy the citation from its paragraph, or delete it.`;

/** A clipboard as a copy, a cut or a paste event carries it. */
const clipboard = (text = '') => {
  const data = new Map<string, string>([['text/plain', text]]);
  return {
    data,
    clipboardData: {
      getData: (type: string): string => data.get(type) ?? '',
      setData: (type: string, value: string): void => { data.set(type, value); },
    },
  };
};

beforeEach(() => {
  resetPendingParagraphEdits();
  saves.length = 0;
  dictation.props = null;
});

describe('B1: another stored text under an open box never re-points a token', () => {
  it('marks reordered under typed words: the tokens are re-numbered and Save writes the original marks byte for byte', async () => {
    const view = render(<Editor />);
    typeAll(`${BOXED} More.`);
    view.rerender(<Editor text={REORDERED} />);
    // B is now 1 and A is 2: the box shows them so, and each token still stands for the mark it showed.
    expect(box().value).toBe('The Board held {{cite:2}} that the order was void, and again {{cite:1}}; see also {{cite:2}}. More.');
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    expect((within(list).getAllByRole('listitem') as HTMLLIElement[]).map((li) => [li.value, li.textContent]))
      .toEqual([[1, NAMES[B]], [2, NAMES[A]]]);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`${STORED} More.`]);
  });

  it('marks replaced under typed words: they stay full marks, the guard stops for the new mark gone, and Save without keeps the originals', async () => {
    const view = render(<Editor />);
    typeAll(`${BOXED} More.`);
    view.rerender(<Editor text={REPLACED} />);
    expect(box().value).toBe(`${STORED} More.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent))
      .toEqual([`${NAMES[C]}: its citation code is no longer whole in the box.`]);
    await userEvent.click(guard().getByRole('button', { name: `Save without ${NAMES[C]}` }));
    expect(saves).toEqual([`${STORED} More.`]);
  });

  it('through the words kept across a tab switch: reopened under reordered marks, Save writes the original marks', async () => {
    const first = render(<Editor />);
    typeAll(`${BOXED} More.`);
    first.unmount();
    render(<Editor text={REORDERED} />);
    expect(box().value).toBe('The Board held {{cite:2}} that the order was void, and again {{cite:1}}; see also {{cite:2}}. More.');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`${STORED} More.`]);
  });

  it('through the words kept across a tab switch: reopened under replaced marks, the guard stops', async () => {
    const first = render(<Editor />);
    typeAll(`${BOXED} More.`);
    first.unmount();
    render(<Editor text={REPLACED} />);
    expect(box().value).toBe(`${STORED} More.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent))
      .toEqual([`${NAMES[C]}: its citation code is no longer whole in the box.`]);
  });

  it('m4: a question asked under the old stored text offers no Save without once another is in force', async () => {
    const view = render(<Editor />);
    typeAll(BOXED.replace(', and again {{cite:2}}', ''));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(guard().getByRole('button', { name: `Save without ${NAMES[B]}` })).toBeInTheDocument();
    view.rerender(<Editor text={REPLACED} />);
    expect(screen.queryByRole('button', { name: /^Save without/ })).toBeNull();
    expect(saves).toEqual([]);
  });

  it('Sol 1: a save that keeps the box open for dictation, then a second save, each writes its exact marks', async () => {
    const bar: DictationBar = {
      enabled: true, phase: 'listening', target: { boxKey: 'paragraph:facts:p1:text', label: 'Facts: paragraph 1', tab: 'draft', visible: true },
      elapsedMs: 0, level: 0, secondsLeftToday: 1800, text: '', newest: null, gaps: [], canInsert: false, canUndo: false,
      language: 'en', errorText: null, start: vi.fn(), stop: vi.fn(), insert: vi.fn(), discard: vi.fn(), undo: vi.fn(),
      retry: vi.fn(), dropGap: vi.fn(), showTarget: vi.fn(), setText: vi.fn(), setLanguage: vi.fn(),
    };
    function Live() {
      const [text, setText] = useState(STORED);
      return (
        <DictationBarContext.Provider value={bar}>
          <ParagraphEditor paragraph={paragraph(text)} label="1" sectionId="facts" render={renderText} disabled={false}
            onSave={(_id, next) => { saves.push(next); setText(next); }} authorities={AUTHORITIES} open />
        </DictationBarContext.Provider>
      );
    }
    render(<Live />);
    // The two citations swapped by hand.
    typeAll('Again {{cite:2}}; held {{cite:1}}, see {{cite:1}}.');
    fireEvent.keyDown(box(), { key: 'Escape' });
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(saves).toEqual([`Again ${B}; held ${A}, see ${A}.`]);
    // Still open for the dictation, numbered now by the stored text it saved.
    expect(box().value).toBe('Again {{cite:1}}; held {{cite:2}}, see {{cite:2}}.');
    act(() => { dictation.props?.onChange('Again {{cite:1}}; held {{cite:2}}, see {{cite:2}}. More.'); });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`Again ${B}; held ${A}, see ${A}.`, `Again ${B}; held ${A}, see ${A}. More.`]);
  });
});

describe('B2: copy, cut and paste carry citations, never bare numbers', () => {
  it('a copy from the box writes the selection read back, with full marks', () => {
    render(<Editor />);
    const at = BOXED.indexOf('held');
    const end = BOXED.indexOf(';');
    box().setSelectionRange(at, end);
    const clip = clipboard();
    expect(fireEvent.copy(box(), { clipboardData: clip.clipboardData })).toBe(false);
    expect(clip.data.get('text/plain')).toBe(STORED.slice(STORED.indexOf('held'), STORED.indexOf(';')));
    expect(box().value).toBe(BOXED);
  });

  it('a copy of words with no token is left to the browser', () => {
    render(<Editor />);
    box().setSelectionRange(0, 9);
    const clip = clipboard('before');
    expect(fireEvent.copy(box(), { clipboardData: clip.clipboardData })).toBe(true);
    expect(clip.data.get('text/plain')).toBe('before');
  });

  it('a cut writes full marks and takes the words out; pasted back they are the box\'s own tokens again', async () => {
    render(<Editor />);
    const at = BOXED.indexOf(', and again');
    const end = BOXED.indexOf(';');
    box().setSelectionRange(at, end);
    const clip = clipboard();
    fireEvent.cut(box(), { clipboardData: clip.clipboardData });
    expect(clip.data.get('text/plain')).toBe(`, and again ${B}`);
    expect(box().value).toBe(BOXED.replace(', and again {{cite:2}}', ''));
    const tail = box().value.length - 1;
    box().setSelectionRange(tail, tail);
    fireEvent.paste(box(), { clipboardData: clip.clipboardData });
    expect(box().value).toBe(`${BOXED.replace(', and again {{cite:2}}', '').slice(0, -1)}, and again {{cite:2}}.`);
    expect([box().selectionStart, box().selectionEnd]).toEqual([box().value.length - 1, box().value.length - 1]);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([`${STORED.replace(`, and again ${B}`, '').slice(0, -1)}, and again ${B}.`]);
  });

  it('copied from another paragraph and pasted here, a citation keeps its own authority', async () => {
    render(<><Editor /><Editor text={OTHER} sectionId="grounds" id="g1" /></>);
    const [here, there] = boxes() as [HTMLTextAreaElement, HTMLTextAreaElement];
    // The other paragraph numbers C as its 1 and A as its 2.
    expect(there.value).toBe('Elsewhere {{cite:1}} and {{cite:2}}.');
    there.setSelectionRange(0, there.value.length);
    const clip = clipboard();
    fireEvent.copy(there, { clipboardData: clip.clipboardData });
    expect(clip.data.get('text/plain')).toBe(OTHER);
    here.setSelectionRange(here.value.length, here.value.length);
    fireEvent.paste(here, { clipboardData: clip.clipboardData });
    // A is this paragraph's 1; C is on no list here, so it stays whole, never this paragraph's {{cite:1}}.
    expect(here.value).toBe(`${BOXED}Elsewhere ${C} and {{cite:1}}.`);
    await userEvent.click(within(here.parentElement as HTMLElement).getAllByRole('button', { name: 'Save' })[0] as HTMLElement);
    expect(saves).toEqual([`${STORED}${OTHER}`]);
  });

  it('a bare token pasted from another paragraph is unknown: the guard stops and nothing is saved', async () => {
    render(<Editor />);
    box().setSelectionRange(BOXED.length, BOXED.length);
    fireEvent.paste(box(), clipboard(' As held in {{cite:1}}.'));
    expect(box().value).toBe(`${BOXED} As held in {{cite:1}}.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent)).toEqual([FOREIGN('{{cite:1}}')]);
    expect(guard().queryByRole('button', { name: /^Save without/ })).toBeNull();
    // Keep editing selects the pasted token, not the box's own 1.
    await userEvent.click(guard().getByRole('button', { name: 'Keep editing' }));
    const at = box().value.lastIndexOf('{{cite:1}}');
    expect([box().selectionStart, box().selectionEnd]).toEqual([at, at + 10]);
  });

  it('a token typed by hand with a number on the list is unknown too', async () => {
    render(<Editor />);
    typeAll(`${BOXED} Again {{cite:2}}.`);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves).toEqual([]);
    expect(guard().getAllByRole('listitem').map((li) => li.textContent)).toEqual([FOREIGN('{{cite:2}}')]);
    // The list under the box names only the box's own tokens.
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('reads the unknown pasted token in Hindi', async () => {
    const { UiLangProvider } = await import('../../i18n/language');
    render(<UiLangProvider value="hi"><Editor /></UiLangProvider>);
    fireEvent.paste(box(), clipboard('{{cite:2}} '));
    await userEvent.click(screen.getByRole('button', { name: 'सहेजें' }));
    expect(screen.getByText('“{{cite:2}}” क्रमांक के रूप में लिखा या चिपकाया गया है, इसलिए Arzi नहीं बता सकता कि यह कौन सा उद्धरण है। उद्धरण को उसके अनुच्छेद से कॉपी करें, या इसे हटा दें।'))
      .toBeInTheDocument();
    expect(saves).toEqual([]);
  });
});
