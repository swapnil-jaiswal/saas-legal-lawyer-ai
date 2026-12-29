// A stand-in mark the model wrote in another case or spacing (party_2, PARTY_ 2) or a number no party has cannot stay
// in a stored paragraph as raw code: a known mark comes back as the party's name, a mark that belongs to nobody is
// stored as the app's blank ('__________') so the blank-left note before the download names it. Invented data only.
import { describe, expect, it, vi } from 'vitest'
import type { ModelResponse } from '@arzi/core/api'
import * as K from '@arzi/core/masking'
import * as G from '@arzi/core/grounding'
import * as S from '@arzi/core/sections'
import * as C from '@arzi/core/citations'
import type * as M from '@arzi/core/matter'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract'
import { buildOutgoing } from './outgoing'
import { runSection } from './runSection'

const AT = '2026-12-13T10:00:00.000Z'
const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties,
  maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep, findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput, parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision, catalogue: S.SECTION_CATALOGUE,
}
const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: 'resident of Lucknow' })
const PARTIES = [party('pa', 1, 'Zorvan Quillfeather', 'petitioner'), party('pb', 2, 'Mirel Tandakar', 'respondent')]
const FACT: M.Fact = { id: 'f1', text: 'Zorvan Quillfeather received the eviction order on 2026-01-05.',
  source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }
const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', reliefSought: 'Quash the order',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES,
  impugnedOrder: null, bareFacts: '', facts: [FACT], chronology: [], annexures: [], interview: [], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const USAGE = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 100, outputTokens: 50, costMicroUsd: 9 }
const run = async (text: string): Promise<M.SectionDraft | undefined> => {
  let n = 0
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    const req = JSON.parse(body.json) as { task: 'draft_section'; requestId: string }
    return { ok: true, data: { task: req.task, requestId: req.requestId, truncated: false, usage: USAGE,
      drafts: { used: 1, limit: 10, remaining: 9 },
      output: { paragraphs: [{ id: 'new-1', text, factIds: ['f1'] }], questions: [] } } }
  })
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => `id-${++n}` }
  const r = await runSection({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: matter(), sectionId: 'facts',
    instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
  if (!r.ok) throw new Error(r.code)
  return r.matter.sections.facts
}
const savedText = (d: M.SectionDraft | undefined): string => d?.revisions.at(-1)?.paragraphs[0]?.text ?? ''

describe('a stand-in mark in the model answer', () => {
  it.each([
    ['another case', 'party_2 met the advocate on 2026-01-05.'],
    ['a space inside the name', 'PARTY_ 2 met the advocate on 2026-01-05.'],
  ])('with %s is put back as the registered name, never left as code', async (_why, text) => {
    const saved = savedText(await run(text))
    expect(saved).toContain('Mirel Tandakar')
    expect(saved).not.toMatch(/party/i)
  })

  it.each([
    ['a number no party has', 'party_9 paid the fee on 2026-01-05.'],
    ['a number no party has, in capitals', 'Party_9 paid the fee on 2026-01-05.'],
  ])('with %s is stored as the blank to fill, never as raw code', async (_why, text) => {
    const saved = savedText(await run(text))
    expect(saved).toContain('__________')
    expect(saved).not.toMatch(/party[ _]*9/i)
  })
})
