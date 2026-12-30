// Fix pass through the whole runner: a sum the advocate stated in the chronology, an annexure description, an interview
// answer, the impugned order or the instruction for this section is kept, while a sum none of them carries is dropped
// and asked about. Everything here is the app's own core and the app's own outgoing builder, so the request bytes are
// the bytes the relay receives: the check reads those texts locally and adds nothing to the body.
import { describe, expect, it, vi } from 'vitest';
import type { DraftSectionRequest, ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

/** The core as the app wires it: every function is the package's own, so this judges the runner and the check. */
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

const party = (id: string, order: number, name: string, aliases: string[], role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases, description: 'resident of Lucknow' });

// The advocate's own texts, each carrying a sum that no confirmed fact holds.
const CHRONOLOGY = 'On 4 April 2031 the petitioner deposited Rs 2,50,000 with the registry.';
const ANNEXURE = 'Receipt for Rs 4,50,000 issued by the office on 4 April 2031.';
const ANSWER = 'The costs paid were Rs 5,50,000, in one instalment.';
const ORDER = 'Refund of Rs 6,50,000 was directed to the petitioner.';

const matter = (over: Partial<M.MatterBodyV1> = {}): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview',
  impugnedOrder: { text: ORDER, date: null, authority: 'the rent tribunal', reference: '' },
  bareFacts: 'Zorvan Quillfeather was asked to vacate.',
  reliefSought: 'Quash the order',
  stay: { sought: false, interimRelief: '' },
  parties: [party('pa', 1, 'Zorvan Quillfeather', ['Quillfeather'], 'petitioner'),
    party('pb', 2, 'Mirel Tandakar', [], 'respondent')],
  chronology: [{ id: 'c1', date: null, dateText: '4 April 2031', event: CHRONOLOGY, factIds: [], annexureId: null,
    quote: null, status: 'confirmed' }],
  annexures: [{ id: 'a1', label: 'Annexure 1', description: ANNEXURE, date: null, attached: true, scanned: false }],
  interview: [{ key: 'delay', answer: ANSWER, notApplicable: false, answeredAt: AT }],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  facts: [{ id: 'f1', text: 'The petitioner deposited a fee of Rs 1,20,000 with the registry.', source: 'bare_facts',
    status: 'confirmed', quote: null, createdAt: AT }],
  ...over,
});

const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 100, outputTokens: 50, costMicroUsd: 9 };

/** One runner call with the app's own builder and core; the exact body sent is kept for the byte checks. */
const run = async (o: { output: unknown; m?: M.MatterBodyV1; instruction?: string | null }) => {
  const sent: string[] = [];
  let n = 0;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId, output: o.output, truncated: false,
      usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => `id-${++n}` };
  const instruction = o.instruction ?? null;
  const input = { matterId: MATTER_ID, matter: o.m ?? matter(), sectionId: 'facts' as const, instruction,
    template: DEFAULT_TEMPLATE, passageText: () => null };
  return { result: await runSection(input, deps), sent, call };
};

const paragraphsOf = (m: M.MatterBodyV1): M.Paragraph[] => m.sections.facts?.revisions.at(-1)?.paragraphs ?? [];
const groundingQuestions = (m: M.MatterBodyV1): M.Question[] => m.questions.filter((q) => q.origin === 'grounding');

describe('runSection: a sum the advocate stated outside the confirmed facts is not called invented', () => {
  it('keeps a paragraph whose sum is in the chronology, beside one the cited fact holds', async () => {
    const output = { paragraphs: [
      { id: 'new-1', text: 'The petitioner paid a fee of Rs 1,20,000.', factIds: ['f1'] },
      { id: 'new-2', text: 'The petitioner later deposited Rs 2,50,000 with the registry.', factIds: ['f1'] }],
    questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(groundingQuestions(result.matter)).toEqual([]);
    expect(paragraphsOf(result.matter).map((p) => p.text)).toEqual([
      'The petitioner paid a fee of Rs 1,20,000.',
      'The petitioner later deposited Rs 2,50,000 with the registry.']);
  });

  it('keeps a sum stated only in an annexure description', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: 'A receipt for Rs 4,50,000 was issued.', factIds: ['f1'] }],
      questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter)).toHaveLength(1);
  });

  it('keeps a sum stated only in an interview answer', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: 'The costs paid were Rs 5,50,000.', factIds: ['f1'] }],
      questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter)).toHaveLength(1);
  });

  it('keeps a sum stated only in the impugned order', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: 'A refund of Rs 6,50,000 was directed.', factIds: ['f1'] }],
      questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter)).toHaveLength(1);
  });

  it('keeps a sum stated only in the instruction for this section', async () => {
    const output = { paragraphs: [{ id: 'new-1', text: 'The fee of Rs 9,90,000 was paid in one instalment.', factIds: ['f1'] }],
      questions: [] };
    const { result } = await run({ output, instruction: 'Say that the fee of Rs 9,90,000 was paid in one instalment.' });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter)).toHaveLength(1);
  });

  it('still drops a sum no fact and no other text carries, and asks about it', async () => {
    const output = { paragraphs: [
      { id: 'new-1', text: 'The petitioner paid a fee of Rs 1,20,000.', factIds: ['f1'] },
      { id: 'new-2', text: 'The petitioner paid Rs 9,00,000 as costs.', factIds: ['f1'] }],
    questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter).map((p) => p.text)).toEqual(['The petitioner paid a fee of Rs 1,20,000.']);
    expect(groundingQuestions(result.matter).map((q) => q.text)).toHaveLength(1);
    expect(groundingQuestions(result.matter)[0]?.text).toContain('an amount that its facts do not carry');
  });

  it('still drops a figure that differs from its cited fact, though another text carries the fact\'s figure', async () => {
    // Rs 2,50,000 is the chronology's sum and is not the fact's: the paragraph states it as the fee the fact speaks of.
    const output = { paragraphs: [{ id: 'new-1', text: 'The fee of Rs 1,20,000 was paid, and Rs 7,00,000 more.',
      factIds: ['f1'] }], questions: [] };
    const { result } = await run({ output });
    if (!result.ok) throw new Error(result.code);
    expect(paragraphsOf(result.matter)).toEqual([]);
    expect(groundingQuestions(result.matter)).toHaveLength(1);
  });
});

describe('runSection: the request bytes do not change', () => {
  const output = { paragraphs: [{ id: 'new-1', text: 'The petitioner paid Rs 2,50,000.', factIds: ['f1'] }],
    questions: [] };

  it('sends exactly the body the app builds from the matter, with every text the check reads already in it', async () => {
    const { sent } = await run({ output });
    expect(sent).toHaveLength(1);
    const body = sent[0] ?? '';
    // The five texts the grounding check reads are the ones this body already carried before the change.
    for (const text of [CHRONOLOGY, ANNEXURE, ANSWER, ORDER]) expect(body).toContain(text);
    // And the body is the builder's own output for this matter, byte for byte, not one built with anything extra.
    const map = K.buildMaskMapFromParties(matter().parties);
    const built = buildOutgoing('model', S.buildSectionRequest({ m: matter(), matterId: MATTER_ID, sectionId: 'facts',
      instruction: null, requestId: 'req-1', passageText: () => null }), map);
    if (!built.ok) throw new Error(built.code);
    // Byte for byte: the runner names its own request id, so the two strings differ in that one value and nowhere else.
    expect(body.replace(/"requestId":"[^"]*"/, '"requestId":"req-1"')).toBe(built.body.json);
    // The one field added since the recorded bytes is today's date in India (`today`, 1109c87c): the app's own
    // day, no private words in it. Every other key is the builder's own, and the body is its output byte for byte.
    expect(Object.keys(JSON.parse(body) as Record<string, unknown>).sort())
      .toEqual(['authorities', 'context', 'matter', 'matterId', 'requestId', 'sectionId', 'task', 'today']);
    expect(Object.keys((JSON.parse(body) as DraftSectionRequest).matter).sort())
      .toEqual(['annexures', 'answers', 'chronology', 'facts', 'impugnedOrder', 'interview', 'parties', 'reliefSought', 'stay']);
  });

  it('sends the same bytes whether or not the paragraph it will keep states one of those sums', async () => {
    const kept = await run({ output });
    const dropped = await run({ output: { paragraphs: [{ id: 'new-1', text: 'The petitioner paid Rs 8,80,000.',
      factIds: ['f1'] }], questions: [] } });
    const strip = (json: string): unknown => ({ ...JSON.parse(json), requestId: 'same' });
    expect(strip(dropped.sent[0] ?? '')).toEqual(strip(kept.sent[0] ?? ''));
  });
});
