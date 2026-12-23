// A three-page name whose words do not meet the page edges is sent as on main, and a two-letter word at a page edge
// keeps its sentence stop outside the token. Invented names only; each case is compared with main's frozen docMask.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, unmask } from '../masking';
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

describe('a three-page name whose words stand away from the page edges', () => {
  it('sends a paper whose first name word opens page 1 and whose last word opens page 3, as main does', () => {
    const map = mapOf(['Sunita Kumar Singh']);
    const pages = [
      'Sunita Traders supplied the goods on 4 May and the bill was paid in full by the buyer.',
      'Annexure P-3\nKumar',
      'Singh Stores received them.',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.unmaskedHits).toEqual([]);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
  });

  it('sends a paper whose first name words stand inside page 1 and whose last words stand inside page 3', () => {
    const map = mapOf(['Mirel Dev Asrin Rao']);
    const pages = [
      'The clerk noted that Mirel Dev was absent and the matter was adjourned.',
      'Asrin',
      'The court then heard Rao and reserved its order for the next day.',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.unmaskedHits).toEqual([]);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
  });

  it('still reports a name whose first words end page 1, fill the middle page and start page 3', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The clerk met', 'Asrin', 'Dev Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});

describe('a two-letter word at a page edge keeps its sentence stop', () => {
  it('restores page 2 exactly as main does when the stop after the second word ends a sentence', () => {
    const map = mapOf(['Mirel Li']);
    const pages = ['He met Mirel', 'Li. Then he left.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages[1]?.text).toBe('[[PARTY_1]]. Then he left.');
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe(unmask(main.pages[1]?.text ?? '', main.map));
    expect(out.pages[1]?.text).toBe(main.pages[1]?.text);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('keeps the stop of a single-letter initial and a register spelling with a stop inside the token', () => {
    const map = mapOf(['Kavita K. एस.']);
    const pages = ['The clerk said to Kavita', 'K.', 'एस. was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[2]?.text ?? '', out.map)).toBe('Kavita K. एस. was heard.');
  });
});
