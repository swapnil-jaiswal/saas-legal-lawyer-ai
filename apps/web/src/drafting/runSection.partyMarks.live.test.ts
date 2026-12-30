// A party stand-in mark is put back only when a section is saved, and only from the very mask map of that request: a
// double-bracketed mark in another case or with spaces inside the double brackets becomes the registered name. Every
// other word — a bare party_2, an underscore-joined word, ordinary words — stays exactly as written, and a mark left
// in double brackets stays in the saved text so the screen shows it as a hidden name and the download still stops on
// it. Invented data only.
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
    ['another case inside double brackets', '[[party_2]] met the advocate on 2026-01-05.',
      'Mirel Tandakar met the advocate on 2026-01-05.'],
    ['spaces inside the double brackets', '[[ PARTY_2 ]] met the advocate on 2026-01-05.',
      'Mirel Tandakar met the advocate on 2026-01-05.'],
    ['a Devanagari digit inside double brackets', '[[PARTY_२]] met the advocate on 2026-01-05.',
      'Mirel Tandakar met the advocate on 2026-01-05.'],
  ])('with %s is put back as the registered name', async (_why, text, expected) => {
    expect(savedText(await run(text))).toBe(expected)
  })

  it.each([
    ['a bare mark', 'the third party_1 claimed the fee on 2026-01-05.'],
    ['a bare mark joined by underscores', 'my_party_1 claimed the fee on 2026-01-05.'],
    ['ordinary words', 'Party 2 of the agreement met the advocate on 2026-01-05.'],
  ])('leaves %s exactly as written', async (_why, text) => {
    expect(savedText(await run(text))).toBe(text)
  })

  it('leaves a bare mark for a number no party has exactly as written, never as a blank', async () => {
    const text = 'party_9 paid the fee on 2026-01-05.'
    expect(savedText(await run(text))).toBe(text)
  })

  it('leaves a double-bracketed number no party has for the checks to refuse, never storing it as a name', async () => {
    expect(savedText(await run('[[PARTY_9]] paid the fee on 2026-01-05.'))).toBe('')
  })
})
