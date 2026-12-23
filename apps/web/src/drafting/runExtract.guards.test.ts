import { describe, expect, it, vi } from 'vitest';
import type { ExtractRequest } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { BuildOutgoing, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { extractText, runExtract } from './runExtract';

const AT = '2026-12-13T10:00:00.000Z';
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
  buildSectionRequest: vi.fn<DraftingCore['buildSectionRequest']>(() => { throw new Error('not used'); }),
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
const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Quillfeather'], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  impugnedOrder: { text: 'ORDER: zorvan quillfeather shall vacate the shop within 7 days.', date: '2026-01-05', authority: 'Tehsildar', reference: 'R-1' },
  bareFacts: 'Mirel Tandakar sealed the shop on 2026-01-09.', facts: [], chronology: [], annexures: [], interview: [], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});
const OUTPUT: M.ExtractOutput = {
  facts: [{ text: '[[PARTY_1]] was told to vacate the shop.', quote: '[[PARTY_1]] shall vacate the shop' }],
  chronology: [{ dateText: '9 January 2026', event: '[[PARTY_2]] sealed the shop', quote: '[[PARTY_2]] sealed the shop on 2026-01-09' }],
  questions: [] };
const usage = { model: 'light-model', promptVersion: 'e3', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };

const setup = (o: { output?: unknown; truncated?: boolean; wrongRequest?: boolean } = {}) => {
  let n = 0;
  const call = vi.fn(async (b: OutgoingBody<'model'>) => {
    const req = JSON.parse(b.json) as ExtractRequest;
    return { ok: true as const, data: { task: req.task, requestId: o.wrongRequest ? 'other-request' : req.requestId,
      output: o.output ?? OUTPUT, truncated: o.truncated ?? false, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const core = makeCore();
  const deps: DraftingDeps = { client: { call }, build, core, now: () => AT, newId: () => `id-${++n}` };
  return { deps, core, call };
};
const input = (m: M.MatterBodyV1) => ({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m });

describe('runExtract guards', () => {
  it('joins the order and bare facts with a blank line between them', () => {
    const m = matter();
    expect(extractText(m)).toBe(`${m.impugnedOrder?.text ?? ''}\n\n${m.bareFacts}`);
  });

  it('refuses an answer meant for another request and changes nothing', async () => {
    const { deps } = setup({ wrongRequest: true });
    const r = await runExtract(input(matter()), deps);
    expect(r).toMatchObject({ ok: false, code: 'invalid_output' });
  });

  it('leaves out an entry carrying a placeholder of no party here and asks about it', async () => {
    const output = { facts: [{ text: '[[PARTY_9]] paid the fee.', quote: '[[PARTY_1]] shall vacate the shop' }],
      chronology: [], questions: [] };
    const { deps } = setup({ output });
    const r = await runExtract(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(JSON.stringify(r.matter.facts)).not.toContain('PARTY_9');
    expect(JSON.stringify(r.matter.facts)).not.toContain('paid the fee');
    expect(r.matter.questions.some((x) => x.text.includes('left out'))).toBe(true);
  });

  it('asks about chronology entries left out, not only facts', async () => {
    const output = { facts: [],
      chronology: [{ dateText: '9 January 2026', event: '[[PARTY_9]] sealed the shop', quote: '[[PARTY_1]] shall vacate the shop' }], questions: [] };
    const { deps } = setup({ output });
    const r = await runExtract(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.chronology).toEqual([]);
    expect(r.matter.questions.some((x) => x.text.includes('left out'))).toBe(true);
  });

  it('asks about a cut-off answer even when its output could be read', async () => {
    const { deps } = setup({ truncated: true });
    const r = await runExtract(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.questions.some((x) => x.text.toLowerCase().includes('stopped'))).toBe(true);
  });
});
