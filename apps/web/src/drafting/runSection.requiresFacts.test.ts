// A section missing from the runner's catalogue still follows the document type's own rule: verification needs no
// fact and is drafted, while a section of the type that does need one is refused before any call.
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

const core = (catalogue: DraftingCore['catalogue']): DraftingCore => ({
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
  catalogue,
});

const matter = (over: Partial<M.MatterBodyV1> = {}): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather was evicted.',
  reliefSought: 'Quash the order', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'resident' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const run = async (sectionId: string, m: M.MatterBodyV1, catalogue: DraftingCore['catalogue']) => {
  let n = 0;
  const output = { paragraphs: [{ id: 'new-1', text: 'Zorvan Quillfeather verifies this petition.', factIds: [] }],
    questions: [] };
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId, output, truncated: false, usage,
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(catalogue), now: () => AT,
    newId: () => `id-${++n}` };
  const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId,
    instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null };
  return { result: await runSection(input as unknown as Parameters<typeof runSection>[0], deps), call };
};

describe('runSection: facts rule comes from the document type, not the catalogue default', () => {
  it('drafts verification with no fact even when the catalogue does not name it', async () => {
    const { result, call } = await run('verification', matter(), []);
    expect(result.ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('refuses facts with no confirmed fact when the catalogue does not name it', async () => {
    const { result, call } = await run('facts', matter(), []);
    expect(result).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(call).not.toHaveBeenCalled();
  });

  // Review 6: the refusal names the stage 6 place of the facts, in the catalogue's words, never the old Entry tab.
  it('says where to confirm a fact in the stage 6 words', async () => {
    const { result } = await run('facts', matter(), []);
    expect(result).toMatchObject({ ok: false, code: 'invalid_output',
      message: 'Confirm at least one fact in the Brief step "Check facts and dates" first.' });
    expect(JSON.stringify(result)).not.toContain('Entry tab');
  });

});
