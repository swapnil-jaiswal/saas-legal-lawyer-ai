// A name run over three or four pages whose last page begins with a title or two initials is hidden with the
// party token or refused; a plain split name stays hidden and a paper whose join is not certain is refused.
// Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: readonly string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

const REGISTER = [
  'Asrin Dev Rao',
  'Asrin Dev Polkar Rao',
  'Zorvan Quillfeather Rao',
  'मिरेल देव राव',
  'मिरेल देव टंडाकर राव',
];

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const wordReadable = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(word)}(?![\\p{L}\\p{M}])`, 'iu')
    .test(text.replace(/\[\[PARTY_\d+\]\]/gu, ' '));

const readableNameWords = (texts: readonly string[], names: readonly string[]): string[] => {
  const found: string[] = [];
  for (const text of texts) {
    for (const name of names) {
      for (const word of name.split(' ')) {
        if (wordReadable(text, word) && !found.includes(word)) found.push(word);
      }
    }
  }
  return found;
};

const refused = (out: ReturnType<typeof maskDocument>, names: readonly string[]): boolean =>
  out.unmaskedHits.length > 0
  || out.pages.some((page) => findUnmasked(page.text, mapOf(names)).length > 0);

const hiddenOrRefused = (pages: readonly string[], names: readonly string[] = REGISTER): void => {
  const out = maskDocument(docOf([...pages]) as never, mapOf([...names]), []);
  const texts = out.pages.map((page) => page.text);
  if (refused(out, names)) return;
  expect(readableNameWords(texts, names)).toEqual([]);
  const tokens = texts.filter((text) => /\[\[PARTY_\d+\]\]/u.test(text));
  expect(tokens.length).toBe(pages.length);
};

describe('a three-page name whose last page begins with a title or two initials', () => {
  const cases: { title: string; pages: string[] }[] = [
    { title: 'Asrin Dev Rao after Dr.', pages: ['The clerk met Asrin', 'Dev', 'Dr. Rao said no.'] },
    { title: 'Asrin Dev Rao after Smt.', pages: ['The clerk met Asrin', 'Dev', 'Smt. Rao said no.'] },
    { title: 'Asrin Dev Rao after Shri', pages: ['The clerk met Asrin', 'Dev', 'Shri Rao said no.'] },
    { title: 'Asrin Dev Rao after two initials', pages: ['The clerk met Asrin', 'Dev', 'A. B. Rao said no.'] },
    { title: 'Zorvan Quillfeather Rao after Dr.', pages: ['The clerk met Zorvan', 'Quillfeather', 'Dr. Rao said no.'] },
    { title: 'Zorvan Quillfeather Rao after Smt.', pages: ['The clerk met Zorvan', 'Quillfeather', 'Smt. Rao said no.'] },
    { title: 'Zorvan Quillfeather Rao after Shri', pages: ['The clerk met Zorvan', 'Quillfeather', 'Shri Rao said no.'] },
    { title: 'Zorvan Quillfeather Rao after two initials', pages: ['The clerk met Zorvan', 'Quillfeather', 'A. B. Rao said no.'] },
    { title: 'Hindi after श्रीमती', pages: ['सूचना मिरेल', 'देव', 'श्रीमती राव ने कहा।'] },
    { title: 'Hindi after डॉ.', pages: ['सूचना मिरेल', 'देव', 'डॉ. राव ने कहा।'] },
  ];
  for (const { title, pages } of cases) {
    it(`hides or refuses ${title}`, () => {
      hiddenOrRefused(pages);
    });
  }

  it('hides the plain split name as a control', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
  });

  it('keeps the title beside the token when the join is certain', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Dr. Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      'Dr. [[PARTY_1]] said no.',
    ]);
  });

  it('keeps two initials beside the token when the join is certain', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'A. B. Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      'A. B. [[PARTY_1]] said no.',
    ]);
  });

  it('refuses the paper when another registered name starts at the middle word after a full stop', () => {
    const names = ['Asrin Dev Rao', 'Dev Quist'];
    const pages = ['The clerk met Asrin.', 'Dev', 'Dr. Rao said no.'];
    const out = maskDocument(docOf(pages) as never, mapOf(names), []);
    expect(out.unmaskedHits).toContain('Asrin Dev Rao');
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('a four-page name whose last page begins with a title or two initials', () => {
  const cases: { title: string; pages: string[] }[] = [
    { title: 'Asrin Dev Polkar Rao after Dr.', pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'Dr. Rao said no.'] },
    { title: 'Asrin Dev Polkar Rao after Smt.', pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'Smt. Rao said no.'] },
    { title: 'Asrin Dev Polkar Rao after Shri', pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'Shri Rao said no.'] },
    { title: 'Asrin Dev Polkar Rao after two initials', pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'A. B. Rao said no.'] },
    { title: 'Hindi after श्रीमती', pages: ['सूचना मिरेल', 'देव', 'टंडाकर', 'श्रीमती राव ने कहा।'] },
    { title: 'Hindi after डॉ.', pages: ['सूचना मिरेल', 'देव', 'टंडाकर', 'डॉ. राव ने कहा।'] },
  ];
  for (const { title, pages } of cases) {
    it(`hides or refuses ${title}`, () => {
      hiddenOrRefused(pages);
    });
  }

  it('hides the plain split name as a control', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Polkar', 'Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_2]]',
      '[[PARTY_2]]',
      '[[PARTY_2]]',
      '[[PARTY_2]] said no.',
    ]);
  });

  it('keeps the title beside the token when the join is certain', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Polkar', 'Dr. Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_2]]',
      '[[PARTY_2]]',
      '[[PARTY_2]]',
      'Dr. [[PARTY_2]] said no.',
    ]);
  });

  it('keeps two initials beside the token when the join is certain', () => {
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Polkar', 'A. B. Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_2]]',
      '[[PARTY_2]]',
      '[[PARTY_2]]',
      'A. B. [[PARTY_2]] said no.',
    ]);
  });

  it('refuses a four-page paper after a full stop rather than sending it readable', () => {
    const names = ['Asrin Dev Polkar Rao', 'Dev Quist'];
    const pages = ['The clerk met Asrin.', 'Dev', 'Polkar', 'Dr. Rao said no.'];
    const out = maskDocument(docOf(pages) as never, mapOf(names), []);
    expect(out.unmaskedHits.length > 0 || out.pages.some((page) => findUnmasked(page.text, mapOf(names)).length > 0)).toBe(true);
  });
});

describe('two-page controls keep their answer', () => {
  it('hides a plain two-page split name', () => {
    const out = maskDocument(docOf(['The clerk met Asrin Dev', 'Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
  });

  it('still refuses a two-page split name after a title', () => {
    const out = maskDocument(docOf(['The clerk met Asrin Dev', 'Dr. Rao said no.']) as never, mapOf(REGISTER), []);
    expect(out.unmaskedHits.length > 0 || out.pages.some((page) => findUnmasked(page.text, mapOf(REGISTER)).length > 0)).toBe(true);
  });

  it('does not refuse a paper whose title stands before a word that is not the split name', () => {
    const names = ['Mirel Tandakar'];
    const pages = ['The clerk met Mirel', 'Tandakar was heard.', 'Dr. Rao said no.'];
    const out = maskDocument(docOf(pages) as never, mapOf(names), []);
    expect(out.unmaskedHits).toEqual([]);
  });
});
