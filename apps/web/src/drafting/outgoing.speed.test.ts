// The whole send path over a long document answer stays quick as the answer and the map grow: the title before a
// name is read in a bounded window and a page line in one pass, and the entries of the map are checked in one pass
// over the text. A time at twice the input is compared with the time at the input, not with a fixed limit.
// Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withOutgoingHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const PARTIES = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' }];

const PARAGRAPHS = [
  'The tenant is Imran\nKhan and he paid rent to Smt. Mirel Tandakar on 4 May 2021.',
  'Imran Khan, Advocate. Will King signed the deed before Judge Rovan Selk in Court No. 3.',
  'The deponent met Dr. Balmir Qoshelle and his son, Rovan Selk, at the office of the Municipality.',
  'She said will sign the deed and may attend the hearing fixed on 12 July 2022 at 11:00 a.m.',
  'Notice was served on Smt. Sunita Nagar, Shri Dev Gautam and the Service Tax Officer, Room 214.',
  'The account number 24110-12345 and the register entry through its Manager, Sona Verma, were read.',
  'A copy of the order dated 3 January 2020 runs from line 1 of the record to page 42 of the file.',
  'The landlord, Shri Kelvar Morvek, and the tenant, Smt. Tandakar, signed before the Notary Public.',
];
const PAGE_LINES = ['- 2 -', 'Page 3 of 12', 'pg. 4', 'no. 5', '6', '\u2013 7 \u2013'];

// An answer of about `length` characters: legal paragraphs, page lines, and "the account <number>" sentences on
// which the send path adds a hidden entry of the map.
const longAnswer = (length: number, accountSentences: number): string => {
  const parts: string[] = [];
  let written = 0;
  let turn = 0;
  while (written < length) {
    const piece = turn < accountSentences
      ? `The account ${String(100000000000 + turn * 7919)} was read in the matter.\n`
      : `${PARAGRAPHS[turn % PARAGRAPHS.length] as string}\n${PAGE_LINES[turn % PAGE_LINES.length] as string}\n`;
    parts.push(piece);
    written += piece.length;
    turn += 1;
  }
  return parts.join('').slice(0, length);
};

interface Built { ok: boolean; entries: number }
const sendOf = (definition: NonNullable<ReturnType<typeof ALL_DEFINITIONS['find']>>, answer: string): Built => {
  const question = definition.questions.find((item) => (item.kind ?? 'text') === 'text')!;
  const matter: MatterBodyV1 = { ...emptyMatter(), parties: PARTIES, docAnswers: { [question.key]: answer } };
  const request = { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
    matter, context: [], authorities: [] };
  const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), definition, matter);
  const built = buildOutgoing('model', request as never, map);
  return { ok: built.ok, entries: map.entries.length };
};

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

describe('the send path over a long document answer', () => {
  it('hides the names of a long answer and its time grows with the input, not past a fixed limit', () => {
    const definition = ALL_DEFINITIONS.find((entry) =>
      entry.questions.some((question) => (question.kind ?? 'text') === 'text'));
    expect(definition).toBeDefined();
    const answer = longAnswer(32000, 336);
    expect(answer.length).toBe(32000);
    expect(answer.includes('The account 100000000000 was read')).toBe(true);
    const small = longAnswer(16000, 168);
    expect(small.length).toBe(16000);

    const twice = sendOf(definition!, answer);
    expect(twice.ok).toBe(true);
    expect(twice.entries).toBeGreaterThan(336);
    const once = sendOf(definition!, small);
    expect(once.ok).toBe(true);
    expect(once.entries).toBeGreaterThan(168);

    // Warm up, then best of three at each size.
    sendOf(definition!, answer);
    sendOf(definition!, small);
    const t1 = bestOf(3, () => { sendOf(definition!, small); });
    const t2 = bestOf(3, () => { sendOf(definition!, answer); });
    expect(t2).toBeLessThan(5000);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
  }, 30000);
});
