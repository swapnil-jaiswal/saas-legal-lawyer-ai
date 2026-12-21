// F19: extraction walks its built request for unregistered names and numbers and restores them in the answer; a
// section body given without its request is refused rather than masked by a different map. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { previewMask } from '@arzi/core/masking';
import type { ExtractRequest, ModelResponse } from '@arzi/core/api';
import type * as M from '@arzi/core/matter';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { extractMaskMap, extractText, runExtract } from './runExtract';
import { runSection } from './runSection';

const AT = '2026-12-21T10:00:00.000Z';
const REGISTERED = 'Zorvan Quillfeather';
const NAME = 'Ramesh Kumar';
const PHONE = ['98765', '43210'].join(' ');
const BARE = `My client ${NAME} can be reached at ${PHONE}`;
const PARTIES: M.Party[] = [{ id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' }];

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput, parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision, catalogue: S.SECTION_CATALOGUE,
};

const matter = (): M.MatterBodyV1 => ({
  ...emptyMatter(), parties: PARTIES, bareFacts: BARE,
  facts: [{ id: 'f1', text: 'The defendant threatens to alienate the disputed plot.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
});

describe('F19 extraction privacy', () => {
  it('hides an unregistered name and phone in the request and restores them in the proposed fact', async () => {
    const sent: string[] = [];
    let n = 0;
    const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ExtractRequest;
      // The model answers from the masked text it was sent, echoing it as a grounded fact.
      return { ok: true, data: { task: req.task, requestId: req.requestId, truncated: false,
        output: { facts: [{ text: req.maskedText, quote: req.maskedText }], chronology: [], questions: [] },
        usage: { model: 'light-model', promptVersion: 'e3', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const r = await runExtract({ matterId: 'm1', matter: matter() }, deps);
    if (!r.ok) throw new Error(r.code);
    expect(sent).toHaveLength(1);
    const json = sent[0] ?? '';
    expect(json).not.toContain(NAME);
    expect(json).not.toContain(PHONE);
    // The confirmation sheet reads the same map, so its exact text is the text sent.
    const m = matter();
    const map = extractMaskMap(m, realCore.buildMaskMapFromParties(m.parties), realCore.maskDeep);
    expect((JSON.parse(json) as ExtractRequest).maskedText).toBe(previewMask(extractText(m), map).masked);
    expect(json).toContain('[[PARTY_2]]');
    const added = r.matter.facts.filter((fact) => fact.id !== 'f1');
    expect(added).toHaveLength(1);
    expect(added[0]?.text).toBe(BARE);
    expect(added[0]?.quote).toBe(BARE);
    expect(JSON.stringify(added)).not.toContain('[[PARTY_');
  });
});

describe('F19 runSection refuses a body without its request', () => {
  it('returns invalid_output and makes no model call', async () => {
    const call = vi.fn();
    const build = vi.fn();
    const deps = { client: { call }, build, core: realCore, now: () => AT, newId: () => 'id-1' } as unknown as DraftingDeps;
    const r = await runSection({
      matterId: 'm1', matter: matter(), sectionId: 'facts' as never, instruction: null,
      template: DEFAULT_TEMPLATE, passageText: () => null,
      body: { op: 'model', json: '{}' } as OutgoingBody<'model'>,
    }, deps);
    expect(r).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(build).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  });
});
