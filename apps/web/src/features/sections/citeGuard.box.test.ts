// Review 22 (B1, B2): the words of an open box are held read back, shown as tokens only for display. A token the box
// never showed (typed by hand, pasted bare, left from an earlier list) is foreign: it stays as it is and the guard
// stops on it, so it is never read as this paragraph's citation of that number.
import { describe, expect, it } from 'vitest';
import {
  boxCiteProblems, boxOf, editBox, fromTokens, hasCiteProblems, knownPassages, pasteIntoBox, readSlice, rebaseBox,
  tokenTable,
} from './citeGuard';
import type { AuthorityEntry } from '@arzi/core/citations';

const A = '{{cite:au1#p1}}';
const B = '{{cite:au2#p23}}';
const C = '{{cite:au3#p3}}';

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: id, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
const KNOWN = knownPassages([entry('au1', ['p1']), entry('au2', ['p23']), entry('au3', ['p3'])]);

const STORED = `Held ${A}, and ${B}.`;
const TABLE = tokenTable(STORED);

describe('boxOf: the words held read back, shown as tokens', () => {
  it('shows marks on the list as their tokens and keeps the words read back', () => {
    const held = boxOf(STORED, TABLE);
    expect(held).toEqual({ raw: STORED, box: 'Held {{cite:1}}, and {{cite:2}}.', foreign: [] });
  });

  it('keeps a mark not on the list as a full mark, and a bare token as foreign', () => {
    const raw = `X ${C} and {{cite:1}} and ${A}.`;
    const held = boxOf(raw, TABLE);
    expect(held.box).toBe(`X ${C} and {{cite:1}} and {{cite:1}}.`);
    expect(held.foreign).toEqual([held.box.indexOf('{{cite:1}}')]);
    // Read back, the foreign token stays as it is and is unknown; the box's own token is its mark.
    const read = fromTokens(held.box, TABLE, held.foreign);
    expect(read.text).toBe(raw);
    expect(read.unknown).toEqual([{ token: '{{cite:1}}', start: held.foreign[0], end: (held.foreign[0] ?? 0) + 10, foreign: true }]);
  });

  it('with no list holds the words as they are', () => {
    expect(boxOf(`Odd {{cite:1}} ${A}`, null)).toEqual({ raw: `Odd {{cite:1}} ${A}`, box: `Odd {{cite:1}} ${A}`, foreign: [] });
  });
});

describe('rebaseBox: another stored text under an open box (B1)', () => {
  it('re-numbers the tokens by the new list and never re-points one', () => {
    const typed = editBox(boxOf(STORED, TABLE), 'Held {{cite:1}}, and {{cite:2}}. More.', TABLE);
    expect(typed.raw).toBe(`${STORED} More.`);
    const reordered = `Now ${B} then ${A}.`;
    const moved = rebaseBox(typed, tokenTable(reordered));
    expect(moved.box).toBe('Held {{cite:2}}, and {{cite:1}}. More.');
    expect(moved.raw).toBe(`${STORED} More.`);
    expect(fromTokens(moved.box, tokenTable(reordered), moved.foreign).text).toBe(`${STORED} More.`);
    // Nothing went: the swap the review found is gone, and the guard has nothing to say.
    expect(hasCiteProblems(boxCiteProblems(reordered, moved.box, KNOWN, tokenTable(reordered), moved.foreign))).toBe(false);
  });

  it('a mark the new list does not hold stays a full mark, and the guard names the new mark that went', () => {
    const typed = editBox(boxOf(STORED, TABLE), 'Held {{cite:1}}, and {{cite:2}}. More.', TABLE);
    const replaced = `Other ${C}.`;
    const table = tokenTable(replaced);
    const moved = rebaseBox(typed, table);
    expect(moved.box).toBe(`Held ${A}, and ${B}. More.`);
    const problems = boxCiteProblems(replaced, moved.box, KNOWN, table, moved.foreign);
    expect(problems.gone).toEqual([C]);
    expect(fromTokens(moved.box, table, moved.foreign).text).toBe(`${STORED} More.`);
  });

  it('a foreign token stays foreign under a list where its number now stands', () => {
    const typed = editBox(boxOf(`Plain ${A}.`, tokenTable(`Plain ${A}.`)), 'Plain {{cite:1}}. And {{cite:2}}.', tokenTable(`Plain ${A}.`));
    // Number 2 is on no list yet: unknown, and held as it is.
    expect(typed.raw).toBe(`Plain ${A}. And {{cite:2}}.`);
    const moved = rebaseBox(typed, TABLE);
    expect(moved.box).toBe('Plain {{cite:1}}. And {{cite:2}}.');
    expect(moved.foreign).toEqual([moved.box.lastIndexOf('{{cite:2}}')]);
    const problems = boxCiteProblems(STORED, moved.box, KNOWN, TABLE, moved.foreign);
    expect(problems.unknown.map(({ mark, foreign }) => [mark, foreign])).toEqual([['{{cite:2}}', true]]);
  });
});

describe('editBox: a change the advocate made', () => {
  const held = boxOf(STORED, TABLE);

  it('typing beside a token keeps it the box\'s own', () => {
    const next = editBox(held, 'Held {{cite:1}}, so, and {{cite:2}}.', TABLE);
    expect(next).toEqual({ raw: `Held ${A}, so, and ${B}.`, box: 'Held {{cite:1}}, so, and {{cite:2}}.', foreign: [] });
  });

  it('a token typed by hand, whatever its number, is foreign and stops the save', () => {
    const typed = editBox(held, 'Held {{cite:1}}, and {{cite:2}}. Again {{cite:1}}.', TABLE);
    expect(typed.raw).toBe(`${STORED.slice(0, -1)}. Again {{cite:1}}.`);
    expect(typed.foreign).toEqual([typed.box.lastIndexOf('{{cite:1}}')]);
    const problems = boxCiteProblems(STORED, typed.box, KNOWN, TABLE, typed.foreign);
    expect(problems.unknown.map(({ mark, start, foreign }) => [mark, start, foreign]))
      .toEqual([['{{cite:1}}', typed.box.lastIndexOf('{{cite:1}}'), true]]);
    expect(problems.malformed).toEqual([]);
  });

  it('a token closed by its last brace typed by hand is foreign', () => {
    const cut = editBox(held, 'Held {{cite:1}, and {{cite:2}}.', TABLE);
    const closed = editBox(cut, 'Held {{cite:1}}, and {{cite:2}}.', TABLE);
    expect(closed.foreign).toEqual([5]);
    expect(closed.raw).toBe(`Held {{cite:1}}, and ${B}.`);
  });

  it('words rewritten around a token (an input method, a convert) keep it the box\'s own', () => {
    const next = editBox(held, 'Kept {{cite:1}}, then {{cite:2}}!', TABLE);
    expect(next.foreign).toEqual([]);
    expect(next.raw).toBe(`Kept ${A}, then ${B}!`);
  });

  it('a later change keeps an earlier foreign token foreign where it moved', () => {
    const typed = editBox(held, 'Held {{cite:1}}, and {{cite:2}}. {{cite:2}}', TABLE);
    const more = editBox(typed, 'So: Held {{cite:1}}, and {{cite:2}}. {{cite:2}}', TABLE);
    expect(more.foreign).toEqual([more.box.lastIndexOf('{{cite:2}}')]);
    expect(more.raw).toBe(`So: ${STORED} {{cite:2}}`);
  });
});

describe('copy, cut and paste (B2)', () => {
  const held = boxOf(STORED, TABLE);

  it('a copy carries full marks, and a foreign token as it is', () => {
    expect(readSlice(held, 5, held.box.length, TABLE)).toBe(`${A}, and ${B}.`);
    const typed = editBox(held, `${held.box} {{cite:1}}`, TABLE);
    expect(readSlice(typed, 0, typed.box.length, TABLE)).toBe(`${STORED} {{cite:1}}`);
  });

  it('a paste shows marks on this list as its tokens and keeps others as full marks', () => {
    const { text, caret } = pasteIntoBox(held, held.box.length, held.box.length, ` See ${B} and ${C}.`, TABLE);
    expect(text.box).toBe(`Held {{cite:1}}, and {{cite:2}}. See {{cite:2}} and ${C}.`);
    expect(text.foreign).toEqual([]);
    expect(text.raw).toBe(`${STORED} See ${B} and ${C}.`);
    expect(caret).toBe(text.box.length);
  });

  it('a bare token pasted from another paragraph is foreign, never this paragraph\'s citation', () => {
    const { text } = pasteIntoBox(held, held.box.length, held.box.length, ' As held in {{cite:1}}.', TABLE);
    expect(text.raw).toBe(`${STORED} As held in {{cite:1}}.`);
    expect(text.foreign).toEqual([text.box.lastIndexOf('{{cite:1}}')]);
    const problems = boxCiteProblems(STORED, text.box, KNOWN, TABLE, text.foreign);
    expect(problems.unknown.map(({ mark, foreign }) => [mark, foreign])).toEqual([['{{cite:1}}', true]]);
  });

  it('a paste that completes a token across its edge makes a foreign token', () => {
    const cut = editBox(held, 'Held {{cite:1, and {{cite:2}}.', TABLE);
    const { text } = pasteIntoBox(cut, 13, 13, '}}', TABLE);
    expect(text.box).toBe('Held {{cite:1}}, and {{cite:2}}.');
    expect(text.foreign).toEqual([5]);
  });

  it('copied from one paragraph and pasted into another, a citation keeps its authority', () => {
    const other = `Elsewhere ${C} and ${A}.`;
    const otherTable = tokenTable(other);
    const from = boxOf(other, otherTable);
    expect(from.box).toBe('Elsewhere {{cite:1}} and {{cite:2}}.');
    const copied = readSlice(from, 0, from.box.length, otherTable);
    expect(copied).toBe(other);
    const { text } = pasteIntoBox(held, 0, 0, `${copied} `, TABLE);
    // A is on this list as 1; C is not, so it stays whole: never this paragraph's {{cite:1}}.
    expect(text.box).toBe(`Elsewhere ${C} and {{cite:1}}. Held {{cite:1}}, and {{cite:2}}.`);
    expect(text.raw).toBe(`${other} ${STORED}`);
  });
});
