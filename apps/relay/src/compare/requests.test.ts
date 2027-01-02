// One test per row of the requests table. Invented names, invented model ids and a pretend fetch only: no real
// prompt text, key, model name or price. The route is the real handleModel with the real request builders, prompts,
// tool schemas and upstream body builder, so "byte for byte" is proven against the live code, not a copy.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicCall, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, Reservation, UsageLedger } from '../signatures'
import { handleModel } from '../routes/model'
import { callAnthropic as realCallAnthropic } from '../upstream/anthropic'
import { promptNameFor } from '../prompts'
import { toolFor } from '../upstream/toolSchemas'
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps'
import { NEW_PAPER_LAYOUT } from '@arzi/core/paperLayout'
import { buildCompareRequest, draftUnderTest, namesBack, savedSectionsFrom, stopOf } from './requests'
import type { CompareCase } from './requests'

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const KEY = ['sk', 'test', 'Invented', '0001'].join('-')
const MODEL_OLD = 'invented-model-alpha'
const MODEL_NEW = 'invented-model-beta'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const TODAY = '2027-01-02'
const sides = {
  old: { model: MODEL_OLD, level: 'low' },
  new: { model: MODEL_NEW, level: 'high' },
} as const
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const prompt = (name: string, tier: PromptRecord['tier']): PromptRecord =>
  ({ version: 'pv-' + name, text: 'TEXT-' + name, tier, maxOutputTokens: 700, toolDescription: 'TD-' + name })
const PROMPTS: Record<string, PromptRecord> = {
  'system.common': prompt('common', 'light'),
  'system.language.hi': prompt('lang-hi', 'light'),
  'section.facts': prompt('section-facts', 'drafting'),
  'section.synopsis': prompt('section-synopsis', 'drafting'),
  'doc.replication.reply': prompt('doc-rep-reply', 'drafting'),
  'doc.first_appeal.facts': prompt('doc-appeal-facts', 'drafting'),
  'doc.first_appeal.grounds_of_appeal': prompt('doc-appeal-grounds', 'drafting'),
  'revise': prompt('revise-v1', 'drafting'),
  'extract': prompt('extract', 'light'),
}
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const config = (model: string): ModelConfig => ({ drafting: model, light: model, anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { [model]: 500000 }, outputMode: 'json_schema' })
const prices: Prices = { models: { [MODEL_OLD]: { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }, [MODEL_NEW]: { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ANTHROPIC_API_KEY: KEY } as unknown as Env

/** Runs the real route on the very JSON the comparison would send and returns the exact upstream body string. */
async function liveBody(sentRequest: string, model: string, prompts: Record<string, PromptRecord> = PROMPTS):
  Promise<{ body: string; call: AnthropicCall }> {
  let body = ''
  let call: AnthropicCall | null = null
  const fetchImpl = vi.fn(async (_url: string, init?: { body?: string }) => {
    body = init?.body ?? ''
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"paragraphs":[],"questions":[]}' }], stop_reason: 'end_turn',
      usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 })
  }) as unknown as typeof fetch
  const ledger = {
    getUsage: vi.fn(async () => record()),
    claim: vi.fn(async (account: string, month: string, need: { maxCostMicroUsd: number }): Promise<ClaimResult> =>
      ({ ok: true, countsNew: true, record: record(), reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } as Reservation })),
    claimIk: vi.fn(), settle: vi.fn(async () => undefined), release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0),
  }
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2027-01-02T00:00:00Z'), waitUntil: vi.fn(),
    authorize: vi.fn(async () => ({ ok: true as const, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
      record: record(), limits, countsNew: false, reservation: null })),
    respond: vi.fn((status: number, json: unknown) => new Response(JSON.stringify(json), { status })),
    prompts: { get: vi.fn(async (n: PromptName) => prompts[n] ?? null) },
    callAnthropic: (c, d) => { call = c; return realCallAnthropic(c, { ...d, fetchImpl }) },
    toolFor, promptNameFor,
    prices, config: config(model), estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl,
  }
  const res = await (handleModel as HandleModel)(new Request('https://relay.example/v1/model', { method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
    body: sentRequest }), env, deps)
  const text = await res.text()
  expect(res.status, text).toBe(200)
  expect(call).not.toBeNull()
  return { body, call: call as unknown as AnthropicCall }
}

const PETITIONER = 'Zorvan Quillfeather'
const RESPONDENT = 'Tarquin Meadowbrook'
const makeCase = (id: string, docTypeId: CompareCase['docTypeId'], language: 'en' | 'hi'): CompareCase => {
  const body = { ...emptyMatter(), docTypeId, paperLayout: NEW_PAPER_LAYOUT, draftLanguage: language }
  const first = parseMatterBody(body)
  if (!first.ok) throw new Error('bad matter')
  const withParties = { ...first.matter, parties: [
    { id: 'party-1', role: 'petitioner' as const, order: 1, name: PETITIONER, aliases: [], description: '' },
    { id: 'party-2', role: 'respondent' as const, order: 2, name: RESPONDENT, aliases: [], description: '' },
  ] }
  const second = parseMatterBody(withParties)
  if (!second.ok) throw new Error('bad parties')
  return { id, docTypeId, language, matter: second.matter,
    source: `IN THE COURT OF MIRAGRAM (invented)\nPetitioner: ${PETITIONER}\nRespondent: ${RESPONDENT}\nThe respondent issued a notice on 14 March 2024.`,
    key: { changes: [{ id: 'c1', section: 'Facts', change: 'State the date of the notice.',
      currentText: ['The respondent issued a notice.', 'The date is not stated.'] },
    { id: 'c2', section: 'Reply', change: 'State the date of the notice.',
      currentText: ['A notice was received.'] }] } }
}
const CASES: Record<string, CompareCase> = {
  'k2-01-writ-stay': makeCase('k2-01-writ-stay', 'petition', 'en'),
  'k2-05-writ-stay-hi': makeCase('k2-05-writ-stay-hi', 'petition', 'hi'),
  'k2-04-notice-reply': makeCase('k2-04-notice-reply', 'replication', 'en'),
  'k2-03-appeal': makeCase('k2-03-appeal', 'first_appeal', 'en'),
}
const kase = (id: string): CompareCase => {
  const found = CASES[id]
  if (found === undefined) throw new Error('no case ' + id)
  return found
}
const settings = (prompts: Record<string, PromptRecord | undefined> = PROMPTS) => ({ outputMode: 'json_schema' as const, prompts })

describe('the comparison request is the live relay request', () => {
  it('section: v1 petition English, v1 petition Hindi and a later type equal the live route body byte for byte', async () => {
    const picks: { id: string; section: string }[] = [
      { id: 'k2-01-writ-stay', section: 'facts' },
      { id: 'k2-05-writ-stay-hi', section: 'facts' },
      { id: 'k2-04-notice-reply', section: 'reply' },
    ]
    for (const pick of picks) {
      const ready = buildCompareRequest({ case: kase(pick.id), task: 'section', section: pick.section, side: sides.old,
        settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
      expect(ready.ok, pick.id).toBe(true)
      if (!ready.ok) continue
      const live = await liveBody(ready.sentRequest, sides.old.model)
      // The legacy route path sends no effort; the side's level is the one field it adds, and it stands in the body.
      const withoutEffort = ready.bodyJson.replace(`,"effort":"${sides.old.level}"`, '')
      expect(withoutEffort, pick.id).toBe(live.body)
      expect(JSON.stringify(JSON.parse(ready.bodyJson).output_config)).toContain(`"effort":"${sides.old.level}"`)
    }
  })

  it('section with contextFrom needs savedSections; both sides carry the same saved text', () => {
    const c = kase('k2-03-appeal')
    const without = buildCompareRequest({ case: c, task: 'section', section: 'grounds_of_appeal', side: sides.old,
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(without).toMatchObject({ ok: false, reason: 'needs_saved_sections', section: 'grounds_of_appeal' })
    const savedSections = { facts: 'The trial court dismissed the suit on 3 March 2026.' }
    const a = buildCompareRequest({ case: c, task: 'section', section: 'grounds_of_appeal', side: sides.old, savedSections,
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    const b = buildCompareRequest({ case: c, task: 'section', section: 'grounds_of_appeal', side: sides.new, savedSections,
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    const ctxA = (JSON.parse(a.sentRequest) as { context: unknown }).context
    expect(ctxA).toEqual((JSON.parse(b.sentRequest) as { context: unknown }).context)
    expect(JSON.stringify(ctxA)).toContain('dismissed the suit')
    expect(JSON.stringify(a.body)).toContain('dismissed the suit')
  })
})

describe('savedSectionsFrom', () => {
  const d = (section: string, draftNo: 1 | 2, stopReason: string, text: string) =>
    ({ side: 'old side' as const, section, draftNo, stopReason, text })
  it('takes the old side draft 1 when it is good, else its draft 2', () => {
    const r = savedSectionsFrom([d('facts', 1, 'end_turn', 'First good text.'), d('reply', 1, 'max_tokens', 'Cut text'),
      d('reply', 2, 'tool_use', 'Second good text.'), { ...d('facts', 1, 'max_tokens', 'new side ignored'), side: 'new side' as const }])
    expect(r).toEqual({ ok: true, savedSections: { facts: 'First good text.', reply: 'Second good text.' } })
  })
  it('refuses, named by section, when neither draft is good', () => {
    const r = savedSectionsFrom([d('facts', 1, 'max_tokens', 'Cut one'), d('facts', 2, 'stop_sequence', 'Odd stop')])
    expect(r).toMatchObject({ ok: false, reason: 'saved_section_not_good', section: 'facts' })
  })
})

describe('facts and change tasks are the live extract and revise requests', () => {
  it('task facts is the live extract request for source', async () => {
    const ready = buildCompareRequest({ case: kase('k2-01-writ-stay'), task: 'facts', side: sides.old,
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(ready.ok).toBe(true)
    if (!ready.ok) return
    const live = await liveBody(ready.sentRequest, sides.old.model)
    expect(ready.bodyJson.replace(`,"effort":"${sides.old.level}"`, '')).toBe(live.body)
    const sent = JSON.parse(ready.sentRequest) as { task: string; maskedText: string }
    expect(sent.task).toBe('extract')
    expect(sent.maskedText).toContain('[[PARTY_')
    expect(sent.maskedText).not.toContain(PETITIONER)
  })

  it('task change is the live revise request with the change currentText as current and its instruction', async () => {
    const c = kase('k2-01-writ-stay')
    const change = c.key.changes[0]
    if (change === undefined) throw new Error('no change')
    const ready = buildCompareRequest({ case: c, task: 'change', section: 'facts', changeId: change.id, side: sides.old,
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(ready.ok).toBe(true)
    if (!ready.ok) return
    const live = await liveBody(ready.sentRequest, sides.old.model)
    expect(ready.bodyJson.replace(`,"effort":"${sides.old.level}"`, '')).toBe(live.body)
    const sent = JSON.parse(ready.sentRequest) as { task: string; instruction: string; current: { paragraphs: { text: string }[] } }
    expect(sent.task).toBe('revise_section')
    expect(sent.instruction).toBe(change.change)
    expect(sent.current.paragraphs.map((p) => p.text)).toEqual(change.currentText)
  })
})

describe('side, level and prompts', () => {
  it('level missing on a side is refused; the level always stands in the body, both sides', () => {
    const c = kase('k2-01-writ-stay')
    const noLevel = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: { model: MODEL_OLD },
      settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(noLevel).toMatchObject({ ok: false, reason: 'level_missing' })
    for (const side of [sides.old, sides.new]) {
      const ready = buildCompareRequest({ case: c, task: 'section', section: 'facts', side,
        settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
      expect(ready.ok).toBe(true)
      if (!ready.ok) return
      const oc = ready.body.output_config as { effort?: string }
      expect(oc.effort).toBe(side.level)
    }
  })

  it('the two sides differ in model and effort only', () => {
    const c = kase('k2-01-writ-stay')
    const a = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: sides.old, settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    const b = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: sides.new, settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    const strip = (body: Record<string, unknown>) => ({ ...body, model: 'M', output_config: { ...(body.output_config as object), effort: 'L' } })
    expect(strip(a.body)).toEqual(strip(b.body))
    expect(a.body.model).toBe(MODEL_OLD)
    expect(b.body.model).toBe(MODEL_NEW)
  })

  it('case names are not in the body where live replaces them; namesBack returns the answer with the case names', () => {
    const c = kase('k2-01-writ-stay')
    const ready = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: sides.old, settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(ready.ok).toBe(true)
    if (!ready.ok) return
    const party = c.matter.parties[0]
    if (party === undefined) throw new Error('no party')
    expect(JSON.stringify(ready.body)).not.toContain(party.name)
    expect(ready.sentRequest).not.toContain(party.name)
    const map = buildMaskMapFromParties(c.matter.parties)
    const masked = maskDeep(`The party ${party.name} filed the petition.`, ready.map ?? map)
    expect(masked).not.toContain(party.name)
    expect(namesBack(ready.map ?? map, masked)).toBe(`The party ${party.name} filed the petition.`)
  })

  it('a prompt record missing is refused, names the record, never its text', () => {
    const c = kase('k2-01-writ-stay')
    const missing = { ...PROMPTS } as Record<string, PromptRecord | undefined>
    delete missing['section.facts']
    const r = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: sides.old,
      settings: settings(missing), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(r).toMatchObject({ ok: false, reason: 'prompt_missing', record: 'section.facts' })
    expect(JSON.stringify(r)).not.toContain('TEXT-')
    const noCommon = { ...PROMPTS } as Record<string, PromptRecord | undefined>
    delete noCommon['system.common']
    const r2 = buildCompareRequest({ case: c, task: 'section', section: 'facts', side: sides.old,
      settings: settings(noCommon), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(r2).toMatchObject({ ok: false, reason: 'prompt_missing', record: 'system.common' })
    const noLang = { ...PROMPTS } as Record<string, PromptRecord | undefined>
    delete noLang['system.language.hi']
    const r3 = buildCompareRequest({ case: kase('k2-05-writ-stay-hi'), task: 'section', section: 'facts', side: sides.old,
      settings: settings(noLang), matterId: MATTER, requestId: 'r1', today: TODAY })
    expect(r3).toMatchObject({ ok: false, reason: 'prompt_missing', record: 'system.language.hi' })
  })

  it('an input no row covers sends nothing', () => {
    const c = kase('k2-01-writ-stay')
    expect(buildCompareRequest({ case: c, task: 'support' as never, section: 'facts', side: sides.old, settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY }))
      .toMatchObject({ ok: false, reason: 'bad_input' })
    expect(buildCompareRequest({ case: c, task: 'section', section: 'no_such_section', side: sides.old, settings: settings(), matterId: MATTER, requestId: 'r1', today: TODAY }))
      .toMatchObject({ ok: false, reason: 'bad_input' })
  })
})

describe('draftUnderTest', () => {
  it('maps stop reasons: end_turn and tool_use end, max_tokens length, anything else other', () => {
    expect(stopOf('end_turn')).toBe('end')
    expect(stopOf('tool_use')).toBe('end')
    expect(stopOf('max_tokens')).toBe('length')
    expect(stopOf('stop_sequence')).toBe('other')
    expect(stopOf(null)).toBe('other')
    const d = draftUnderTest({ caseId: 'k2-01-writ-stay', side: 'old side', draftNo: 1, language: 'en',
      answers: [{ section: 'facts', text: 'Text one.', stopReason: 'max_tokens' }] })
    expect(d).toEqual({ caseId: 'k2-01-writ-stay', side: 'old side', draftNo: 1, language: 'en',
      sections: { facts: 'Text one.' }, citationsSupplied: [], stopReason: 'length' })
  })
})

describe('the comparison folder stays apart', () => {
  const ROOT = join(__dirname, '..', '..', '..', '..')
  const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist') return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
  })
  it('no file outside apps/relay/src/compare imports the comparison requests', () => {
    const here = join(ROOT, 'apps', 'relay', 'src', 'compare')
    const places = ['apps/web/src', 'apps/relay/src', 'packages/core/src'].map((p) => join(ROOT, p))
    const outside = places.flatMap(filesUnder).filter((file) => !file.startsWith(here + '/') && file !== here)
    const importing = outside.filter((file) => /compare\/requests|compare\/batch|compare\/cli|compare\/runFile/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(ROOT, file))
    expect(importing).toEqual([])
  })
})
