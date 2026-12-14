// The question a removed citation leaves carries the reason code for the screen to read without matching words.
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

const core = (over: Partial<DraftingCore> = {}): DraftingCore => ({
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
  ...over,
});

const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather was evicted.',
  reliefSought: 'Quash the order', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'resident' }],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather received the order.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
});

const run = async (text: string, over: Partial<DraftingCore> = {}) => {
  let n = 0;
  const output = { paragraphs: [{ id: 'new-1', text, factIds: ['f1'] }], questions: [] };
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId, output, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(over), now: () => AT,
    newId: () => `id-${++n}` };
  const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: matter(), sectionId: 'facts',
    instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null };
  return await runSection(input as unknown as Parameters<typeof runSection>[0], deps);
};

describe('runSection: citation questions carry their reason code', () => {
  it('codes a citation that is not on the authorities list', async () => {
    const r = await run('Zorvan Quillfeather relies on (2019) 4 XYZ 210.');
    if (!r.ok) throw new Error(r.code);
    const question = r.matter.questions.find((q) => q.origin === 'citation');
    expect(question?.leftOutReason).toBe('citation_not_listed');
  });

  it('codes a citation marker that could not be checked', async () => {
    const r = await run('Zorvan Quillfeather relies on the order.', {
      validateCiteMarkers: () => ({ text: 'Zorvan Quillfeather relies on the order.', removed: ['bad-marker'] }),
    });
    if (!r.ok) throw new Error(r.code);
    const question = r.matter.questions.find((q) => q.origin === 'citation');
    expect(question?.leftOutReason).toBe('citation_marker');
  });
});
