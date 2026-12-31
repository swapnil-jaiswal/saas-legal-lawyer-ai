// A revision whose returned words match a paragraph after the app's own "words changed" comparison keeps the
// paragraph's basis, edit marks and stored wording, in the ordinary path and in the change-only path.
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

const runOrdinary = async (m: M.MatterBodyV1, paragraphs: unknown[]) => {
  let n = 0;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { paragraphs, questions: [] }, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(), now: () => AT,
    newId: () => `id-${++n}` };
  const base = S.buildSectionRequest({ m, matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', sectionId: 'facts',
    instruction: 'Revise paragraph 2.', requestId: 'r-1', passageText: () => null });
  const request = { ...base, task: 'revise_section' as const, instruction: 'Revise paragraph 2.' };
  const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts',
    instruction: 'Revise paragraph 2.', template: DEFAULT_TEMPLATE, passageText: () => null, request };
  return runSection(input as unknown as Parameters<typeof runSection>[0], deps);
};

const runChangeOnly = async (m: M.MatterBodyV1, change: Record<string, unknown>) => {
  let n = 0;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { changed: [], added: [], removed: [], questions: [], ...change }, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(), now: () => AT,
    newId: () => `id-${++n}` };
  const base = S.buildSectionRequest({ m, matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', sectionId: 'facts',
    instruction: 'Change one line.', requestId: 'r-1', passageText: () => null });
  const request = { ...base, task: 'revise_section' as const, instruction: 'Change one line.',
    current: { sectionId: 'facts', paragraphs: [] }, reviseVersion: 2 as const };
  const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId: 'facts',
    instruction: 'Change one line.', template: DEFAULT_TEMPLATE, passageText: () => null, request };
  return runSection(input as unknown as Parameters<typeof runSection>[0], deps);
};

describe('runSection: revision words compared after clean-up keep marks', () => {
  it('keeps basis, edit marks and stored wording when only spacing differs', async () => {
    const held = para('p1', 'The  first fact.', { basis: 'records', editedBy: 'advocate', editedAt: AT });
    const m = matter({ sections: { facts: draft('facts', [held]) } });
    const result = await runOrdinary(m, [{ id: 'p1', text: 'The first fact.', factIds: ['f1'] }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved[0]).toEqual({ id: 'p1', text: 'The  first fact.', factIds: ['f1'], basis: 'records',
      editedBy: 'advocate', editedAt: AT });
  });

  it('keeps basis and edit marks when only an invisible character differs in Hindi', async () => {
    const held = para('p1', 'भारत\u200Cका नागरिक।', { basis: 'records', editedBy: 'advocate', editedAt: AT });
    const m = matter({ sections: { facts: draft('facts', [held]) } });
    const result = await runOrdinary(m, [{ id: 'p1', text: 'भारतका नागरिक।', factIds: ['f1'] }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved[0]).toEqual({ id: 'p1', text: 'भारत\u200Cका नागरिक।', factIds: ['f1'], basis: 'records',
      editedBy: 'advocate', editedAt: AT });
  });

  it('keeps basis, edit marks and approved state when a change-only change is only a removed citation', async () => {
    const mine = para('p1', 'My note.', { factIds: [], basis: null });
    const held = para('p2', 'The notice was served.', { basis: 'records', editedBy: 'advocate', editedAt: AT });
    const approved: M.SectionDraft = { ...draft('facts', [mine, held]), status: 'approved' };
    const m = matter({ sections: { facts: approved } });
    const result = await runChangeOnly(m, {
      changed: [{ id: 'p2', text: 'The notice was served.{{cite:ghost#p1}}', factIds: ['f1'] }],
      added: [], removed: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved[1]).toEqual(held);
    expect(result.matter.sections.facts?.revisions).toHaveLength(1);
    expect(result.matter.sections.facts?.status).toBe('approved');
  });
});
