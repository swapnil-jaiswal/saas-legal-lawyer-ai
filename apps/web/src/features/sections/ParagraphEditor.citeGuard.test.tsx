// Review 16, the citation guard in the paragraph box: Save finds a stored mark no longer whole, broken citation code
// and a new mark naming no known passage, stops, keeps the box open and lists each problem. The guard never changes
// the advocate's words: every reviewer probe (review 16 Opus a, b, c, m1, m2, m3; Sol's three cases; the review 15
// probes) asserts the box byte for byte, unless the advocate chose "Undo my changes to this paragraph".
// Also the phone box: it keeps the paper's 17 px (the 16 px field floor leaves textarea.sheet-text out), and it grows
// no further than the space between its top and the bottom of the visual viewport.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paragraph } from '@arzi/core/matter';
import type { AuthorityEntry } from '@arzi/core/citations';
import { PHONE_QUERY, ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

// Each mark reads as its two ids, so a test can see which citation a line names.
const renderText = (text: string): string => text.replace(/\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g, '[$1 $2]');
const saves: string[] = [];
const onSave = (_id: string, text: string): void => { saves.push(text); };
const noop = (): void => {};
const paragraph = (text: string): Paragraph => ({ id: 'p1', text, factIds: [], basis: null });

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: id, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
// The draft's authorities, made once: a1#s1 and a1#s12, a12#s1, au1#p1, p2 and p12, and so on.
const AUTHORITIES: readonly AuthorityEntry[] = [
  entry('a1', ['s1', 's12']), entry('a12', ['s1']), entry('au1', ['p1', 'p2', 'p12']), entry('au2', ['p2', 'p23']),
  entry('authA', ['p1']), entry('authB', ['p2']),
];

function Editor({ text, listed = true }: { text: string; listed?: boolean }) {
  return (
    <ParagraphEditor paragraph={paragraph(text)} label="1" sectionId="facts" render={renderText} disabled={false}
      onSave={onSave} open {...(listed ? { authorities: AUTHORITIES } : {})} />
  );
}

const box = () => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
// Final design check, item 2, and PR 77 round 3: the box shows each mark as a short numbered token, numbered
// draft-wide: every passage of the authorities in the order of the list, then any other stored mark in the order it
// first stands. With no authorities list, the stored marks alone, in the order they first stand.
const DRAFT_LIST = [
  '{{cite:a1#s1}}', '{{cite:a1#s12}}', '{{cite:a12#s1}}', '{{cite:au1#p1}}', '{{cite:au1#p2}}', '{{cite:au1#p12}}',
  '{{cite:au2#p2}}', '{{cite:au2#p23}}', '{{cite:authA#p1}}', '{{cite:authB#p2}}',
];
const tokens = (stored: string, listed = true): string => {
  const seen: string[] = listed ? [...DRAFT_LIST] : [];
  return stored.replace(/\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\}/g, (mark) => {
    if (!seen.includes(mark)) seen.push(mark);
    return `{{cite:${String(seen.indexOf(mark) + 1)}}}`;
  });
};
// fireEvent writes the braces as they are: userEvent would read {cite:...} as its own syntax.
const typeAll = (value: string): void => { fireEvent.change(box(), { target: { value } }); };
const click = async (name: string): Promise<void> => { await userEvent.click(screen.getByRole('button', { name })); };
const CHECK = 'Not saved. Check the citations in this paragraph:';
const guard = () => within(screen.getByRole('group', { name: CHECK }));
const UNDO_ASK = 'Undo all your changes to this paragraph?';
const gone = (name: string): string => `${name}: its citation code is no longer whole in the box.`;
const broken = (name: string, code: string): string => `${name}: broken citation code “${code}”.`;

beforeEach(() => {
  resetPendingParagraphEdits();
  saves.length = 0;
});

describe('valid marks save normally (review 16)', () => {
  const VALID = [
    { name: 'Opus a: a1#s1 next to a1#s12', stored: 'A {{cite:a1#s12}} B', typed: 'A {{cite:a1#s12}} B {{cite:a1#s1}}' },
    { name: 'Opus b: a1#s1 next to a12#s1', stored: 'Held {{cite:a12#s1}} here.', typed: 'Held {{cite:a12#s1}} here. {{cite:a1#s1}}' },
    { name: 'Sol: au1#p2 next to au1#p12', stored: 'Held {{cite:au1#p12}}.', typed: 'Held {{cite:au1#p12}} and {{cite:au1#p2}}.' },
    { name: 'a stored mark moved', stored: 'X {{cite:au1#p1}} Y.', typed: '{{cite:au1#p1}} X Y.' },
    // Review 17, Sol Major 1: broken code the stored paragraph already held, unchanged, does not stop an unrelated edit.
    { name: 'Sol 17-1: Compare to Contrast beside a stored {{cite: examples', stored: 'Compare {{cite:au1#p1}}. Note {{cite: examples.',
      typed: 'Contrast {{cite:au1#p1}}. Note {{cite: examples.' },
  ];
  it.each(VALID)('$name, with the authorities list and without it', ({ stored, typed }) => {
    for (const listed of [true, false]) {
      saves.length = 0;
      const view = render(<Editor text={stored} listed={listed} />);
      typeAll(typed);
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.queryByRole('group', { name: CHECK })).toBeNull();
      expect(saves).toEqual([typed]);
      view.unmount();
      resetPendingParagraphEdits();
    }
  });
});

interface Probe {
  name: string; stored: string; typed: string; listed?: boolean;
  items: string[]; without: boolean; select?: string;
}

const PROBES: Probe[] = [
  { name: 'Opus c: a1#s12 gone, a1#s1 added', stored: 'Held {{cite:a1#s12}}.', typed: 'Held. See {{cite:a1#s1}}.',
    items: [gone('[a1 s12]')], without: true },
  { name: 'Opus m1: the opening of a different broken mark', stored: 'X {{cite:authA#p1}} Y', typed: 'X {{cite:authB#p2 Y',
    items: [gone('[authA p1]'), broken('[authB p2]', '{{cite:authB#p2')], without: false, select: '{{cite:authB#p2' },
  // Review 17 (Opus n1) changes this one on purpose: the "s1}}" left where {{cite:a1#s1}} went is broken code now,
  // so Save without is not offered (it was, in review 16).
  { name: 'Opus m2: a tail shorter than #<passage>}} is left', stored: 'Held {{cite:a1#s1}} and more.',
    typed: 'Held s1}} and more.', items: [gone('[a1 s1]'), 'Broken citation code: “s1}}”.'], without: false,
    select: 's1}}' },
  { name: 'Opus m3: a mark stored twice, one gone', stored: 'A {{cite:a1#s1}} {{cite:a1#s1}} B', typed: 'A {{cite:a1#s1}} B',
    items: [gone('[a1 s1]')], without: true },
  // Review 17 (Sol Major 1) changes this one on purpose: "{{cite: examples" is the stored text unchanged, so only the
  // gone mark is named and Save without is offered (in review 16 the stored literal blocked every save).
  { name: 'Sol 1: an unrelated {{cite: already in the prose', stored: 'Compare {{cite:au1#p1}}. Note {{cite: examples.',
    typed: 'Compare. Note {{cite: examples.', items: [gone('[au1 p1]')], without: true },
  { name: 'Sol 17-1: the stored {{cite: examples changed is reported', stored: 'Compare {{cite:au1#p1}}. Note {{cite: examples.',
    typed: 'Compare {{cite:au1#p1}}. Note {{cite: examplesX.', items: ['Broken citation code: “{{cite: examplesX”.'],
    without: false, select: '{{cite: examplesX' },
  // Review 17 (Sol Major 2, Opus n1): what is left of a stored mark is broken code, so Save without is not offered.
  { name: 'Sol 17-2: the i deleted from {{cite:au1#p1}}', stored: 'Relief {{cite:au1#p1}} lies.',
    typed: 'Relief {{cte:au1#p1}} lies.', items: [gone('[au1 p1]'), 'Broken citation code: “{{cte:au1#p1}}”.'],
    without: false, select: '{{cte:au1#p1}}' },
  { name: 'Sol 17-2: one closing brace cut', stored: 'Relief {{cite:au1#p1}} lies.',
    typed: 'Relief {{cite:au1#p1} lies.', items: [gone('[au1 p1]'), broken('[au1 p1]', '{{cite:au1#p1}')],
    without: false, select: '{{cite:au1#p1}' },
  { name: 'Sol 17-2: both opening braces cut', stored: 'Relief {{cite:au1#p1}} lies.',
    typed: 'Relief cite:au1#p1}} lies.', items: [gone('[au1 p1]'), broken('[au1 p1]', 'cite:au1#p1}}')],
    without: false, select: 'cite:au1#p1}}' },
  { name: 'Opus n1: braces and cite: both cut', stored: 'Relief {{cite:a1#s1}} lies',
    typed: 'Relief a1#s1}} lies', items: [gone('[a1 s1]'), 'Broken citation code: “a1#s1}}”.'],
    without: false, select: 'a1#s1}}' },
  // Review 17 (Opus n2): a brace too many around a whole mark is broken code; no mark went.
  { name: 'Opus n2: a closing brace too many', stored: 'Relief {{cite:a1#s1}} lies.',
    typed: 'Relief {{cite:a1#s1}}} lies.', items: [broken('[a1 s1]', '{{cite:a1#s1}}}')], without: false,
    select: '{{cite:a1#s1}}}' },
  { name: 'Opus n2: an opening brace too many', stored: 'Relief {{cite:a1#s1}} lies.',
    typed: 'Relief {{{cite:a1#s1}} lies.', items: [broken('[a1 s1]', '{{{cite:a1#s1}}')], without: false,
    select: '{{{cite:a1#s1}}' },
  { name: 'Sol 2: a new au1#p3 the draft does not know, beside au1#p12', stored: 'Held {{cite:au1#p12}}.',
    typed: 'Held {{cite:au1#p12}} and {{cite:au1#p3}}.',
    items: ['[au1 p3]: “{{cite:au1#p3}}” is not a passage on the Authorities list.'], without: false, select: '{{cite:au1#p3}}' },
  { name: 'Sol 3: nothing is ever put inside a valid mark', stored: 'p2 {{cite:au1#p1}} applies.', typed: 'Read {{cite:au2#p23}}.',
    items: [gone('[au1 p1]')], without: true },
  { name: 'review 15 PROBE1: a newly added citation', stored: 'The court held {{cite:au1#p1}} that relief lies.',
    typed: 'The court held that relief lies. See also {{cite:au2#p2}}.', items: [gone('[au1 p1]')], without: true },
  { name: 'review 15 PROBE2: a word glued to a cut mark', stored: 'Relief {{cite:au1#p1}}held to lie.',
    typed: 'Relief {{cite:au1#p1held to lie.', items: [gone('[au1 p1]'), broken('[au1 p1]', '{{cite:au1#p1held')],
    without: false, select: '{{cite:au1#p1held' },
  { name: 'review 15 Sol: XYZ#lot} and Exhibit#1', stored: 'Lot {{cite:au1#p1}} and XYZ#lot} with Exhibit#1 here.',
    typed: 'Lot and XYZ#lot} with Exhibit#1 here.', items: [gone('[au1 p1]')], without: true },
  { name: 'review 15 Sol: a whole but damaged {{cite:au1#p}}', stored: 'As held {{cite:au1#p1}} here, see {{cite:au2#p2}}.',
    typed: 'As held {{cite:au1#p}} here, see {{cite:au2#p2}}.',
    items: [gone('[au1 p1]'), '[au1 p]: “{{cite:au1#p}}” is not a passage on the Authorities list.'], without: false,
    select: '{{cite:au1#p}}' },
  { name: 'review 15 Sol: the damaged mark with no authorities list', stored: 'As held {{cite:au1#p1}} here.',
    typed: 'As held {{cite:au1#p}} here.', listed: false, items: [gone('[au1 p1]')], without: true },
  { name: 'review 15 PROBE4: lookalikes', stored: 'Section 5 of the Act {{cite:au1#p1}} and more.',
    typed: 'Section 5#a}} of the Act and {cite me}', items: [gone('[au1 p1]')], without: true },
  { name: 'review 15: text two marks could claim', stored: 'X {{cite:au1#p1}} Y {{cite:au1#p2}} Z.', typed: 'X {{cite:au1#p Y Z.',
    items: [gone('[au1 p1]'), gone('[au1 p2]'), broken('[au1 p1]', '{{cite:au1#p')], without: false, select: '{{cite:au1#p' },
  { name: 'review 15: two marks, one deleted and one cut', stored: 'First {{cite:authA#p1}} then second {{cite:authB#p2}} end.',
    typed: 'First then second {{cite:authB#p2} end.',
    items: [gone('[authA p1]'), gone('[authB p2]'), broken('[authB p2]', '{{cite:authB#p2}')], without: false,
    select: '{{cite:authB#p2}' },
  { name: 'a mark of an authority not on the list', stored: 'Held here.', typed: 'Held here {{cite:zz#q1}}.',
    items: ['“{{cite:zz#q1}}” names no authority on the Authorities list.'], without: false, select: '{{cite:zz#q1}}' },
];

describe('every reviewer probe: Save stops, and the box stays byte for byte (review 16)', () => {
  it.each(PROBES)('$name', async ({ stored, typed, listed = true, items, without, select }) => {
    render(<Editor text={stored} listed={listed} />);
    typeAll(typed);
    await click('Save');
    expect(saves).toEqual([]);
    expect(box().value).toBe(typed);
    expect(guard().getAllByRole('listitem').map((item) => item.textContent)).toEqual(items);
    expect(guard().queryByRole('button', { name: /^Save without/ }) !== null).toBe(without);
    // Keep editing: the box is focused, unchanged, with the first broken code (or unknown mark) selected.
    await userEvent.click(guard().getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('group', { name: CHECK })).toBeNull();
    expect(box()).toHaveFocus();
    expect(box().value).toBe(typed);
    if (select !== undefined) {
      expect([box().selectionStart, box().selectionEnd]).toEqual([typed.indexOf(select), typed.indexOf(select) + select.length]);
    }
    // Ctrl+Enter asks again; nothing is saved and nothing changes.
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(saves).toEqual([]);
    expect(box().value).toBe(typed);
    if (without) {
      // Save without stores exactly the words of the box and closes it.
      const names = items.map((item) => item.slice(0, item.indexOf(':'))).join(', ');
      await userEvent.click(guard().getByRole('button', { name: `Save without ${names}` }));
      expect(saves).toEqual([typed]);
      expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    } else {
      expect(screen.getByRole('textbox', { name: 'Paragraph text' })).toBeInTheDocument();
    }
  });

  it.each(PROBES)('$name: Undo my changes puts the stored words back exactly, and saves nothing', async ({ stored, typed, listed = true }) => {
    render(<Editor text={stored} listed={listed} />);
    typeAll(typed);
    await click('Save');
    await userEvent.click(guard().getByRole('button', { name: 'Undo my changes to this paragraph' }));
    // Review 17 (Opus n3): it asks once, and nothing changes until Undo.
    const ask = within(screen.getByRole('group', { name: UNDO_ASK }));
    expect(box().value).toBe(typed);
    await userEvent.click(ask.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('group', { name: UNDO_ASK })).toBeNull();
    // Final design check, item 2 changes this on purpose: the stored words come back as the box shows them, each mark
    // as its token; the Save below writes nothing, so they read back as the stored words byte for byte.
    expect(box().value).toBe(tokens(stored, listed));
    expect(box()).toHaveFocus();
    expect(saves).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('The paragraph is back as it was saved.');
    // The stored words need no storing: Save closes the box without a write.
    await click('Save');
    expect(saves).toEqual([]);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
  });

  it('Undo my changes asks once: Keep editing there changes nothing and saves nothing (review 17, Opus n3)', async () => {
    const stored = 'Relief {{cite:au1#p1}} lies.';
    const typed = 'Relief, as now argued, {{cte:au1#p1}} lies.';
    render(<Editor text={stored} />);
    typeAll(typed);
    await click('Save');
    await userEvent.click(guard().getByRole('button', { name: 'Undo my changes to this paragraph' }));
    const ask = within(screen.getByRole('group', { name: UNDO_ASK }));
    expect(screen.getByRole('group', { name: UNDO_ASK })).toHaveTextContent(UNDO_ASK);
    // Two choices only, the safe one focused; the guard's other buttons wait.
    expect(ask.getAllByRole('button').map((button) => button.textContent)).toEqual(['Undo', 'Keep editing']);
    expect(ask.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    expect(guard().queryByRole('button', { name: 'Undo my changes to this paragraph' })).toBeNull();
    await userEvent.click(ask.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('group', { name: CHECK })).toBeNull();
    expect(box().value).toBe(typed);
    expect(box()).toHaveFocus();
    expect([box().selectionStart, box().selectionEnd]).toEqual([typed.indexOf('{{cte'), typed.indexOf('{{cte') + 14]);
    expect(saves).toEqual([]);
    expect(screen.queryByRole('status')).toBeNull();
    // Asked again after a change of words, the question starts closed.
    typeAll(`${typed} More.`);
    await click('Save');
    expect(screen.queryByRole('group', { name: UNDO_ASK })).toBeNull();
    expect(guard().getByRole('button', { name: 'Undo my changes to this paragraph' })).toBeInTheDocument();
  });

  it('Save without is withdrawn once the words change, and the next Save reads them afresh', async () => {
    render(<Editor text="Held {{cite:a1#s12}}." />);
    typeAll('Held.');
    await click('Save');
    expect(guard().getByRole('button', { name: 'Save without [a1 s12]' })).toBeInTheDocument();
    typeAll('Held. {{cite:a1#s');
    expect(screen.queryByRole('group', { name: CHECK })).toBeNull();
    await click('Save');
    expect(guard().queryByRole('button', { name: /^Save without/ })).toBeNull();
    expect(box().value).toBe('Held. {{cite:a1#s');
    expect(saves).toEqual([]);
  });
});

describe('the paragraph box on a phone (review 15)', () => {
  const had = window.matchMedia;
  const hadViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const hadRect = HTMLTextAreaElement.prototype.getBoundingClientRect;
  const hadScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  let top = 0;
  const viewport = { height: 600, offsetTop: 0, addEventListener: noop, removeEventListener: noop };
  const phoneMedia = (query: string): MediaQueryList => ({
    matches: query === PHONE_QUERY, media: query, onchange: null,
    addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop,
    dispatchEvent: () => false,
  });
  beforeEach(() => {
    window.matchMedia = phoneMedia;
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    HTMLTextAreaElement.prototype.getBoundingClientRect = function rect(): DOMRect {
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) };
    };
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 2000 });
  });
  afterEach(() => {
    window.matchMedia = had;
    if (hadViewport === undefined) delete (window as unknown as { visualViewport?: unknown }).visualViewport;
    else Object.defineProperty(window, 'visualViewport', hadViewport);
    HTMLTextAreaElement.prototype.getBoundingClientRect = hadRect;
    if (hadScroll === undefined) delete (HTMLElement.prototype as unknown as { scrollHeight?: unknown }).scrollHeight;
    else Object.defineProperty(HTMLElement.prototype, 'scrollHeight', hadScroll);
  });

  it('grows no further than the space between its top and the bottom of the visual viewport', () => {
    top = 400;
    render(<Editor text="Long words." />);
    // 600 px of visual viewport, the box's top at 400: 200 px of room, less the 24 px margin.
    expect(box().style.height).toBe('176px');
  });

  it('opened at the top, it still stops at the visual viewport less the margin', () => {
    top = 0;
    render(<Editor text="Long words." />);
    expect(box().style.height).toBe('576px');
  });
});

describe('the 16 px field floor on a phone (review 15)', () => {
  interface NodeFs { readFileSync(path: URL, encoding: string): string }
  const readCss = async (file: string): Promise<string> => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
    return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  };

  it('leaves the paragraph box (textarea.sheet-text) at the paper\'s 17 px', async () => {
    const global = await readCss('../../app/global.css');
    const floor = /([^{}]*)\{\s*font-size:\s*16px\s*!important;\s*\}/.exec(global);
    expect(floor).not.toBeNull();
    const selectors = (floor?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((part) => part.trim());
    expect(selectors).toContain('textarea:not(.sheet-text)');
    expect(selectors).not.toContain('textarea');
    // The box's own size: 1.0625rem, 17 px.
    const theme = await readCss('../../ui/theme.css');
    expect(/\.sheet-text\s*\{[^}]*font-size:\s*1\.0625rem/.test(theme)).toBe(true);
  });
});
