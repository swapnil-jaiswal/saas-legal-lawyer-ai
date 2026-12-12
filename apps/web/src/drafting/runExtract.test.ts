// Expects apps/web/src/drafting/runExtract.ts to export runExtract: RunExtract (contract.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExtractRequest, ModelResponse } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { BuildOutgoing, CallResult, DraftingCore, DraftingDeps, OutgoingBody, RunExtract } from '../contract';
import * as mod from './runExtract';

const runExtract: RunExtract = mod.runExtract;
const AT = '2026-12-13T10:00:00.000Z';
const PARTS = /zorvan|quillfeather|mirel|tandakar/i;

// Small faithful fakes of the core (whole-word, case-insensitive masking), so these tests judge runExtract alone.
const re = (s: string, f: string) => new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, f);
const deep = (v: unknown, f: (s: string) => string): unknown => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
const maskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => [...m.entries].sort((a, b) => b.original.length - a.original.length)
  .reduce((t, e) => t.replace(re(e.original, 'gi'), e.token), s)) as T;
const unmaskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => s.replace(/\[\[PARTY_\d+\]\]/g, (t) => m.entries.find((e) => e.token === t)?.original ?? t)) as T;
const findUnmasked = (t: string, m: MaskMap) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original);

const makeCore = () => ({
  buildMaskMapFromParties: vi.fn((ps: Pick<M.Party, 'id' | 'name' | 'aliases' | 'order'>[]): MaskMap => ({ entries: [...ps]
    .sort((a, b) => a.order - b.order).flatMap((p, i) => [p.name, ...p.aliases].filter((s) => s.trim()).map((original) => ({ original, token: `[[PARTY_${i + 1}]]` }))) })),
  maskDeep, unmaskDeep, findUnmasked: vi.fn(findUnmasked),
  buildSectionRequest: vi.fn<DraftingCore['buildSectionRequest']>(() => { throw new Error('not used by extract'); }),
  parseSectionOutput: vi.fn(() => null),
  parseExtractOutput: vi.fn((raw: unknown) => (raw && typeof raw === 'object' && Array.isArray((raw as M.ExtractOutput).facts) ? raw as M.ExtractOutput : null)),
  enforceGrounding: vi.fn<DraftingCore['enforceGrounding']>(() => ({ paragraphs: [], questions: [], dropped: [] })),
  groundExtraction: vi.fn<DraftingCore['groundExtraction']>((out, maskedInput, now, newId) => {
    const facts: M.Fact[] = []; const questions: M.Question[] = []; const chronology: M.ChronologyEntry[] = [];
    const ask = (text: string) => questions.push({ id: newId(), origin: 'extraction', sectionId: null, text, factKey: null, status: 'open', answer: null, createdAt: now, answeredAt: null });
    for (const f of out.facts) if (maskedInput.includes(f.quote)) facts.push({ id: newId(), text: f.text, source: 'impugned_order', status: 'proposed', quote: f.quote, createdAt: now });
    else ask(`Please confirm: ${f.text}`);
    for (const c of out.chronology) if (maskedInput.includes(c.quote)) chronology.push({ id: newId(), date: null, dateText: c.dateText, event: c.event, factIds: [], annexureId: null, quote: c.quote, status: 'proposed' });
    else ask(`Please confirm: ${c.event}`);
    for (const x of out.questions) ask(x.text);
    return { facts, chronology, questions };
  }),
  validateCiteMarkers: vi.fn((text: string) => ({ text, removed: [] as string[] })),
  stripUnlisted: vi.fn((text: string) => ({ text, removed: [], unmarked: [], blocking: 0 })),
  appendRevision: vi.fn<DraftingCore['appendRevision']>((m) => m),
  catalogue: [] as M.SectionSpec[],
});

const build: BuildOutgoing = (op, req, map) => {
  const json = JSON.stringify(maskDeep(req, map));
  if (map.entries.length === 0 || findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
  return { ok: true, body: { op, json } as unknown as OutgoingBody<typeof op> };
};

const party = (id: string, order: number, name: string, aliases: string[], role: M.PartyRole): M.Party => ({ id, role, order, name, aliases, description: '' });
const PARTIES = [party('pa', 1, 'Zorvan Quillfeather', ['Quillfeather'], 'petitioner'), party('pb', 2, 'Mirel Tandakar', [], 'respondent')];
const OLD_FACT: M.Fact = { id: 'f0', text: 'Zorvan Quillfeather owns the shop.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT };
const matter = (parties = PARTIES): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties,
  impugnedOrder: { text: 'ORDER: zorvan quillfeather shall vacate the shop within 7 days.', date: '2026-01-05', authority: 'Tehsildar', reference: 'R-1' },
  bareFacts: 'Mirel Tandakar sealed the shop on 2026-01-09.', facts: [OLD_FACT], chronology: [], annexures: [], interview: [], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] });

const OUTPUT: M.ExtractOutput = {
  facts: [{ text: '[[PARTY_1]] was told to vacate the shop.', quote: '[[PARTY_1]] shall vacate the shop' },
    { text: '[[PARTY_2]] took a bribe.', quote: '[[PARTY_2]] accepted money' }],
  chronology: [{ dateText: '9 January 2026', event: '[[PARTY_2]] sealed the shop', quote: '[[PARTY_2]] sealed the shop on 2026-01-09' }],
  questions: [{ text: 'When did [[PARTY_1]] receive the order?' }] };
const usage = { model: 'light-model', promptVersion: 'e3', inputTokens: 80, outputTokens: 40, costMicroUsd: 4 };

const setup = (o: { output?: unknown; answer?: CallResult<ModelResponse> } = {}) => {
  const sent: string[] = []; let n = 0;
  const call = vi.fn(async (b: OutgoingBody<'model'>) => {
    sent.push(b.json);
    const req = JSON.parse(b.json) as ExtractRequest;
    return o.answer ?? { ok: true as const, data: { task: req.task, requestId: req.requestId, output: o.output ?? OUTPUT, truncated: false, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const core = makeCore();
  const deps: DraftingDeps = { client: { call }, build, core, now: () => AT, newId: () => `id-${++n}` };
  return { deps, core, call, sent };
};
const input = (m: M.MatterBodyV1) => ({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m });

afterEach(() => vi.restoreAllMocks());

describe('runExtract', () => {
  it('an empty register is unmasked_name and makes no call', async () => {
    const { deps, call } = setup();
    expect(await runExtract(input(matter([])), deps)).toMatchObject({ ok: false, code: 'unmasked_name' });
    expect(call).not.toHaveBeenCalled();
  });

  it('sends one extract body with the pasted order and bare facts, masked, and nothing else', async () => {
    const { deps, sent } = setup();
    await runExtract(input(matter()), deps);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(PARTS);
    const req = JSON.parse(sent[0] ?? '{}') as ExtractRequest;
    expect(Object.keys(req).sort()).toEqual(['maskedText', 'matterId', 'requestId', 'task']);
    expect(req.task).toBe('extract');
    expect(req.maskedText).toContain('[[PARTY_1]] shall vacate the shop');
    expect(req.maskedText).toContain('[[PARTY_2]] sealed the shop on 2026-01-09');
  });

  it('grounds the answer against the same masked input that was sent', async () => {
    const { deps, core, sent } = setup();
    await runExtract(input(matter()), deps);
    const [out, maskedInput] = core.groundExtraction.mock.calls[0] ?? [];
    expect(maskedInput).toBe((JSON.parse(sent[0] ?? '{}') as ExtractRequest).maskedText);
    expect(JSON.stringify(out)).toContain('[[PARTY_2]]');
  });

  it('a quote that is not verbatim becomes a question, never a fact', async () => {
    const { deps } = setup();
    const r = await runExtract(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(JSON.stringify(r.matter.facts)).not.toContain('bribe');
    expect(r.matter.questions.map((x) => x.text)).toContain('Please confirm: Mirel Tandakar took a bribe.');
    expect(r.addedQuestions).toBe(2);
  });

  it('adds everything as proposed, with real names and no tokens, keeping what was there', async () => {
    const { deps } = setup();
    const r = await runExtract(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.facts[0]).toEqual(OLD_FACT);
    const added = r.matter.facts.slice(1);
    expect(added.map((f) => f.text)).toEqual(['Zorvan Quillfeather was told to vacate the shop.']);
    expect([...added, ...r.matter.chronology].every((x) => x.status === 'proposed')).toBe(true);
    expect(r.matter.chronology.map((c) => c.event)).toEqual(['Mirel Tandakar sealed the shop']);
    expect(JSON.stringify(r.matter)).not.toContain('[[PARTY_');
  });

  it('returns the usage of the call', async () => {
    const r = await runExtract(input(matter()), setup().deps);
    expect(r.ok && r.usage).toEqual(usage);
  });

  it('writes no state: the input matter is unchanged and nothing goes to storage', async () => {
    const ls = vi.spyOn(Storage.prototype, 'setItem');
    const idb = vi.spyOn(indexedDB, 'open');
    const m = matter(); const before = structuredClone(m);
    await runExtract(input(m), setup().deps);
    expect(m).toEqual(before);
    expect(ls).not.toHaveBeenCalled();
    expect(idb).not.toHaveBeenCalled();
  });

  it('invalid output is invalid_output', async () => {
    expect(await runExtract(input(matter()), setup({ output: 'free text' }).deps)).toMatchObject({ ok: false, code: 'invalid_output' });
  });

  it('a relay failure passes code and retryable on', async () => {
    const answer = { ok: false as const, status: 503, code: 'upstream_unavailable' as const, message: 'x', retryable: true };
    expect(await runExtract(input(matter()), setup({ answer }).deps)).toMatchObject({ ok: false, code: 'upstream_unavailable', retryable: true });
  });
});
