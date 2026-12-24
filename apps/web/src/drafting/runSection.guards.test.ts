import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, CallResult, DraftingCore, DraftingDeps, OutgoingBody, RunSection } from '../contract';
import { withSectionAnswer } from './answerDelta';
import { runSection } from './runSection';

const AT = '2026-12-13T10:00:00.000Z';
const re = (s: string, f: string) => new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, f);
const deep = (v: unknown, f: (s: string) => string): unknown => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
const maskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => [...m.entries].sort((a, b) => b.original.length - a.original.length)
  .reduce((t, e) => t.replace(re(e.original, 'gi'), e.token), s)) as T;
const unmaskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => s.replace(/\[\[PARTY_\d+\]\]/g, (t) => m.entries.find((e) => e.token === t)?.original ?? t)) as T;
const findUnmasked = (t: string, m: MaskMap) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original);
const q = (origin: M.QuestionOrigin, text: string, sectionId: M.SectionId | null, id: string): M.Question =>
  ({ id, origin, sectionId, text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null });

const makeCore = () => ({
  buildMaskMapFromParties: vi.fn((ps: Pick<M.Party, 'id' | 'name' | 'aliases' | 'order'>[]): MaskMap => ({ entries: [...ps]
    .sort((a, b) => a.order - b.order).flatMap((p, i) => [p.name, ...p.aliases].filter((s) => s.trim()).map((original) => ({ original, token: `[[PARTY_${i + 1}]]` }))) })),
  maskDeep, unmaskDeep, findUnmasked: vi.fn(findUnmasked),
  buildSectionRequest: vi.fn<DraftingCore['buildSectionRequest']>(({ m, matterId, requestId, sectionId }) => ({ task: 'draft_section' as const,
    matterId, requestId, sectionId, matter: { parties: m.parties, facts: m.facts.filter((f) => f.status === 'confirmed').map((f) => ({ id: f.id, text: f.text })),
      chronology: [], annexures: [], interview: [], impugnedOrder: null, reliefSought: m.reliefSought, stay: m.stay, answers: [] },
    context: [], authorities: [] })),
  parseSectionOutput: vi.fn((raw: unknown) => (raw && typeof raw === 'object' && Array.isArray((raw as M.SectionOutput).paragraphs) ? raw as M.SectionOutput : null)),
  parseExtractOutput: vi.fn(() => null),
  enforceGrounding: vi.fn<DraftingCore['enforceGrounding']>((out, ctx) => {
    const paragraphs: M.Paragraph[] = []; const questions: M.Question[] = [];
    for (const p of out.paragraphs) {
      if ((ctx.requiresFacts && p.factIds.length === 0) || p.factIds.some((id) => !ctx.facts.has(id)))
        questions.push(q('grounding', `Which fact supports: ${p.text}`, ctx.sectionId, ctx.newId()));
      else paragraphs.push({ id: ctx.newId(), text: p.text, factIds: p.factIds, basis: null });
    }
    for (const mq of out.questions) questions.push(q('model', mq.text, ctx.sectionId, ctx.newId()));
    return { paragraphs, questions, dropped: [] };
  }),
  groundExtraction: vi.fn(() => ({ facts: [], chronology: [], questions: [] })),
  validateCiteMarkers: vi.fn((text: string) => ({ text, removed: [] as string[] })),
  stripUnlisted: vi.fn((text: string) => ({ text, removed: [], unmarked: [], blocking: 0 })),
  appendRevision: vi.fn<DraftingCore['appendRevision']>((m, sid, paragraphs, meta) => {
    const old = m.sections[sid]; const rev = (old?.currentRev ?? 0) + 1;
    return { ...m, sections: { ...m.sections, [sid]: { sectionId: sid, status: 'drafted', currentRev: rev, staleBecause: null,
      revisions: [...(old?.revisions ?? []), { rev, createdAt: meta.at, paragraphs, instruction: meta.instruction, model: meta.model, promptVersion: meta.promptVersion }] } } };
  }),
  catalogue: [{ id: 'facts', document: 'petition', title: 'Facts', source: 'model', requiresFacts: true, contextFrom: [] }] as M.SectionSpec[],
});

const build: BuildOutgoing = (op, req, map) => {
  const json = JSON.stringify(maskDeep(req, map));
  if (map.entries.length === 0 || findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
  return { ok: true, body: { op, json } as unknown as OutgoingBody<typeof op> };
};
const party = (id: string, order: number, name: string, aliases: string[], role: M.PartyRole): M.Party => ({ id, role, order, name, aliases, description: '' });
const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather was evicted.', reliefSought: 'Quash the order',
  stay: { sought: false, interimRelief: '' }, parties: [party('pa', 1, 'Zorvan Quillfeather', ['Quillfeather'], 'petitioner'), party('pb', 2, 'Mirel Tandakar', [], 'respondent')],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: ['Earlier Case No. 12'], authorities: [], confirmations: [],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather received the eviction order on 2026-01-05.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
});
const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
const OUTPUT: M.SectionOutput = { paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] received the eviction order on 2026-01-05.', factIds: ['f1'] }], questions: [] };

const setup = (o: { output?: unknown; answer?: CallResult<ModelResponse>; signal?: AbortSignal } = {}) => {
  let n = 0;
  const call = vi.fn(async (b: OutgoingBody<'model'>) => {
    const req = JSON.parse(b.json) as ModelRequest;
    return o.answer ?? { ok: true as const, data: { task: req.task, requestId: req.requestId, output: o.output ?? OUTPUT, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const core = makeCore();
  const deps: DraftingDeps = { client: { call }, build, core, now: () => AT, newId: () => `id-${++n}`, signal: o.signal };
  return { deps, core, call };
};
const input = (m: M.MatterBodyV1, extra: Record<string, unknown> = {}) =>
  ({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts' as const, instruction: null,
    template: DEFAULT_TEMPLATE, passageText: () => null, ...extra }) as unknown as Parameters<RunSection>[0];

describe('runSection guards', () => {
  it('refuses a body given without its request and makes no call', async () => {
    const { deps, call } = setup();
    const r = await runSection(input(matter(), { body: { op: 'model', json: '{}' } }), deps);
    expect(r).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(call).not.toHaveBeenCalled();
  });

  it('a stop after the call returns network failure and changes nothing', async () => {
    const ctrl = new AbortController();
    let n = 0;
    const call = vi.fn(async (b: OutgoingBody<'model'>) => {
      const req = JSON.parse(b.json) as ModelRequest;
      ctrl.abort();
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, output: OUTPUT, truncated: false, usage,
        drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const core = makeCore();
    const deps: DraftingDeps = { client: { call }, build, core, now: () => AT, newId: () => `id-${++n}`, signal: ctrl.signal };
    const m = matter();
    expect(await runSection(input(m), deps)).toMatchObject({ ok: false, code: 'network' });
    expect(core.appendRevision).not.toHaveBeenCalled();
  });

  it('refuses an answer meant for another request and changes nothing', async () => {
    const answer = { ok: true as const, data: { task: 'draft_section' as const, requestId: 'other-request', output: OUTPUT, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } };
    const { deps, core } = setup({ answer });
    expect(await runSection(input(matter()), deps)).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(core.appendRevision).not.toHaveBeenCalled();
  });

  it('refuses a cut-off section and saves no revision', async () => {
    let n = 0;
    const core = makeCore();
    const call = vi.fn(async (b: OutgoingBody<'model'>) => {
      const req = JSON.parse(b.json) as { task: 'draft_section'; requestId: string };
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, output: OUTPUT, truncated: true, usage,
        drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const deps: DraftingDeps = { client: { call }, build, core, now: () => AT, newId: () => `id-${++n}` };
    const r = await runSection(input(matter()), deps);
    expect(r).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(core.appendRevision).not.toHaveBeenCalled();
  });

  it('tells grounding the previous ids of the latest revision, not the first', async () => {
    const m = matter();
    m.sections = { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [
        { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [{ id: 'first-id', text: 'Old one.', factIds: ['f1'], basis: null }] },
        { rev: 2, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: [{ id: 'second-id', text: 'Latest one.', factIds: ['f1'], basis: null }] },
      ] } };
    const { deps, core } = setup();
    await runSection(input(m), deps);
    const ctx = core.enforceGrounding.mock.calls[0]?.[1];
    expect([...(ctx?.existingIds ?? [])]).toEqual(['second-id']);
  });

  it('offers the earlier proceeding references to the citation check', async () => {
    const { deps, core } = setup();
    await runSection(input(matter()), deps);
    expect(core.stripUnlisted).toHaveBeenCalledWith(expect.any(String), [], ['Earlier Case No. 12']);
  });

  it('drops a paragraph left with no words and writes no revision', async () => {
    const { deps, core } = setup({ output: { paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] relies on a marker.', factIds: ['f1'] }], questions: [] } });
    core.validateCiteMarkers.mockReturnValue({ text: '', removed: ['a marker'] });
    const r = await runSection(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(core.appendRevision).not.toHaveBeenCalled();
    expect(r.matter.sections.facts).toBeUndefined();
    expect(r.matter.questions.filter((x) => x.origin === 'citation')).toHaveLength(1);
  });

  it('adds no revision when nothing of the answer survives and an earlier revision is the chosen one', async () => {
    const rev = (n: number, text: string) => ({ rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `p${n}`, text, factIds: ['f1'], basis: null }] });
    const m = matter();
    // The advocate went back to the first version, then asked for a new draft.
    m.sections = { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [rev(1, 'The chosen words.'), rev(2, 'The rejected words.')] } };
    const { deps } = setup({ output: { paragraphs: [{ id: 'new-1', text: 'Nothing stands behind this.', factIds: [] }], questions: [] } });
    const r = await runSection(input(m), deps);
    if (!r.ok) throw new Error(r.code);
    const next = withSectionAnswer(m, m, r.matter, 'facts', 'an input changed');
    expect(next?.sections.facts).toEqual(m.sections.facts);
    expect(next?.questions).toHaveLength(1);
  });
});
