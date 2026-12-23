// A full stop at a page edge joins the token only where the name being hidden writes it; held joins are applied from
// the last page to the first; the quick exit reads words with an apostrophe whole. Invented names only; each case is
// compared with main's frozen docMask.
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

describe('a stop at a page edge belongs to the name being hidden', () => {
  it('leaves the stop of Pvt. outside the token when the name hidden writes Pvt without a stop', () => {
    const map = mapOf(['Zorvan Traders Pvt. Ltd.', 'Mirel Stores Pvt Ltd']);
    const pages = ['Notice went to Mirel Stores Pvt', 'Ltd. The court rose.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages[1]?.text).toBe('[[PARTY_2]]. The court rose.');
    expect(out.pages[1]?.text).toBe('[[PARTY_2]]. The court rose.');
    expect(out.pages[1]?.text).toBe(main.pages[1]?.text);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('leaves the stop of K. outside the token when another name writes K. and the name hidden writes K', () => {
    const map = mapOf(['Mirel K. Tandakar', 'Zorvan K']);
    const pages = ['Notice went to Zorvan', 'K. The court rose.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages[1]?.text).toBe('[[PARTY_2]]. The court rose.');
    expect(out.pages[1]?.text).toBe('[[PARTY_2]]. The court rose.');
    expect(out.pages[1]?.text).toBe(main.pages[1]?.text);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});

describe('a one-letter name word with a stop on the middle page', () => {
  it('joins Mirel K Tandakar over the middle initial and leaves the stop outside the token', () => {
    const map = mapOf(['Mirel K Tandakar']);
    const pages = ['Notice went to Mirel', 'K.', 'Tandakar came.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]', '[[PARTY_1]].', '[[PARTY_1]] came.',
    ]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]', '[[PARTY_1]].', '[[PARTY_1]] came.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    for (const page of out.pages) expect(unmask(page.text, out.map)).toBe(unmask(page.text, main.map));
  });
});

describe('held joins are applied from the last page to the first', () => {
  it('applies both held joins on a paper where one join moves the position the next one reads', () => {
    const map = mapOf(['Asha', 'Asha Rao', 'Rao Mehra', 'Dev', 'Dev Lal', 'Lal Suri']);
    const pages = ['The clerk met Asha', 'Rao. Mehra came and then saw Dev', 'Lal. Suri came home.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.pages[1]?.text).toBe('[[PARTY_2]]. Mehra came and then saw [[PARTY_5]]');
    expect(out.pages[2]?.text).toBe('[[PARTY_5]]. Suri came home.');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    for (const page of out.pages) expect(unmask(page.text, out.map)).toBe(unmask(page.text, main.map));
  });
});

describe('a paper where the held join cannot be applied keeps its answer', () => {
  it('reports Rao Mehra Khan on the four-page paper as main does', () => {
    const map = mapOf(['Asha', 'Asha Rao', 'Rao Mehra Khan', 'Mehra Lal']);
    const pages = ['The clerk met Asha', 'Rao.', 'Mehra', 'Khan came.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.unmaskedHits).toEqual(['Rao Mehra Khan']);
    expect(out.unmaskedHits).toEqual(['Rao Mehra Khan']);
    expect(out.pages.map((page) => page.text)).toEqual(['The clerk met [[PARTY_1]]', 'Rao.', 'Mehra', 'Khan came.']);
  });
});

describe('the quick exit reads words with an apostrophe whole', () => {
  it('hides a name with apostrophes over three pages, one word on each', () => {
    const map = mapOf(["D'Cruz O'Neel D'Souza"]);
    const pages = ["The clerk met D'Cruz", "O'Neel", "D'Souza came."];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]] came.',
    ]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]] came.',
    ]);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    for (const page of out.pages) expect(unmask(page.text, out.map)).toBe(unmask(page.text, main.map));
  });
});
