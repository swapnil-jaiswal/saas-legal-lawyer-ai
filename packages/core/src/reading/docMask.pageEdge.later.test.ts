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

describe('a name over three pages after a full stop', () => {
  it('hides a three-word name whose first word ends page 1 after a sentence and continues on pages 2 and 3', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The order was read. Asrin', 'Dev', 'Polkar said no.'];
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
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
});
