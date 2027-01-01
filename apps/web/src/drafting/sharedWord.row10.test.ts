// Row 10: reading facts from a document (extract), reading summary, reading review and follow-up question through
// the app's own request code; a new draft gives the shared word its own mark, an old draft behaves as today.
// Invented names only.
import { describe, expect, it, vi } from 'vitest'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import type { ExtractRequest, ModelResponse } from '@arzi/core/api'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import * as C from '@arzi/core/citations'
import * as G from '@arzi/core/grounding'
import * as K from '@arzi/core/masking'
import * as S from '@arzi/core/sections'
import { buildMaskMapFromParties } from '@arzi/core/masking'
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout'
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract'
import type { ReadingTransport } from '../contractReading'
import { buildOutgoing } from '../drafting/outgoing'
import { runExtract } from '../drafting/runExtract'
import { runReading } from '../reading/readingClient'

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
const parties = [party('a', 'petitioner', 1, 'Zorvan Quillfeather', ['Tandakar']),
  party('b', 'respondent', 2, 'Mirel Tandakar')]
const sentence = 'Tandakar signed the notice.'
const matter = (newDraft: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: sentence, reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  ...(newDraft ? { paperLayout: 2 as const } : {}),
})

// Extraction: runExtract masks the pasted text, grounds the reply on it and puts the names back.
const runExtractOf = async (newDraft: boolean) => {
  const sent: string[] = []
  const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(b.json)
    const req = JSON.parse(b.json) as ExtractRequest
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { facts: [{ text: req.maskedText, quote: req.maskedText }], chronology: [], questions: [] },
      truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
  })
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => AT, newId: () => 'id-1' }
  const result = await runExtract({ matterId: 'd1', matter: matter(newDraft) }, deps)
  const req = JSON.parse(sent[0] ?? '{}') as ExtractRequest
  return { result, maskedText: req.maskedText, facts: result.ok ? result.matter.facts : [] }
}

const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Tandakar signed the notice in the year 2018.' }] }
const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output,
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })

// Reading summary, review and follow-up: the fake model repeats the mark it was sent.
const runReadingOf = async (newDraft: boolean, task: 'summary' | 'review' | 'followup') => {
  const sent: ReadingRequest[] = []
  const question = 'Did Tandakar sign the notice?'
  const transport: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    const page = b.pages[0]?.text ?? ''
    const token = /\[\[PARTY_\d+\]\]/.exec(page)?.[0] ?? ''
    const heading = task === 'review' ? 'admitted' : task === 'followup' ? 'answer' : 'facts'
    const text = task === 'followup' ? `Yes, ${token} signed the notice.` : `${token} signed the notice in the year 2018.`
    return { ok: true as const, body: reply(b, { points: [{ heading, text, page: 1, quote: `${token} signed the notice` }] }) }
  }) }
  const map = buildMaskMapFromParties(parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(matter(newDraft)) })
  const args = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [], newRequestId: () => 'r1',
    task, ...(task === 'followup' ? { question } : {}) }
  let n = 0
  const out = await runReading({ ...args, newRequestId: () => `r${++n}` }, { transport, approve: async () => true })
  return { out, sent, question }
}

describe('Row 10: a shared word through extract and the reading client', () => {
  it('new draft extract sends its own mark and the fact comes back as written', async () => {
    const { result, maskedText, facts } = await runExtractOf(true)
    expect(result.ok).toBe(true)
    expect(maskedText).toBe('[[PARTY_3]] signed the notice.')
    expect(facts[0]?.text).toBe(sentence)
  })
  it('old draft extract sends the party mark and the fact shows the party name, as today', async () => {
    const { result, maskedText, facts } = await runExtractOf(false)
    expect(result.ok).toBe(true)
    expect(maskedText).toBe('[[PARTY_1]] signed the notice.')
    expect(facts[0]?.text).toBe('Zorvan Quillfeather signed the notice.')
  })

  for (const task of ['summary', 'review', 'followup'] as const) {
    it(`new draft reading ${task} sends its own mark and comes back as written`, async () => {
      const { out, sent } = await runReadingOf(true, task)
      expect(out.ok).toBe(true)
      const token = task === 'followup' ? /\[\[PARTY_\d+\]\]/.exec(sent[0]?.question ?? '')?.[0] : /\[\[PARTY_\d+\]\]/.exec(sent[0]?.pages[0]?.text ?? '')?.[0]
      expect(token).toBe('[[PARTY_3]]')
      if (!out.ok || !('result' in out)) return
      expect(out.result.points[0]?.text).toBe(task === 'followup' ? 'Yes, Tandakar signed the notice.' : 'Tandakar signed the notice in the year 2018.')
      if (task === 'followup') expect(sent[0]?.question).not.toContain('Tandakar')
    })
    it(`old draft reading ${task} sends the party mark and shows the party name, as today`, async () => {
      const { out, sent } = await runReadingOf(false, task)
      expect(out.ok).toBe(true)
      const token = task === 'followup' ? /\[\[PARTY_\d+\]\]/.exec(sent[0]?.question ?? '')?.[0] : /\[\[PARTY_\d+\]\]/.exec(sent[0]?.pages[0]?.text ?? '')?.[0]
      expect(token).toBe('[[PARTY_1]]')
      if (!out.ok || !('result' in out)) return
      // As today: the party's full name is put back, it is not on the page, so the point is not found.
      expect(out.result.points).toEqual([])
      expect(out.result.notFound[0]?.text).toBe(task === 'followup' ? 'Yes, Zorvan Quillfeather signed the notice.' : 'Zorvan Quillfeather signed the notice in the year 2018.')
    })
  }
})
