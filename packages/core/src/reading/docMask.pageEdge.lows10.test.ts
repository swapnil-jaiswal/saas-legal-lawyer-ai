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

describe('a stop at a page edge stays outside the name unless the register writes it', () => {
  const compared = (names: string[], pages: string[]) => {
    const map = mapOf(names);
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(out.unmaskedHits).toEqual(main.unmaskedHits);
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  };

  it('keeps the full stop of a two-letter name word at the start of a page outside the token', () => {
    compared(['Mirel De'], ['Notice went to Mirel', 'De. The court rose.']);
  });

  it('keeps the full stop of a two-letter word at the start of a page outside the token', () => {
    compared(['Zorvan Quill Co'], ['Notice went to Zorvan Quill', 'Co. was heard.']);
  });

  it('keeps the full stop after a registered word written without a stop outside the token', () => {
    compared(['Zorvan K'], ['Notice went to Zorvan', 'K. The court rose.']);
  });

  it('keeps the Devanagari danda and full stop outside the token for a name written without them', () => {
    compared(['मिरेल दे'], ['सूचना मिरेल', 'दे। अदालत उठी।']);
    compared(['मिरेल दे'], ['सूचना मिरेल', 'दे. अदालत उठी।']);
  });

  it('still keeps a stop the register writes inside the token', () => {
    const map = mapOf(['Kavita K. एस.']);
    const pages = ['The clerk said to Kavita', 'K.', 'एस. was heard.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(unmask(out.pages[2]?.text ?? '', out.map)).toBe('Kavita K. एस. was heard.');

    const hindi = mapOf(['कमल के. यादव']);
    const hindiPages = ['श्री कमल के.', 'यादव ने'];
    const hindiOut = maskDocument(docOf(hindiPages) as never, hindi, []);
    const hindiMain = maskDocumentAtMain(docOf(hindiPages) as never, hindi, []);
    expect(unmask(hindiOut.pages[0]?.text ?? '', hindiOut.map))
      .toBe(unmask(hindiMain.pages[0]?.text ?? '', hindiMain.map));
  });
});

describe('a word main hides on a page stays hidden here', () => {
  it('hides the second word of a longer name at a page edge when no longer name fits there', () => {
    const map = mapOf(['Asha', 'Asha Rao', 'Rao Mehra Khan Suri']);
    const pages = ['The clerk met Asha', 'Rao', 'Mehra', 'Khan', 'Suri came.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(main.pages[1]?.text).toBe('[[PARTY_2]]');
    expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
    expect(out.unmaskedHits).toEqual([]);
  });
});

describe('an initial alone on the middle page keeps its own stop', () => {
  it('restores the middle page without an extra full stop', () => {
    const map = mapOf(['Mirel K. Tandakar']);
    const pages = ['met Mirel', 'K.', 'Tandakar.'];
    const out = maskDocument(docOf(pages) as never, map, []);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    expect(unmask(main.pages[1]?.text ?? '', main.map)).toBe('Mirel K. Tandakar');
    expect(out.pages[1]?.text).toBe('[[PARTY_1]]');
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Mirel K. Tandakar');
    expect(out.unmaskedHits).toEqual([]);
  });
});
