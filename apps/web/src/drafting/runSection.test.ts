// Expects apps/web/src/drafting/runSection.ts to export runSection: RunSection (contract.ts).
import { describe, expect, it, vi } from 'vitest';
import type { ModelResponse, ModelRequest } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, CallResult, DraftingCore, DraftingDeps, OutgoingBody, RunSection } from '../contract';
import * as mod from './runSection';

const runSection: RunSection = mod.runSection;
const AT = '2026-12-13T10:00:00.000Z';
const PARTS = /zorvan|quillfeather|mirel|tandakar/i;

// Small faithful fakes of the core (whole-word, case-insensitive masking), so these tests judge runSection alone.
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
  buildSectionRequest: vi.fn<DraftingCore['buildSectionRequest']>(({ m, matterId, sectionId, instruction, requestId }) => {
    const matter: M.PromptMatter = { parties: m.parties.map((p) => ({ name: p.name, role: p.role, description: p.description })),
      facts: m.facts.filter((f) => f.status === 'confirmed').map((f) => ({ id: f.id, text: f.text })), chronology: [], annexures: [],
      interview: [], impugnedOrder: null, reliefSought: m.reliefSought, stay: m.stay, answers: [] };
    const b = { matterId, requestId, sectionId, matter, context: [], authorities: [] };
    return instruction === null ? { ...b, task: 'draft_section' as const }
      : { ...b, task: 'revise_section' as const, current: { sectionId, paragraphs: [] }, instruction };
  }),
  parseSectionOutput: vi.fn((raw: unknown) => (raw && typeof raw === 'object' && Array.isArray((raw as M.SectionOutput).paragraphs) ? raw as M.SectionOutput : null)),
  parseExtractOutput: vi.fn(() => null),
  enforceGrounding: vi.fn<DraftingCore['enforceGrounding']>((out, ctx) => {
    const paragraphs: M.Paragraph[] = []; const questions: M.Question[] = [];
    for (const p of out.paragraphs) {
      const unknownToken = (p.text.match(/\[\[PARTY_\d+\]\]/g) ?? []).some((t) => !ctx.knownTokens.has(t));
      if ((ctx.requiresFacts && p.factIds.length === 0) || p.factIds.some((id) => !ctx.facts.has(id)) || unknownToken)
        questions.push(q('grounding', `Which fact supports: ${p.text}`, ctx.sectionId, ctx.newId()));
      else paragraphs.push({ id: ctx.newId(), text: p.text, factIds: p.factIds, basis: null });
    }
    for (const mq of out.questions) questions.push(q('model', mq.text, ctx.sectionId, ctx.newId()));
    return { paragraphs, questions, dropped: [] };
  }),
  groundExtraction: vi.fn(() => ({ facts: [], chronology: [], questions: [] })),
  validateCiteMarkers: vi.fn((text: string) => ({ text, removed: [] as string[] })),
  stripUnlisted: vi.fn((text: string) => {
    const removed = [...text.matchAll(/\(\d{4}\) \d+ [A-Z]+ \d+/g)].map((x) => ({ text: x[0], start: x.index, end: x.index + x[0].length }));
    return { text: text.replace(/\(\d{4}\) \d+ [A-Z]+ \d+/g, '[citation removed]'), removed, unmarked: [], blocking: removed.length };
  }),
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

const party = (id: string, order: number, name: string, aliases: string[], role: M.PartyRole): M.Party => ({ id, role, order, name, aliases, description: 'resident of Lucknow' });
const matter = (parties = [party('pa', 1, 'Zorvan Quillfeather', ['Quillfeather'], 'petitioner'), party('pb', 2, 'Mirel Tandakar', [], 'respondent')]): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather was evicted.', reliefSought: 'Quash the order',
  stay: { sought: false, interimRelief: '' }, parties, chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather received the eviction order on 2026-01-05.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT },
    { id: 'f2', text: 'Mirel Tandakar was biased.', source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT }] });

const OUTPUT: M.SectionOutput = { paragraphs: [
  { id: 'new-1', text: '[[PARTY_1]] received the eviction order on 2026-01-05.', factIds: ['f1'] },
  { id: 'new-2', text: '[[PARTY_2]] acted with malice.', factIds: [] }],
questions: [{ text: 'Did [[PARTY_2]] give a hearing?', factKey: null }] };
const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 100, outputTokens: 50, costMicroUsd: 9 };

const setup = (o: { output?: unknown; answer?: CallResult<ModelResponse>; build?: BuildOutgoing } = {}) => {
  const sent: string[] = []; let n = 0;
  const call = vi.fn(async (b: OutgoingBody<'model'>) => {
    sent.push(b.json);
    const req = JSON.parse(b.json) as ModelRequest;
    return o.answer ?? { ok: true as const, data: { task: req.task, requestId: req.requestId, output: o.output ?? OUTPUT, truncated: false, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const core = makeCore();
  const deps: DraftingDeps = { client: { call }, build: o.build ?? build, core, now: () => AT, newId: () => `id-${++n}` };
  return { deps, core, call, sent };
};
const input = (m: M.MatterBodyV1, instruction: string | null = null) =>
  ({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts' as const, instruction, template: DEFAULT_TEMPLATE, passageText: () => null });
const paragraphsOf = (m: M.MatterBodyV1) => m.sections.facts?.revisions.at(-1)?.paragraphs ?? [];

describe('runSection', () => {
  it('an empty register is unmasked_name and makes no call', async () => {
    const { deps, call } = setup();
    const r = await runSection(input(matter([])), deps);
    expect(r).toMatchObject({ ok: false, code: 'unmasked_name' });
    expect(call).not.toHaveBeenCalled();
  });

  it('no register name reaches any recorded body', async () => {
    const { deps, sent } = setup();
    await runSection(input(matter(), 'Add that MIREL TANDAKAR never replied'), deps);
    expect(sent.length).toBe(1);
    for (const json of sent) expect(json).not.toMatch(PARTS);
  });

  it('sends exactly the masked request from buildSectionRequest: nothing added, no display numbers', async () => {
    const { deps, core, sent } = setup();
    await runSection(input(matter()), deps);
    const req = core.buildSectionRequest.mock.results[0]?.value as ModelRequest;
    const map = core.buildMaskMapFromParties.mock.results[0]?.value as MaskMap;
    expect(JSON.parse(sent[0] ?? 'null')).toEqual(maskDeep(req, map));
  });

  it('saves a new revision with real names and no tokens', async () => {
    const { deps } = setup();
    const r = await runSection(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(paragraphsOf(r.matter).map((p) => p.text)).toEqual(['Zorvan Quillfeather received the eviction order on 2026-01-05.']);
    expect(JSON.stringify(r.matter)).not.toContain('[[PARTY_');
  });

  it('an ungrounded paragraph becomes a question, never text', async () => {
    const { deps } = setup();
    const r = await runSection(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(JSON.stringify(paragraphsOf(r.matter))).not.toContain('malice');
    const g = r.matter.questions.filter((x) => x.origin === 'grounding');
    expect(g.map((x) => x.text)).toEqual(['Which fact supports: Mirel Tandakar acted with malice.']);
    expect(r.matter.questions.find((x) => x.origin === 'model')?.text).toBe('Did Mirel Tandakar give a hearing?');
    expect(r.addedQuestions).toBe(2);
  });

  it('gives the grounding check the dates the advocate entered, so a paragraph may stand on one', async () => {
    const { deps, core } = setup({ output: { paragraphs: [
      { id: 'new-1', text: 'The cheque is dated [[DATE_ONE]].', factIds: ['date:cheque_date'] }], questions: [] } });
    const dated = { ...matter(), docTypeId: 'notice_ni_138', dateValues: { cheque_date: '2026-10-13' } };
    const call = { ...input(dated, null), sectionId: 'notice_body' as M.SectionId };
    const r = await runSection(call as unknown as Parameters<typeof runSection>[0], deps);
    if (!r.ok) throw new Error(r.code);
    const [, ctx] = core.enforceGrounding.mock.calls[0] ?? [];
    // The date fact is not stored in the matter; it is there for this one check.
    expect([...(ctx?.facts.keys() ?? [])]).toEqual(['f1', 'date:cheque_date']);
    expect(dated.facts.map((f) => f.id)).toEqual(['f1', 'f2']);
    const saved = r.matter.sections.notice_body?.revisions.at(-1)?.paragraphs ?? [];
    // The drafted paragraph keeps its date fact; the app adds no paragraph of its own beside it.
    expect(saved.map((p) => p.factIds)).toEqual([['date:cheque_date']]);
  });

  it('grounds the masked output against confirmed facts and every register token', async () => {
    const { deps, core } = setup();
    await runSection(input(matter()), deps);
    const [out, ctx] = core.enforceGrounding.mock.calls[0] ?? [];
    expect(JSON.stringify(out)).toContain('[[PARTY_2]]');
    expect(JSON.stringify(out)).not.toMatch(PARTS);
    expect([...(ctx?.facts.keys() ?? [])]).toEqual(['f1']);
    expect([...(ctx?.knownTokens ?? [])].sort()).toEqual(['[[PARTY_1]]', '[[PARTY_2]]']);
    expect(ctx?.requiresFacts).toBe(true);
  });

  it('a removed citation becomes a question with origin citation', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] relies on (2019) 4 XYZ 210 for 2026-01-05.', factIds: ['f1'] }], questions: [] };
    const { deps } = setup({ output });
    const r = await runSection(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(JSON.stringify(paragraphsOf(r.matter))).not.toContain('(2019) 4 XYZ 210');
    expect(r.matter.questions.filter((x) => x.origin === 'citation')).toHaveLength(1);
  });

  it('invalid output is invalid_output and the matter is unchanged', async () => {
    const m = matter(); const before = structuredClone(m);
    const { deps } = setup({ output: { nonsense: true } });
    const r = await runSection(input(m), deps);
    expect(r).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(m).toEqual(before);
  });

  it('a relay failure passes code and retryable on and leaves the matter unchanged', async () => {
    const m = matter(); const before = structuredClone(m);
    const answer = { ok: false as const, status: 429, code: 'spend_ceiling_reached' as const, message: 'x', retryable: false };
    const r = await runSection(input(m), setup({ answer }).deps);
    expect(r).toMatchObject({ ok: false, code: 'spend_ceiling_reached', retryable: false });
    expect(m).toEqual(before);
  });

  it('a builder refusal makes no call', async () => {
    const refuse: BuildOutgoing = () => ({ ok: false, code: 'unmasked_name', message: 'refused' });
    const { deps, call } = setup({ build: refuse });
    expect(await runSection(input(matter()), deps)).toMatchObject({ ok: false, code: 'unmasked_name' });
    expect(call).not.toHaveBeenCalled();
  });

  it('a revise keeps the real instruction in the revision and returns usage', async () => {
    const { deps, core } = setup();
    const r = await runSection(input(matter(), 'Add that Mirel Tandakar never replied'), deps);
    if (!r.ok) throw new Error(r.code);
    expect(core.buildSectionRequest.mock.calls[0]?.[0].instruction).toBe('Add that Mirel Tandakar never replied');
    const rev = r.matter.sections.facts?.revisions.at(-1);
    expect(rev).toMatchObject({ instruction: 'Add that Mirel Tandakar never replied', model: 'drafting-model', promptVersion: 'p7' });
    expect(r.usage).toEqual(usage);
  });

  it('does not change the matter it was given on success', async () => {
    const m = matter(); const before = structuredClone(m);
    const r = await runSection(input(m), setup().deps);
    expect(r.ok).toBe(true);
    expect(m).toEqual(before);
  });

  // Finding 8: every paragraph dropped means nothing was drafted, so no empty revision may become the current one.
  it('an answer with no usable paragraph adds no revision and keeps the questions', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: '[[PARTY_2]] acted with malice.', factIds: [] }], questions: [] };
    const m = matter();
    const { deps, core } = setup({ output });
    const r = await runSection(input(m), deps);
    if (!r.ok) throw new Error(r.code);
    expect(core.appendRevision).not.toHaveBeenCalled();
    expect(r.matter.sections.facts).toBeUndefined();
    expect(r.matter.questions.map((x) => x.text)).toEqual(['Which fact supports: Mirel Tandakar acted with malice.']);
    expect(r.addedQuestions).toBe(1);
  });

  it('an empty answer leaves an approved revision as it stands', async () => {
    const approved = { sectionId: 'facts' as const, status: 'approved' as const, currentRev: 2, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'The first wording.', factIds: ['f1'], basis: null }] },
      { rev: 2, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'The approved wording.', factIds: ['f1'], basis: null }] }] };
    const m = matter();
    m.sections = { facts: approved };
    const output = { paragraphs: [{ id: 'new-1', text: 'A sentence no confirmed fact supports.', factIds: [] }], questions: [] };
    const r = await runSection(input(m, 'Shorten it'), setup({ output }).deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.sections.facts).toEqual(approved);
    expect(r.matter.questions).toHaveLength(1);
  });

  it('an answer with no paragraphs at all adds no revision and no question', async () => {
    const { deps, core } = setup({ output: { paragraphs: [], questions: [] } });
    const r = await runSection(input(matter()), deps);
    if (!r.ok) throw new Error(r.code);
    expect(core.appendRevision).not.toHaveBeenCalled();
    expect(r.matter.sections.facts).toBeUndefined();
    expect(r.matter.questions).toEqual([]);
    expect(r.addedQuestions).toBe(0);
  });

  it('still saves a revision when a paragraph survives with its citation taken out', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: '[[PARTY_1]] relies on (2019) 4 XYZ 210.', factIds: ['f1'] }], questions: [] };
    const r = await runSection(input(matter()), setup({ output }).deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.sections.facts?.currentRev).toBe(1);
    expect(paragraphsOf(r.matter)).toHaveLength(1);
    expect(paragraphsOf(r.matter)[0]?.text).toContain('[citation removed]');
    expect(r.matter.questions.filter((x) => x.origin === 'citation')).toHaveLength(1);
  });

  // HX2 A: a section that needs a fact is refused before any request when the matter holds no confirmed fact.
  it('refuses a section that needs a fact when the matter holds no confirmed fact and makes no call', async () => {
    const m = { ...matter(), facts: [{ ...matter().facts[0]!, status: 'proposed' as const }] };
    const { deps, call } = setup();
    const r = await runSection(input(m), deps);
    expect(r).toMatchObject({ ok: false });
    expect(call).not.toHaveBeenCalled();
  });

  it('keeps paragraph ids of the revision in force, not the last stored revision', async () => {
    const m = matter();
    m.sections = { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [
        { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p-kept', text: 'The wording the advocate chose.', factIds: ['f1'], basis: null }] },
        { rev: 2, createdAt: AT, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p-later', text: 'A later stored wording.', factIds: ['f1'], basis: null }] },
      ] } };
    const output = { paragraphs: [
      { id: 'p-kept', text: '[[PARTY_1]] received the eviction order on 2026-01-05.', factIds: ['f1'] }], questions: [] };
    const { deps, core } = setup({ output });
    await runSection(input(m, 'Add a date'), deps);
    const [, ctx] = core.enforceGrounding.mock.calls[0] ?? [];
    expect([...(ctx?.existingIds ?? [])]).toEqual(['p-kept']);
  });

  it('still drafts a section that needs no fact when the matter holds no confirmed fact', async () => {
    const { deps, call, core } = setup();
    core.catalogue = [{ id: 'verification', document: 'petition', title: 'Verification', source: 'model',
      requiresFacts: false, contextFrom: [] }] as M.SectionSpec[];
    const m = { ...matter(), facts: [] };
    const callInput = input(m) as unknown as Parameters<typeof runSection>[0];
    Object.assign(callInput, { sectionId: 'verification' });
    const r = await runSection(callInput, deps);
    expect(r).toMatchObject({ ok: true });
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe('the app-added demand', () => {
  const noticeMatter = () => ({ ...matter(), docTypeId: 'notice_ni_138', docAnswers: { cheque_amount: '1,25,000' } }) as M.MatterBodyV1;
  const call = (m: M.MatterBodyV1) => ({ ...input(m, null), sectionId: 'notice_body' as M.SectionId });

  it('never adds a demand paragraph of its own; the saved words are the model reply verbatim', async () => {
    const reply = 'Zorvan Quillfeather received the cheque on 2026-01-05 and it was dishonoured.';
    const { deps } = setup({ output: { paragraphs: [
      { id: 'new-1', text: reply, factIds: ['f1'] }], questions: [] } });
    const r = await runSection(call(noticeMatter()) as unknown as Parameters<typeof runSection>[0], deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.sections.notice_body?.revisions.at(-1)?.paragraphs.map((p) => p.text)).toEqual([reply]);
    expect(r).not.toHaveProperty('demandAdded');
  });

  it('adds nothing when the model wrote the demand itself', async () => {
    const { deps } = setup({ output: { paragraphs: [{ id: 'new-1',
      text: '[[PARTY_1]] is called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.', factIds: ['f1'] }],
      questions: [] } });
    const r = await runSection(call(noticeMatter()) as unknown as Parameters<typeof runSection>[0], deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.matter.sections.notice_body?.revisions.at(-1)?.paragraphs).toHaveLength(1);
  });

  it('adds nothing when the section holds 15 days alone or a currency figure alone', async () => {
    for (const text of ['[[PARTY_1]] must reply within 15 days of this letter.',
      '[[PARTY_1]] received Rs. 50,000 by cheque.']) {
      const { deps } = setup({ output: { paragraphs: [{ id: 'new-1', text, factIds: ['f1'] }], questions: [] } });
      const r = await runSection(call(noticeMatter()) as unknown as Parameters<typeof runSection>[0], deps);
      if (!r.ok) throw new Error(r.code);
      expect(r.matter.sections.notice_body?.revisions.at(-1)?.paragraphs, text).toHaveLength(1);
    }
  });
});
