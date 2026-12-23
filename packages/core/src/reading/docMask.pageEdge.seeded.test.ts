// A small seeded comparison with the copy of main's docMask over random invented papers (English and Hindi, 2 to 6
// pages, titles, stops, furniture): no paper sends more of a registered name readable than main, and a paper main
// accepted is refused only for a title-like word before a name's last words or a four-page split kept from hiding by a
// stop. Invented names only.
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

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const EN_NAMES = ['Asha Rao', 'Asrin Dev Rao', 'Asrin Dev Polkar Rao', 'Ramesh K. S. Rao', 'Zorvan Quillfeather',
  'Mirel Tandakar', 'Sunita Kumar Singh', 'Kavita K. B. Rao', 'Zorvan Traders Pvt. Ltd.'];
const HI_NAMES = ['मिरेल देव राव', 'मिरेल देव टंडाकर राव', 'रमेश के. एस. राव', 'सुनीता कुमार सिंह', 'कमल के. यादव'];
const FURNITURE = ['Annexure P-3', 'Page 2', 'TRUE COPY', '12', 'CONTD'];
const EN_TITLES = ['Dr.', 'Smt.', 'Shri', 'Sh.', "Hon'ble", 'Advocate', 'M/s', 'A. B.'];
const HI_TITLES = ['श्रीमती', 'डॉ.', 'श्रीमान', 'अधिवक्ता'];
const ORDINARY = ['Then', 'and', 'The', 'the', 'और'];
const FILLER = ['The court read the record and heard the counsel.', 'A notice was served and the reply was filed.',
  'The order was passed on the next date of hearing.', 'अदालत ने अभिलेख पढ़ा और पक्षकारों को सुना।'];

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// Every occurrence of a name word on the pages, token placeholders removed.
const readableOccurrences = (texts: readonly string[], names: readonly string[]): number => {
  let count = 0;
  for (const text of texts) {
    const plain = text.replace(/\[\[PARTY_\d+\]\]/gu, ' ');
    for (const name of names) {
      for (const word of name.split(' ').filter((part) => part !== '')) {
        count += (plain.match(new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(word)}(?![\\p{L}\\p{M}])`, 'giu')) ?? []).length;
      }
    }
  }
  return count;
};

// Every way to split `count` words into `parts` non-empty consecutive chunks.
const compositions = (count: number, parts: number): number[][] => {
  const out: number[][] = [];
  const walk = (left: number, cuts: number[]): void => {
    if (left === 0) {
      if (cuts.length === parts) out.push(cuts);
      return;
    }
    for (let take = 1; take <= left; take += 1) walk(left - take, [...cuts, take]);
  };
  walk(count, []);
  return out;
};

interface Paper { kind: string; names: string[]; pages: string[] }

const paperOf = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const english = random() < 0.6;
  const name = english ? pick(EN_NAMES) : pick(HI_NAMES);
  const words = name.split(' ').filter((part) => part !== '');
  const pageCount = 2 + Math.floor(random() * 5);
  const withFurniture = (page: string): string => {
    const roll = random();
    if (roll < 0.55) return page;
    if (roll < 0.78) return `${page}\n${pick(FURNITURE)}`;
    return `${pick(FURNITURE)}\n${page}`;
  };
  const first = (chunk: string): string => (english ? `The clerk met ${chunk}` : `सूचना ${chunk}`);
  const last = (chunk: string): string => (english ? `${chunk} said no.` : `${chunk} ने कहा।`);

  const kindRoll = random();
  if (kindRoll < 0.28 && words.length >= 2) {
    // A name cut over two or three pages, with filler pages before and after when the paper is longer.
    const parts = 2 + Math.floor(random() * Math.min(2, words.length - 1));
    const ways = compositions(words.length, parts);
    const sizes = pick(ways);
    const chunks: string[] = [];
    let at = 0;
    for (const size of sizes) {
      chunks.push(words.slice(at, at + size).join(' '));
      at += size;
    }
    const pages = [first(withFurniture(chunks[0] as string))];
    for (let index = 1; index < parts - 1; index += 1) {
      const chunk = chunks[index] as string;
      pages.push(withFurniture(random() < 0.5 ? chunk : `${chunk}.`));
    }
    pages.push(last(withFurniture(chunks[parts - 1] as string)));
    while (pages.length < pageCount) pages.splice(1, 0, withFurniture(pick(FILLER)));
    return { kind: 'cut', names: [name], pages: pages.slice(0, Math.max(2, pageCount)) };
  }
  if (kindRoll < 0.42 && words.length >= 4 && pageCount >= 4) {
    // One word a page over four pages, with a stop after a middle word some of the time.
    const chunks = [words[0] as string, words[1] as string, words[2] as string, words.slice(3).join(' ')];
    const stopAt = random() < 0.5 ? 1 + Math.floor(random() * 2) : -1;
    const pages = chunks.map((chunk, index) => withFurniture(stopAt === index ? `${chunk}.` : chunk));
    pages[0] = first(pages[0] as string);
    pages[3] = last(pages[3] as string);
    while (pages.length < pageCount) pages.splice(1, 0, withFurniture(pick(FILLER)));
    return { kind: stopAt === -1 ? 'cut4' : 'cut4-stop', names: [name], pages };
  }
  if (kindRoll < 0.72 && words.length >= 2) {
    // A name's last words on the last page after a title-like word or an ordinary word.
    const ordinary = kindRoll >= 0.58;
    const prefix = pick(ordinary ? ORDINARY : english ? EN_TITLES : HI_TITLES);
    const cut = 1 + Math.floor(random() * Math.max(1, Math.min(words.length - 1, 2)));
    const chunks = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
    const pages = [first(withFurniture(chunks[0] as string)), last(`${prefix} ${chunks[1] as string}`)];
    while (pages.length < pageCount) pages.splice(1, 0, withFurniture(pick(FILLER)));
    return { kind: ordinary ? 'ordinary-prefix' : 'titled', names: [name], pages };
  }
  if (kindRoll < 0.82 && words.length >= 4) {
    // Lower-case words of a name over pages.
    const lower = words.map((word) => (/[A-Z]/u.test(word) ? word.toLowerCase() : word));
    const chunks = [lower[0] as string, lower[1] as string, lower[2] as string, lower.slice(3).join(' ')];
    const pages = chunks.map((chunk) => withFurniture(chunk));
    pages[0] = first(pages[0] as string);
    pages[3] = last(pages[3] as string);
    while (pages.length < pageCount) pages.splice(1, 0, withFurniture(pick(FILLER)));
    return { kind: 'lower', names: [name], pages };
  }
  if (kindRoll < 0.9 && words.length >= 2) {
    // A two-page cut with a stop after the last word.
    const cut = 1 + Math.floor(random() * (words.length - 1));
    const pages = [first(`${words.slice(0, cut).join(' ')}`), `${words.slice(cut).join(' ')}. ${pick(FILLER)}`];
    return { kind: 'stop-after-cut', names: [name], pages };
  }
  // Plain pages: the whole name inside one page, or its words scattered.
  const pages: string[] = [];
  for (let index = 0; index < pageCount; index += 1) {
    const roll = random();
    const body = roll < 0.4 ? `${pick(FILLER)} ${name} ${pick(FILLER)}`
      : roll < 0.7 ? `${pick(FILLER)} ${pick(words)} ${pick(FILLER)}` : pick(FILLER);
    pages.push(withFurniture(body));
  }
  return { kind: 'plain', names: [name], pages };
};

describe('a seeded comparison with main over random papers with titles, stops and furniture', () => {
  it('sends no more of a registered name readable than main and refuses only allowed papers', () => {
    const random = seeded(20261224);
    const failures: string[] = [];
    const allowedRefusal = new Set(['titled', 'cut4-stop']);
    for (let index = 0; index < 400; index += 1) {
      const paper = paperOf(random);
      const map = mapOf(paper.names);
      const main = maskDocumentAtMain(docOf(paper.pages) as never, map, []);
      const out = maskDocument(docOf(paper.pages) as never, map, []);
      const mainRefused = main.unmaskedHits.length > 0;
      const outRefused = out.unmaskedHits.length > 0;
      const mainCount = mainRefused ? 0 : readableOccurrences(main.pages.map((page) => page.text), paper.names);
      const outCount = outRefused ? 0 : readableOccurrences(out.pages.map((page) => page.text), paper.names);
      if (outCount > mainCount) {
        failures.push(`paper ${String(index)} (${paper.kind}) sends ${String(outCount)} readable against main's ${String(mainCount)}: ${JSON.stringify(paper.pages)}`);
      }
      if (outRefused && !mainRefused && !allowedRefusal.has(paper.kind)) {
        failures.push(`paper ${String(index)} (${paper.kind}) is newly refused with ${JSON.stringify(out.unmaskedHits)}: ${JSON.stringify(paper.pages)}`);
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);
});
