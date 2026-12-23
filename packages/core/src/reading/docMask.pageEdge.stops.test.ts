// Page-edge stops, unread prefixes before a name's last words, lower-case words over four pages, the cost of a long
// paper and a small seeded comparison with the copy of main's docMask. Invented names only.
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

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const wordReadable = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(word)}(?![\\p{L}\\p{M}])`, 'iu')
    .test(text.replace(/\[\[PARTY_\d+\]\]/gu, ' '));

const nameWordsOf = (name: string): string[] => name.split(' ').filter((word) => word !== '');

const readableNameWords = (texts: readonly string[], names: readonly string[]): string[] => {
  const found: string[] = [];
  for (const text of texts) {
    for (const name of names) {
      for (const word of nameWordsOf(name)) {
        if (wordReadable(text, word) && !found.includes(word)) found.push(word);
      }
    }
  }
  return found;
};


describe('a full stop after a middle word on three pages hides as main does', () => {
  const cases: { label: string; names: string[]; pages: string[] }[] = [
    { label: 'Dev.', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev.', 'Rao said no.'] },
    { label: 'Kr.', names: ['Asrin Kr. Rao'], pages: ['The clerk met Asrin', 'Kr.', 'Rao said no.'] },
    { label: 'Pvt.', names: ['Zorvan Traders Pvt. Ltd.'], pages: ['Notice to Zorvan Traders', 'Pvt.', 'Ltd. replied.'] },
    { label: 'देव.', names: ['मिरेल देव राव'], pages: ['सूचना मिरेल', 'देव.', 'राव ने कहा।'] },
    {
      label: 'two middle words with a stop', names: ['Asrin Dev Polkar Rao'],
      pages: ['The clerk met Asrin', 'Dev Polkar.', 'Rao said no.'],
    },
  ];
  for (const { label, names, pages } of cases) {
    it(`never sends the name readable after ${label}`, () => {
      const map = mapOf(names);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      const out = maskDocument(docOf(pages) as never, map, []);
      expect(readableNameWords(main.pages.map((page) => page.text), names)).toEqual([]);
      if (out.unmaskedHits.length === 0) {
        expect(readableNameWords(out.pages.map((page) => page.text), names)).toEqual([]);
      }
    });
  }

  it('hides or refuses a stopped middle word where main refuses the paper', () => {
    const names = ['Asrin Kr. Rao'];
    const pages = ['TRUE COPY\nAsrin', 'Kr.', '2. Rao said no.'];
    const map = mapOf(names);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.unmaskedHits).toEqual(['Asrin Kr. Rao']);
    if (out.unmaskedHits.length === 0) {
      expect(readableNameWords(out.pages.map((page) => page.text), names)).toEqual([]);
    }
  });
});

describe('a name split over four pages is refused when a stop keeps it from being hidden', () => {
  const cases: { label: string; pages: string[] }[] = [
    { label: 'stop on page 2', pages: ['The clerk met Asrin', 'Dev.', 'Polkar', 'Rao said no.'] },
    { label: 'stop on page 3', pages: ['The clerk met Asrin', 'Dev', 'Polkar.', 'Rao said no.'] },
    { label: 'stop on page 2 and a title on page 4', pages: ['The clerk met Asrin', 'Dev.', 'Polkar', 'Dr. Rao said no.'] },
    { label: 'stop on page 3 and a title on page 4', pages: ['The clerk met Asrin', 'Dev', 'Polkar.', 'Smt. Rao said no.'] },
  ];
  for (const { label, pages } of cases) {
    it(`refuses rather than sends readable: ${label}`, () => {
      const names = ['Asrin Dev Polkar Rao'];
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(out.unmaskedHits).toContain('Asrin Dev Polkar Rao');
      const texts = out.pages.map((page) => page.text);
      expect(texts.some((text) => /\[\[PARTY_\d+\]\]/u.test(text))).toBe(false);
      expect(readableNameWords(texts, names)).not.toEqual([]);
    });
  }

  it('still hides a stop the registered name writes itself on four pages', () => {
    const names = ['Asrin Kr. Polkar Rao'];
    const pages = ['The clerk met Asrin', 'Kr.', 'Polkar', 'Rao said no.'];
    const out = maskDocument(docOf(pages) as never, mapOf(names), []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The clerk met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]] said no.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, out.map)).toEqual([]);
  });
});

describe('an unread prefix refuses only when the word is title-like', () => {
  const titleLike = ['Sh.', "Hon'ble", 'Advocate', 'M/s', 'श्रीमान', 'अधिवक्ता', 'Dr.', 'Smt.'];
  for (const prefix of titleLike) {
    it(`hides or refuses the paper after ${prefix}`, () => {
      const names = ['Asrin Dev Rao'];
      const pages = ['The clerk met Asrin', 'Dev', `${prefix} Rao said no.`];
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      const refused = out.unmaskedHits.length > 0;
      if (!refused) expect(readableNameWords(out.pages.map((page) => page.text), names)).toEqual([]);
      if (refused) expect(out.pages.map((page) => page.text)).toEqual(pages);
    });
  }

  const ordinary = ['Then', 'and', 'The', 'और'];
  for (const word of ordinary) {
    it(`does not refuse the paper after ${word}`, () => {
      const names = ['Asrin Dev Rao'];
      const pages = ['The clerk met Asrin', 'Dev', `${word} Rao said no.`];
      const map = mapOf(names);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      const out = maskDocument(docOf(pages) as never, map, []);
      expect(main.unmaskedHits).toEqual([]);
      expect(out.unmaskedHits).toEqual([]);
      expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
      expect(out.pages.map((page) => page.text)).toEqual(pages);
    });
  }

  it('does not refuse a paper whose last page opens with "the" before a name word', () => {
    const names = ['Asha Kumari Rao'];
    for (const last of ['the rao road and went home.', 'The Rao family was present.']) {
      const pages = ['She took the asha', 'kumari', last];
      const map = mapOf(names);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      const out = maskDocument(docOf(pages) as never, map, []);
      expect(main.pages.map((page) => page.text)).toEqual(pages);
      expect(out.unmaskedHits).toEqual([]);
      expect(out.pages.map((page) => page.text)).toEqual(pages);
    }
  });
});

describe('lower-case ordinary words over four pages stay as main leaves them', () => {
  it('leaves the words readable and refuses nothing', () => {
    const names = ['Dev Meena Asrin Rao'];
    const pages = ['The court asked every party to dev', 'Meena', 'asrin', 'rao and nothing else was said.'];
    const map = mapOf(names);
    const main = maskDocumentAtMain(docOf(pages) as never, map, []);
    const out = maskDocument(docOf(pages) as never, map, []);
    expect(main.pages.map((page) => page.text)).toEqual(pages);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual(pages);
  });
});

describe('a long paper with many names ends at main\'s cost', () => {
  it('reads 200 pages of about 2,200 characters within 1.5 times main\'s time', () => {
    const names = [
      'Asrin Dev Polkar Rao', 'Mirel Dev Tandakar Rao', 'Zorvan Quill Mint Rao', 'Sunita Kumar Dev Singh',
      'Kavita Dev Meena Rao', 'Asha Kumari Rao', 'Ramesh K. S. Rao', 'Sunita Kumar Singh', 'Mirel Tandakar',
      'Naren P. Qalmi', 'Zorvan Quillfeather', 'Asrin Dev', 'Dev Meena', 'Kavita K. B.', 'Mirel Li', 'Asha Rao',
    ];
    const filler = 'The court read the record and heard the counsel for the parties on the points raised today. ';
    const pages: string[] = [];
    for (let at = 0; at < 200; at += 1) {
      let body = ''
      while (body.length < 2160) body += filler
      const tail = names[at % names.length]?.split(' ')[0] ?? 'Asrin'
      body = `${body.slice(0, 2160 - tail.length - 8)} met ${tail}`
      pages.push(body)
    }
    const map = mapOf(names);
    // Warm both readers once, then take the smaller of two runs of each so a busy machine cannot skew the ratio.
    maskDocumentAtMain(docOf(pages.slice(0, 8)) as never, map, []);
    maskDocument(docOf(pages.slice(0, 8)) as never, map, []);
    let mainMs = Infinity
    let headMs = Infinity
    for (let run = 0; run < 2; run += 1) {
      let start = performance.now()
      maskDocumentAtMain(docOf(pages) as never, map, [])
      mainMs = Math.min(mainMs, performance.now() - start)
      start = performance.now()
      maskDocument(docOf(pages) as never, map, [])
      headMs = Math.min(headMs, performance.now() - start)
    }
    expect(headMs).toBeLessThanOrEqual(mainMs * 1.5)
  }, 90_000);
});
