// An OLD draft sends a word two parties share under its own mark and gets it back as written, in English and in
// Hindi; the words already saved in it stay as they are, and a draft with no shared word sends what it always sent.
// Invented names only.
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
const run = async (matter: MatterBodyV1, instruction: string | null = null) => {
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
  const result = await runSection({ matterId: 'd1', matter, sectionId: 'facts', instruction,
    template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
  const parsed = JSON.parse(sent[0] ?? '{}') as { matter?: { facts?: { text: string }[] } }
  const back = result.ok ? result.matter.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text ?? '' : ''
  return { result, sent: parsed.matter?.facts?.[0]?.text ?? '', back, json: sent[0] ?? '' }
}
const rows = [
  { lang: 'English', one: 'Zorvan Quillfeather', two: 'Mirel Tandakar', word: 'Tandakar',
    sentence: 'Tandakar signed the notice.', sent: '[[PARTY_3]] signed the notice.',
    saved: 'Zorvan Quillfeather signed the notice.' },
  { lang: 'Hindi', one: 'ज़ोरवन क्विलफ़ेदर', two: 'मीरेल तंडकर', word: 'तंडकर',
    sentence: 'तंडकर ने नोटिस पर हस्ताक्षर किए।', sent: '[[PARTY_3]] ने नोटिस पर हस्ताक्षर किए।',
    saved: 'ज़ोरवन क्विलफ़ेदर ने नोटिस पर हस्ताक्षर किए।' },
] as const

describe('a word two parties share in an old draft', () => {
  for (const row of rows) {
    const parties = [party('a', 'petitioner', 1, row.one, [row.word]), party('b', 'respondent', 2, row.two)]
    it(`${row.lang}: goes out under its own mark and comes back as written, never as a full name`, async () => {
      const { result, sent, back } = await run(oldMatter(parties, row.sentence))
      expect(result.ok).toBe(true)
      expect(sent).toBe(row.sent)
      expect(back).toBe(row.sentence)
    })

    it(`${row.lang}: words completed wrongly before stay as they are; only the new revision is corrected`, async () => {
      const matter = oldMatter(parties, row.sentence)
      matter.sections = { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'p',
          paragraphs: [{ id: 'p1', text: row.saved, factIds: ['f1'], basis: null }] }] } }
      const before = structuredClone(matter)
      const { result, back } = await run(matter, 'tighten')
      expect(result.ok).toBe(true)
      expect(back).toBe(row.sentence)
      expect(matter).toEqual(before)
      if (result.ok) expect(result.matter.sections.facts?.revisions[0]).toEqual(before.sections.facts?.revisions[0])
    })

    it(`${row.lang}: with the word held by one party only, the request is byte for byte the one it always sent`, async () => {
      const alone = [party('a', 'petitioner', 1, row.one, [row.word]), party('b', 'respondent', 2, 'Orel Selk')]
      const { result, sent, json } = await run(oldMatter(alone, row.sentence))
      expect(result.ok).toBe(true)
      expect(sent).toBe(row.sent.replace('PARTY_3', 'PARTY_1'))
      expect(json).not.toContain('PARTY_3')
    })
  }
})
