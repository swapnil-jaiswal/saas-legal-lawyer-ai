// A revision that returns every paragraph keeps the advocate's marks on the paragraphs whose words did not change.
import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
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
const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 100, outputTokens: 50, costMicroUsd: 9 };

const core = (): DraftingCore => ({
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
  catalogue: [],
});

const para = (id: string, text: string, over: Partial<M.Paragraph> = {}): M.Paragraph =>
  ({ id, text, factIds: ['f1'], basis: null, ...over });

const draft = (sectionId: M.SectionId, paragraphs: M.Paragraph[]): M.SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
});

const matter = (over: Partial<M.MatterBodyV1> = {}): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'resident' }],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather was evicted from the shop.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...over,
});

const inForce = (m: M.MatterBodyV1, sectionId: M.SectionId) => S.revisionInForce(m.sections[sectionId])?.paragraphs ?? [];

describe('runSection: ordinary revision keeps marks on unchanged paragraphs', () => {
  it('revising paragraph 2 keeps the basis of paragraphs 1 and 3', async () => {
    const first = para('p1', 'The first fact.', { basis: 'records' });
    const second = para('p2', 'The second fact.', { basis: 'personal_knowledge' });
    const third = para('p3', 'The third fact.', { basis: 'records', editedBy: 'advocate', editedAt: AT });
    const m = matter({ sections: { facts: draft('facts', [first, second, third]) } });
    const output = {
      paragraphs: [
        { id: 'p1', text: first.text, factIds: ['f1'] },
        { id: 'p2', text: 'The second fact, revised.', factIds: ['f1'] },
        { id: 'p3', text: third.text, factIds: ['f1'] },
      ],
      questions: [],
    };
    let n = 0;
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, output, truncated: false,
        usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(), now: () => AT,
      newId: () => `id-${++n}` };
    const base = S.buildSectionRequest({ m, matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', sectionId: 'facts',
      instruction: 'Revise paragraph 2.', requestId: 'r-1', passageText: () => null });
    const request = { ...base, task: 'revise_section' as const, instruction: 'Revise paragraph 2.' };
    const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts',
      instruction: 'Revise paragraph 2.', template: DEFAULT_TEMPLATE, passageText: () => null, request };
    const result = await runSection(input as unknown as Parameters<typeof runSection>[0], deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved).toHaveLength(3);
    expect(saved[0]).toEqual(first);
    expect(saved[2]).toEqual(third);
    expect(saved[1]).toEqual({ id: 'p2', text: 'The second fact, revised.', factIds: ['f1'], basis: null });
  });
});

describe('runSection: a revision that changes punctuation alone', () => {
  const revise = async (held: M.Paragraph, answered: string) => {
    const m = matter({ sections: { facts: draft('facts', [held, para('p9', 'Another fact.')]) } });
    const output = { paragraphs: [{ id: held.id, text: answered, factIds: ['f1'] },
      { id: 'p9', text: 'Another fact.', factIds: ['f1'] }], questions: [] };
    let n = 0;
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, output, truncated: false,
        usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(), now: () => AT,
      newId: () => `id-${++n}` };
    const base = S.buildSectionRequest({ m, matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', sectionId: 'facts',
      instruction: 'Correct the punctuation.', requestId: 'r-1', passageText: () => null });
    const request = { ...base, task: 'revise_section' as const, instruction: 'Correct the punctuation.' };
    const result = await runSection({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts',
      instruction: 'Correct the punctuation.', template: DEFAULT_TEMPLATE, passageText: () => null, request,
    } as unknown as Parameters<typeof runSection>[0], deps);
    expect(result.ok).toBe(true);
    return result.ok ? inForce(result.matter, 'facts')[0] : undefined;
  };

  it.each([
    ['The notice was served the respondent did not reply', 'The notice was served; the respondent did not reply.'],
    ['Let us meet them', 'Let us meet, them.'],
    ['नोटिस दिया गया', 'नोटिस दिया गया।'],
  ])('saves the returned text and keeps the basis: %s', async (before, after) => {
    const held = para('p1', before, { basis: 'records' });
    expect(await revise(held, after)).toEqual({ ...held, text: after });
  });

  it('leaves the paragraph as it stood when only spaces differ', async () => {
    const held = para('p1', 'The first fact.', { basis: 'records' });
    expect(await revise(held, 'The  first fact. ')).toEqual(held);
  });
});
