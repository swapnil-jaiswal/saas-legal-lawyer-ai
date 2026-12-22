// A name run over three pages joins only over a short middle page and not across a sentence full stop that
// starts a different registered name. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, unmask } from '../masking';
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

describe('a name across three pages with a long middle page', () => {
  it('refuses a middle page with a word and only dots when a shorter registered name starts with that word', () => {
    const map = mapOf(['Dev Polkar', 'Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev ..............', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('refuses the same split after a Hindi danda', () => {
    const map = mapOf(['मिरेल टंडाकर', 'असरीन मिरेल टंडाकर']);
    const pages = ['क्लर्क असरीन।', 'मिरेल ..............', 'टंडाकर ने इनकार किया।'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('refuses the same split for another pair of overlapping names', () => {
    const map = mapOf(['Rovan Kelm', 'Sarn Rovan Kelm']);
    const pages = ['The clerk met Sarn.', 'Rovan ..............', 'Kelm said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('refuses a middle page holding the middle word and twelve dots', () => {
    const map = mapOf(['Dev Polkar', 'Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev ............', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('a sentence full stop before a different registered name across three pages', () => {
  it('keeps the pages as they stand when another registered name starts after the full stop', () => {
    const map = mapOf(['Dev Quist', 'Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('still joins the three parts when no sentence ends after the first word', () => {
    const map = mapOf(['Dev Quist', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf(['The clerk met Asrin', 'Dev', 'Polkar said no.']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_2]]',
      '[[PARTY_2]]',
      '[[PARTY_2]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('The clerk met Asrin Dev Polkar');
  });
});
