// Final design check, item 2: the paragraph box shows each citation mark as a short numbered token, "{{cite:1}}",
// numbered as in the list under the box, and Save puts the exact stored marks back, byte for byte. The guard reads the
// box through boxCiteProblems: tokens are read back first, a number not on the list is unknown, what is left of a token
// is broken code, and every span is where it stands in the box.
import { describe, expect, it } from 'vitest';
import type { AuthorityEntry } from '@arzi/core/citations';
import {
  boxCiteProblems, boxForm, citeProblems, citeToken, citeTokens, fromTokens, hasCiteProblems, knownPassages,
  mayDropGone, tokenNumberOf, tokenTable, toTokens,
} from './citeGuard';
import type { KnownPassages } from './citeGuard';

const A = '{{cite:40ae1038-5834-4a6f-b5ec-af24cd54a64a#eb0aa9f1-77aa-4c1b-9d55-0b0d3e1f2a3b}}';
const B = '{{cite:au2#p23}}';
const C = '{{cite:a1#s1}}';

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: id, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
const KNOWN = knownPassages([
  entry('40ae1038-5834-4a6f-b5ec-af24cd54a64a', ['eb0aa9f1-77aa-4c1b-9d55-0b0d3e1f2a3b']),
  entry('au2', ['p2', 'p23']), entry('a1', ['s1', 's12']),
]);

/** The stored text as the box shows it, and read back from the box. */
const roundTrip = (stored: string): string => {
  const table = tokenTable(stored);
  return fromTokens(toTokens(stored, table), table).text;
};

describe('the box shows each mark as a numbered token', () => {
  it('numbers the distinct marks in the order they first stand; a mark used twice is one number', () => {
    const stored = `Held ${A}, and again ${B}; see ${A} and ${C}.`;
    expect(tokenTable(stored)).toEqual([A, B, C]);
    expect(boxForm(stored)).toBe('Held {{cite:1}}, and again {{cite:2}}; see {{cite:1}} and {{cite:3}}.');
    expect(citeToken(12)).toBe('{{cite:12}}');
    expect(citeTokens(boxForm(stored)).map(({ n }) => n)).toEqual([1, 2, 1, 3]);
  });

  it('leaves a paragraph with no marks, and its paragraph references, exactly as stored', () => {
    expect(boxForm('No citation here, see {{para:g2}}.')).toBe('No citation here, see {{para:g2}}.');
    expect(tokenTable('Plain words.')).toEqual([]);
  });

  it('keeps the stored text as it is when it already holds text shaped like a token', () => {
    const stored = `Odd {{cite:1}} prose ${A}.`;
    expect(tokenTable(stored)).toBeNull();
    expect(boxForm(stored)).toBe(stored);
    expect(fromTokens(stored, null).text).toBe(stored);
  });
});

describe('round trip: stored -> tokens -> Save is byte for byte', () => {
  const STORED = [
    `Held ${A}.`,
    `${A}${B}`,
    `${A} at the start and at the end ${B}`,
    `Twice ${C} and ${C} and once ${B}.`,
    `Hindi words: न्यायालय ने कहा ${A} और अपील ख़ारिज हुई।`,
    `An emoji 👩🏽‍⚖️ beside ${B} and 🧾 here.`,
    `Lines\n\nwith ${C}\nand {{para:p2}} and a stored broken {{cite: examples and XYZ#lot}.`,
    `Spaces   ${A}   kept\t${B}\u00a0and trailing  `,
    `{${A}} braces around, {{${B}}}.`,
  ];
  it.each(STORED)('%s', (stored) => {
    expect(roundTrip(stored)).toBe(stored);
    // The box shows no long code: every whole mark is a short token.
    const table = tokenTable(stored);
    expect(table).not.toBeNull();
    const box = toTokens(stored, table);
    expect(box).not.toMatch(/\{\{cite:[A-Za-z0-9_-]+#/);
    // Read back, it holds no citation problem at all.
    expect(hasCiteProblems(boxCiteProblems(stored, box, KNOWN, table))).toBe(false);
  });
});

describe('fromTokens', () => {
  const table = [A, B];
  it('puts each token on the list back as its exact mark, and keeps a number not on the list as it is', () => {
    const read = fromTokens('X {{cite:2}} Y {{cite:3}} Z {{cite:0}} {{cite:01}} {{cite:1}}', table);
    expect(read.text).toBe(`X ${B} Y {{cite:3}} Z {{cite:0}} {{cite:01}} ${A}`);
    expect(read.unknown.map(({ token }) => token)).toEqual(['{{cite:3}}', '{{cite:0}}', '{{cite:01}}']);
    const box = 'X {{cite:2}} Y {{cite:3}} Z {{cite:0}} {{cite:01}} {{cite:1}}';
    for (const { token, start, end } of read.unknown) expect(box.slice(start, end)).toBe(token);
  });

  it('maps a span of the read-back text to where it stands in the box', () => {
    const box = 'Ab {{cite:1}} cd {{cite:2}} ef';
    const read = fromTokens(box, table);
    const at = read.text.indexOf('ef');
    expect(read.boxSpan(at, at + 2)).toEqual({ start: box.indexOf('ef'), end: box.indexOf('ef') + 2 });
    expect(read.boxSpan(0, 2)).toEqual({ start: 0, end: 2 });
    // A span over a mark put back takes the whole token.
    const markAt = read.text.indexOf(B);
    expect(read.boxSpan(markAt, markAt + B.length)).toEqual({ start: box.indexOf('{{cite:2}}'), end: box.indexOf('{{cite:2}}') + 10 });
  });
});

describe('tokenNumberOf', () => {
  it('reads the number broken token code names, and nothing from other code', () => {
    for (const code of ['{{cite:1}', '{{cite:1', '{cite:1}}', 'cite:1}}', '1}}', '{{cte:1}}', '{{{cite:1}}', 'cite:1']) {
      expect(tokenNumberOf(code)).toBe(1);
    }
    expect(tokenNumberOf('{{cite:12}')).toBe(12);
    expect(tokenNumberOf('{{cite:au1#p1}')).toBeNull();
    expect(tokenNumberOf('{{cite: examplesX')).toBeNull();
    // What is left of a mark's own passage id is not a token.
    expect(tokenNumberOf('s1}}')).toBeNull();
    expect(tokenNumberOf('{{p12}')).toBeNull();
  });
});

describe('boxCiteProblems: the guard on Save stays as it is, read through the tokens', () => {
  const STORED = `The court held so ${A} and the appeal failed, see ${B}.`;
  const table = tokenTable(STORED);
  const BOX = boxForm(STORED);
  const problems = (box: string, known: KnownPassages | null = KNOWN) => boxCiteProblems(STORED, box, known, table);

  it('editing the prose around the tokens keeps every mark and stops nothing', () => {
    expect(BOX).toBe('The court held so {{cite:1}} and the appeal failed, see {{cite:2}}.');
    const box = 'Plainly, the court held so {{cite:1}} and the appeal was lost; see {{cite:2}} and costs.';
    expect(hasCiteProblems(problems(box))).toBe(false);
    expect(fromTokens(box, table).text).toBe(`Plainly, the court held so ${A} and the appeal was lost; see ${B} and costs.`);
    // Moved and repeated tokens are still whole marks.
    expect(hasCiteProblems(problems('{{cite:2}} first. The court held so {{cite:1}}.'))).toBe(false);
  });

  it('a token deleted outright is a mark gone, and only then may Save without be offered', () => {
    const found = problems('The court held so and the appeal failed, see {{cite:2}}.');
    expect(found).toEqual({ gone: [A], malformed: [], unknown: [] });
    expect(mayDropGone(found)).toBe(true);
  });

  const CUTS: { box: string; code: string }[] = [
    { box: 'held so {{cite:1} and', code: '{{cite:1}' },
    { box: 'held so {{cite:1 and', code: '{{cite:1' },
    { box: 'held so {cite:1}} and', code: '{cite:1}}' },
    { box: 'held so cite:1}} and', code: 'cite:1}}' },
    { box: 'held so 1}} and', code: '1}}' },
    { box: 'held so {{cte:1}} and', code: '{{cte:1}}' },
    { box: 'held so cite:1 and', code: 'cite:1' },
  ];
  it.each(CUTS)('a cut token "$code" is broken code where it stands in the box, and the mark is gone', ({ box, code }) => {
    const full = `${box} see {{cite:2}}.`;
    const found = problems(full);
    expect(found.gone).toEqual([A]);
    expect(found.malformed.map(({ text, start, end }) => [text, start, end]))
      .toEqual([[code, full.indexOf(code), full.indexOf(code) + code.length]]);
    expect(found.unknown).toEqual([]);
    expect(mayDropGone(found)).toBe(false);
  });

  it('a brace too many around a token is broken code, and no mark went', () => {
    for (const code of ['{{cite:1}}}', '{{{cite:1}}']) {
      const full = `held so ${code} and see {{cite:2}}.`;
      const found = problems(full);
      expect(found.gone).toEqual([]);
      expect(found.malformed.map(({ text, start }) => [text, start])).toEqual([[code, full.indexOf(code)]]);
    }
  });

  it('a whole token whose number is not on the list is unknown, with or without the authorities list', () => {
    for (const known of [KNOWN, null]) {
      const box = `${BOX} Also {{cite:3}}.`;
      const found = problems(box, known);
      expect(found.gone).toEqual([]);
      expect(found.malformed).toEqual([]);
      expect(found.unknown).toEqual([{
        mark: '{{cite:3}}', start: box.indexOf('{{cite:3}}'), end: box.indexOf('{{cite:3}}') + 10,
        authorityId: '', authorityKnown: false, token: true,
      }]);
      expect(mayDropGone(found)).toBe(false);
    }
    // A token mended into another number: the mark of 1 went, and 0 is not on the list.
    const found = problems(BOX.replace('{{cite:1}}', '{{cite:0}}'));
    expect(found.gone).toEqual([A]);
    expect(found.unknown.map(({ mark }) => mark)).toEqual(['{{cite:0}}']);
  });

  it('a whole mark written out in full and not known is reported where it stands in the box, after the tokens', () => {
    const box = `${BOX} And {{cite:au2#p9}}.`;
    const found = problems(box);
    expect(found.unknown).toEqual([{
      mark: '{{cite:au2#p9}}', start: box.indexOf('{{cite:au2#p9}}'), end: box.indexOf('{{cite:au2#p9}}') + 15,
      authorityId: 'au2', authorityKnown: true,
    }]);
    // A known one written out in full saves as it is.
    expect(hasCiteProblems(problems(`${BOX} And ${C}.`))).toBe(false);
  });

  it('token-like prose the stored paragraph already held, unchanged, does not stop an unrelated edit', () => {
    const stored = `Rule 7}} as printed ${A}.`;
    const own = tokenTable(stored);
    expect(boxCiteProblems(stored, `Rule 7}} as now printed {{cite:1}}.`, KNOWN, own)).toEqual({ gone: [], malformed: [], unknown: [] });
    expect(boxCiteProblems(stored, `Rule 7}} as printed {{cite:1}}. Rule 8}}`, KNOWN, own).malformed.map(({ text }) => text))
      .toEqual(['8}}']);
  });

  it('with no list (stored text shaped like a token) the guard reads the box as before, and a changed save that still holds a numbered token stops (review 22, Major 3)', () => {
    const stored = `Odd {{cite:1}} prose ${A}.`;
    const box = `Odd {{cite:1}} prose ${A} more.`;
    const before = citeProblems(stored, box, KNOWN);
    const found = boxCiteProblems(stored, box, KNOWN, null);
    expect(found.gone).toEqual(before.gone);
    expect(found.malformed).toEqual(before.malformed);
    expect(found.unknown).toEqual([...before.unknown, {
      mark: '{{cite:1}}', start: 4, end: 14, authorityId: '', authorityKnown: false, token: true, foreign: true,
    }]);
    expect(hasCiteProblems(found)).toBe(true);
    expect(mayDropGone(found)).toBe(false);
    // Moved elsewhere it stops the same way, where it now stands; taken out, the save goes ahead as before.
    const moved = `Odd prose ${A} more {{cite:1}}.`;
    expect(boxCiteProblems(stored, moved, KNOWN, null).unknown.map(({ mark, start }) => [mark, start]))
      .toEqual([['{{cite:1}}', moved.indexOf('{{cite:1}}')]]);
    const gone = `Odd prose ${A} more.`;
    expect(boxCiteProblems(stored, gone, KNOWN, null)).toEqual(citeProblems(stored, gone, KNOWN));
    expect(hasCiteProblems(boxCiteProblems(stored, gone, KNOWN, null))).toBe(false);
  });
});
