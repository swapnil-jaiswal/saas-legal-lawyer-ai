// A name across three pages is read only where the pages hold nothing else between its words: the first page ends
// with its first word, the middle page holds only its next word (page furniture beside it) and the last page starts
// with the rest. Invented names only.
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

describe('words of a registered name that stand apart on three pages with other text between them', () => {
  it('does not refuse two words of a name on the outer pages when the middle page holds no name word', () => {
    const map = mapOf(['Asrin Polkar']);
    const pages = ['The clerk met Asrin.', 'The witness was heard.', 'Polkar was present.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('does not refuse an initial whose letter is the last letter of a word split by the page break', () => {
    const map = mapOf(['Venkatesh S.']);
    const pages = ['The statement of Venkatesh was read', 'with the document', 's. The clerk read them.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('does not refuse another placement of the split word', () => {
    const map = mapOf(['Venkatesh S.']);
    const pages = ['The statement of Venkatesh', 'and the copy of the', 's. was filed.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('does not refuse three words of a name from three unrelated phrases', () => {
    const map = mapOf(['State of Haryana']);
    const pages = ['Reply filed for the State', 'of the matter', 'of Haryana was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('gives the main copy\'s answer when the middle page holds only the middle word', () => {
    const map = mapOf(['रमेश के. एस. राव']);
    const pages = ['रमेश के. का कथन दर्ज हुआ', 'एस.', 'राव ने कहा।'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('an initial at a page end restores page one as the main copy does', () => {
  it('keeps the initial\'s own full stop inside the token with no extra stop', () => {
    const map = mapOf(['Zorvan K. Quillfeather']);
    const pages = ['went to Zorvan K.', 'Quillfeather was'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe(unmask(main.pages[0]?.text ?? '', main.map));
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});
