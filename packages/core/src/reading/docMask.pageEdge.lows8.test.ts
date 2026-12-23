// Restoring an initial at a page edge, a three-page name read only where its words meet the page edges, and no
// join across a sentence stop. Invented names only; each case is compared with the frozen copy of main's docMask.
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

describe('restoring an initial at a page edge', () => {
  it('restores a Devanagari initial at the start of a page with its own full stop once', () => {
    const map = mapOf(['Kavita K. एस.']);
    const pages = ['The clerk said to Kavita', 'K.', 'एस. was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.pages[2]?.text).not.toContain('..');
    expect(unmask(out.pages[2]?.text ?? '', out.map)).toBe('Kavita K. एस. was heard.');
    expect(unmask(main.pages[2]?.text ?? '', main.map)).toBe('Kavita K. एस. was heard.');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('restores a Latin initial at the start of a page with its own full stop once', () => {
    const map = mapOf(['Kavita K. B.']);
    const pages = ['The clerk said to Kavita', 'K.', 'B. was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.pages[2]?.text).not.toContain('..');
    expect(unmask(out.pages[2]?.text ?? '', out.map)).toBe('Kavita K. B. was heard.');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('restores a Devanagari initial at the end of a page once, where main restores the same page exactly', () => {
    const map = mapOf(['Kavita K. एस. Rao']);
    const pages = ['The clerk said to Kavita K. एस.', 'Rao was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).not.toContain('..');
    if (unmask(main.pages[0]?.text ?? '', main.map) === pages[0]) {
      expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe(pages[0]);
    }
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('restores a middle page holding two initials without an extra full stop', () => {
    const map = mapOf(['Ramesh K. S. Rao']);
    const pages = ['The statement of Ramesh', 'K. S.', 'Rao was recorded.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Ramesh K. S. Rao');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('keeps the hyphen of a name held on the middle page', () => {
    const map = mapOf(['Sunita Kumar- Singh']);
    const pages = ['The clerk said to Sunita', 'Kumar-', 'Singh was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Sunita Kumar- Singh');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});

describe('a three-page name read only where its words meet the page edges', () => {
  it('reads no name whose words stand in the middle of the outer pages', () => {
    const map = mapOf(['Sunita Kumar Singh']);
    const pages = [
      'Notice was given. Shri Sunita was heard.',
      'Kumar',
      'Counsel for Singh was examined. Sunita Kumar Singh was present.',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.unmaskedHits).toEqual([]);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
  });

  it('does not join a name over a middle page of several words after a sentence stop', () => {
    const map = mapOf(['Dev Meena Asrin Rao']);
    const pages = ['The clerk met Dev.', 'Annexure P-3\nMeena Asrin\nTRUE COPY', 'Rao said.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
  });
});
