// A name run over three pages joins only over a short middle page and not across a sentence full stop that
// starts a different registered name. A name that stays readable across three pages is refused, never sent, and a
// lone long registered name is still hidden with its own token. Invented names only.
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
  it('refuses the pages as they stand when another registered name starts after the full stop', () => {
    const map = mapOf(['Dev Quist', 'Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.unmaskedHits).toContain('Asrin Dev Polkar');
    expect(out.pages.map((page) => page.text)).toEqual(pages);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('refuses the same split after a Hindi danda when another registered name starts with the middle word', () => {
    const map = mapOf(['मिरेल शर्मा', 'असरीन मिरेल टंडाकर']);
    const pages = ['क्लर्क असरीन।', 'मिरेल', 'टंडाकर ने इनकार किया।'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.unmaskedHits).toContain('असरीन मिरेल टंडाकर');
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('refuses the same split when the middle page holds a page number', () => {
    const map = mapOf(['Dev Quist', 'Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev\nPage 2', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).not.toEqual([]);
    expect(out.unmaskedHits).toContain('Asrin Dev Polkar');
    expect(out.pages.map((page) => page.text)).toEqual(pages);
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

describe('a three-page read needs whole register names, not register words scattered on the pages', () => {
  it('does not refuse a registered name whose words stand apart on different pages', () => {
    const map = mapOf(['State of Haryana']);
    const pages = [
      'Reply was filed by counsel for the State.',
      'Annexure P-3',
      'Copy of the order of the High Court of Punjab and Haryana',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('does not refuse a two-word registered name whose words stand on two pages with other text between', () => {
    const map = mapOf(['Ramesh Lal']);
    const pages = [
      'Statement of Ramesh was recorded.',
      'Annexure P-3',
      'Shri Jawaharlal was heard.',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });

  it('does not read the last s of another word as an initial of a registered name', () => {
    const map = mapOf(['Venkatesh S.']);
    const pages = [
      'The clerk met Venkatesh',
      'Annexure P-3',
      'the documents were filed.',
    ];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('a sentence stop inside a longer name across three pages when a shorter name fits', () => {
  it('hides the shorter registered name instead of giving all three pages to the longer name', () => {
    const map = mapOf(['Polkar Rao Dev', 'Asrin Polkar Rao Dev']);
    const pages = ['The clerk met Asrin. Polkar', 'Rao', 'Dev was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met Asrin. [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] was heard.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('The clerk met Asrin. Polkar Rao Dev');
  });
});

describe('a CRLF page end with a shorter name and the beginning of another registered name', () => {
  it('refuses the name that still runs from the second page into the third', () => {
    const map = mapOf(['Dev', 'Kamal Rao Yadav', 'Dev Kamal Rao']);
    const pages = ['The clerk met Dev\r\n', 'Kamal Rao ______________', 'Yadav was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toContain('Kamal Rao Yadav');
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]\r\n',
      'Kamal Rao ______________',
      'Yadav was heard.',
    ]);
  });
});

describe('a lone registered name across three pages', () => {
  it('hides a name with twelve dots on the middle page', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin', 'Dev ............', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]] ............',
      '[[PARTY_1]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('The clerk met Asrin Dev Polkar');
  });

  it('hides a name with thirteen dots on the middle page', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin', 'Dev .............', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]',
      '[[PARTY_1]] .............',
      '[[PARTY_1]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[2]?.text ?? '', out.map)).toBe('Asrin Dev Polkar said no.');
  });

  it('hides a name after a full stop when the middle page also holds a page number', () => {
    const map = mapOf(['Asrin Dev Polkar']);
    const pages = ['The clerk met Asrin.', 'Dev\nPage 2', 'Polkar said no.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]].',
      '[[PARTY_1]]\nPage 2',
      '[[PARTY_1]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Asrin Dev Polkar\nPage 2');
  });

  it('hides a name split after a Hindi danda', () => {
    const map = mapOf(['असरीन मिरेल टंडाकर']);
    const pages = ['क्लर्क असरीन।', 'मिरेल', 'टंडाकर ने इनकार किया।'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'क्लर्क [[PARTY_1]]।',
      '[[PARTY_1]]',
      '[[PARTY_1]] ने इनकार किया।',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('क्लर्क असरीन मिरेल टंडाकर।');
  });
});
