// PR 77 round 3: the number of a token is its citation. Tokens are numbered draft-wide from the draft's authorities
// (in the order of the list and of each authority's passages), and the list only grows at its end, so the words of an
// open box are read back by their numbers alone: a paste, a delete across two tokens or a retyped brace can never bind
// a number to another authority, and a number not on the list stops the save. The words are held read back (full
// marks), shown as tokens only for display (review 22, B1 and B2).
import { describe, expect, it } from 'vitest';
import {
  authorityMarks, boxCiteProblems, boxOf, editBox, extendCiteTable, fromTokens, hasCiteProblems, knownPassages,
  mayDropGone, pasteIntoBox, readSlice, rebaseBox, tokenTable,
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
const AUTHORITIES = [entry('au1', ['p1']), entry('au2', ['p23']), entry('au3', ['p3'])];
const KNOWN = knownPassages(AUTHORITIES);
/** The draft's list: A is 1, B is 2, C is 3, whatever paragraph cites them and in whatever order. */
const DRAFT = authorityMarks(AUTHORITIES);

const STORED = `Held ${A}, and ${B}.`;
const TABLE = tokenTable(STORED, DRAFT);

describe('the draft-wide list', () => {
  it('numbers every passage of the authorities in the order of the list, then of each authority\'s passages', () => {
    expect(authorityMarks([entry('x', ['q2', 'q1']), entry('y', ['r'])]))
      .toEqual(['{{cite:x#q2}}', '{{cite:x#q1}}', '{{cite:y#r}}']);
    expect(DRAFT).toEqual([A, B, C]);
  });

  it('only grows at its end: nothing on it moves, and the same list comes back when nothing is new', () => {
    const grown = extendCiteTable(DRAFT, [C, '{{cite:au4#p9}}', A, '{{cite:au4#p9}}']);
    expect(grown).toEqual([A, B, C, '{{cite:au4#p9}}']);
    expect(extendCiteTable(grown, [B, A])).toBe(grown);
    // Authorities re-ordered or one taken off the list later: the numbers already given stay as they are.
    expect(extendCiteTable(grown, authorityMarks([entry('au3', ['p3']), entry('au1', ['p1'])]))).toBe(grown);
  });

  it('a paragraph numbers its tokens by the draft\'s list, not by where its marks stand', () => {
    expect(TABLE).toBe(DRAFT);
    expect(boxOf(`First ${C}, then ${A}.`, tokenTable(`First ${C}, then ${A}.`, DRAFT)).box).toBe('First {{cite:3}}, then {{cite:1}}.');
    // A stored mark the authorities do not hold is added at the end, and keeps that number.
    const odd = `Odd ${'{{cite:au9#z}}'} and ${B}.`;
    expect(tokenTable(odd, DRAFT)).toEqual([A, B, C, '{{cite:au9#z}}']);
    expect(boxOf(odd, tokenTable(odd, DRAFT)).box).toBe('Odd {{cite:4}} and {{cite:2}}.');
  });
});

describe('boxOf: the words held read back, shown as tokens', () => {
  it('shows marks on the list as their tokens and keeps the words read back', () => {
    expect(boxOf(STORED, TABLE)).toEqual({ raw: STORED, box: 'Held {{cite:1}}, and {{cite:2}}.' });
  });

  it('a mark not on the list stays a full mark; a token on the list is read as its mark', () => {
    const held = boxOf(`X {{cite:au5#q}} and {{cite:3}} and ${A}.`, TABLE);
    expect(held.box).toBe('X {{cite:au5#q}} and {{cite:3}} and {{cite:1}}.');
    expect(held.raw).toBe(`X {{cite:au5#q}} and ${C} and ${A}.`);
  });

  it('with no list holds the words as they are', () => {
    expect(boxOf(`Odd {{cite:1}} ${A}`, null)).toEqual({ raw: `Odd {{cite:1}} ${A}`, box: `Odd {{cite:1}} ${A}` });
  });
});

describe('two paragraphs citing different passages', () => {
  const P1 = `One holds ${A}.`;
  const P2 = `Two holds ${C}.`;
  const t1 = tokenTable(P1, DRAFT);
  const t2 = tokenTable(P2, DRAFT);

  it('give each citation its own number, the same in both boxes', () => {
    expect(boxOf(P1, t1).box).toBe('One holds {{cite:1}}.');
    expect(boxOf(P2, t2).box).toBe('Two holds {{cite:3}}.');
  });

  it('a token copied bare from one and pasted into the other keeps its authority', () => {
    const held = boxOf(P1, t1);
    const { text } = pasteIntoBox(held, held.box.length, held.box.length, ' As in {{cite:3}}.', t1);
    expect(text.raw).toBe(`${P1} As in ${C}.`);
    expect(hasCiteProblems(boxCiteProblems(P1, text.box, KNOWN, t1))).toBe(false);
    // Typed by hand, the same.
    const typed = editBox(`${held.box} As in {{cite:3}}.`, t1);
    expect(typed.raw).toBe(`${P1} As in ${C}.`);
  });

  it('a copy carries full marks, and pasted they show as the same tokens', () => {
    const from = boxOf(P2, t2);
    const copied = readSlice(from, 0, from.box.length, t2);
    expect(copied).toBe(P2);
    const { text, caret } = pasteIntoBox(boxOf(P1, t1), 0, 0, `${copied} `, t1);
    expect(text.box).toBe('Two holds {{cite:3}}. One holds {{cite:1}}.');
    expect(text.raw).toBe(`${P2} ${P1}`);
    expect(caret).toBe('Two holds {{cite:3}}. '.length);
  });
});

describe('the round-2 scenarios store the right marks or stop', () => {
  const held = boxOf(STORED, TABLE);

  it('paste a bare token after a real one, then Delete across from the real one to the pasted one', () => {
    // "Held {{cite:1}}{{cite:1}}, and {{cite:2}}." and the first token deleted: the one left is still A.
    const { text } = pasteIntoBox(held, 15, 15, '{{cite:1}}', TABLE);
    expect(text.box).toBe('Held {{cite:1}}{{cite:1}}, and {{cite:2}}.');
    const deleted = editBox(text.box.slice(0, 5) + text.box.slice(15), TABLE);
    expect(deleted.raw).toBe(STORED);
    expect(hasCiteProblems(boxCiteProblems(STORED, deleted.box, KNOWN, TABLE))).toBe(false);
    // Another number pasted there, and the real token deleted across: A went and the guard names it; B stays B.
    const other = pasteIntoBox(held, 15, 15, ' {{cite:2}}', TABLE).text;
    const across = editBox(other.box.slice(0, 5) + other.box.slice(16), TABLE);
    expect(across.box).toBe('Held {{cite:2}}, and {{cite:2}}.');
    expect(across.raw).toBe(`Held ${B}, and ${B}.`);
    const found = boxCiteProblems(STORED, across.box, KNOWN, TABLE);
    expect(found).toEqual({ gone: [A], malformed: [], unknown: [] });
  });

  it('a number not on the list, pasted or typed, is unknown and stops the save with no Save without', () => {
    const { text } = pasteIntoBox(held, held.box.length, held.box.length, ' And {{cite:4}}.', TABLE);
    expect(text.raw).toBe(`${STORED} And {{cite:4}}.`);
    const found = boxCiteProblems(STORED, text.box, KNOWN, TABLE);
    expect(found.unknown.map(({ mark, start, token }) => [mark, start, token]))
      .toEqual([['{{cite:4}}', text.box.indexOf('{{cite:4}}'), true]]);
    expect(mayDropGone(found)).toBe(false);
  });

  it('cut a token and paste it elsewhere: it is the same citation where it lands', () => {
    const cutAt = held.box.indexOf('{{cite:1}}');
    const carried = readSlice(held, cutAt, cutAt + 10, TABLE);
    expect(carried).toBe(A);
    const cut = pasteIntoBox(held, cutAt, cutAt + 10, '', TABLE).text;
    expect(cut.raw).toBe(`Held , and ${B}.`);
    const back = pasteIntoBox(cut, cut.box.length, cut.box.length, ` ${carried}`, TABLE).text;
    expect(back.box).toBe('Held , and {{cite:2}}. {{cite:1}}');
    expect(back.raw).toBe(`Held , and ${B}. ${A}`);
    expect(hasCiteProblems(boxCiteProblems(STORED, back.box, KNOWN, TABLE))).toBe(false);
  });

  it('backspace a token\'s last brace: broken code stops the save; the brace typed back saves the same mark', () => {
    const cut = editBox('Held {{cite:1}, and {{cite:2}}.', TABLE);
    const broken = boxCiteProblems(STORED, cut.box, KNOWN, TABLE);
    expect(broken.gone).toEqual([A]);
    expect(broken.malformed.map(({ text, start }) => [text, start])).toEqual([['{{cite:1}', 5]]);
    expect(mayDropGone(broken)).toBe(false);
    const closed = editBox('Held {{cite:1}}, and {{cite:2}}.', TABLE);
    expect(closed.raw).toBe(STORED);
    expect(boxCiteProblems(STORED, closed.box, KNOWN, TABLE)).toEqual({ gone: [], malformed: [], unknown: [] });
    // Mended with the brace pasted in, the same.
    const pasted = pasteIntoBox(editBox('Held {{cite:1, and {{cite:2}}.', TABLE), 13, 13, '}}', TABLE).text;
    expect(pasted.raw).toBe(STORED);
    // Mended into another number on the list, it is that number's citation, and the one it was is named as gone.
    const other = editBox('Held {{cite:3}}, and {{cite:2}}.', TABLE);
    expect(other.raw).toBe(`Held ${C}, and ${B}.`);
    expect(boxCiteProblems(STORED, other.box, KNOWN, TABLE)).toEqual({ gone: [A], malformed: [], unknown: [] });
  });

  it('typing around tokens, or rewriting the words around them, keeps every mark', () => {
    expect(editBox('Kept {{cite:1}}, so, then {{cite:2}}!', TABLE).raw).toBe(`Kept ${A}, so, then ${B}!`);
  });
});

describe('rebaseBox: another revision under an open box (B1)', () => {
  const typed = editBox('Held {{cite:1}}, and {{cite:2}}. More.', TABLE);

  it('a reordered revision keeps every number and every mark', () => {
    expect(typed.raw).toBe(`${STORED} More.`);
    const reordered = `Now ${B} then ${A}.`;
    const table = tokenTable(reordered, DRAFT);
    expect(table).toBe(DRAFT);
    const moved = rebaseBox(typed, table);
    expect(moved).toEqual(typed);
    expect(hasCiteProblems(boxCiteProblems(reordered, moved.box, KNOWN, table))).toBe(false);
  });

  it('a revision citing something else: the box keeps its marks and the guard names the new mark that went', () => {
    const replaced = `Other ${C}.`;
    const table = tokenTable(replaced, DRAFT);
    const moved = rebaseBox(typed, table);
    expect(moved.box).toBe('Held {{cite:1}}, and {{cite:2}}. More.');
    expect(moved.raw).toBe(`${STORED} More.`);
    expect(boxCiteProblems(replaced, moved.box, KNOWN, table).gone).toEqual([C]);
  });

  it('legacy text under the box (no list): the words read back show as full marks', () => {
    const legacy = `Odd {{cite:1}} prose ${A}.`;
    expect(tokenTable(legacy, DRAFT)).toBeNull();
    const moved = rebaseBox(typed, null);
    expect(moved.box).toBe(`${STORED} More.`);
    expect(fromTokens(moved.box, null).text).toBe(`${STORED} More.`);
  });
});
