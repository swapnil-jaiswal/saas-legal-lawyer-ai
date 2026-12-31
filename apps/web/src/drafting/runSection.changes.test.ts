// Piece C2 repair: a change-only (version 2) revision judged with the real core. Untouched paragraphs keep their
// exact records (basis and hand-edit marks) and are never dropped; a rejected replacement leaves the original words
// in force; removals respect references in other sections; added paragraph references follow their new ids; an
// all-remove answer is refused.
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

const output = (change: Record<string, unknown>) => ({ changed: [], added: [], removed: [], questions: [], ...change });

const run = async (m: M.MatterBodyV1, sectionId: M.ModelSectionId, change: Record<string, unknown>) => {
  let n = 0;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId, output: output(change), truncated: false,
      usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: core(), now: () => AT,
    newId: () => `id-${++n}` };
  const base = S.buildSectionRequest({ m, matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', sectionId,
    instruction: 'Change one line.', requestId: 'r-1', passageText: () => null });
  const request = { ...base, task: 'revise_section' as const, instruction: 'Change one line.',
    current: { sectionId, paragraphs: [] }, reviseVersion: 2 as const };
  const input = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, sectionId,
    instruction: 'Change one line.', template: DEFAULT_TEMPLATE, passageText: () => null, request };
  return { result: await runSection(input as unknown as Parameters<typeof runSection>[0], deps), call };
};

const inForce = (m: M.MatterBodyV1, sectionId: M.SectionId) => S.revisionInForce(m.sections[sectionId])?.paragraphs ?? [];

describe('runSection: change-only (version 2) revision', () => {
  it('keeps untouched paragraphs exact, with their basis and hand-edit marks', async () => {
    const mine = para('p1', 'My own note on the rent.', { factIds: [], basis: 'records', editedBy: 'advocate',
      editedAt: AT });
    const m = matter({ sections: { facts: draft('facts', [mine, para('p2', 'The notice was served.')]) } });
    const { result } = await run(m, 'facts', { changed: [{ id: 'p2', text: 'The notice was served at once.',
      factIds: ['f1'] }] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved[0]).toEqual(mine);
    expect(saved[1]).toMatchObject({ id: 'p2', text: 'The notice was served at once.', basis: null });
  });

  it('never drops an untouched paragraph or the original words of a rejected replacement', async () => {
    const mine = para('p1', 'My own note without a fact.', { factIds: [], basis: null, editedBy: 'advocate',
      editedAt: AT });
    const m = matter({ sections: { facts: draft('facts', [mine, para('p2', 'The notice was served.')]) } });
    const { result } = await run(m, 'facts', {
      changed: [{ id: 'p2', text: 'The notice was served on 9 August 2019.', factIds: ['f1'] }],
      added: [{ id: 'new-1', text: 'A further paragraph was added.', factIds: ['f1'] }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved.map((p) => p.text)).toEqual(['My own note without a fact.', 'The notice was served.',
      'A further paragraph was added.']);
    expect(saved[0]).toEqual(mine);
  });

  it('refuses a removal that a surviving paragraph of another section still refers to', async () => {
    const m = matter({ sections: {
      facts: draft('facts', [para('p1', 'The notice was served.'), para('p2', 'The reply was late.')]),
      grounds: draft('grounds', [para('g1', 'See {{para:p2}} for the date.')]),
    } });
    const { result } = await run(m, 'facts', { removed: ['p2'] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_output' });
  });

  it('rewrites references to added paragraphs when grounding gives them their final ids', async () => {
    const m = matter({ sections: { facts: draft('facts', [para('p1', 'The first paragraph.')]) } });
    const { result } = await run(m, 'facts', { added: [
      { id: 'new-a', text: 'The first addition.', factIds: ['f1'] },
      { id: 'new-b', text: 'See {{para:new-a}}.', factIds: ['f1'] },
    ] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = inForce(result.matter, 'facts');
    expect(saved).toHaveLength(3);
    const first = saved[1];
    const second = saved[2];
    expect(first?.text).toBe('The first addition.');
    expect(second?.text).toBe(`See {{para:${first?.id}}}.`);
    expect(second?.text).not.toContain('{{para:new-a}}');
  });

  it('writes no new revision when every changed paragraph is rejected', async () => {
    const approved: M.SectionDraft = { ...draft('facts', [para('p1', 'The notice was served.')]), status: 'approved' };
    const m = matter({ sections: { facts: approved } });
    const { result } = await run(m, 'facts', { changed: [{ id: 'p1', text: 'The notice was served on 9 August 2019.',
      factIds: ['f1'] }] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = result.matter.sections.facts;
    expect(saved?.revisions).toHaveLength(1);
    expect(saved?.currentRev).toBe(1);
    expect(saved?.status).toBe('approved');
    expect(inForce(result.matter, 'facts').map((p) => p.text)).toEqual(['The notice was served.']);
  });

  it('refuses removing every paragraph of the section instead of doing nothing quietly', async () => {
    const m = matter({ sections: { facts: draft('facts', [para('p1', 'One.'), para('p2', 'Two.')]) } });
    const { result } = await run(m, 'facts', { removed: ['p1', 'p2'] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_output' });
  });
});
