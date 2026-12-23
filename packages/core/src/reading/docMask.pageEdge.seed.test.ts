// A seeded table of ordinary three-page sets: the three-page guard must not refuse a paper whose pages merely hold
// separate words of registered names and no registered name running over the pages. The old behaviour is computed
// from a frozen copy of the main parent's docMask.ts. Invented names, numbers and sentences only.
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

describe('seeded ordinary three-page papers', () => {
  it('gives no refusal on a paper where no registered name runs over the pages', () => {
    const random = seeded(20261223);
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
    const offenders: { names: string[]; pages: string[]; fresh: string[]; old: string[] }[] = [];
    for (let index = 0; index < SEEDED_PAPERS; index += 1) {
      const count = 1 + Math.floor(random() * 4);
      const names = [...POOL].sort(() => random() - 0.5).slice(0, count);
      // One name word on each outer page, always with ordinary words on both sides of it, and none on the middle
      // page: no registered name can run from one page into another.
      const firstWord = pick(pick(names).split(' '));
      const lastWord = pick(pick(names).split(' '));
      const pages = [pick(FIRST)(firstWord), pick(MIDDLE)(1 + Math.floor(random() * 12)), pick(LAST)(lastWord)];
      const map = mapOf(names);
      const fresh = maskDocument(docOf(pages) as never, map, []).unmaskedHits;
      const old = maskDocumentAtMainParent(docOf(pages) as never, map, []).unmaskedHits;
      if (fresh.length > 0 && old.length === 0) offenders.push({ names, pages, fresh, old });
    }
    expect(offenders).toEqual([]);
  });
});
