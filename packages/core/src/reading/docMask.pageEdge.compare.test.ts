// A seeded generator of multi-page papers compares this branch's docMask with a frozen copy of main's
// docMask.ts (packages/core/test-support/docMask.main.ts). Per paper it checks that no name main hid is sent
// readable, no party gets another party's token, this branch does not refuse a paper main accepted unless the
// name's words truly run over the pages, and restore is never worse than main's. Invented names only.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, unmask } from '../masking';
import type { MaskMap } from '../masking';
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

// A small deterministic generator (mulberry32), so the same papers run on every machine.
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

const LATIN = [
  'Asha Kumari Rao',
  'Asha Rao',
  'Dev Meena Asrin Rao',
  'Kavita K. B.',
  'Kavita K. B. Rao',
  'Kavita K. एस.',
  'Ramesh K. S. Rao',
  'Mirel Tandakar',
  'Sunita Kumar Singh',
  'Naren P. Qalmi',
  'Zorvan K. Quillfeather',
];

// Names that hold an initial, Latin or Devanagari, so the generator can cut the name at or beside one.
const INITIAL_NAMES = [
  'Kavita K. B.',
  'Kavita K. B. Rao',
  'Kavita K. एस.',
  'Ramesh K. S. Rao',
  'कमल के. यादव',
  'रमेश के. एस. राव',
];

// Names whose words can stand alone beside the cut: a first word inside a sentence before it and the last word
// inside a sentence after it, with the whole name written out later on the last page.
const STANDALONE_NAMES = ['Sunita Kumar Singh', 'सुनीता कुमार सिंह', 'रमेश के. एस. राव', 'Asha Kumari Rao'];

const HYPHEN_NAMES = ['Sunita Kumar- Singh', 'Kavita K. B. Rao- Singh'];

const HINDI = [
  'असरिन देव पोलकर',
  'कमल के. यादव',
  'सुनीता कुमार सिंह',
  'रमेश के. एस. राव',
  'मिरेल टंडाकर',
];

const FURNITURE = ['Annexure P-3', 'Page 2', '12', 'TRUE COPY', 'CONTD', '........'];

const FIRST = [
  (words: string): string => `The clerk met ${words}`,
  (words: string): string => `A notice was sent to ${words}`,
  (words: string): string => `Counsel asked about ${words}`,
];

const LAST = [
  (words: string): string => `${words} was heard by the court.`,
  (words: string): string => `${words} said no more.`,
  (words: string): string => `${words} attended before noon.`,
];

interface Paper {
  kind: string;
  names: string[];
  pages: string[];
}

interface Failure extends Paper {
  checks: string[];
  detail: string[];
}

const tokensIn = (map: MaskMap, name: string): string[] => {
  const wanted = name.toLocaleLowerCase();
  return map.entries.filter((entry) => entry.original.toLocaleLowerCase() === wanted).map((entry) => entry.token);
};

const wordsOfName = (name: string): string[] => name.split(' ').filter((word) => word.length > 0);

// Every way to split a name's words into `parts` non-empty consecutive chunks.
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

const chunksOf = (words: string[], sizes: number[]): string[] => {
  const out: string[] = [];
  let at = 0;
  for (const size of sizes) {
    out.push(words.slice(at, at + size).join(' '));
    at += size;
  }
  return out;
};

const buildPaper = (kind: string, names: string[], chunks: string[], random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const pages: string[] = [];
  pages.push(pick(FIRST)(chunks[0] ?? ''));
  for (let index = 1; index < chunks.length - 1; index += 1) {
    const chunk = chunks[index] ?? '';
    const roll = random();
    if (roll < 0.55) pages.push(chunk);
    else if (roll < 0.8) pages.push(`${chunk}\n${pick(FURNITURE)}`);
    else pages.push(`${pick(FURNITURE)}\n${chunk}`);
  }
  pages.push(pick(LAST)(chunks[chunks.length - 1] ?? ''));
  return { kind, names, pages };
};

const cutPaper = (names: string[], random: () => number): Paper => {
  const name = names[0] ?? 'Asha Rao';
  const words = wordsOfName(name);
  const maxParts = Math.min(4, words.length);
  const parts = 2 + Math.floor(random() * Math.max(1, maxParts - 1));
  const ways = compositions(words.length, parts);
  const sizes = ways[Math.floor(random() * ways.length)] ?? [words.length];
  return buildPaper('cut', names, chunksOf(words, sizes), random);
};

const chancePaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(LATIN);
  const words = wordsOfName(name);
  const first = pick(words);
  const last = pick(words);
  const names = [name];
  const pages = [
    `The clerk met ${first} in the morning.`,
    `${pick(FURNITURE)}\nSome other paragraph was read before the court.`,
    `Counsel spoke about ${last} after the hearing.`,
  ];
  if (random() < 0.5) pages.reverse();
  return { kind: 'chance', names, pages };
};

const sharedPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const names = ['Asha Kumari Rao', 'Asha Rao'];
  const two = ['The clerk met Asha Kumari Rao yesterday.', 'The notice names Asha Rao.', 'Counsel asked about Asha Kumari Rao today.'];
  const three = ['The clerk met Asha Kumari', 'Rao was heard.', 'Asha Rao said no more.'];
  const four = ['A notice went to Asha', 'Kumari', 'Rao', 'Asha Rao attended.'];
  const roll = random();
  const pages = roll < 0.34 ? two : roll < 0.67 ? three : four;
  const shuffled = pages.map((page) => page);
  if (random() < 0.5) shuffled[0] = pick(FIRST)('Asha');
  return { kind: 'shared', names, pages: shuffled };
};

const initialPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(['Kavita K. एस.', 'Ramesh K. S. Rao', 'कमल के. यादव', 'रमेश के. एस. राव']);
  const words = wordsOfName(name);
  const at = 1 + Math.floor(random() * Math.max(1, words.length - 1));
  const chunks = [words.slice(0, at).join(' '), words.slice(at).join(' ')];
  return buildPaper('initial', [name], chunks, random);
};

// An initial at the end of the first page, alone on a middle page or at the start of the last page.
const initialEdgePaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(INITIAL_NAMES);
  const words = wordsOfName(name);
  const first = words[0] as string;
  const rest = words.slice(1);
  const roll = random();
  if (rest.length >= 2 && roll < 0.5) {
    // The initial stands alone on the middle page, the rest starts the last page.
    const mid = rest[0] as string;
    const tail = rest.slice(1).join(' ');
    return {
      kind: 'initial-edge', names: [name],
      pages: [
        `The clerk said to ${first}`,
        mid,
        `${tail} was heard.`,
      ],
    };
  }
  if (rest.length >= 2 && roll < 0.75) {
    // The initial ends the first page, the rest starts the last page.
    const mid = rest[0] as string;
    const tail = rest.slice(1).join(' ');
    return {
      kind: 'initial-edge', names: [name],
      pages: [`The clerk said to ${first} ${mid}`, `${tail} was heard.`],
    };
  }
  // Two initials on the middle page, or a run of four pages holding the name's words in order.
  const mid = rest.slice(0, 2).join(' ');
  const tail = rest.slice(2).join(' ') || (words[words.length - 1] as string);
  return {
    kind: 'initial-edge', names: [name],
    pages: [
      `The clerk said to ${first}`,
      mid,
      `${tail} was heard.`,
    ],
  };
};

// A name whose first word also stands inside a sentence earlier on the first page and whose last word also
// stands inside a sentence later on the last page, the whole name written out there too.
const standalonePaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(STANDALONE_NAMES);
  const words = wordsOfName(name);
  const first = words[0] as string;
  const last = words[words.length - 1] as string;
  const middle = words.slice(1, words.length - 1).join(' ');
  const pages = [
    `Notice was given. Shri ${first} was heard.`,
    middle,
    `Counsel for ${last} was examined. ${name} was present.`,
  ];
  if (random() < 0.5) pages[0] = `Notice was given. ${first} was heard by Shri ${first}.`;
  // A cover page before the cut: the name's words stand on the later pages only.
  if (random() < 0.5) pages.unshift(pick(FURNITURE));
  return { kind: 'standalone', names: [name], pages };
};

// A sentence stop just before the cut and a middle page holding more than one word of the name, the whole name
// written out later on the last page so main masks that page on its own and restores it exactly.
const stopPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(['Dev Meena Asrin Rao', 'Kavita K. B. Rao', 'Ramesh K. S. Rao', 'असरिन देव पोलकर राव']);
  const words = wordsOfName(name);
  const first = words[0] as string;
  const rest = words.slice(1);
  const midCount = 2 + Math.floor(random() * Math.max(1, rest.length - 2));
  const mid = rest.slice(0, Math.min(midCount, rest.length - 1)).join(' ');
  const tail = rest.slice(Math.min(midCount, rest.length - 1)).join(' ');
  const pages = [
    `The clerk met ${first}.`,
    `${pick(FURNITURE)}\n${mid}\nTRUE COPY`,
    `${tail} said. ${name} was present.`,
  ];
  return { kind: 'stop', names: [name], pages };
};

// A hyphenated word of a name across a page edge.
const hyphenPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(HYPHEN_NAMES);
  const words = wordsOfName(name);
  const at = words.findIndex((word) => word.endsWith('-'));
  if (at < 1 || at >= words.length - 1) return { kind: 'hyphen', names: [name], pages: [`The clerk met ${name}.`] };
  const pages = random() < 0.5
    ? [`The clerk said to ${words.slice(0, at).join(' ')}`, `${words[at] as string}`, `${words.slice(at + 1).join(' ')} was heard.`]
    : [`The clerk said to ${words.slice(0, at + 1).join(' ')}`, `${words.slice(at + 1).join(' ')} was heard.`];
  return { kind: 'hyphen', names: [name], pages };
};

const hindiPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(HINDI);
  const words = wordsOfName(name);
  const parts = 2 + Math.floor(random() * Math.max(1, Math.min(4, words.length) - 1));
  const ways = compositions(words.length, parts);
  const sizes = ways[Math.floor(random() * ways.length)] ?? [words.length];
  return buildPaper('hindi', [name], chunksOf(words, sizes), random);
};

const allCutPapers = (): { name: string; parts: number; sizes: number[] }[] => {
  const out: { name: string; parts: number; sizes: number[] }[] = [];
  for (const name of [...LATIN, ...HINDI]) {
    const words = wordsOfName(name);
    for (let parts = 2; parts <= Math.min(4, words.length); parts += 1) {
      for (const sizes of compositions(words.length, parts)) out.push({ name, parts, sizes });
    }
  }
  return out;
};

const paperAt = (index: number, random: () => number, cuts: { name: string; sizes: number[] }[]): Paper => {
  if (index < cuts.length) {
    const cut = cuts[index] as { name: string; sizes: number[] };
    return buildPaper('cut', [cut.name], chunksOf(wordsOfName(cut.name), cut.sizes), random);
  }
  const roll = random();
  if (roll < 0.26) return cutPaper([LATIN[Math.floor(random() * LATIN.length)] as string], random);
  if (roll < 0.38) return hindiPaper(random);
  if (roll < 0.5) return sharedPaper(random);
  if (roll < 0.58) return initialPaper(random);
  if (roll < 0.66) return chancePaper(random);
  if (roll < 0.78) return initialEdgePaper(random);
  if (roll < 0.86) return standalonePaper(random);
  if (roll < 0.92) return stopPaper(random);
  if (roll < 0.96) return hyphenPaper(random);
  const first = LATIN[Math.floor(random() * LATIN.length)] as string;
  const second = LATIN[Math.floor(random() * LATIN.length)] as string;
  const names = first === second ? [first] : [first, second];
  return cutPaper(names, random);
};

const WORD = /\p{L}[\p{L}\p{M}]*/gu;

const checkPaper = (paper: Paper, index: number): Failure | null => {
  const map = mapOf(paper.names);
  const doc = docOf(paper.pages);
  const fresh = maskDocument(doc as never, map, []);
  const old = maskDocumentAtMain(doc as never, map, []);
  const checks: string[] = [];
  const detail: string[] = [];

  // 1. No name main hid is sent readable here.
  for (const name of paper.names) {
    const tokens = tokensIn(map, name);
    const mainHid = tokens.some((token) => old.pages.some((page) => page.text.includes(token)));
    const headHid = tokens.some((token) => fresh.pages.some((page) => page.text.includes(token)));
    if (mainHid && !headHid && fresh.unmaskedHits.length === 0) {
      checks.push('name-readable');
      detail.push(`main hid "${name}" and this branch sends it readable`);
    }
  }

  // 2. No party gets another party's token: every word a token replaced belongs to that token's entries.
  for (let at = 0; at < paper.pages.length; at += 1) {
    const original = paper.pages[at] ?? '';
    const masked = fresh.pages[at]?.text ?? '';
    const tokenShape = /\[\[PARTY_[0-9]+\]\]/g;
    let cursor = 0;
    let lastEnd = 0;
    let match = tokenShape.exec(masked);
    while (match !== null) {
      const literal = masked.slice(lastEnd, match.index);
      if (literal.length > 0) {
        const found = original.indexOf(literal, cursor);
        if (found >= 0) cursor = found + literal.length;
      }
      const token = match[0];
      const after = masked.slice(match.index + token.length);
      const next = /\[\[PARTY_[0-9]+\]\]/.exec(after);
      const nextLiteral = after.slice(0, next ? next.index : after.length);
      const end = nextLiteral.length > 0 ? original.indexOf(nextLiteral, cursor) : original.length;
      const spanEnd = end >= 0 ? end : cursor;
      const span = original.slice(cursor, spanEnd);
      const allowed = new Set<string>();
      for (const entry of map.entries) {
        if (entry.token !== token) continue;
        for (const word of entry.original.match(WORD) ?? []) allowed.add(word.toLocaleLowerCase());
      }
      for (const word of span.match(WORD) ?? []) {
        if (!allowed.has(word.toLocaleLowerCase())) {
          checks.push('wrong-token');
          detail.push(`page ${String(at + 1)}: ${token} replaced "${span}", word "${word}" is not in that party's entries`);
          break;
        }
      }
      cursor = spanEnd;
      lastEnd = match.index + token.length;
      match = tokenShape.exec(masked);
    }
  }

  // 3. No refusal of a paper main did not refuse, unless a registered name's words truly run over the pages.
  if (fresh.unmaskedHits.length > 0 && old.unmaskedHits.length === 0) {
    const firstPage = paper.pages[0] ?? '';
    const lastPage = paper.pages[paper.pages.length - 1] ?? '';
    const spans = paper.pages.length > 1 && paper.names.some((name) => {
      const words = wordsOfName(name);
      if (words.length < 2) return false;
      const first = words[0]?.toLocaleLowerCase() ?? '';
      const last = words[words.length - 1]?.toLocaleLowerCase() ?? '';
      const atFirst = firstPage.toLocaleLowerCase().includes(first);
      const atLast = lastPage.toLocaleLowerCase().includes(last);
      return atFirst && atLast;
    });
    if (!spans) {
      checks.push('new-refusal');
      detail.push(`main accepted, this branch refuses with ${JSON.stringify(fresh.unmaskedHits)}`);
    }
  }

  // 4. Restore is never worse than main's: wherever main round-trips a page exactly, this branch does too.
  for (let at = 0; at < paper.pages.length; at += 1) {
    const original = paper.pages[at] ?? '';
    const mainMasked = (old.pages[at]?.text ?? '') !== original;
    const mainExact = unmask(old.pages[at]?.text ?? '', old.map) === original;
    const headExact = unmask(fresh.pages[at]?.text ?? '', fresh.map) === original;
    if (mainMasked && mainExact && !headExact) {
      checks.push('restore-worse');
      detail.push(`page ${String(at + 1)}: main restores exactly, this branch does not`);
      break;
    }
  }

  if (checks.length === 0) return null;
  return { ...paper, checks: [...new Set(checks)], detail, index } as Failure & { index: number };
};

const failureMarkdown = (failures: (Failure & { index?: number })[]): string => {
  const lines: string[] = ['# Seeded comparison findings', ''];
  for (const failure of failures) {
    lines.push(`## Paper ${String(failure.index ?? 0)} (${failure.kind})`);
    lines.push('');
    lines.push(`Checks failed: ${failure.checks.join(', ')}`);
    lines.push('');
    lines.push('Names:');
    for (const name of failure.names) lines.push(`- \`${name}\``);
    lines.push('');
    lines.push('Pages:');
    failure.pages.forEach((page, at) => lines.push(`${String(at + 1)}. \`${page.replace(/\n/g, '\\n')}\``));
    lines.push('');
    for (const line of failure.detail) lines.push(`- ${line}`);
    lines.push('');
  }
  return lines.join('\n');
};

describe('a seeded comparison with main for names cut across pages', () => {
  it('has no missing hiding, wrong tokens, new refusals or worse restore', () => {
    const count = Number(process.env.PEL_SEED_N ?? '300');
    const random = seeded(20261223);
    const cuts = allCutPapers();
    const failures: Failure[] = [];
    for (let index = 0; index < count; index += 1) {
      const paper = paperAt(index, random, cuts);
      const failure = checkPaper(paper, index);
      if (failure) {
        (failure as Failure & { index?: number }).index = index;
        failures.push(failure);
      }
    }
    if (failures.length > 0 && process.env.PEL_SEED_DUMP) {
      writeFileSync(process.env.PEL_SEED_DUMP, failureMarkdown(failures));
    }
    expect(failures).toEqual([]);
  });
});
