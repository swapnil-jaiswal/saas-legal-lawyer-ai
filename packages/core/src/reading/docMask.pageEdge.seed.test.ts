// A seeded table of ordinary three-page sets: the three-page guard must not refuse a paper whose pages merely hold
// separate words of registered names and no registered name running over the pages. The old behaviour is computed
// from a frozen copy of the main parent's docMask.ts. The sets also hold papers whose pages open with a name word,
// papers where a registered name's words really do run over the three pages, and words of the other registered names
// at the start and the end of the outer pages. Invented names, numbers and sentences only.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '../masking';
import { maskDocument } from './docMask';
import { maskDocument as maskDocumentAtMainParent } from '../../test-support/docMask.main';

// A few hundred papers keep this test well inside the time limit on a slow CI machine; PEL_SEED_N runs more by hand.
const SEEDED_PAPERS = Number(process.env.PEL_SEED_N ?? '300');

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

// A small deterministic generator, so the same sets run on every machine.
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

const POOL = [
  'Asrin Dev Polkar',
  'Mirel Tandakar Quist',
  'Rorvik Elam Sorv',
  'Pelin Marv Qosh',
  'Sarn Rovan Kelm',
];

const FIRST = [
  (word: string): string => `The clerk met ${word} in the morning.`,
  (word: string): string => `Counsel asked about ${word} before noon.`,
  (word: string): string => `A notice was sent to ${word} last week.`,
  (word: string): string => `The record notes that ${word} attended the hearing.`,
  (word: string): string => `The clerk read the name ${word} from the list.`,
];

const LAST = [
  (word: string): string => `The order records that ${word} was heard.`,
  (word: string): string => `The papers mention ${word} in the list.`,
  (word: string): string => `Counsel addressed the court about ${word} today.`,
  (word: string): string => `The file notes a request from ${word} yesterday.`,
  (word: string): string => `The clerk spoke to ${word} after the hearing.`,
];

const MIDDLE = [
  (n: number): string => `Annexure P-${String(n)}`,
  (n: number): string => `Page ${String(n)}`,
  (n: number): string => String(n),
  (): string => '........',
  (): string => 'CONTD',
  (): string => 'INDEX',
  (): string => 'ORDER SHEET',
];

// Sentences that open a page with a name word and do not end with it.
const OPENS = [
  (word: string): string => `${word} Traders supplied the goods on 4 May and the bill was paid in full by the buyer.`,
  (word: string): string => `${word} answered the notice before the clerk on the date noted in the list.`,
  (word: string): string => `${word} attended the hearing on the date the record notes.`,
];

// Sentences that open a page with a name word and are the whole body of that page.
const OPENS_SHORT = [
  (word: string): string => `${word} was heard by the court.`,
  (word: string): string => `${word} attended before noon.`,
  (word: string): string => `${word} said no more.`,
];

// Sentences that end a page with a name word.
const ENDS = [
  (word: string): string => `The record notes the name ${word}`,
  (word: string): string => `The clerk then called ${word}`,
];

const wordsOf = (name: string): string[] => name.split(' ').filter((word) => word.length > 0);

type Pages = { kind: string; pages: string[] };

// One name word inside a sentence on each outer page, furniture on the middle page: no name runs over the pages.
// Sometimes another registered name's word stands at the very start or end of an outer page.
const midPaper = (names: string[], random: () => number): Pages => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const firstWord = pick(wordsOf(pick(names)));
  const lastWord = pick(wordsOf(pick(names)));
  const others = names.flatMap((name) => wordsOf(name)).filter((word) => word !== firstWord && word !== lastWord);
  let first = pick(FIRST)(firstWord);
  let last = pick(LAST)(lastWord);
  if (others.length > 0 && random() < 0.3) {
    const word = pick(others);
    first = random() < 0.5 ? `${pick(OPENS)(word)} ${first}` : `${first} ${pick(ENDS)(word)}.`;
  }
  if (others.length > 0 && random() < 0.3) {
    const word = pick(others);
    last = random() < 0.5 ? `${pick(OPENS_SHORT)(word)} ${last}` : `${last} ${pick(ENDS)(word)}.`;
  }
  return { kind: 'words-in-sentences', pages: [first, pick(MIDDLE)(1 + Math.floor(random() * 12)), last] };
};

// Page 1 opens with a registered name's first word, the middle page holds only its next word(s) and page 3 opens
// with its last word: the words stand at the page starts, not at the end of page 1 and the start of page 3 as a
// name run over three pages does.
const openPaper = (names: string[], random: () => number): Pages => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(names);
  const words = wordsOf(name);
  const first = words[0] as string;
  const middle = words.slice(1, words.length - 1).join(' ');
  const last = words[words.length - 1] as string;
  const others = names.filter((other) => other !== name).flatMap((other) => wordsOf(other));
  const roll = random();
  const middlePage = roll < 0.3 ? middle
    : roll < 0.55 ? `${pick(MIDDLE)(3)}\n${middle}`
      : roll < 0.8 ? `${middle}\n${pick(MIDDLE)(3)}`
        : middle;
  let page1 = pick(OPENS)(first);
  let page3 = pick(OPENS_SHORT)(last);
  if (others.length > 0 && random() < 0.5) page1 = `${page1} ${pick(ENDS)(pick(others))}.`;
  if (others.length > 0 && random() < 0.5) page3 = `${page3} ${pick(ENDS)(pick(others))}.`;
  return { kind: 'words-open-pages', pages: [page1, middlePage, page3] };
};

// A registered name's words truly run over the three pages: page 1 ends with its first word, the middle page holds
// only the next word (furniture beside it allowed) and page 3 opens with the rest.
const runPaper = (names: string[], random: () => number): Pages => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(names);
  const words = wordsOf(name);
  const first = words[0] as string;
  const middle = words.slice(1, words.length - 1).join(' ');
  const last = words[words.length - 1] as string;
  const roll = random();
  const middlePage = roll < 0.35 ? middle
    : roll < 0.65 ? `${pick(MIDDLE)(3)}\n${middle}`
      : `${middle}\n${pick(MIDDLE)(3)}`;
  return { kind: 'name-runs-over-pages', pages: [pick(FIRST)(first), middlePage, pick(LAST)(last)] };
};

describe('seeded ordinary three-page papers', () => {
  it('gives no refusal on a paper where no registered name runs over the pages', () => {
    const random = seeded(20261223);
    const offenders: { names: string[]; pages: string[]; fresh: string[]; old: string[] }[] = [];
    for (let index = 0; index < SEEDED_PAPERS; index += 1) {
      const count = 1 + Math.floor(random() * 4);
      const names = [...POOL].sort(() => random() - 0.5).slice(0, count);
      const roll = random();
      const made = roll < 0.45 ? midPaper(names, random)
        : roll < 0.75 ? openPaper(names, random)
          : runPaper(names, random);
      const pages = made.pages;
      const map = mapOf(names);
      const fresh = maskDocument(docOf(pages) as never, map, []).unmaskedHits;
      const old = maskDocumentAtMainParent(docOf(pages) as never, map, []).unmaskedHits;
      if (fresh.length > 0 && old.length === 0) offenders.push({ names, pages, fresh, old });
    }
    if (offenders.length > 0 && process.env.PEL_SEED_DUMP) {
      writeFileSync(process.env.PEL_SEED_DUMP, JSON.stringify(offenders, null, 2));
    }
    expect(offenders).toEqual([]);
  });
});
