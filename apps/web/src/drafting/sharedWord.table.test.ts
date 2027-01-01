// The audit table for a word two parties share, through the section runner: what is sent, what comes back,
// and what an old draft sends and gets back. Invented names only.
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
const body = (newDraft: boolean, parties: Party[], sentence: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties,
  facts: [{ id: 'f1', text: sentence, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...(newDraft ? { paperLayout: 2 as const } : {}),
})

const run = async (newDraft: boolean, parties: Party[], sentence: string, instruction: string | null = null) => {
  const sent: string[] = []
  const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(b.json)
    const req = JSON.parse(b.json) as ModelRequest
    const maskedFacts = (req as unknown as { matter: { facts: { text: string }[] } }).matter.facts
    const masked = maskedFacts[0]?.text ?? ''
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { paragraphs: [{ id: 'new-1', text: masked, factIds: ['f1'] }], questions: [] },
      truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
  })
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => AT, newId: () => 'id-1' }
  const result = await runSection({ matterId: 'd1', matter: body(newDraft, parties, sentence), sectionId: 'facts',
    instruction, template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
  const json = sent[0] ?? ''
  const parsed = JSON.parse(json || '{}') as { matter?: { facts?: { text: string }[] } }
  const sentText = parsed.matter?.facts?.[0]?.text ?? ''
  const back = result.ok ? result.matter.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text ?? '' : ''
  return { result, sent: sentText, back, json }
}

const sensitive = (parties: Party[]): string[] => parties.flatMap((p) => [p.name, ...p.aliases])
  .flatMap((name) => (name ?? '').split(/\s+/)).filter((word) => word.length >= 3)

const rows: { name: string; parties: Party[]; sentence: string }[] = [
  { name: '1 two parties with one surname',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')],
    sentence: 'Tandakar signed the notice.' },
  { name: '2 three parties with one surname',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar'),
      party('c', 'respondent', 3, 'Orel Tandakar')],
    sentence: 'Tandakar signed the notice.' },
  { name: '3a a party surname also a typed hidden word',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar'),
      { id: 'h1', role: 'other_person', order: 3, name: 'Tandakar', aliases: [], description: '', hidden: true }],
    sentence: 'Tandakar signed the notice.' },
  { name: '3b a party surname also a relative after w/o',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']),
      party('b', 'respondent', 2, 'Mirel Selk w/o Rovan Tandakar')],
    sentence: 'Tandakar signed the notice.' },
  { name: '4 an alias that equals another party surname',
    parties: [party('a', 'petitioner', 1, 'Zorvan Quillfeather', ['Selk']), party('b', 'respondent', 2, 'Mirel Selk')],
    sentence: 'Selk signed the notice.' },
  { name: '5 full name and bare surname in one sentence',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')],
    sentence: 'Zorvan Tandakar and Tandakar signed the notice.' },
  { name: '6a alias under one party only',
    parties: [party('a', 'petitioner', 1, 'Zorvan Quillfeather', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')],
    sentence: 'Tandakar signed the notice.' },
  { name: '6b alias under the other party',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar'), party('b', 'respondent', 2, 'Mirel Quillfeather', ['Tandakar'])],
    sentence: 'Tandakar signed the notice.' },
  { name: '6c alias under both parties',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']),
      party('b', 'respondent', 2, 'Mirel Tandakar', ['Tandakar'])],
    sentence: 'Tandakar signed the notice.' },
  { name: '7 possessive and plural',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')],
    sentence: "Tandakar's notice reached the Tandakars." },
  { name: '9 start of sentence and capitals',
    parties: [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')],
    sentence: 'TANDAKAR signed; Tandakar says so.' },
  { name: '8 Hindi case endings joined and apart',
    parties: [party('a', 'petitioner', 1, 'ज़ोरवन तंडकर', ['तंडकर']), party('b', 'respondent', 2, 'मीरेल तंडकर')],
    sentence: 'तंडकर ने तंडकरको तंडकरका तंडकरसे नोटिस भेजा।' },
]

describe('the shared-word table through the section runner', () => {
  for (const row of rows) {
    it(`new draft: ${row.name} hides every name and comes back as written`, async () => {
      const { result, sent, back, json } = await run(true, row.parties, row.sentence)
      if (row.name.startsWith('7')) {
        // Today's guard refuses this sentence; the new mark must end it the same way, with nothing sent.
        expect(result.ok).toBe(false)
        expect(!result.ok && result.code).toBe('unmasked_name')
        expect(json).toBe('')
        return
      }
      expect(result.ok ? 'ok' : `${result.code} ${result.message}`).toBe('ok')
      for (const word of sensitive(row.parties)) {
        if (word === 'w/o') continue
        // w/o relative words are checked by the fact text itself; nothing the register hides may stand in it.
        expect(sent.toLowerCase()).not.toContain(word.toLowerCase())
      }
      expect(sent).toContain('[[')
      expect(back.toLowerCase()).toBe(row.sentence.toLowerCase())
      expect(json).not.toContain(row.sentence)
    })
    it(`old draft: ${row.name} sends and gets back exactly as today`, async () => {
      const { result, sent } = await run(false, row.parties, row.sentence)
      if (row.name.startsWith('7')) {
        expect(result.ok).toBe(false)
        expect(!result.ok && result.code).toBe('unmasked_name')
        return
      }
      expect(result.ok ? 'ok' : `${result.code} ${result.message}`).toBe('ok')
      // Today's map gives the shared word a party token (the first holder of it), never an own token after the parties.
      expect(sent).toContain(row.name.startsWith('6b') ? '[[PARTY_2]]' : '[[PARTY_1]]')
      expect(sent).not.toContain('[[PARTY_3]]')
    })
  }

  it('10 revise: new draft sends the shared word under its own token and keeps it back', async () => {
    const parties = [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')]
    const m = body(true, parties, 'Tandakar signed the notice.')
    m.sections = { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'p', paragraphs: [
        { id: 'p1', text: 'Earlier words.', factIds: ['f1'], basis: null }] }] } }
    const sent: string[] = []
    const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      sent.push(b.json)
      const req = JSON.parse(b.json) as ModelRequest
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'p1', text: '[[PARTY_3]] signed the notice.', factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
    })
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => AT, newId: () => 'id-1' }
    const result = await runSection({ matterId: 'd1', matter: m, sectionId: 'facts', instruction: 'tighten',
      template: DEFAULT_TEMPLATE, passageText: () => null }, deps)
    expect(result.ok).toBe(true)
    expect(sent[0]).toContain('revise_section')
    expect(sent[0]).not.toContain('Tandakar')
    if (!result.ok) return
    expect(result.matter.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text).toBe('Tandakar signed the notice.')
  })
})

// Condition B: the mark of the shared word does not tell the AI that it stands for a party or which one.
describe('the shared-word mark tells the AI no party', () => {
  it('the party list, legend and text around the mark link it to no party', async () => {
    const parties = [party('a', 'petitioner', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 'respondent', 2, 'Mirel Tandakar')]
    const { result, json } = await run(true, parties, 'Tandakar signed the notice.')
    expect(result.ok).toBe(true)
    const req = JSON.parse(json) as { matter: { parties: { name: string; role: string; description?: string }[];
      facts: { text: string }[] } }
    const sent = req.matter.facts[0]?.text ?? ''
    const token = /\[\[PARTY_\d+\]\]/.exec(sent)?.[0] ?? ''
    expect(token).not.toBe('[[PARTY_1]]')
    expect(token).not.toBe('[[PARTY_2]]')
    // The shared word's mark has no row in the party list: the list holds the two parties and nothing else.
    const list = req.matter.parties
    expect(list.map((row) => row.name)).toEqual(['[[PARTY_1]]', '[[PARTY_2]]'])
    expect(list.map((row) => row.role)).toEqual(['petitioner', 'respondent'])
    const number = Number(/\[\[PARTY_(\d+)\]\]/.exec(token)?.[1] ?? '0')
    expect(list.length).toBeLessThan(number)
    const around = sent.slice(Math.max(0, sent.indexOf(token) - 40), sent.indexOf(token) + token.length + 40)
    console.log('REQUEST AROUND MARK:', JSON.stringify(around))
    // Nothing in the request body ties the mark to one party: no description, role or legend row names it.
    const before = json.slice(0, json.indexOf(token))
    expect(before).not.toContain('Tandakar = ' + token)
  })
})
