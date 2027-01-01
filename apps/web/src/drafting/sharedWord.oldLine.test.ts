// The one line for old drafts: when sharedWordKeepsOwnMark answers true, an OLD draft sends the shared word under
// its own mark and gets it back as written; unmocked, the same old draft behaves as today. Invented names only.
import { describe, expect, it, vi } from 'vitest'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import type { ModelRequest, ModelResponse } from '@arzi/core/api'
import * as C from '@arzi/core/citations'
import * as G from '@arzi/core/grounding'
import * as K from '@arzi/core/masking'
import * as S from '@arzi/core/sections'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract'
import { buildOutgoing } from './outgoing'
import { runSection } from './runSection'

const AT = '2026-12-21T10:00:00.000Z'
const core: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
}
const party = (id: string, role: Party['role'], order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role, order, name, aliases, description: '' })
const oldMatter = (parties: Party[], sentence: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties,
  facts: [{ id: 'f1', text: sentence, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
})
const run = async (runner: typeof runSection, matter: MatterBodyV1) => {
  const sent: string[] = []
  const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(b.json)
    const req = JSON.parse(b.json) as ModelRequest
    const masked = (req as unknown as { matter: { facts: { text: string }[] } }).matter.facts[0]?.text ?? ''
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { paragraphs: [{ id: 'new-1', text: masked, factIds: ['f1'] }], questions: [] },
      truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
  })
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => AT, newId: () => 'id-1' }
  const result = await runner({ matterId: 'd1', matter, sectionId: 'facts', instruction: null,
    template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
  const parsed = JSON.parse(sent[0] ?? '{}') as { matter?: { facts?: { text: string }[] } }
  const back = result.ok ? result.matter.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text ?? '' : ''
  return { result, sent: parsed.matter?.facts?.[0]?.text ?? '', back }
}
const parties = [party('a', 'petitioner', 1, 'Zorvan Quillfeather', ['Tandakar']),
  party('b', 'respondent', 2, 'Mirel Tandakar')]
const sentence = 'Tandakar signed the notice.'

describe('sharedWordKeepsOwnMark for an old draft', () => {
  it('unmocked old draft sends the party mark and shows the party name, as today', async () => {
    const { result, sent, back } = await run(runSection, oldMatter(parties, sentence))
    expect(result.ok).toBe(true)
    expect(sent).toBe('[[PARTY_1]] signed the notice.')
    expect(back).toBe('Zorvan Quillfeather signed the notice.')
  })

  it('mocked to answer true, an old draft sends the shared word under its own mark and gets it back as written', async () => {
    vi.resetModules()
    vi.doMock('@arzi/core/paperLayout', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@arzi/core/paperLayout')>()
      return { ...actual, sharedWordKeepsOwnMark: () => true }
    })
    try {
      const mocked = await import('./runSection')
      const { result, sent, back } = await run(mocked.runSection, oldMatter(parties, sentence))
      expect(result.ok).toBe(true)
      expect(sent).toBe('[[PARTY_3]] signed the notice.')
      expect(back).toBe(sentence)
    } finally {
      vi.doUnmock('@arzi/core/paperLayout')
      vi.resetModules()
    }
  })
})
