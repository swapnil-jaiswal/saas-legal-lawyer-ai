// A word two parties share in a section draft: a new draft and an old one both send its own token and show the
// word as written. Invented names only.
import { describe, expect, it, vi } from 'vitest'
import type { MatterBodyV1 } from '@arzi/core/matter'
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
const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
}
const matter = (newDraft: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Tandakar'], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'Tandakar signed the notice.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...(newDraft ? { paperLayout: 2 as const } : {}),
})

describe('a shared word in a section draft', () => {
  it('new draft: sends its own token and shows the word back as written', async () => {
    const sent: string[] = []
    const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      sent.push(body.json)
      const req = JSON.parse(body.json) as ModelRequest
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: 'Tandakar signed the notice. [[PARTY_3]] signed.', factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
    })
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => 'id-1' }
    const result = await runSection({ matterId: 'd1', matter: matter(true), sectionId: 'facts', instruction: null,
      template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
    expect(result.ok).toBe(true)
    expect(sent[0]).not.toContain('Zorvan Quillfeather')
    expect(sent[0]).not.toContain('Mirel Tandakar')
    if (!result.ok) return
    const paragraphs = result.matter.sections.facts?.revisions.at(-1)?.paragraphs ?? []
    expect(paragraphs.map((p) => p.text).join(' ')).not.toContain('Zorvan Quillfeather')
  })

  it('old draft: sends its own token too and shows the word back as written', async () => {
    const sent: string[] = []
    const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      sent.push(body.json)
      const req = JSON.parse(body.json) as ModelRequest
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: '[[PARTY_3]] signed. [[PARTY_1]] paid.', factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
    })
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => 'id-1' }
    const result = await runSection({ matterId: 'd1', matter: matter(false), sectionId: 'facts', instruction: null,
      template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
    expect(result.ok).toBe(true)
    expect(sent[0]).toContain('[[PARTY_3]] signed the notice.')
    if (!result.ok) return
    const paragraphs = result.matter.sections.facts?.revisions.at(-1)?.paragraphs ?? []
    expect(paragraphs.map((p) => p.text).join(' ')).toBe('Tandakar signed. Zorvan Quillfeather paid.')
  })
})
