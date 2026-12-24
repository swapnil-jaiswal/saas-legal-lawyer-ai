// The added long-number entries on the request map: what leaves is a token, what returns is the same text.
import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { docAnswerLines } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { withOutgoingHidden, withRequestHidden, withRequestHiddenBase } from './docAnswerNames';
import { buildOutgoing } from './outgoing';
import { extractMaskMap } from './runExtract';
import { runExtract } from './runExtract';
import { runSection } from './runSection';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

const mapOf = (): MaskMap => buildMaskMapFromParties([
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [] },
  { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [] },
] as never);

const revisionOf = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});
const extractOf = (text: string): Record<string, unknown> => ({
  task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text,
});

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties,
  maskDeep: K.maskDeep,
  unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding,
  groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers,
  stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const matter = (text = 'The deposit into account 123456789012 was made.'): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: text,
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [party('pa', 1, 'Zorvan Quillfeather', 'petitioner'), party('pb', 2, 'Mirel Tandakar', 'respondent')],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  facts: [{ id: 'f1', text, source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
});

describe('long private numbers on the request map', () => {
  it('sends a token for a long account number, a card number and Devanagari digits, and restores exactly', () => {
    const text = 'Pay to account 987654321012, card 4111 1111 1111 1111, and account १२३४५६७८९.';
    const request = revisionOf(text);
    const map = withOutgoingHidden(mapOf(), null, emptyMatter(), text, request);
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('987654321012');
    expect(built.body.json).not.toContain('4111');
    expect(built.body.json).not.toContain('१२३४५६७८९');
    const parsed = JSON.parse(built.body.json) as Record<string, unknown>;
    expect(unmaskDeep(parsed, map)).toEqual(request);
  });

  it('sends the deposit text with the amount readable when it has no cue', () => {
    // Positive evidence only: the Rs deposit has no account, card or identity word.
    const text = 'The deposit of Rs. 250000000 was made. Later 250000000 was returned.';
    const request = revisionOf(text);
    const mainMap = withRequestHiddenBase(mapOf(), null, emptyMatter(), request);
    const map = withRequestHidden(mapOf(), null, emptyMatter(), request);
    expect(map).toEqual(mainMap);
    const mainBuilt = buildOutgoing('model', request as never, mainMap);
    const built = buildOutgoing('model', request as never, map);
    expect(mainBuilt.ok).toBe(true);
    expect(built.ok).toBe(true);
    if (built.ok && mainBuilt.ok) expect(built.body.json).toBe(mainBuilt.body.json);
    if (built.ok) expect(built.body.json).toContain('Later 250000000 was returned');
  });

  it('leaves a fact id or matter id ending in 12 digits unchanged in the built body', () => {
    const request = revisionOf('The account 123456789012 was noted.');
    request.matterId = '888888888888';
    const paragraphs = (request.current as { paragraphs: Record<string, unknown>[] }).paragraphs;
    (paragraphs[0] as Record<string, unknown>).factIds = ['999999999999'];
    const map = withRequestHidden(mapOf(), null, emptyMatter(), request);
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const parsed = JSON.parse(built.body.json) as { matterId: string; current: { paragraphs: { factIds: string[] }[] } };
    expect(parsed.matterId).toBe('888888888888');
    expect(parsed.current.paragraphs[0]?.factIds).toEqual(['999999999999']);
    expect(built.body.json).not.toContain('The account 123456789012 was noted');
    expect(unmaskDeep(parsed, map)).toEqual(request);
  });

  it('keeps search and fragment output unchanged for a text holding a 12-digit number', () => {
    const query = 'Find account 123456789012 in the file';
    const search = buildOutgoing('search', { query, page: 0 }, mapOf());
    expect(search.ok).toBe(true);
    if (search.ok) expect(search.body.json).toBe(JSON.stringify({ query, page: 0 }));
    const docId = '123456789012';
    const fragment = buildOutgoing('fragment', { docId, query }, mapOf());
    expect(fragment.ok).toBe(true);
    if (fragment.ok) expect(fragment.body.json).toBe(JSON.stringify({ docId, query }));
  });

  it('previews, sends through runSection and restores the typed number in the saved paragraph', async () => {
    const m = matter();
    const def = definitionFor('petition');
    const request = S.buildSectionRequest({ m, matterId: MATTER_ID, sectionId: 'facts',
      instruction: null, requestId: 'id-preview', passageText: () => null });
    const previewMap = withRequestHidden(buildMaskMapFromParties(m.parties), def, m, request);
    const preview = buildOutgoing('model', request, previewMap);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.body.json).not.toContain('123456789012');
    const token = previewMap.entries.find((entry) => entry.original.includes('123456789012'))?.token;
    expect(token).toBeDefined();
    const sent: string[] = [];
    const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 10, outputTokens: 5, costMicroUsd: 1 };
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: `The payment of ${token as string} was made.`, factIds: ['f1'] }],
          questions: [] }, truncated: false, usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const result = await runSection({ matterId: MATTER_ID, matter: m, sectionId: 'facts' as M.SectionId,
      instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null, body: preview.body, request } as never, deps);
    if (!result.ok) throw new Error(result.code);
    const saved = result.matter.sections.facts?.revisions.at(-1)?.paragraphs ?? [];
    expect(saved.map((p) => p.text)).toContain('The payment of 123456789012 was made.');
    expect(sent[0]).toBe(preview.body.json);
    expect(JSON.stringify(saved)).not.toContain('[[PARTY_');
  });

  it('extracts a fact quoting a 12-digit number with no question and restores the number', async () => {
    const pasted = 'The deposit into account 123456789012 was made.';
    const m: M.MatterBodyV1 = { ...matter(''), impugnedOrder: { text: pasted, date: '', authority: '', reference: '' },
      bareFacts: '', facts: [] };
    const register = buildMaskMapFromParties(m.parties);
    const map = extractMaskMap(m, register, maskDeep);
    const token = map.entries.find((entry) => entry.original.includes('123456789012'))?.token;
    expect(token).toBeDefined();
    const output = { facts: [{ text: `The deposit into account ${token as string} was made.`,
      quote: `The deposit into account ${token as string} was made` }], chronology: [], questions: [] };
    const usage = { model: 'light-model', promptVersion: 'e3', inputTokens: 8, outputTokens: 4, costMicroUsd: 1 };
    const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      const req = JSON.parse(body.json) as { task: 'extract'; requestId: string };
      return { ok: true, data: { task: req.task, requestId: req.requestId, output, truncated: false, usage,
        drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const result = await runExtract({ matterId: MATTER_ID, matter: m }, deps);
    if (!result.ok) throw new Error(result.code);
    const fact = result.matter.facts.at(-1);
    expect(fact?.text).toBe('The deposit into account 123456789012 was made.');
    expect(fact?.quote).toBe('The deposit into account 123456789012 was made');
    expect(result.matter.questions.some((q) => q.text.includes('Please confirm'))).toBe(false);
    expect(result.addedQuestions).toBe(0);
  });

  it('sends distinct account numbers through withRequestHidden and buildOutgoing with linear growth', () => {
    const runOf = (count: number): number => {
      const numbers = Array.from({ length: count }, (_, index) => String(100000001 + index));
      const text = `The list: ${numbers.map((number) => `account ${number}`).join(', ')} was noted.`;
      const request = extractOf(text);
      const base = mapOf();
      const started = performance.now();
      const map = withRequestHidden(base, null, emptyMatter(), request);
      const built = buildOutgoing('model', request as never, map);
      const elapsed = performance.now() - started;
      expect(built.ok).toBe(true);
      expect(map.entries.length).toBe(base.entries.length + count);
      if (built.ok) {
        expect(built.body.json).not.toContain(numbers[0] as string);
        expect(built.body.json).not.toContain(numbers[count - 1] as string);
      }
      return elapsed;
    };
    runOf(20);
    const best = (count: number): number => Math.min(runOf(count), runOf(count), runOf(count));
    const t1 = best(200);
    const t2 = best(400);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
    expect(t2).toBeLessThan(5000);
  }, 30_000);

  it('sends a 32,000-character document answer with distinct numbers through the send path with linear growth', () => {
    const definition = definitionFor('substitution_application');
    if (definition === null) throw new Error('substitution_application definition is missing');
    const docTextOf = (length: number): { text: string; first: string } => {
      const parts: string[] = [];
      let size = 0;
      let index = 0;
      const first = String(100000000000);
      while (size < length) {
        const sentence = `The applicant deposited into account ${String(100000000000 + index)} with the registry and the receipt was signed by the clerk. `;
        parts.push(sentence);
        size += sentence.length;
        index += 1;
      }
      return { text: parts.join('').slice(0, length), first };
    };
    const runOf = (length: number): number => {
      const { text, first } = docTextOf(length);
      const answers: DocAnswers = { legal_representatives: text };
      const request = {
        task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
        docType: 'substitution_application', matter: { answers: docAnswerLines(definition, answers) },
        context: [], authorities: [],
      };
      const m: M.MatterBodyV1 = { ...emptyMatter(), docAnswers: answers };
      const started = performance.now();
      const map = withOutgoingHidden(mapOf(), definition, m, null);
      const built = buildOutgoing('model', request as never, map);
      const elapsed = performance.now() - started;
      expect(built.ok).toBe(true);
      if (built.ok) expect(built.body.json).not.toContain(first);
      return elapsed;
    };
    runOf(4000);
    const best = (length: number): number => Math.min(runOf(length), runOf(length), runOf(length));
    const t1 = best(16000);
    const t2 = best(32000);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
    expect(t2).toBeLessThan(5000);
  }, 30_000);

  it('hides a 16-digit card number whole and removes all 16 digits from the outgoing text', () => {
    const request = revisionOf('Card 4111 1111 1111 1111 was used.');
    const map = withOutgoingHidden(mapOf(), null, emptyMatter(), null, request);
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('4111');
    expect(built.body.json).not.toContain('1111');
    const withoutTokens = built.body.json.replace(/\[\[PARTY_\d+\]\]/g, '');
    expect(withoutTokens).not.toMatch(/[0-9०-९]{4,}/);
    expect((built.body.json.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBeGreaterThan(0);
    const parsed = JSON.parse(built.body.json) as Record<string, unknown>;
    expect(unmaskDeep(parsed, map)).toEqual(request);
  });

  it('hides an Aadhaar number and the phone or second Aadhaar right after it whole', () => {
    const cases = [
      { text: 'Aadhaar 2345 6789 1123 51234 56789 was noted.', gone: ['56789', '2345'] },
      { text: 'Aadhaar 2345 6789 1123 3456 7890 2234 was noted.', gone: ['2234', '3456'] },
    ];
    for (const { text, gone } of cases) {
      const request = revisionOf(text);
      const mainMap = withRequestHiddenBase(mapOf(), null, emptyMatter(), request);
      const map = withRequestHidden(mapOf(), null, emptyMatter(), request);
      const mainBuilt = buildOutgoing('model', request as never, mainMap);
      const built = buildOutgoing('model', request as never, map);
      expect(mainBuilt.ok).toBe(true);
      expect(built.ok).toBe(true);
      if (!built.ok || !mainBuilt.ok) return;
      for (const digits of gone) expect(built.body.json, text).not.toContain(digits);
      expect(unmaskDeep(JSON.parse(built.body.json), map)).toEqual(request);
    }
  });

  it('keeps numbers beside account of, into account, on account, आधार पर, currency and case words as typed', () => {
    const kept = [
      'He paid on account of 250000000 paid.',
      'On account of Rs 123456789 paid.',
      'He paid on account of delay of 123456789 days.',
      'Taking into account Writ Petition No. 123456789 of 2020.',
      'Credit card dues of Rs 250000000 were claimed.',
      'A customer paid 250000000 rupees.',
      'आधार पर 150000000 रुपये दिए गए।',
    ];
    for (const text of kept) {
      const request = revisionOf(text);
      const mainMap = withRequestHiddenBase(mapOf(), null, emptyMatter(), request);
      const map = withRequestHidden(mapOf(), null, emptyMatter(), request);
      const mainBuilt = buildOutgoing('model', request as never, mainMap);
      const built = buildOutgoing('model', request as never, map);
      expect(mainBuilt.ok).toBe(true);
      expect(built.ok).toBe(true);
      if (built.ok && mainBuilt.ok) expect(built.body.json, text).toBe(mainBuilt.body.json);
    }
  });

  it('restores two spellings of one number exactly through withRequestHidden and buildOutgoing', () => {
    const cases = [
      'The account 123456789 and १२३४५६७८९ were noted.',
      'The account 12345-67890123 and 1234567890123 were noted.',
    ];
    for (const text of cases) {
      const request = revisionOf(text);
      const map = withRequestHidden(mapOf(), null, emptyMatter(), request);
      expect(map.entries.filter((entry) => entry.hidden === true)).toHaveLength(2);
      const built = buildOutgoing('model', request as never, map);
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      expect(built.body.json).not.toContain('123456789');
      expect(built.body.json).not.toContain('१२३४५६७८९');
      const parsed = JSON.parse(built.body.json) as Record<string, unknown>;
      expect(unmaskDeep(parsed, map)).toEqual(request);
    }
  });
});

// ---- generated inputs: the request map with long numbers and their spellings ----------------------------------
const FIRST = ['Imran', 'Kelvar', 'Salma', 'Orvek', 'Mirel', 'Zorvan', 'Rovan', 'Dravell', 'Harvind', 'Meenakshi'];
const LAST = ['Khan', 'King', 'Service', 'Tax', 'Nagar', 'Gautam', 'Tandakar', 'Selk', 'Quillfeather', 'Morvek'];
const TOKEN_AT = /^\[\[PARTY_\d+\]\]/;

const matchesAt = (original: string, at: number, value: string): number | null => {
  let oi = at;
  let vi = 0;
  while (vi < value.length) {
    const char = value[vi] as string;
    if (/\s/.test(char)) {
      let run = 0;
      while (vi + run < value.length && /\s/.test(value[vi + run] as string)) run += 1;
      if (oi >= original.length || !/\s/.test(original[oi] as string)) return null;
      while (oi < original.length && /\s/.test(original[oi] as string)) oi += 1;
      vi += run;
      continue;
    }
    const other = original[oi];
    const ascii = (c: string): string => {
      const code = c.charCodeAt(0);
      return code >= 0x966 && code <= 0x96f ? String.fromCharCode(code - 0x966 + 0x30) : c;
    };
    if (other === undefined) return null;
    if (other !== char && !(/[0-9०-९]/.test(char) && /[0-9०-९]/.test(other)
      && ascii(char) === ascii(other))) return null;
    oi += 1;
    vi += 1;
  }
  return oi;
};

const hiddenSpans = (original: string, masked: string, map: MaskMap): { start: number; end: number }[] | null => {
  const first = new Map<string, string>();
  for (const entry of map.entries) if (!first.has(entry.token)) first.set(entry.token, entry.original);
  const spans: { start: number; end: number }[] = [];
  let at = 0;
  let out = 0;
  while (at < original.length || out < masked.length) {
    if (at >= original.length || out >= masked.length) return null;
    if (masked.startsWith('[[PARTY_', out)) {
      const token = TOKEN_AT.exec(masked.slice(out))?.[0];
      if (token === undefined) return null;
      const value = first.get(token);
      if (value === undefined || value === '') return null;
      const end = matchesAt(original, at, value);
      if (end === null) return null;
      spans.push({ start: at, end });
      at = end;
      out += token.length;
      continue;
    }
    if (original[at] !== masked[out]) return null;
    at += 1;
    out += 1;
  }
  return spans;
};
const covers = (outer: { start: number; end: number }[], inner: { start: number; end: number }[]): boolean =>
  inner.every((span) => outer.some((held) => held.start <= span.start && held.end >= span.end));

const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const buildInput = (random: () => number, index: number): { names: string[]; text: string } => {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const first = pick(FIRST);
  const last = pick(LAST);
  const name = `${first} ${last}`;
  const other = `${pick(FIRST)} ${pick(LAST)}`;
  const mixed = (word: string): string => (index % 4 === 0 ? word.toUpperCase() : index % 4 === 1
    ? word.slice(0, 2).toUpperCase() + word.slice(2).toLowerCase()
    : index % 4 === 2 ? word[0]?.toLowerCase() + word.slice(1).toUpperCase() : word);
  const digit = (): string => String(Math.floor(random() * 10));
  const run = (length: number): string => Array.from({ length }, digit).join('');
  const grouped = (digits: string, width: number, sep: string): string => {
    const parts: string[] = [];
    for (let at = 0; at < digits.length; at += width) parts.push(digits.slice(at, at + width));
    return parts.join(sep);
  };
  const shapes = [
    `The tenant is ${first}\n${last} and he paid rent.`,
    `${name}\n${other}\n${name} signed the receipt.`,
    `${name}, Advocate. Will King signed the deed.`,
    `${name}, Advocate. May ${last} signed the deed.`,
    `Before the Judge. Will ${last} signed the deed.`,
    `He said will sign the deed with ${name}.`,
    `${mixed('service')} ${mixed('tax')} ${mixed('nagar')} ${mixed('gautam')} signed the deed.`,
    `Smt. ${name} through her father ${other} filed it, dated ${String(1 + Math.floor(random() * 28))}-04-2025.`,
    `Union of India through the Secretary, ${name}, dated 12 March 2026.`,
    `Smt. ${name} w/o ${other} r/o ${pick(LAST)} Nagar, through ${other}, paid on 01-04-2025.`,
    'He said will sign the deed.',
    'Will and May signed the deed.',
  ];
  const numbers = [
    `account ${run(12)} was written.`,
    `card ${grouped(run(16), 4, ' ')} was used.`,
    `card ${grouped(run(16), 4, '-')} was used.`,
    `the deposit of Rs. 1,23,45,789 was paid by ${grouped(run(12), 4, ' ')}.`,
    `amount ₹ ${run(10)} and account ${run(10)}.`,
    `repeated ${Array.from({ length: 3 }, () => run(4)).join(' ')} was noted.`,
    `dated 2025 and 2026 the page ${run(9)} was cited.`,
    `section ${run(9)} and khasra ${run(10)} were listed.`,
    `SCC ${run(9)} and Cri LJ ${run(10)} were cited.`,
    `W.P. ${run(9)}/2024 and No. ${run(9)} stay as printed.`,
    `Devanagari ${Array.from({ length: 12 }, () => '०१२३४५६७८९'[Math.floor(random() * 10)]).join('')} was written.`,
    `${grouped(run(12), 4, '-')} and ${grouped(run(15), 5, ' ')} were noted.`,
  ];
  return { names: [name], text: `${pick(shapes)} ${pick(numbers)} ${pick(numbers)}` };
};

const registerOf = (names: string[]): MaskMap => buildMaskMapFromParties(names.map((name, index) =>
  ({ id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [], description: '' })));

const NUMBER_AS_TYPED = /[0-9०-९](?:[ -]?[0-9०-९])*/gu;
const wordsOf = (text: string): string[] => text.split(NUMBER_AS_TYPED);

describe('long private numbers: 200 generated inputs', () => {
  it('hides every character the base map hides on generated text and restores the same text', () => {
    const random = rng(20261222);
    for (let index = 0; index < 200; index += 1) {
      const { names, text } = buildInput(random, index);
      const request = extractOf(text);
      const mainMap = withRequestHiddenBase(registerOf(names), null, emptyMatter(), request);
      const newMap = withRequestHidden(registerOf(names), null, emptyMatter(), request);
      const mainOut = maskDeep(request, mainMap) as { maskedText: string };
      const newOut = maskDeep(request, newMap) as { maskedText: string };
      if (findUnmasked(JSON.stringify(mainOut), mainMap).length > 0) continue;
      expect(findUnmasked(JSON.stringify(newOut), newMap)).toEqual([]);
      // The words come back as they do with the base map, and every number as the text has it.
      const back = (unmaskDeep(newOut, newMap) as { maskedText: string }).maskedText;
      expect(wordsOf(back)).toEqual(wordsOf((unmaskDeep(mainOut, mainMap) as { maskedText: string }).maskedText));
      expect(back.match(NUMBER_AS_TYPED)).toEqual(text.match(NUMBER_AS_TYPED));
      const mainSpans = hiddenSpans(text, mainOut.maskedText, mainMap);
      const newSpans = hiddenSpans(text, newOut.maskedText, newMap);
      expect(mainSpans).not.toBeNull();
      expect(newSpans).not.toBeNull();
      expect(covers(newSpans ?? [], mainSpans ?? [])).toBe(true);
    }
  }, 120_000);
});
