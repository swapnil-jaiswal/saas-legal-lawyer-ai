// A name run over three pages after a full stop, and a four-word name with one word on each of four pages, are
// hidden with the party token; a stop after the first word that breaks a four-word name gives main's answer.
// Invented names.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { maskDocument } from './docMask';
import { maskDocument as maskDocumentAtMain } from '../../test-support/docMask.main';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

const RESULT_REFUSED = (out: ReturnType<typeof maskDocument>, name: string): boolean =>
  out.unmaskedHits.includes(name);

describe('a name over three pages after a full stop', () => {
  it('hides a three-word name whose first word ends page 1 after a sentence and continues on pages 2 and 3', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The order was read. Asrin', 'Dev', 'Polkar said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual([
      'The order was read. [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.pages.map((page) => page.text)).toEqual([
      'The order was read. [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('leaves a paper as main does when a stop after the first word breaks a four-word name', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin.', 'Dev Polkar', 'Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(main.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
  });
});

describe('a name over four pages with one word on each', () => {
  it('hides all four pages with the party token', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('hides four pages with page furniture beside the middle words', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Annexure P-3\nDev', 'Polkar\nTRUE COPY', 'Rao said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      'Annexure P-3\n[[PARTY_1]]',
      '[[PARTY_1]]\nTRUE COPY',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('leaves a five-page name as main does', () => {
    const map = mapOf(['Asrin Dev Polkar Rao Sharma']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao', 'Sharma said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
  });

  it('refuses a four-page paper when the second page ends a middle word with a full stop', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Dev.', 'Polkar', 'Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(main.unmaskedHits).toEqual([]);
    expect(RESULT_REFUSED(out, 'Asrin Dev Polkar Rao')).toBe(true);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('refuses a four-page paper when the third page ends a middle word with a full stop', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar.', 'Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(main.unmaskedHits).toEqual([]);
    expect(RESULT_REFUSED(out, 'Asrin Dev Polkar Rao')).toBe(true);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('still joins a one-letter middle word whose stop the register writes', () => {
    const map = mapOf(['Asrin K. Polkar Rao']);
    const pages = ['The clerk met Asrin', 'K.', 'Polkar', 'Rao said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('hides the four pages when the last page starts with an initial before the last word', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'A. Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      'A. [[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});

describe('a four-page name beside another registered name sharing a word', () => {
  it('hides all four pages when another name shares the second word but does not fit the pages', () => {
    const map = mapOf(['Asrin Dev Polkar Rao', 'Dev Lal']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('hides all four pages when another name shares only the surname', () => {
    const map = mapOf(['Asrin Dev Polkar Rao', 'Zorvan Quillfeather Mint Rao']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('hides all four pages when another name shares the second and last words but does not fit the pages', () => {
    const map = mapOf(['Asrin Dev Polkar Rao', 'Dev Lal Kumar Rao']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] said no.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('hides the four Hindi pages when another name shares a word', () => {
    const map = mapOf(['मिरेल देव टंडाकर राव', 'देव लाल कुमार राव']);
    const pages = ['आदेश पढ़ा गया। मिरेल', 'देव', 'टंडाकर', 'राव ने कहा।'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual([
      'आदेश पढ़ा गया। [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] ने कहा।',
    ]);
    expect(out.unmaskedHits).toEqual([]);
  });

  it('keeps main\'s answer when another name fits the same page-edge words in order', () => {
    const map = mapOf(['Asrin Dev Polkar Rao', 'Asrin Dev Polkar Rao Lal']);
    const pages = ['The clerk met Asrin', 'Dev', 'Polkar', 'Rao Lal said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
  });
});
