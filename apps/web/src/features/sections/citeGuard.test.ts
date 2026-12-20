// The citation guard on Save (phone round, item 6; review 16). The guard only finds and names problems: a stored mark
// no longer whole (a), citation code that is unclosed or brace-damaged (b), and a new whole mark naming no known
// passage (c). It has no way to change text; the probes of reviews 15 and 16 are run through the editor in
// ParagraphEditor.citeGuard.test.tsx, where the box is asserted byte for byte.
import { describe, expect, it } from 'vitest';
import type { AuthorityEntry } from '@arzi/core/citations';
import {
  authorityOf, citeMarks, citeProblems, hasCiteProblems, knownPassages, malformedMarks, marksGone, mayDropGone,
  newMalformed, unknownMarks,
} from './citeGuard';

const MARK = '{{cite:auth-1#p1}}';
const OTHER = '{{cite:auth-2#p9}}';
const STORED = `The court held so ${MARK} and the appeal failed.`;

const entry = (id: string, passages: readonly string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: `Title ${id}`, citation: '', court: '', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: passages.map((passage) => ({ id: passage, start: 0, end: 1, sha256: 'aa'.repeat(32) })),
});
const KNOWN = knownPassages([entry('a1', ['s1', 's12']), entry('a12', ['s1']), entry('au1', ['p1', 'p12'])]);

/** The texts of the malformed spans of a box. */
const bad = (box: string): string[] => malformedMarks(box).map(({ text }) => text);

describe('citeMarks', () => {
  it('finds every whole mark with where it starts', () => {
    expect(citeMarks(`${MARK} then ${OTHER}`)).toEqual([
      { mark: MARK, start: 0 }, { mark: OTHER, start: MARK.length + 6 }]);
    expect(citeMarks('no marks here')).toEqual([]);
  });
});

describe('marksGone (a)', () => {
  it('reports nothing while every stored mark stays whole, wherever it moved', () => {
    expect(marksGone(STORED, STORED)).toEqual([]);
    expect(marksGone(STORED, `${MARK} The court held so and the appeal failed.`)).toEqual([]);
  });

  it('reports a mark deleted outright, and one left broken by a cut brace or a cut id', () => {
    expect(marksGone(STORED, 'The court held so and the appeal failed.')).toEqual([MARK]);
    expect(marksGone(STORED, 'The court held so {{cite:auth-1#p1} and the appeal failed.')).toEqual([MARK]);
    expect(marksGone(STORED, 'The court held so {{cite:auth-#p1}} and the appeal failed.')).toEqual([MARK]);
  });

  it('counts: a mark used twice and kept once is one gone (Opus m3)', () => {
    expect(marksGone(`${MARK} and ${MARK}`, `${MARK} and`)).toEqual([MARK]);
  });

  it('a1#s12 is not kept by a1#s1, and the other way round (Opus c)', () => {
    expect(marksGone('Held {{cite:a1#s12}}.', 'Held. See {{cite:a1#s1}}.')).toEqual(['{{cite:a1#s12}}']);
    expect(marksGone('Held {{cite:a1#s1}}.', 'Held {{cite:a1#s12}}.')).toEqual(['{{cite:a1#s1}}']);
  });
});

describe('malformedMarks (b)', () => {
  it('finds unclosed and brace-damaged citation code, one span each, with where it stands', () => {
    expect(malformedMarks('So {{cite:au1#p1} held.')).toEqual([{ start: 3, end: 17, text: '{{cite:au1#p1}' }]);
    expect(bad('Relief {{cite:au1#p1held to lie.')).toEqual(['{{cite:au1#p1held']);
    expect(bad('X {{cite:authB#p2 Y')).toEqual(['{{cite:authB#p2']);
    expect(bad('Compare. Note {{cite: examples.')).toEqual(['{{cite: examples']);
    expect(bad('See {cite:au1#p1}} here.')).toEqual(['{cite:au1#p1}}']);
    expect(bad('See cite:au1#p1}} here.')).toEqual(['cite:au1#p1}}']);
    expect(bad('See {{cite au1#p1}} here.')).toEqual(['{{cite au1#p1}}']);
    expect(bad('Cut short {{cit and {{c here.')).toEqual(['{{cit', '{{c']);
    expect(bad('Two {{cite:au1#p1 and {{cite:au2#p2}')).toEqual(['{{cite:au1#p1', '{{cite:au2#p2}']);
  });

  it('never reads a whole mark as broken, also beside broken code', () => {
    expect(bad(`${MARK} and ${OTHER}`)).toEqual([]);
    expect(bad(`${MARK}{{cite:au1#p1`)).toEqual(['{{cite:au1#p1']);
    // A whole mark with a cut id is well formed: it is for the passage check (c), not this one.
    expect(bad('As held {{cite:au1#p}} here.')).toEqual([]);
  });

  it('never takes prose for code: the reviewers\' lookalikes and the draft\'s other markers', () => {
    for (const text of [
      'Lot and XYZ#lot} with Exhibit#1 here.', 'Section 5#a}} of the Act and {cite me}', 'So }} and {{ here.',
      'We cite: the order of the court #1.', 'Held s1}} and more.', 'see {{para:g2}} at {{place}} on {{case_number}}',
      'He cites: a#b}} rarely.', 'A {{city}} and {{court}}.',
    ]) expect(bad(text)).toEqual([]);
  });

  it('moves on through a long text of braces without standing still', () => {
    expect(bad('{{'.repeat(5000))).toEqual([]);
    expect(bad('{{c '.repeat(2000))).toHaveLength(2000);
  });
});

describe('authorityOf', () => {
  it('reads the authority a piece of code names, when it names one', () => {
    expect(authorityOf('{{cite:au1#p1held')).toBe('au1');
    expect(authorityOf('{{cite: examples')).toBe('examples');
    expect(authorityOf('{{cit')).toBeNull();
  });
});

describe('unknownMarks (c)', () => {
  it('with no list, every whole, well-formed mark is valid', () => {
    expect(unknownMarks('', 'See {{cite:zz#q9}} and {{cite:au1#p}}.', null)).toEqual([]);
  });

  it('Opus a and b, Sol: a1#s1 beside a1#s12, a1#s1 beside a12#s1, au1#p1 beside au1#p12 are all valid', () => {
    expect(unknownMarks('A {{cite:a1#s12}} B', 'A {{cite:a1#s12}} B {{cite:a1#s1}}', KNOWN)).toEqual([]);
    expect(unknownMarks('Held {{cite:a12#s1}} here.', 'Held {{cite:a12#s1}} here {{cite:a1#s1}}.', KNOWN)).toEqual([]);
    expect(unknownMarks('Held {{cite:au1#p12}}.', 'Held {{cite:au1#p12}} and {{cite:au1#p1}}.', KNOWN)).toEqual([]);
  });

  it('names a new mark of a passage the draft does not know, and one of an authority not on the list', () => {
    const box = 'As held {{cite:au1#p}} here, see {{cite:zz#q1}}.';
    expect(unknownMarks('As held {{cite:au1#p1}} here.', box, KNOWN)).toEqual([
      { mark: '{{cite:au1#p}}', start: 8, end: 22, authorityId: 'au1', authorityKnown: true },
      { mark: '{{cite:zz#q1}}', start: 33, end: 47, authorityId: 'zz', authorityKnown: false },
    ]);
  });

  it('does not report a mark the stored paragraph already holds, but does report a second copy of it', () => {
    const stored = 'Old {{cite:gone#x1}} words.';
    expect(unknownMarks(stored, 'Old {{cite:gone#x1}} words changed.', KNOWN)).toEqual([]);
    expect(unknownMarks(stored, 'Old {{cite:gone#x1}} {{cite:gone#x1}}.', KNOWN)).toHaveLength(1);
  });
});

describe('citeProblems', () => {
  it('nothing to report: a change of words with every mark whole and known', () => {
    const problems = citeProblems(STORED, `${STORED} More words.`, null);
    expect(problems).toEqual({ gone: [], malformed: [], unknown: [] });
    expect(hasCiteProblems(problems)).toBe(false);
    expect(mayDropGone(problems)).toBe(false);
  });

  it('only marks gone: Save without may be offered', () => {
    const problems = citeProblems('Held {{cite:a1#s12}}.', 'Held. See {{cite:a1#s1}}.', KNOWN);
    expect(problems).toEqual({ gone: ['{{cite:a1#s12}}'], malformed: [], unknown: [] });
    expect(mayDropGone(problems)).toBe(true);
  });

  it('broken code or an unknown mark in the box: Save without is never offered', () => {
    const broken = citeProblems('X {{cite:authA#p1}} Y', 'X {{cite:authB#p2 Y', KNOWN);
    expect(broken.gone).toEqual(['{{cite:authA#p1}}']);
    expect(broken.malformed.map(({ text }) => text)).toEqual(['{{cite:authB#p2']);
    expect(mayDropGone(broken)).toBe(false);
    const unknown = citeProblems('As held {{cite:au1#p1}} here.', 'As held {{cite:au1#p}} here.', KNOWN);
    expect(unknown.gone).toEqual(['{{cite:au1#p1}}']);
    expect(unknown.unknown.map(({ mark }) => mark)).toEqual(['{{cite:au1#p}}']);
    expect(mayDropGone(unknown)).toBe(false);
    // Without the list the same whole mark is taken as valid, so only the gone mark is left.
    expect(mayDropGone(citeProblems('As held {{cite:au1#p1}} here.', 'As held {{cite:au1#p}} here.', null))).toBe(true);
  });
});

describe('review 17: only new or changed suspect spans, debris of a stored mark, extra braces', () => {
  /** The texts of the malformed spans Save finds in `box` against `stored`. */
  const found = (stored: string, box: string): string[] => citeProblems(stored, box, KNOWN).malformed.map(({ text }) => text);

  it('Sol Major 1: broken code the stored paragraph already held unchanged does not stop Save of an unrelated edit', () => {
    const stored = 'Compare {{cite:au1#p1}}. Note {{cite: examples.';
    const problems = citeProblems(stored, 'Contrast {{cite:au1#p1}}. Note {{cite: examples.', KNOWN);
    expect(problems).toEqual({ gone: [], malformed: [], unknown: [] });
    expect(hasCiteProblems(problems)).toBe(false);
    // The same literal moved elsewhere is still the stored text, so it is still not reported.
    expect(found(stored, 'Note {{cite: examples. Compare {{cite:au1#p1}} again.')).toEqual([]);
  });

  it('Sol Major 1: a suspect span that is new or changed is still reported, counted against the stored ones', () => {
    const stored = 'Compare {{cite:au1#p1}}. Note {{cite: examples.';
    expect(found(stored, 'Compare {{cite:au1#p1}}. Note {{cite: examplesX.')).toEqual(['{{cite: examplesX']);
    expect(found(stored, 'Compare {{cite:au1#p1}}. Note {{cite: examples. And {{cite: examples.'))
      .toEqual(['{{cite: examples']);
    expect(newMalformed(stored, 'Compare {{cite:au1#p1}}. Note {{cite: examples. And {{cite: examples.'))
      .toEqual([{ start: 52, end: 68, text: '{{cite: examples' }]);
    // A stored whole mark cut into broken code is new against the stored text.
    const cut = citeProblems(stored, 'Compare {{cite:au1#p1}. Note {{cite: examples.', KNOWN);
    expect(cut.gone).toEqual(['{{cite:au1#p1}}']);
    expect(cut.malformed.map(({ text }) => text)).toEqual(['{{cite:au1#p1}']);
    expect(mayDropGone(cut)).toBe(false);
  });

  it('Sol Major 2 and Opus n1: what is left of a stored mark counts as broken, so Save without is not offered', () => {
    const stored = 'Relief {{cite:au1#p1}} lies.';
    for (const [box, left] of [
      ['Relief {{cte:au1#p1}} lies.', '{{cte:au1#p1}}'],
      ['Relief {{cite:au1#p1} lies.', '{{cite:au1#p1}'],
      ['Relief cite:au1#p1}} lies.', 'cite:au1#p1}}'],
      ['Relief au1#p1}} lies.', 'au1#p1}}'],
      ['Relief p1}} lies.', 'p1}}'],
      ['Relief #p1}} lies.', '#p1}}'],
      ['Relief {au1#p1 lies.', '{au1#p1'],
      ['Relief au1#p1 lies.', 'au1#p1'],
      ['Relief {{cte:au1 lies.', '{{cte:au1'],
    ] as const) {
      const problems = citeProblems(stored, box, KNOWN);
      expect(problems.gone).toEqual(['{{cite:au1#p1}}']);
      expect(problems.malformed.map(({ text }) => text)).toEqual([left]);
      expect(mayDropGone(problems)).toBe(false);
    }
    expect(newMalformed(stored, 'Relief {{cte:au1#p1}} lies.')).toEqual([{ start: 7, end: 21, text: '{{cte:au1#p1}}' }]);
  });

  it('review 18: a paragraph reference sharing a stored passage id is not debris, so Save goes ahead', () => {
    const stored = 'The order was upheld {{cite:au1#p1}}.';
    const box = `${stored} See {{para:p1}}.`;
    expect(newMalformed(stored, box)).toEqual([]);
    const problems = citeProblems(stored, box, KNOWN);
    expect(hasCiteProblems(problems)).toBe(false);
    // Debris beside the reference is still found.
    expect(newMalformed(stored, 'The order was upheld p1}}. See {{para:p1}}.').map(({ text }) => text)).toEqual(['p1}}']);
  });

  it('Opus n1 as written: "Relief a1#s1}} lies" and "Held s1}} and" where {{cite:a1#s1}} went', () => {
    const relief = citeProblems('Relief {{cite:a1#s1}} lies', 'Relief a1#s1}} lies', KNOWN);
    expect(relief).toEqual({ gone: ['{{cite:a1#s1}}'], malformed: [{ start: 7, end: 14, text: 'a1#s1}}' }], unknown: [] });
    expect(mayDropGone(relief)).toBe(false);
    const held = citeProblems('Held {{cite:a1#s1}} and', 'Held s1}} and', KNOWN);
    expect(held).toEqual({ gone: ['{{cite:a1#s1}}'], malformed: [{ start: 5, end: 9, text: 's1}}' }], unknown: [] });
    expect(mayDropGone(held)).toBe(false);
  });

  it('debris of a mark still whole elsewhere in the box is broken too', () => {
    const problems = citeProblems('A {{cite:a1#s1}} B', 'A {{cite:a1#s1}} B {{cte:a1#s1}}', KNOWN);
    expect(problems.gone).toEqual([]);
    expect(problems.malformed.map(({ text }) => text)).toEqual(['{{cte:a1#s1}}']);
  });

  it('ordinary prose stays unflagged: debris needs the ids of a stored mark, and a whole mark is never debris', () => {
    const stored = 'Held {{cite:a1#s1}} and {{cite:au1#p12}} here.';
    for (const text of [
      'Lot and XYZ#lot} with Exhibit#1 here.', 'Section 5#a}} of the Act and {cite me}', 'So }} and {{ here.',
      'We cite: the order of the court #1.', 'Held s2}} and more.', 'see {{para:g2}} at {{place}} on {{case_number}}',
      'He cites: a#b}} rarely.', 'A {{city}} and {{court}}.', 'Plan a1 by s1 and as1#s1 or a1#s12 and ps1}}.',
      'Held {{cite:a1#s12}} and {{cite:au1#p1}}.',
    ]) expect(found(stored, `${stored} ${text}`)).toEqual([]);
    // With no stored mark, the old lookalike of Opus n1 is prose as before.
    expect(found('Held and more.', 'Held s1}} and more.')).toEqual([]);
  });

  it('Opus n2: a brace too many around a whole mark is broken, the span being the mark with its braces', () => {
    const stored = 'Relief {{cite:a1#s1}} lies.';
    for (const [box, left, start] of [
      ['Relief {{cite:a1#s1}}} lies.', '{{cite:a1#s1}}}', 7],
      ['Relief {{{cite:a1#s1}} lies.', '{{{cite:a1#s1}}', 7],
      ['Relief {{{cite:a1#s1}}} lies.', '{{{cite:a1#s1}}}', 7],
    ] as const) {
      const problems = citeProblems(stored, box, KNOWN);
      expect(problems.gone).toEqual([]);
      expect(problems.malformed).toEqual([{ start, end: start + left.length, text: left }]);
      expect(hasCiteProblems(problems)).toBe(true);
    }
    // Two whole marks side by side share no brace.
    expect(found(stored, 'Relief {{cite:a1#s1}}{{cite:a1#s12}} lies.')).toEqual([]);
    // A stored brace too many, left unchanged, is the stored text.
    expect(found('Relief {{cite:a1#s1}}} lies.', 'Relief, now, {{cite:a1#s1}}} lies.')).toEqual([]);
  });

  it('moves on through long texts of braces and debris without standing still', () => {
    const stored = 'X {{cite:a1#s1}} Y';
    expect(found(stored, 's1}}'.repeat(2000))).toHaveLength(2000);
    expect(found(stored, '{'.repeat(5000))).toEqual([]);
  });
});
