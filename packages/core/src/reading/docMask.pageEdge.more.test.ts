// Page edges with page furniture in more forms. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { isPageLine, isPageNumberLine } from '../pageLines';
import { maskDocument } from './docMask';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const ESCAPE = /[.*+?^${}()|[\]\\]/gu;
const escapeRegExp = (text: string): string => text.replace(ESCAPE, '\\$&');
const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(word)}(?![\\p{L}\\p{M}])`, 'iu').test(text);

const docOf = (first: string, second: string) => ({
  pages: [
    { ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: first },
    { ref: { kind: 'page' as const, n: 2 }, status: 'read' as const, text: second },
  ],
});

const sentText = (out: ReturnType<typeof maskDocument>): string => out.pages.map((page) => page.text).join('\n');

const expectHiddenOrRefused = (first: string, second: string, names: string[], halves: string[]): void => {
  const map = mapOf(names);
  const out = maskDocument(docOf(first, second) as never, map, []);
  if (out.unmaskedHits.length > 0) return;
  const sent = sentText(out);
  for (const half of halves) expect(hasWord(sent, half)).toBe(false);
  for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
};

const expectHidden = (first: string, second: string, names: string[], halves: string[]): void => {
  const map = mapOf(names);
  const out = maskDocument(docOf(first, second) as never, map, []);
  expect(out.unmaskedHits).toEqual([]);
  const sent = sentText(out);
  for (const half of halves) expect(hasWord(sent, half)).toBe(false);
  for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
};

describe('a page edge with a page line or a name line between the halves', () => {
  it('reads a name split across an uppercase line and a Devanagari page number', () => {
    expectHiddenOrRefused(
      'The order was read out to all of them.\nAND MIREL\nपृष्ठ 12',
      'Tandakar WAS HEARD',
      ['Mirel Tandakar'],
      ['Mirel', 'Tandakar'],
    );
  });

  it('reads a name split across an uppercase name line and a continuation line', () => {
    expectHiddenOrRefused(
      'The order was read out in court.\nSHRI ASRIN DEV\nContd... 2',
      'Polkar, FIR 5',
      ['Asrin Dev Polkar'],
      ['Asrin', 'Dev', 'Polkar'],
    );
  });

  it('reads a name split across a name line and a page number with a colon', () => {
    expectHiddenOrRefused(
      'The notice was served in court.\nNOTICE TO SORVIL\nPage: 12',
      'Drumalia, FIR 5',
      ['Sorvil Drumalia'],
      ['Sorvil', 'Drumalia'],
    );
  });

  it('reads a name split across a name line, a Hindi continuation line and a Hindi page number', () => {
    expectHiddenOrRefused(
      'The order was read out in court.\nASRIN DEV\nक्रमशः',
      'पृष्ठ 12\nPolkar',
      ['Asrin Dev Polkar'],
      ['Asrin', 'Dev', 'Polkar'],
    );
  });
});

describe('a page edge beside a second registered name or a case number', () => {
  it('hides both halves of the split name beside another registered name', () => {
    expectHidden(
      'The order records that the petitioner Rakesh\nSUNITA DEVI AGARWAL',
      'Sharma filed the suit.',
      ['Rakesh Sharma', 'Sunita Devi Agarwal'],
      ['Rakesh', 'Sharma', 'Sunita', 'Devi', 'Agarwal'],
    );
  });

  it('hides both halves of the split name beside a case number line', () => {
    expectHidden(
      'The order records that the petitioner Rakesh\nW.P.(C) 123/2020 रिट याचिका',
      'Sharma filed the suit.',
      ['Rakesh Sharma'],
      ['Rakesh', 'Sharma'],
    );
  });
});

describe('a page line with a long inner run of spaces', () => {
  it('is still read as a page line', () => {
    const line = `page${' '.repeat(90)}12`;
    expect(isPageNumberLine(line)).toBe(true);
    expect(isPageLine(line)).toBe(true);
  });
});
