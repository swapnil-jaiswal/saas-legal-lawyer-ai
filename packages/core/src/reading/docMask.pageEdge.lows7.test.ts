// A name whose words run over three pages may hold several words on the middle page: the first page ends with its
// first word(s), the middle page holds one or more of its next words (page furniture beside them) and the last page
// starts with the rest. Invented names only.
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

describe('a name across three pages with several words on the middle page', () => {
  it('hides a four-word name with the party token on all three pages', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['met Asrin', 'Dev Polkar', 'Rao said'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(page.text).toContain('[[PARTY_1]]');
    expect(out.pages.map((page) => page.text)).toEqual(['met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]] said']);
  });

  it('hides the same name written in Hindi over three pages', () => {
    const map = mapOf(['असरिन देव पोलकर राव']);
    const pages = ['मिले असरिन', 'देव पोलकर', 'राव ने कहा'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(page.text).toContain('[[PARTY_1]]');
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('hides a name with all but the outer words on the middle page', () => {
    const map = mapOf(['Asrin Dev Polkar Rao']);
    const pages = ['met Asrin', 'Dev Polkar Rao', 'said no'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages[0]?.text).toBe('met [[PARTY_1]]');
    expect(out.pages[1]?.text).toBe('[[PARTY_1]]');
  });
});

describe('an initial before a full stop at a page end restores page one as the main copy does', () => {
  it('keeps the dot of a Devanagari initial inside the token with no extra stop', () => {
    const map = mapOf(['कमल के. यादव']);
    const pages = ['श्री कमल के.', 'यादव ने'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe(unmask(main.pages[0]?.text ?? '', main.map));
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});
