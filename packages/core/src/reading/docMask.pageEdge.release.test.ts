// A three-page name whose middle page writes its own full stop ("रमेश के. एस. राव" over "के. एस.") is hidden on all
// three pages with the party token, and unmask restores the pages exactly. A full stop after a middle word the
// register does not write still ends the run.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, unmask } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

describe('a three-page name whose middle page writes a stop the register writes', () => {
  it('hides the name on all three pages and restores exactly', () => {
    const map = mapOf(['रमेश के. एस. राव']);
    const pages = ['Counsel asked about रमेश', 'के. एस.\nTRUE COPY', 'राव was heard by the court.'];
    const masked = maskDocument(docOf(pages) as never, map, []);
    expect(masked.pages.map((page) => page.text)).toEqual([
      'Counsel asked about [[PARTY_1]]',
      '[[PARTY_1]]\nTRUE COPY',
      '[[PARTY_1]] was heard by the court.',
    ]);
    expect(masked.unmaskedHits).toEqual([]);
    expect(masked.pages.map((page) => unmask(page.text, masked.map))).toEqual([
      'Counsel asked about रमेश के. एस. राव',
      'रमेश के. एस. राव\nTRUE COPY',
      'रमेश के. एस. राव was heard by the court.',
    ]);
  });

  it('hides a middle page that keeps the stop of the name beside furniture', () => {
    const map = mapOf(['रमेश के. एस. राव']);
    const pages = ['The clerk met रमेश के.', 'एस.\n12', 'राव was heard by the court.'];
    const masked = maskDocument(docOf(pages) as never, map, []);
    expect(masked.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]]\n12',
      '[[PARTY_1]] was heard by the court.',
    ]);
    expect(masked.unmaskedHits).toEqual([]);
    expect(masked.pages.map((page) => unmask(page.text, masked.map))).toEqual([
      'The clerk met रमेश के. एस. राव',
      'रमेश के. एस. राव\n12',
      'रमेश के. एस. राव was heard by the court.',
    ]);
  });

  it('ends the run at a full stop after a middle word the register does not write', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['The clerk met Asrin', 'Dev.', 'Polkar', 'Rao said no.'];
    const masked = maskDocument(docOf(pages) as never, map, []);
    expect(masked.pages.map((page) => page.text)).toEqual(pages);
  });
});
