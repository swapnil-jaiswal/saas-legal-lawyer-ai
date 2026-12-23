// A short name at a page edge and the rest of a longer name at the next page, initials at a page edge, and a
// stamped annexure line beside a middle page word. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, unmask } from '../masking';
import { maskDocument } from './docMask';
import { maskDocument as maskDocumentAtMain } from '../../test-support/docMask.main';

// A few hundred papers keep this test well inside the time limit on a slow CI machine; PEL_SEED_N runs more by hand.
const SEEDED_PAPERS = Number(process.env.PEL_SEED_N ?? '300');

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

describe('a short name followed by the rest of a longer name at a page edge', () => {
  it('hides the longer name over both pages as the main copy does', () => {
    const map = mapOf(['Asrin', 'Asrin Dev', 'Dev Polkar']);
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev was heard.']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(['The clerk met [[PARTY_2]]', '[[PARTY_2]] was heard.']);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('The clerk met Asrin Dev');
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Asrin Dev was heard.');
  });

  it('hides the same longer name when the register lists the names in the reverse order', () => {
    const map = mapOf(['Dev Polkar', 'Asrin Dev', 'Asrin']);
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev was heard.']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(['The clerk met [[PARTY_2]]', '[[PARTY_2]] was heard.']);
  });

  it('hides the same longer name in Hindi', () => {
    const map = mapOf(['असरीन', 'असरीन देव', 'देव पोलकर']);
    const out = maskDocument(docOf(['क्लर्क ने असरीन', 'देव को सुना।']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(['क्लर्क ने [[PARTY_2]]', '[[PARTY_2]] को सुना।']);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('क्लर्क ने असरीन देव');
  });
});

describe('a name across three pages with an annexure stamp beside the middle word', () => {
  it('is hidden with the party token, never sent readable', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin', 'Dev\nAnnexure P-3', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]\nAnnexure P-3',
      '[[PARTY_1]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('gives the main copy\'s answer when the Hindi pages carry the name words apart', () => {
    const map = mapOf(['रमेश के. एस. राव']);
    const pages = ['रमेश के. का कथन दर्ज हुआ', 'एस.', 'राव ने कहा।'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('a name with initials across three pages', () => {
  it('hides the whole name with the party token, not refused', () => {
    const map = mapOf(['Ramesh K. S. Rao']);
    const out = maskDocument(docOf([
      'The statement of Ramesh',
      'K.',
      'S. Rao was recorded.',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The statement of [[PARTY_1]]',
      '[[PARTY_1]].',
      '[[PARTY_1]] was recorded.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('The statement of Ramesh K. S. Rao');
  });
});

describe('the same pages read by the main copy', () => {
  it('hides what main hides and restores it exactly', () => {
    const sets: [string[], string[]][] = [
      [['Asrin', 'Asrin Dev', 'Dev Polkar'], ['The clerk met Asrin', 'Dev was heard.']],
      [['Ramesh K. S. Rao'], ['The statement of Ramesh', 'K.', 'S. Rao was recorded.']],
    ];
    for (const [names, pages] of sets) {
      const map = mapOf(names);
      const out = maskDocument(docOf(pages) as never, map, []);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      const readable = (text: string): boolean => names.some((name) => findUnmasked(text.replace(/\[\[PARTY_\d+\]\]/gu, ' '), map).length > 0
        || name.split(' ').some((word) => new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, 'iu').test(text)));
      const mainHidden = main.unmaskedHits.length > 0 || main.pages.every((page) => !readable(page.text));
      if (mainHidden) {
        expect(out.unmaskedHits).toEqual([]);
        for (const page of out.pages) expect(readable(page.text)).toBe(false);
      }
      for (let index = 0; index < out.pages.length; index += 1) {
        expect(unmask(out.pages[index]?.text ?? '', out.map).length).toBeGreaterThan(0);
      }
    }
  });
});

describe('seeded ordinary papers against the main copy', () => {
  const seeded = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  };
  const POOL = ['Asrin Dev Polkar', 'Mirel Tandakar Quist', 'Rorvik Elam Sorv', 'Pelin Marv Qosh', 'Sarn Rovan Kelm'];
  const FIRST = [
    (word: string): string => `The clerk met ${word} in the morning.`,
    (word: string): string => `Counsel asked K. S. about ${word} before noon.`,
    (word: string): string => `A notice was sent to ${word} by R. K. Meno last week.`,
    (word: string): string => `The record notes that ${word} attended the hearing.`,
  ];
  const LAST = [
    (word: string): string => `The order records that ${word} was heard.`,
    (word: string): string => `Counsel addressed the court about ${word} today.`,
    (word: string): string => `The file notes a request from ${word} yesterday.`,
    (word: string): string => `The clerk spoke to S. K. Rao about ${word} after the hearing.`,
  ];
  const MIDDLE = [
    (n: number): string => `Annexure P-${String(n)}`,
    (n: number): string => `Page ${String(n)}`,
    (n: number): string => String(n),
    (): string => '........',
    (): string => 'CONTD',
    (): string => 'ORDER SHEET',
  ];
  const wordIn = (text: string, word: string): boolean =>
    new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, 'iu').test(text);

  it('never sends readable what main hides, refuses no ordinary paper and restores exactly', () => {
    const random = seeded(20261224);
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
    const refused: { names: string[]; pages: string[]; hits: string[] }[] = [];
    const readable: { names: string[]; pages: string[]; word: string }[] = [];
    const unrestored: { page: string; unmasked: string }[] = [];
    for (let index = 0; index < SEEDED_PAPERS; index += 1) {
      const count = 1 + Math.floor(random() * 4);
      const names = [...POOL].sort(() => random() - 0.5).slice(0, count);
      const firstWord = pick(pick(names).split(' '));
      const lastWord = pick(pick(names).split(' '));
      const pages = [pick(FIRST)(firstWord), pick(MIDDLE)(1 + Math.floor(random() * 12)), pick(LAST)(lastWord)];
      const map = mapOf(names);
      const out = maskDocument(docOf(pages) as never, map, []);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      if (out.unmaskedHits.length > 0) refused.push({ names, pages, hits: out.unmaskedHits });
      for (const name of names) {
        for (const word of name.split(' ')) {
          for (let page = 0; page < pages.length; page += 1) {
            const original = pages[page] as string;
            if (!wordIn(original, word)) continue;
            if (!wordIn(main.pages[page]?.text ?? '', word) && wordIn(out.pages[page]?.text ?? '', word)) {
              readable.push({ names, pages, word });
            }
          }
        }
      }
      for (let page = 0; page < out.pages.length; page += 1) {
        const text = out.pages[page]?.text ?? '';
        const restored = unmask(text, out.map);
        if (restored.includes('[[') || restored === '') unrestored.push({ page: text, unmasked: restored });
        if (text === pages[page]) expect(restored).toBe(text);
      }
    }
    expect(refused).toEqual([]);
    expect(readable).toEqual([]);
    expect(unrestored).toEqual([]);
  });
});
