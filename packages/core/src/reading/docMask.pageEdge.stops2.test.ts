// An apostrophe word with a full stop at a page edge is hidden or refused exactly as main answers, and a line break
// after an unread title before a name word refuses the paper. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '../masking';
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

const readableNameWords = (texts: readonly string[], names: readonly string[]): string[] => {
  const found: string[] = [];
  for (const text of texts) {
    for (const name of names) {
      for (const word of name.split(' ').filter((part) => part !== '')) {
        if (wordReadable(text, word) && !found.includes(word)) found.push(word);
      }
    }
  }
  return found;
};

const expectMainOrRefusal = (names: string[], pages: string[]) => {
  const map = mapOf(names);
  const main = maskDocumentAtMain(docOf(pages) as never, map, []);
  const out = maskDocument(docOf(pages) as never, map, []);
  if (out.unmaskedHits.length > 0) return;
  if (main.unmaskedHits.length > 0) {
    // Main refuses the paper: a refusal or a full hide is accepted, never a readable name word.
    expect(readableNameWords(out.pages.map((page) => page.text), names)).toEqual([]);
    return;
  }
  expect(out.pages.map((page) => page.text)).toEqual(main.pages.map((page) => page.text));
  expect(out.unmaskedHits).toEqual(main.unmaskedHits);
};

describe('an apostrophe word with a full stop at a page edge matches main or is refused', () => {
  const cases: { label: string; names: string[]; pages: string[] }[] = [
    {
      label: 'a straight apostrophe', names: ["Asrin D'Cruz Rao"],
      pages: ['The clerk met Asrin', "D'Cruz.", 'Rao said no.'],
    },
    {
      label: 'a curly apostrophe', names: ['Asrin D\u2019Cruz Rao'],
      pages: ['The clerk met Asrin', 'D\u2019Cruz.', 'Rao said no.'],
    },
    {
      label: 'a straight apostrophe with a numbered last page', names: ["Asrin D'Cruz Rao"],
      pages: ['TRUE COPY\nAsrin', "D'Cruz.", '2. Rao said no.'],
    },
    {
      label: 'a curly apostrophe with a numbered last page', names: ['Asrin D\u2019Cruz Rao'],
      pages: ['TRUE COPY\nAsrin', 'D\u2019Cruz.', '2. Rao said no.'],
    },
    {
      label: 'a middle apostrophe name over three pages', names: ["Mirel O'Tandak Polkar Rao"],
      pages: ['The clerk met Mirel', "O'Tandak.", 'Polkar Rao, who came.'],
    },
    {
      label: 'a curly middle apostrophe name over three pages', names: ['Mirel O\u2019Tandak Polkar Rao'],
      pages: ['The clerk met Mirel', 'O\u2019Tandak.', 'Polkar Rao, who came.'],
    },
    {
      label: 'two middle words with an apostrophe and a stop', names: ["Asrin Dev O'Mirel Rao"],
      pages: ['The clerk met Asrin', "Dev O'Mirel.", 'Rao said no.'],
    },
    {
      label: 'a Hindi name with a straight apostrophe and a stop', names: ["मिरेल ओ'तंडक राव"],
      pages: ['सूचना मिरेल', "ओ'तंडक.", 'राव ने कहा।'],
    },
    {
      label: 'a Hindi name with a curly apostrophe and a stop', names: ['मिरेल ओ\u2019तंडक राव'],
      pages: ['सूचना मिरेल', 'ओ\u2019तंडक.', 'राव ने कहा।'],
    },
    {
      label: 'a Hindi name with an apostrophe-like mark and a stop', names: ['मिरेल ओ\u02bcतंडक राव'],
      pages: ['सूचना मिरेल', 'ओ\u02bcतंडक.', 'राव ने कहा।'],
    },
  ];
  for (const { label, names, pages } of cases) {
    it(`matches main or refuses: ${label}`, () => {
      expectMainOrRefusal(names, pages);
    });
  }
});

describe('a line break after an unread title before a name word refuses the paper', () => {
  for (const prefix of ['Sh.', 'Advocate']) {
    it(`refuses the paper after ${prefix} on its own line`, () => {
      const names = ['Asrin Dev Rao'];
      const pages = ['The clerk met Asrin', 'Dev', `${prefix}\nRao said no.`];
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(out.unmaskedHits).toContain('Asrin Dev Rao');
      expect(out.pages.map((page) => page.text)).toEqual(pages);
    });
  }
});

describe('a seeded comparison on papers with apostrophe names is never more readable than main', () => {
  it('leaves no word main hid readable on the papers both send', () => {
    const names = [
      "Asrin D'Cruz Rao", 'Asrin D\u2019Cruz Rao', "Mirel O'Tandak Polkar Rao", 'Asrin Dev O\u2019Mirel Rao',
      "मिरेल ओ'तंडक राव", 'Asha Kumari Rao', 'Dev Meena Asrin Rao', 'Kavita K. B. Rao',
    ];
    const furniture = ['Annexure P-3', 'Page 2', '12', 'TRUE COPY', 'CONTD'];
    const titles = ['Dr.', 'Smt.', 'Sh.', 'Advocate', '2.', "Hon'ble"];
    let state = 0x5eed1234;
    const random = (): number => {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
    for (let index = 0; index < 100; index += 1) {
      const name = pick(names);
      const words = name.split(' ');
      const parts = Math.min(words.length, 2 + Math.floor(random() * 2));
      const sizes: number[] = [];
      let left = words.length;
      for (let part = 0; part < parts - 1; part += 1) {
        const take = 1 + Math.floor(random() * Math.max(1, left - (parts - part - 1)));
        sizes.push(take);
        left -= take;
      }
      sizes.push(left);
      let at = 0;
      const chunks: string[] = [];
      for (const size of sizes) {
        chunks.push(words.slice(at, at + size).join(' '));
        at += size;
      }
      const pages: string[] = [`The clerk met ${chunks[0] ?? ''}`];
      for (let part = 1; part < chunks.length - 1; part += 1) {
        const chunk = chunks[part] ?? '';
        const roll = random();
        const middle = roll < 0.5 ? `${chunk}.` : roll < 0.7 ? `${pick(furniture)}\n${chunk}` : chunk;
        pages.push(middle);
      }
      const tail = `${chunks[chunks.length - 1] ?? ''} said no more.`;
      pages.push(random() < 0.4 ? `${pick(titles)} ${tail}` : tail);
      const map = mapOf([name]);
      const main = maskDocumentAtMain(docOf(pages) as never, map, []);
      const out = maskDocument(docOf(pages) as never, map, []);
      if (out.unmaskedHits.length > 0 || main.unmaskedHits.length > 0) continue;
      const mainWords = readableNameWords(main.pages.map((page) => page.text), [name]);
      const outWords = readableNameWords(out.pages.map((page) => page.text), [name]);
      expect(outWords.filter((word) => !mainWords.includes(word))).toEqual([]);
    }
  });
});
