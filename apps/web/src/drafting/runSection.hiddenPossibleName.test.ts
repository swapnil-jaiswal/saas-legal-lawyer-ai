// A single first name in a confirmed fact, hidden through the ordinary hidden-word entry of the register, travels as
// its token in the request and comes back whole in the reply. Nothing is hidden without that entry.
import { describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';

const AT = '2026-12-21T10:00:00.000Z';
const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

const matter = (hidden: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    ...(hidden ? [{ id: 'ph', role: 'other_person' as const, order: 2, name: 'Ramesh', aliases: [], description: '', hidden: true as const }] : []),
  ],
  facts: [{ id: 'f1', text: 'The heir is Ramesh today.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
});

const sent: string[] = [];
const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
  sent.push(body.json);
  const req = JSON.parse(body.json) as ModelRequest;
  return { ok: true as const, data: { task: req.task, requestId: req.requestId,
    output: { paragraphs: [{ id: 'new-1', text: 'The heir is [[PARTY_2]] today.', factIds: ['f1'] }], questions: [] },
    truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
});
const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => 'id-1' };

describe('a possible first name hidden for a request', () => {
  it('is in clear before Hide and whole in the reply after it is hidden', async () => {
    const input = (held: MatterBodyV1) => ({ matterId: 'd1', matter: held, sectionId: 'facts' as const, instruction: null,
      template: DEFAULT_TEMPLATE, passageText: () => null });
    const before = await runSection(input(matter(false)), deps);
    expect(before.ok).toBe(true);
    expect(sent[0]).toContain('Ramesh');
    sent.length = 0;
    const after = await runSection(input(matter(true)), deps);
    expect(after.ok).toBe(true);
    expect(sent[0]).not.toContain('Ramesh');
    expect(sent[0]).toContain('[[PARTY_2]]');
    if (!after.ok) return;
    const paragraphs = after.matter.sections.facts?.revisions.at(-1)?.paragraphs ?? [];
    expect(paragraphs.map((p) => p.text).join(' ')).toContain('Ramesh');
    expect(JSON.stringify(after.matter)).not.toContain('[[PARTY_');
  });
});
