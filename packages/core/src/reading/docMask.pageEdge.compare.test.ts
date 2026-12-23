// A seeded generator of multi-page papers compares this branch's docMask with a frozen copy of main's
// docMask.ts (packages/core/test-support/docMask.main.ts). Per paper it checks, place by place, that no text main hid
// is sent readable: every span main's tokens replaced, and every word inside such a span at its own character offset
// on its page, is covered by a token of this branch; no party gets another party's token; this branch does not refuse a
// paper main accepted unless the name's words truly meet the page edges (page 1's body ends with the first words, a
// middle page holds only the next words, the last body starts with the rest); and on every page where main gives its
// whole text back, this branch drops none of it either. Where this branch hides a word main left readable, the hidden
// stretch must be exactly the words of one registered name in order (page furniture aside) at that name's own token,
// its words must meet the page edges, unmask must restore every page of the paper, and the paper must not be refused
// where main accepted it. Two papers always run first: one that opens page 1 with a
// name's first word and one with a two-letter last name after a sentence stop. A second group of fixed papers compares
// that same set of checks on the four- and five-page runs, the sentence stop after a cut and both papers above.
// Invented names only.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, compareForm, namesOnly, unmask } from '../masking';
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
  'Mirel Li',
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

// Sentences that open with a name's first word and do not end with it: the name's words do not run over the page edge.
const START_SENTENCES = [
  (word: string): string => `${word} Traders supplied the goods on 4 May and the bill was paid in full by the buyer.`,
  (word: string): string => `${word} settled the account before the hearing began.`,
  (word: string): string => `${word} received the notice on 4 May and answered it the same day.`,
];

const LAST_SENTENCES = [
  (word: string): string => `${word} Stores received them on 6 May.`,
  (word: string): string => `${word} was heard by the court.`,
  (word: string): string => `${word} said no more.`,
];

// A paper that opens page 1 with a name's first word, holds only the name's next words on the middle page and opens
// page 3 with the rest: the words do not meet the page edges the way a name run over pages does.
const firstWordStartPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(LATIN.filter((candidate) => wordsOfName(candidate).length >= 3
    && /^[\x20-\x7e]+$/.test(candidate)));
  const words = wordsOfName(name);
  const first = words[0] as string;
  const middle = words.slice(1, words.length - 1).join(' ');
  const last = words[words.length - 1] as string;
  const roll = random();
  const middlePage = roll < 0.3 ? middle
    : roll < 0.55 ? `Annexure P-3\n${middle}`
      : roll < 0.8 ? `${middle}\nTRUE COPY`
        : `${pick(FURNITURE)}\n${middle}`;
  return {
    kind: 'first-word-start',
    names: [name],
    pages: [pick(START_SENTENCES)(first), middlePage, pick(LAST_SENTENCES)(last)],
  };
};

// A two-letter last name after a full stop at the start of the next page: the stop is a sentence stop, not an initial.
const SHORT_FIRST = [
  (word: string): string => `He met ${word}`,
  (word: string): string => `The clerk called ${word}`,
  (word: string): string => `A notice went to ${word}`,
];
const SHORT_SECOND = ['Li. Then he left.', 'Li. He said no more.', 'Li. The order notes the date.'];

const shortLastStopPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  return {
    kind: 'short-last-stop',
    names: ['Mirel Li'],
    pages: [pick(SHORT_FIRST)('Mirel'), pick(SHORT_SECOND)],
  };
};

// Names that share words, with a run of four or five pages holding one word of a name on each page.
const SHARED_RUNS: { names: string[]; words: string[] }[] = [
  { names: ['Asha', 'Asha Rao', 'Rao Mehra Khan Suri'], words: ['Asha', 'Rao', 'Mehra', 'Khan', 'Suri'] },
  { names: ['Asha', 'Asha Rao', 'Rao Mehra Khan'], words: ['Asha', 'Rao', 'Mehra', 'Khan'] },
  { names: ['Asha Kumari Rao', 'Kumari Rao', 'Rao Mehra'], words: ['Asha', 'Kumari', 'Rao', 'Mehra'] },
];

const sharedRunPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const run = pick(SHARED_RUNS);
  const pages = run.words.map((word, at) => {
    if (at === 0) return pick(FIRST)(word);
    if (at === run.words.length - 1) return pick(LAST)(word);
    const roll = random();
    if (roll < 0.5) return word;
    if (roll < 0.75) return `${word}\n${pick(FURNITURE)}`;
    return `${pick(FURNITURE)}\n${word}`;
  });
  return { kind: 'shared-run', names: run.names, pages };
};

// A name whose last word comes after a page cut and is followed there by a sentence stop: the stop is a sentence
// stop, not an initial's own.
const STOP_AFTER_CUT_NAMES = ['Mirel De', 'Mirel Li', 'Zorvan Quill Co', 'Zorvan K', 'मिरेल दे'];
const STOP_FIRST = [
  (words: string): string => `Notice went to ${words}`,
  (words: string): string => `He met ${words}`,
  (words: string): string => `The clerk said to ${words}`,
  (words: string): string => `A notice went to ${words}`,
];
const STOP_TAIL = ['The court rose.', 'Then he left.', 'The order notes the date.', 'He said no more.'];
const HINDI_STOP_FIRST = ['मिले', 'नोटिस मिली'];
const HINDI_STOP_TAIL = ['अदालत उठी।', 'फिर वे चले गए।', 'आदेश दर्ज हुआ।'];

const stopAfterCutPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(STOP_AFTER_CUT_NAMES);
  const words = wordsOfName(name);
  const last = words[words.length - 1] as string;
  const before = words.slice(0, words.length - 1).join(' ');
  if (name === 'मिरेल दे') {
    const stop = random() < 0.5 ? '।' : '.';
    return { kind: 'stop-after-cut', names: [name], pages: [`${pick(HINDI_STOP_FIRST)} ${before}`, `${last}${stop} ${pick(HINDI_STOP_TAIL)}`] };
  }
  return { kind: 'stop-after-cut', names: [name], pages: [pick(STOP_FIRST)(before), `${last}. ${pick(STOP_TAIL)}`] };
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

// The two shapes the generator always runs first: a paper that opens page 1 with a name's first word, and a two-letter
// last name after a sentence stop.
const specialPapers = (): Paper[] => [
  {
    kind: 'first-word-start',
    names: ['Sunita Kumar Singh'],
    pages: [
      'Sunita Traders supplied the goods on 4 May and the bill was paid in full by the buyer.',
      'Annexure P-3\nKumar',
      'Singh Stores received them.',
    ],
  },
  { kind: 'short-last-stop', names: ['Mirel Li'], pages: ['He met Mirel', 'Li. Then he left.'] },
];

// Fixed papers: the four- and five-page runs with shared words, the sentence stop after a cut and both papers the
// seeded loop always runs first, each compared place by place with main.
const FIXED_PAPERS: Paper[] = [
  {
    kind: 'fixed-shared-run',
    names: ['Asha', 'Asha Rao', 'Rao Mehra Khan Suri'],
    pages: ['The clerk met Asha', 'Rao', 'Mehra', 'Khan', 'Suri came.'],
  },
  {
    kind: 'fixed-shared-run',
    names: ['Asha', 'Asha Rao', 'Rao Mehra Khan'],
    pages: ['A notice was sent to Asha', 'Rao', 'Mehra', 'Khan was heard by the court.'],
  },
  { kind: 'fixed-stop-after-cut', names: ['Mirel De'], pages: ['Notice went to Mirel', 'De. The court rose.'] },
  { kind: 'fixed-stop-after-cut', names: ['Mirel Li'], pages: ['He met Mirel', 'Li. Then he left.'] },
  {
    kind: 'fixed-stop-after-cut',
    names: ['Zorvan Quill Co'],
    pages: ['The clerk said to Zorvan Quill', 'Co. The court rose.'],
  },
  { kind: 'fixed-stop-after-cut', names: ['Zorvan K'], pages: ['The clerk said to Zorvan', 'K. The court rose.'] },
  { kind: 'fixed-stop-after-cut', names: ['मिरेल दे'], pages: ['मिले मिरेल', 'दे। अदालत उठी।'] },
  { kind: 'fixed-stop-after-cut', names: ['मिरेल दे'], pages: ['मिले मिरेल', 'दे. अदालत उठी।'] },
  {
    kind: 'fixed-first-word-start',
    names: ['Sunita Kumar Singh'],
    pages: [
      'Sunita Traders supplied the goods on 4 May and the bill was paid in full by the buyer.',
      'Annexure P-3\nKumar',
      'Singh Stores received them.',
    ],
  },
  { kind: 'fixed-short-last-stop', names: ['Mirel Li'], pages: ['He met Mirel', 'Li. Then he left.'] },
  { kind: 'fixed-titled', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', 'Dr. Rao said no.'] },
  { kind: 'fixed-titled', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', 'A. B. Rao said no.'] },
  { kind: 'fixed-titled', names: ['Asrin Dev Polkar Rao'], pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'Dr. Rao said no.'] },
  { kind: 'fixed-titled', names: ['मिरेल देव राव'], pages: ['सूचना मिरेल', 'देव', 'श्रीमती राव ने कहा।'] },
  { kind: 'fixed-titled', names: ['मिरेल देव टंडाकर राव'], pages: ['सूचना मिरेल', 'देव', 'टंडाकर', 'डॉ. राव ने कहा।'] },
];

// Two or more names that write one word with and without a stop ("Pvt." / "Pvt", "K." / "K", "Ltd." / "Ltd"): the
// stop at the page edge belongs inside the token only where the name being hidden itself writes it.
const STOPPED_PAIRS: readonly (readonly [string, string])[] = [
  ['Zorvan Traders Pvt. Ltd.', 'Mirel Stores Pvt Ltd'],
  ['Mirel K. Tandakar', 'Zorvan K'],
  ['Asrin Trading Co. Ltd.', 'Dev Works Co Ltd'],
];
const stoppedWordPaper = (random: () => number): Paper => {
  const pair = STOPPED_PAIRS[Math.floor(random() * STOPPED_PAIRS.length)] as readonly [string, string];
  const names = random() < 0.5 ? [pair[0], pair[1]] : [pair[1], pair[0]];
  const words = wordsOfName(names[0] as string);
  const at = 1 + Math.floor(random() * Math.max(1, words.length - 1));
  return {
    kind: 'stopped-word', names,
    pages: [`Notice went to ${words.slice(0, at).join(' ')}`, `${words.slice(at).join(' ')}. The court rose.`],
  };
};

// A three- or four-page run whose last page begins with a known title or two initials; the title stays beside the
// token and the name's own words are hidden with its party token.
const TITLED_NAMES = ['Asrin Dev Rao', 'Asrin Dev Polkar Rao', 'Zorvan Quillfeather Rao', 'मिरेल देव राव', 'मिरेल देव टंडाकर राव'];
const LATIN_TITLES = ['Dr.', 'Smt.', 'Shri', 'A. B.'];
const HINDI_TITLES = ['श्रीमती', 'डॉ.'];
const titledPaper = (random: () => number): Paper => {
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const name = pick(TITLED_NAMES);
  const words = wordsOfName(name);
  const hindi = /[\u0900-\u097f]/u.test(name);
  const prefix = pick(hindi ? HINDI_TITLES : LATIN_TITLES);
  const chunks = words.length >= 4 && random() < 0.5
    ? [[words[0] as string], [words[1] as string, words[2] as string], [words[3] as string]]
    : words.map((word) => [word]);
  const pages: string[] = [pick(FIRST)(chunks[0]?.join(' ') ?? '')];
  for (let at = 1; at < chunks.length - 1; at += 1) {
    const chunk = chunks[at]?.join(' ') ?? '';
    const roll = random();
    pages.push(roll < 0.6 ? chunk : roll < 0.8 ? `${chunk}\n${pick(FURNITURE)}` : `${pick(FURNITURE)}\n${chunk}`);
  }
  const last = chunks[chunks.length - 1]?.join(' ') ?? '';
  pages.push(hindi ? `${prefix} ${last} ने कहा।` : `${prefix} ${last} said no.`);
  return { kind: 'titled', names: [name], pages };
};

const paperAt = (index: number, random: () => number, cuts: { name: string; sizes: number[] }[]): Paper => {
  const specials = specialPapers();
  if (index < specials.length) return specials[index] as Paper;
  if (index < specials.length + cuts.length) {
    const cut = cuts[index - specials.length] as { name: string; sizes: number[] };
    return buildPaper('cut', [cut.name], chunksOf(wordsOfName(cut.name), cut.sizes), random);
  }
  const roll = random();
  if (roll < 0.22) return cutPaper([LATIN[Math.floor(random() * LATIN.length)] as string], random);
  if (roll < 0.30) return hindiPaper(random);
  if (roll < 0.40) return sharedPaper(random);
  if (roll < 0.48) return initialPaper(random);
  if (roll < 0.53) return chancePaper(random);
  if (roll < 0.61) return initialEdgePaper(random);
  if (roll < 0.67) return standalonePaper(random);
  if (roll < 0.72) return stopPaper(random);
  if (roll < 0.76) return hyphenPaper(random);
  if (roll < 0.81) return firstWordStartPaper(random);
  if (roll < 0.84) return shortLastStopPaper(random);
  if (roll < 0.89) return sharedRunPaper(random);
  if (roll < 0.91) return stopAfterCutPaper(random);
  if (roll < 0.93) return stoppedWordPaper(random);
  if (roll < 0.99) return titledPaper(random);
  const first = LATIN[Math.floor(random() * LATIN.length)] as string;
  const second = LATIN[Math.floor(random() * LATIN.length)] as string;
  const names = first === second ? [first] : [first, second];
  return cutPaper(names, random);
};

const WORD = /\p{L}[\p{L}\p{M}]*/gu;

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

interface TokenSpan {
  start: number;
  end: number;
  token: string;
}

// The places a masking replaced: each token with the range of the original page text it stands for. The masked text
// is the original with each replaced span swapped for its token, so the literal pieces anchor the walk.
const tokenSpansOf = (original: string, masked: string): TokenSpan[] | null => {
  if (masked === original) return [];
  const pieces = masked.split(/(\[\[PARTY_\d+\]\])/gu);
  const tokens: string[] = [];
  let pattern = '^';
  for (let at = 0; at < pieces.length; at += 1) {
    const piece = pieces[at] ?? '';
    if (at % 2 === 1) {
      tokens.push(piece);
      pattern += '([\\s\\S]*?)';
    } else if (piece.length > 0) {
      pattern += escapeRe(piece);
    }
  }
  pattern += '$';
  const match = new RegExp(pattern, 'u').exec(original);
  if (match === null) return null;
  const spans: TokenSpan[] = [];
  let offset = 0;
  let group = 1;
  for (let at = 0; at < pieces.length; at += 1) {
    const piece = pieces[at] ?? '';
    if (at % 2 === 1) {
      const length = (match[group] ?? '').length;
      spans.push({ start: offset, end: offset + length, token: piece });
      offset += length;
      group += 1;
    } else {
      offset += piece.length;
    }
  }
  return spans;
};

// The letters, marks and digits of a place, without the punctuation or space a token may have taken beside them.
const coreOf = (text: string, span: TokenSpan): { start: number; end: number } => {
  let start = span.start;
  let end = span.end;
  while (start < end && !/[\p{L}\p{M}\p{N}]/u.test(text[start] ?? '')) start += 1;
  while (end > start && !/[\p{L}\p{M}\p{N}]/u.test(text[end - 1] ?? '')) end -= 1;
  return { start, end };
};

// True when the tokens of one masked page together cover the whole range of the original text.
const coveredBy = (spans: readonly TokenSpan[], start: number, end: number): boolean => {
  let reach = start;
  for (const span of [...spans].sort((left, right) => left.start - right.start)) {
    if (span.end <= reach) continue;
    if (span.start > reach) return false;
    reach = Math.max(reach, span.end);
    if (reach >= end) return true;
  }
  return reach >= end;
};

// The text of the original page that a masking drops: a token whose replacement (the party's registered name or alias)
// does not hold the words and stops it stands for. A token that gives back the whole name for a part of it keeps them.
const droppedTextOf = (original: string, masked: string, map: MaskMap): string | null => {
  const spans = tokenSpansOf(original, masked);
  if (spans === null) return null;
  for (const span of spans) {
    const replaced = original.slice(span.start, span.end).trim();
    if (replaced === '') continue;
    const replacements = map.entries.filter((entry) => entry.token === span.token)
      .map((entry) => entry.original ?? '');
    if (replacements.length === 0) continue;
    const kept = replacements.some((text) => text.toLocaleLowerCase().includes(replaced.toLocaleLowerCase()));
    if (!kept) return replaced;
  }
  return null;
};

// The lines a page carries at its top and bottom that name no party: a page number, an annexure stamp, a running title.
const pageFurnitureLine = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed === '' || !/\p{L}/u.test(trimmed)) return true;
  if (/^annexure\s+[a-z]{0,2}[-\u2013]?\s*\d{1,4}[a-z]?\.?$/iu.test(trimmed)) return true;
  if (/^[-\u2013(]?\s*(?:page|pg\.?|p\.?)?\s*(?:no\.?)?\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?\s*[-\u2013)\]]?$/iu.test(trimmed)) {
    return true;
  }
  return trimmed.length <= 80 && trimmed === trimmed.toUpperCase() && /\p{Lu}/u.test(trimmed)
    && trimmed.split(/\s+/u).length <= 8;
};

// A page's body: its lines less the page furniture at either edge.
const pageBody = (text: string): string => {
  const lines = text.split('\n');
  let start = 0;
  let end = lines.length;
  while (start < end && pageFurnitureLine(lines[start] ?? '')) start += 1;
  while (end > start && pageFurnitureLine(lines[end - 1] ?? '')) end -= 1;
  return lines.slice(start, end).join('\n');
};

const namePartPattern = (words: readonly string[]): string =>
  words.map((word) => escapeRe(word)).join('[^\\p{L}\\p{M}]{0,12}');

// The titles are tested against the masker's own list through namesOnly, so the comparison reads titles exactly as
// the masker and the page-edge join do. A title or up to two initials may stand before the name's last words.
const TITLE_PROBE_WORD = 'Zqswvprobe';
const TITLE_PROBE_MAP = { entries: [{ original: TITLE_PROBE_WORD, token: '[[PARTY_1]]' }] };
const titleCache = new Map<string, boolean>();
const knownTitle = (word: string): boolean => {
  const key = word.toLowerCase();
  const held = titleCache.get(key);
  if (held !== undefined) return held;
  const result = namesOnly(`${word} ${TITLE_PROBE_WORD}`, TITLE_PROBE_MAP);
  titleCache.set(key, result);
  return result;
};
const TITLE_STEP = /^([\p{L}\p{M}]+)(\.?)(\s*)/u;
const INITIAL_STEP = /^[\p{L}]\p{M}*\.\s*/u;
const bodyStartsName = (body: string, words: readonly string[]): boolean => {
  const pattern = new RegExp(`^${namePartPattern(words)}(?![\\p{L}\\p{M}])`, 'iu');
  const tryFrom = (start: number): boolean => {
    const failed = new Set<string>();
    const walk = (pos: number, initials: number): boolean => {
      const key = `${String(pos)}:${String(initials)}`;
      if (failed.has(key)) return false;
      if (pattern.test(body.slice(pos))) return true;
      const title = TITLE_STEP.exec(body.slice(pos));
      if (title !== null) {
        const dot = title[2] as string;
        const space = title[3] as string;
        if ((dot !== '' || space !== '') && knownTitle(title[1] as string)) {
          const next = pos + title[0].length;
          if (next > pos && walk(next, initials)) return true;
        }
      }
      if (initials < 2) {
        const initial = INITIAL_STEP.exec(body.slice(pos));
        if (initial !== null) {
          const next = pos + initial[0].length;
          if (next > pos && walk(next, initials + 1)) return true;
        }
      }
      failed.add(key);
      return false;
    };
    return walk(start, 0);
  };
  for (let skip = 0; skip <= 12 && skip <= body.length; skip += 1) {
    if (skip > 0 && /\p{L}/u.test(body[skip - 1] as string)) break;
    if (tryFrom(skip)) return true;
  }
  return false;
};

// The name's words truly run over the page edges: some page's body ENDS with its first words, each middle page's body
// holds only the next words (page furniture beside them is fine) and the last page's body STARTS with the rest. When
// judgedPages is given, the run is looked for at exactly those pages and no other.
const runsOverPages = (name: string, pages: readonly string[],
  bodyAt: (page: string) => string = (page) => pageBody(page).trim(),
  judgedPages?: readonly number[]): boolean => {
  const words = wordsOfName(name);
  if (words.length < 2) return false;
  const bodies = pages.map((page) => bodyAt(page).trim());
  const starts: number[] = [];
  if (judgedPages === undefined) {
    for (let start = 0; start < bodies.length; start += 1) starts.push(start);
  } else if (judgedPages.length >= 2) {
    starts.push(judgedPages[0] as number);
  }
  for (const start of starts) {
    const room = judgedPages === undefined
      ? Math.min(words.length, bodies.length - start, 4)
      : Math.min(words.length, judgedPages.length, 4);
    for (let parts = 2; parts <= room; parts += 1) {
      if (judgedPages !== undefined && parts !== judgedPages.length) continue;
      for (const sizes of compositions(words.length, parts)) {
        const chunks = chunksOf(words, sizes).map((chunk) => chunk.split(' '));
        const bodyOf = (at: number): string =>
          bodies[judgedPages === undefined ? start + at : judgedPages[at] as number] ?? '';
        const firstPage = bodyOf(0);
        const endPattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${namePartPattern(chunks[0] as string[])}[^\\p{L}\\p{N}]{0,12}$`, 'iu');
        if (!endPattern.test(firstPage)) continue;
        let ok = true;
        for (let at = 1; at < parts - 1; at += 1) {
          const middle = bodyOf(at);
          const holdsOnly = new RegExp(`^[^\\p{L}\\p{M}\\p{N}]{0,12}${namePartPattern(chunks[at] as string[])}[^\\p{L}\\p{M}\\p{N}]{0,12}$`, 'iu');
          if (!holdsOnly.test(middle)) { ok = false; break; }
        }
        if (!ok) continue;
        const lastBody = bodyOf(parts - 1);
        if (bodyStartsName(lastBody, chunks[parts - 1] as string[])) return true;
      }
    }
  }
  return false;
};

interface Stats {
  pages: number;
  mainExactPages: number;
}

// A page body for the extra-hiding allowance: only the known furniture lines (a page number, an annexure stamp,
// TRUE COPY, CONTD) are dropped, so a short all-caps line such as "K." or "K. B." is read as a name word.
const extraFurnitureLine = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed === '' || !/\p{L}/u.test(trimmed)) return true;
  if (/^annexure\s+[a-z]{0,2}[-\u2013]?\s*\d{1,4}[a-z]?\.?$/iu.test(trimmed)) return true;
  if (/^[-\u2013(]?\s*(?:page|pg\.?|p\.?)?\s*(?:no\.?)?\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?\s*[-\u2013)\]]?$/iu.test(trimmed)) {
    return true;
  }
  return /^(?:true\s*copy|contd\.?|continued)$/iu.test(trimmed);
};
const allowanceBody = (text: string): string =>
  text.split('\n').filter((line) => !extraFurnitureLine(line)).join('\n').trim();

// The words of a page's body that are not page furniture, with their offsets in the original page text.
const bodyWordSpots = (text: string): { word: string; start: number; end: number }[] => {
  const spots: { word: string; start: number; end: number }[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    if (!extraFurnitureLine(line)) {
      for (const match of line.matchAll(WORD)) {
        const start = offset + (match.index ?? 0);
        spots.push({ word: match[0], start, end: start + match[0].length });
      }
    }
    offset += line.length + 1;
  }
  return spots;
};

// Extra hiding is allowed only where a registered name's words truly run over the page edges: page 1's body ends
// with its first words, each middle page's body holds only the next words beside furniture, the last page's body
// starts with the rest. Every other paper gets main's answer.
const isAllowedExtraHiding = (paper: Paper): boolean =>
  paper.names.some((name) => runsOverPages(name, paper.pages, allowanceBody));

const checkPaper = (paper: Paper, index: number, stats?: Stats): Failure | null => {
  const map = mapOf(paper.names);
  const doc = docOf(paper.pages);
  const fresh = maskDocument(doc as never, map, []);
  const old = maskDocumentAtMain(doc as never, map, []);
  const checks: string[] = [];
  const detail: string[] = [];

  // 1. No place main hid a name is sent readable here: every place in the original text that main replaced by that
  //    name's token is covered by a token of this branch's masking at the same place, page by page.
  for (const name of paper.names) {
    const tokens = tokensIn(map, name);
    if (tokens.length === 0) continue;
    let reported = false;
    for (let at = 0; at < paper.pages.length && !reported; at += 1) {
      const original = paper.pages[at] ?? '';
      const mainSpans = tokenSpansOf(original, old.pages[at]?.text ?? '');
      const headSpans = tokenSpansOf(original, fresh.pages[at]?.text ?? '');
      if (mainSpans === null || headSpans === null) {
        // A masked page that cannot be read against its original text: fall back to the page set for this name.
        const mainHid = tokens.some((token) => old.pages.some((page) => page.text.includes(token)));
        const headHid = tokens.some((token) => fresh.pages.some((page) => page.text.includes(token)));
        if (mainHid && !headHid && fresh.unmaskedHits.length === 0) {
          checks.push('name-readable');
          detail.push(`main hid "${name}" and this branch sends it readable`);
          reported = true;
        }
        continue;
      }
      for (const span of mainSpans) {
        if (!tokens.includes(span.token)) continue;
        const core = coreOf(original, span);
        if (core.end <= core.start) continue;
        if (coveredBy(headSpans, core.start, core.end)) continue;
        if (fresh.unmaskedHits.length === 0) {
          checks.push('name-readable');
          detail.push(`page ${String(at + 1)}: main hid "${original.slice(core.start, core.end)}" for "${name}" and this branch sends it readable`);
          reported = true;
        }
        break;
      }
    }
  }

  // 1b. Every word main hid is still hidden at its own place: each word inside a span main's tokens replaced is covered
  //     by a token of this branch's masking at the same character offsets on that page.
  for (let at = 0; at < paper.pages.length; at += 1) {
    const original = paper.pages[at] ?? '';
    const mainSpans = tokenSpansOf(original, old.pages[at]?.text ?? '');
    const headSpans = tokenSpansOf(original, fresh.pages[at]?.text ?? '');
    if (mainSpans === null || headSpans === null) continue;
    for (const span of mainSpans) {
      const core = coreOf(original, span);
      if (core.end <= core.start) continue;
      const held = original.slice(core.start, core.end);
      for (const match of held.matchAll(WORD)) {
        const start = core.start + (match.index ?? 0);
        const end = start + match[0].length;
        if (coveredBy(headSpans, start, end)) continue;
        if (fresh.unmaskedHits.length > 0) continue;
        checks.push('word-readable');
        detail.push(`page ${String(at + 1)}: main hid the word "${match[0]}" at offset ${String(start)} and this branch sends it readable`);
      }
    }
  }

  // 1c. Extra hiding: every stretch this branch hides where main left a word readable must be exactly the words of
  //     ONE registered name, in order (page furniture aside), carried by that party's token, with every page of the
  //     paper restored in full, and HEAD must not refuse a paper main accepted. Any other extra hiding fails.
  {
    interface ExtraPiece {
      page: number;
      token: string;
      words: string[];
      first: number;
      last: number;
      extra: boolean;
    }
    interface ExtraStretch {
      token: string;
      pages: number[];
      words: string[];
      endPage: number;
      last: number;
      extra: boolean;
    }
    const nameWordsOf = (entry: { original: string }): string[] =>
      (entry.original.match(WORD) ?? []).map((word) => compareForm(word));
    const isPrefixOf = (token: string, prefix: readonly string[]): boolean =>
      map.entries.some((entry) => {
        if (entry.token !== token) return false;
        const words = nameWordsOf(entry);
        return words.length >= prefix.length && prefix.every((word, at) => word === words[at]);
      });
    const pieces: ExtraPiece[] = [];
    const allSpots: { word: string }[] = [];
    const pageFirstSpot: number[] = [];
    let base = 0;
    for (let at = 0; at < paper.pages.length; at += 1) {
      const original = paper.pages[at] ?? '';
      const spots = bodyWordSpots(original);
      pageFirstSpot.push(base);
      allSpots.push(...spots);
      const mainSpans = tokenSpansOf(original, old.pages[at]?.text ?? '');
      const headSpans = tokenSpansOf(original, fresh.pages[at]?.text ?? '');
      if (mainSpans === null || headSpans === null) {
        checks.push('extra-hiding');
        detail.push(`page ${String(at + 1)}: a masked page cannot be walked against its original text`);
      } else {
        for (const span of headSpans) {
          const core = coreOf(original, span);
          if (core.end <= core.start) continue;
          const words: string[] = [];
          const ids: number[] = [];
          let extra = false;
          let unplaced = false;
          for (const match of original.slice(core.start, core.end).matchAll(WORD)) {
            const start = core.start + (match.index ?? 0);
            const end = start + match[0].length;
            words.push(compareForm(match[0]));
            if (!coveredBy(mainSpans, start, end)) extra = true;
            const id = spots.findIndex((spot) => spot.start === start && spot.end === end);
            if (id < 0) unplaced = true;
            else ids.push(id);
          }
          if (words.length === 0) {
            // A token hiding only digits or punctuation where main hid nothing is extra hiding too.
            if (!coveredBy(mainSpans, core.start, core.end)) {
              checks.push('extra-hiding');
              detail.push(`page ${String(at + 1)}: this branch hides "${original.slice(span.start, span.end)}" where main hid nothing there`);
            }
            continue;
          }
          if (unplaced) {
            checks.push('extra-hiding');
            detail.push(`page ${String(at + 1)}: cannot place the hidden stretch ${JSON.stringify(words.join(' '))} among the page's body words`);
            continue;
          }
          pieces.push({
            page: at, token: span.token, words, extra,
            first: base + Math.min(...ids), last: base + Math.max(...ids),
          });
        }
      }
      base += spots.length;
    }
    // Join the pieces of one name cut over page edges: same token, consecutive pages, the name's words next to each
    // other in order once page furniture is set aside, and the joined words still the beginning of one registered
    // name of that token. The pieces are strictly adjacent; only the last piece on the last page may have a title or
    // up to two initials from the top of that page before its words.
    const gapIsPrefix = (from: number, to: number): boolean => {
      let initials = 0;
      for (let at = from; at < to; at += 1) {
        const word = allSpots[at]?.word ?? '';
        if (knownTitle(word)) continue;
        const letters = word.match(/\p{L}/gu) ?? [];
        if (letters.length === 1 && /^[\p{L}\p{M}]+$/u.test(word)) {
          initials += 1;
          if (initials <= 2) continue;
        }
        return false;
      }
      return true;
    };
    const piecesJoin = (prev: ExtraStretch, piece: ExtraPiece): boolean => {
      if (piece.first === prev.last + 1) return true;
      if (piece.page !== paper.pages.length - 1) return false;
      if (prev.last + 1 !== pageFirstSpot[piece.page]) return false;
      return piece.first > prev.last + 1 && gapIsPrefix(prev.last + 1, piece.first);
    };
    const stretches: ExtraStretch[] = [];
    for (const piece of pieces) {
      const prev = stretches[stretches.length - 1];
      const joined = prev === undefined ? [] : [...prev.words, ...piece.words];
      if (prev !== undefined && prev.token === piece.token && piece.page > prev.endPage
        && piecesJoin(prev, piece) && isPrefixOf(piece.token, joined)) {
        prev.words.push(...piece.words);
        prev.pages.push(piece.page);
        prev.endPage = piece.page;
        prev.last = piece.last;
        prev.extra ||= piece.extra;
      } else {
        stretches.push({
          token: piece.token, pages: [piece.page], words: [...piece.words], endPage: piece.page, last: piece.last,
          extra: piece.extra,
        });
      }
    }
    const sameWords = (left: string[], right: string[]): boolean =>
      left.length === right.length && left.every((word, at) => word === right[at]);
    const extraStretches = stretches.filter((stretch) => stretch.extra);
    for (const stretch of extraStretches) {
      const pageLabel = stretch.pages.map((at) => String(at + 1)).join(', ');
      const named = map.entries.filter((entry) => sameWords(nameWordsOf(entry), stretch.words));
      const mine = named.filter((entry) => entry.token === stretch.token);
      if (named.length === 0) {
        checks.push('extra-hiding');
        detail.push(`page ${pageLabel}: this branch hides "${stretch.words.join(' ')}" where main left it readable, and that is not exactly the words of one registered name`);
      } else if (mine.length === 0) {
        checks.push('extra-hiding');
        detail.push(`page ${pageLabel}: this branch hides "${stretch.words.join(' ')}" with ${stretch.token}, not the token of "${(named[0] as { original: string }).original}"`);
      } else if (!mine.some((entry) => runsOverPages(entry.original, paper.pages, allowanceBody, stretch.pages))) {
        checks.push('extra-hiding');
        detail.push(`page ${pageLabel}: this branch hides "${stretch.words.join(' ')}" beyond main where the name's words do not run over the page edges`);
      }
    }
    if (extraStretches.length > 0) {
      if (!isAllowedExtraHiding(paper)) {
        checks.push('extra-hiding');
        detail.push('this branch hides words main sent readable outside the two allowed shapes');
      }
      // Every page of a paper with extra hiding restores in full: unmasking the masked page gives back every word of
      // the original page in order, and each token's replacement holds the words it stood for.
      for (let at = 0; at < paper.pages.length; at += 1) {
        const original = paper.pages[at] ?? '';
        const masked = fresh.pages[at]?.text ?? '';
        const spans = tokenSpansOf(original, masked);
        if (spans === null) {
          checks.push('restore-worse');
          detail.push(`page ${String(at + 1)}: this branch's masked page cannot be read back against its original text`);
          break;
        }
        let bad = false;
        for (const span of spans) {
          const replaced = original.slice(span.start, span.end).trim();
          if (replaced === '') continue;
          const entries = fresh.map.entries.filter((entry) => entry.token === span.token);
          if (!entries.some((entry) => compareForm(entry.original ?? '').includes(compareForm(replaced)))) {
            checks.push('restore-worse');
            detail.push(`page ${String(at + 1)}: this branch hides "${replaced}" under ${span.token} and unmask drops it`);
            bad = true;
            break;
          }
        }
        if (bad) break;
        // unmask puts each token back as its party's name: the page equals its original text with every hidden
        // stretch replaced by that name.
        let expected = '';
        let cursor = 0;
        for (const span of [...spans].sort((left, right) => left.start - right.start)) {
          expected += original.slice(cursor, span.start);
          const entry = fresh.map.entries.find((candidate) => candidate.token === span.token);
          expected += entry?.original ?? span.token;
          cursor = span.end;
        }
        expected += original.slice(cursor);
        const restored = unmask(masked, fresh.map);
        if (restored !== expected) {
          checks.push('restore-worse');
          detail.push(`page ${String(at + 1)}: unmasking this branch's page does not give back the original text with the hidden stretches restored`);
          break;
        }
      }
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

  // 3. No refusal of a paper main did not refuse, unless a registered name's words truly run over the pages: the first
  //    page's body ends with its first words, each middle page's body holds only the next words and the last page's
  //    body starts with the rest.
  if (fresh.unmaskedHits.length > 0 && old.unmaskedHits.length === 0) {
    const spans = paper.names.some((name) => runsOverPages(name, paper.pages));
    if (!spans) {
      checks.push('new-refusal');
      detail.push(`main accepted, this branch refuses with ${JSON.stringify(fresh.unmaskedHits)}`);
    }
  }

  // 4. Restore is never worse than main's: on every page where main gives its whole text back (unmasking its masked
  //    page answers every word of the original), this branch drops none of that page's text either. The count of
  //    those pages is reported in the default run.
  for (let at = 0; at < paper.pages.length; at += 1) {
    const original = paper.pages[at] ?? '';
    if (stats !== undefined) stats.pages += 1;
    const mainDropped = droppedTextOf(original, old.pages[at]?.text ?? '', old.map);
    if (mainDropped !== null) continue;
    if (stats !== undefined) stats.mainExactPages += 1;
    const headDropped = droppedTextOf(original, fresh.pages[at]?.text ?? '', fresh.map);
    if (headDropped !== null) {
      checks.push('restore-worse');
      detail.push(`page ${String(at + 1)}: main restores "${headDropped}" and this branch drops it`);
      break;
    }
  }

  if (checks.length === 0) return null;
  return { ...paper, checks: [...new Set(checks)], detail, index } as Failure & { index: number };
};

const failureMarkdown = (failures: (Failure & { index?: number })[], stats?: Stats): string => {
  const lines: string[] = ['# Seeded comparison findings', ''];
  if (stats !== undefined) {
    const byCheck = new Map<string, number>();
    for (const failure of failures) for (const check of failure.checks) byCheck.set(check, (byCheck.get(check) ?? 0) + 1);
    lines.push(`Pages where main gives its whole text back: ${String(stats.mainExactPages)} of ${String(stats.pages)}.`);
    lines.push('');
    lines.push('Papers failing, by check:');
    for (const [check, total] of [...byCheck].sort((left, right) => left[0].localeCompare(right[0]))) {
      lines.push(`- ${check}: ${String(total)}`);
    }
    lines.push('');
  }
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
    const stats: Stats = { pages: 0, mainExactPages: 0 };
    const failures: Failure[] = [];
    for (let index = 0; index < count; index += 1) {
      const paper = paperAt(index, random, cuts);
      const failure = checkPaper(paper, index, stats);
      if (failure) {
        (failure as Failure & { index?: number }).index = index;
        failures.push(failure);
      }
    }
    if (process.env.PEL_SEED_N === undefined) {
      console.log(`pages where main gives its whole text back: ${String(stats.mainExactPages)} of ${String(stats.pages)}`);
    }
    if (failures.length > 0 && process.env.PEL_SEED_DUMP) {
      writeFileSync(process.env.PEL_SEED_DUMP, failureMarkdown(failures, stats));
    }
    expect(failures).toEqual([]);
  });

  // Fixed papers: the same checks on named inputs, compared place by place with main.
  it('checks the fixed papers place by place against main', () => {
    const stats: Stats = { pages: 0, mainExactPages: 0 };
    const failures: Failure[] = [];
    FIXED_PAPERS.forEach((paper, index) => {
      const failure = checkPaper(paper, index, stats);
      if (failure) {
        (failure as Failure & { index?: number }).index = index;
        failures.push(failure);
      }
    });
    if (failures.length > 0 && process.env.PEL_SEED_DUMP) {
      writeFileSync(process.env.PEL_SEED_DUMP, failureMarkdown(failures, stats));
    }
    expect(failures).toEqual([]);
  });
});
