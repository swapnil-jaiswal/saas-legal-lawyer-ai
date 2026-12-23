// The case register's names guard before a section request: a hidden person of the case whose name stands in a text
// the request carries is hidden even when the paper's own party list does not hold that person. The it.fails case
// waits for the guard to be wired into the request builder, which takes the people list of the case as `people` on
// the run's input; the plain case holds today (a hidden word already on the paper is masked by the ordinary map).
import { describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { personOf } from '@arzi/core/caseFixtures';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';

const AT = '2026-12-21T10:00:00.000Z';
const HIDDEN = /tandakar/i;

const core: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

// One visible party and one confirmed fact: the fact names Tandakar, whom only the case register holds. The paper is
// joined to a case (caseRegister present), so the guard runs on its requests. withHiddenParty puts the hidden word on
// the paper's own list, as taking a register entry into the paper does.
const onPaper = (withHiddenParty: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    ...(withHiddenParty ? [{ id: 'ph', role: 'other_person' as const, order: 2, name: 'Mira Tandakar',
      aliases: ['Tandakar'], description: 'Hidden word', hidden: true as const }] : []),
  ],
  facts: [{ id: 'f1', text: 'Tandakar was heard on the application.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
} as unknown as MatterBodyV1);
// The paper is joined to a case, so the case register's state is on it and the guard runs on its requests.
const joined = (m: MatterBodyV1): MatterBodyV1 => ({ ...(m as unknown as Record<string, unknown>),
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as MatterBodyV1);

const people = [personOf('p1', 'Mira Tandakar')];

const send = async (matter: MatterBodyV1, registerPeople: readonly ReturnType<typeof personOf>[] | null) => {
  const sent: string[] = [];
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(body.json);
    const request = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: request.task, requestId: request.requestId,
      output: { paragraphs: [{ id: 'n1', text: 'The witness was heard.', factIds: ['f1'] }], questions: [] },
      truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => AT, newId: () => 'id-1' };
  const input = { matterId: 'd1', matter, sectionId: 'facts' as const, instruction: null, template: DEFAULT_TEMPLATE,
    passageText: () => null, people: registerPeople };
  const result = await runSection(input as Parameters<typeof runSection>[0], deps);
  return { result, sent };
};

describe('the case register names guard on a section request', () => {
  it('hides a hidden person of the case who is already a hidden word of the paper', async () => {
    const { result, sent } = await send(joined(onPaper(true)), people);
    expect(result.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(HIDDEN);
    expect(sent[0]).toContain('[[PARTY_');
  });

  it.fails('hides a hidden person of the case who is on no party of the paper', async () => {
    const { result, sent } = await send(joined(onPaper(false)), people);
    expect(result.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(HIDDEN);
    expect(sent[0]).toContain('[[PARTY_');
  });
});
