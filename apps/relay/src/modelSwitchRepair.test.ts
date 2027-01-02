// Repair fx289: the switch of one group checks and keeps every group it shares a version with, and Go back
// restores the whole former version entry. Made-up names only. The real ledger acts and rules are exercised here.
import { describe, expect, it } from 'vitest'
import type { Prices } from '@arzi/core/types'
import type { ModelSwitchPrices } from '@arzi/core/limits'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import type { ModelsConfig } from './signaturesProvider'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { adminNonceKey } from './ledgerAdminGate'
import { MODELS_RECORD_KEY, MODELS_TESTS_KEY } from './ledgerModelsRecord'
import { parseModelsRecord, withModelsRecord } from './modelsRecord'
import type { ModelsRecord, RecordVersion } from './modelsRecord'
import { checkModelSwitch } from './modelSwitchRules'
import { resolveModel } from './modelsConfig'
import type { ModelSwitchInput, ModelTestPass } from './modelSwitchRules'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`
const KEY = 'made-up-key-not-a-secret'

const basePrice = { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }
const prices: Prices = { models: { 'model-base': { ...basePrice } },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 } }
const p12: ModelSwitchPrices = { inputPerMillionUsd: 1, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }
const p25: ModelSwitchPrices = { inputPerMillionUsd: 2.5, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }
const models: ModelsConfig = {
  whole: null, timeoutMs: 120000,
  anthropic: { version: 'v-test-1', outputMode: 'json_schema' },
  uses: {
    drafting: { provider: 'anthropic', model: 'model-base', maxInputTokens: 100_000, thinking: false },
    light: { provider: 'anthropic', model: 'model-base', maxInputTokens: 100_000, thinking: false },
  },
  tasks: {},
}
const settings = { models, legacy: null, prices }
const GOOD_REASON = 'cheaper, checked by me'

const version = (model: string, extra: Partial<RecordVersion> = {}): RecordVersion =>
  ({ family: 'sonnet', model, maxInputTokens: 100_000, thinking: false, price: { ...basePrice }, testedAt: null, ...extra })
const versionAt = (model: string, p: ModelSwitchPrices): RecordVersion =>
  version(model, { price: { inputUsdPerMTok: p.inputPerMillionUsd, outputUsdPerMTok: p.outputPerMillionUsd } })
const record = (over: Partial<ModelsRecord> = {}): ModelsRecord => ({
  v: 1, rev: 2, versions: { 'model-b': version('model-b') }, groups: { facts: { version: 'model-b', level: null } },
  previous: {}, ...over,
})

type Prompt = { task: 'extract' | 'revise_section'; tier: 'light'; maxOutputTokens: number }
const EXTRACT_800: Prompt = { task: 'extract', tier: 'light', maxOutputTokens: 800 }
const EXTRACT_4000: Prompt = { task: 'extract', tier: 'light', maxOutputTokens: 4000 }
const REVISE_4000: Prompt = { task: 'revise_section', tier: 'light', maxOutputTokens: 4000 }

const pass = (over: Partial<ModelTestPass> = {}): ModelTestPass =>
  ({ group: 'change', model: 'model-b', level: 'high', prices: p12, promptMarks: ['m-change'], atMs: NOW - 1000,
    costMicroUsd: 5, ...over })

let nextId = 1
interface SwitchExtra {
  idempotencyId?: string; rev?: number; group?: 'draft' | 'facts' | 'change' | 'support' | 'read'
  model?: string; level?: 'low' | 'medium' | 'high' | null; prices?: ModelSwitchPrices
  priceSeen?: true; version?: RecordVersion; prompts?: Prompt[]; presentPrices?: ModelSwitchPrices | null
  promptMarks?: string[]
}
const switchAct = (extra: SwitchExtra = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  const sp = extra.prices ?? p12
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'switchModelGroup' as const,
      group: extra.group ?? 'change', model: extra.model ?? 'model-b',
      level: extra.level === undefined ? 'high' as const : extra.level,
      prices: sp, ...(extra.priceSeen === true ? { priceSeen: true as const } : {}),
      reason: GOOD_REASON,
      version: extra.version ?? versionAt(extra.model ?? 'model-b', sp),
      rev: extra.rev ?? 2, settings,
      prompts: extra.prompts ?? [EXTRACT_800, REVISE_4000],
      presentPrices: extra.presentPrices === undefined ? p12 : extra.presentPrices,
      promptMarks: extra.promptMarks ?? ['m-change'],
    },
  }
}
const backAct = (extra: { idempotencyId?: string; rev?: number; group?: 'facts' | 'change'; prompts?: Prompt[] } = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'backModelGroup' as const, group: extra.group ?? 'facts', rev: extra.rev ?? 2, settings,
      prompts: extra.prompts ?? [REVISE_4000],
    },
  }
}

function store(seedData: Record<string, unknown>) {
  const data = new Map<string, unknown>(Object.entries(seedData))
  const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (data.has(key)) first.set(key, data.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  const snapshot = () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value) as
    Record<string, unknown>[]
  return { data, run, snapshot, auditRows }
}
const withSession = { [adminNonceKey('hash-1')]: { issuedAtMs: NOW, sub: 'sub-admin', tokenHash: 'token-1', expMs: NOW + 3_600_000 } }
const seedOf = (rec: ModelsRecord, passes: ModelTestPass[]) => ({
  ...withSession,
  [MODELS_RECORD_KEY]: JSON.stringify(rec),
  [MODELS_TESTS_KEY]: JSON.stringify(passes),
})
const savedRecord = (data: Map<string, unknown>): ModelsRecord =>
  parseModelsRecord(data.get(MODELS_RECORD_KEY) as string) as ModelsRecord
const resolveTask = (text: string, task: 'extract' | 'revise_section', tier: 'light' | 'drafting', promptMaxOutputTokens: number) => {
  const laid = withModelsRecord(models, prices, text)
  return resolveModel({ models: laid.models as ModelsConfig, task, tier, promptMaxOutputTokens,
    prices: laid.prices, keys: { ANTHROPIC_API_KEY: KEY, OPENAI_API_KEY: KEY } }) as
    { ok: true; target: { options: Record<string, unknown> } } | { ok: false; setting: string }
}

describe('fx289 repair 1 and 2 through the ledger act', () => {
  it('row 1: facts version-b Standard, change group version-b High: both resolve, only change thinks', () => {
    const s = store(seedOf(record(), [pass()]))
    const res = s.run(switchAct({ version: version('model-b', { thinking: true }) }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied' } })
    const text = s.data.get(MODELS_RECORD_KEY) as string
    const facts = resolveTask(text, 'extract', 'light', 800)
    expect(facts).toMatchObject({ ok: true })
    expect((facts as { target: { options: Record<string, unknown> } }).target.options).not.toHaveProperty('thinkingLevel')
    const change = resolveTask(text, 'revise_section', 'light', 4000)
    expect(change).toMatchObject({ ok: true, target: { options: { thinkingLevel: 'high' } } })
  })

  it('row 2: Go back on the change group: facts unchanged, change as before, byte for byte except rev', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: null }, change: { version: 'model-a', level: 'low' } },
    })
    const s = store(seedOf(rec, [pass()]))
    expect(s.run(switchAct())).toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(s.run(backAct({ group: 'change', rev: 3, prompts: [EXTRACT_800, REVISE_4000] })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    const saved = savedRecord(s.data)
    expect(saved.rev).toBe(4)
    expect(saved.groups).toEqual(rec.groups)
    expect(JSON.stringify({ groups: saved.groups, versions: saved.versions }))
      .toBe(JSON.stringify({ groups: rec.groups, versions: rec.versions }))
    expect(resolveTask(s.data.get(MODELS_RECORD_KEY) as string, 'extract', 'light', 800)).toMatchObject({ ok: true })
  })

  it('row 3: switch facts to High at 2.5, Go back: Standard, price 1, thinking off', () => {
    const rec = record({ versions: { 'model-b': version('model-b') }, groups: { facts: { version: 'model-b', level: null } } })
    const s = store(seedOf(rec, [pass({ group: 'facts', level: 'high', prices: p25, promptMarks: ['m-facts'] })]))
    const switched = s.run(switchAct({ group: 'facts', level: 'high', prices: p25, prompts: [EXTRACT_4000],
      version: versionAt('model-b', p25), promptMarks: ['m-facts'] }))
    expect(switched).toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(savedRecord(s.data).versions['model-b']?.price.inputUsdPerMTok).toBe(2.5)
    const back = s.run(backAct({ group: 'facts', rev: 3, prompts: [EXTRACT_4000] }))
    expect(back).toMatchObject({ ok: true, value: { result: 'applied' } })
    const saved = savedRecord(s.data)
    expect(saved.groups.facts).toEqual({ version: 'model-b', level: null })
    expect(saved.versions['model-b']?.price).toEqual(basePrice)
    const facts = resolveTask(s.data.get(MODELS_RECORD_KEY) as string, 'extract', 'light', 800)
    expect(facts).toMatchObject({ ok: true })
    expect((facts as { target: { options: Record<string, unknown> } }).target.options).not.toHaveProperty('thinkingLevel')
  })

  it('row 4: another group uses version-b now: Go back gives Standard and the price stays 2.5 for both', () => {
    const rec = record({
      versions: { 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: null }, change: { version: 'model-b', level: 'medium' } },
    })
    const s = store(seedOf(rec, [pass({ group: 'facts', level: 'high', prices: p25, promptMarks: ['m-facts'] })]))
    expect(s.run(switchAct({ group: 'facts', level: 'high', prices: p25, prompts: [EXTRACT_4000, REVISE_4000],
      version: versionAt('model-b', p25), promptMarks: ['m-facts'] }))).toMatchObject({ ok: true })
    expect(s.run(backAct({ group: 'facts', rev: 3, prompts: [EXTRACT_4000, REVISE_4000] }))).toMatchObject({ ok: true })
    const saved = savedRecord(s.data)
    expect(saved.groups.facts).toEqual({ version: 'model-b', level: null })
    expect(saved.versions['model-b']?.price).toEqual({ inputUsdPerMTok: 2.5, outputUsdPerMTok: 2 })
    const text = s.data.get(MODELS_RECORD_KEY) as string
    expect(withModelsRecord(models, prices, text).prices?.models['model-b']?.inputUsdPerMTok).toBe(2.5)
    expect(resolveTask(text, 'extract', 'light', 800)).toMatchObject({ ok: true })
  })

  it('row 5: a switch that leaves another group\'s live prompt unresolvable: refused not_usable, nothing written', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: 'high' }, change: { version: 'model-a', level: null } },
    })
    const s = store(seedOf(rec, [pass()]))
    const before = s.snapshot()
    expect(s.run(switchAct())).toEqual({ ok: false, reason: 'not_usable' })
    expect(s.snapshot()).toBe(before)
    expect(s.auditRows()).toHaveLength(0)
  })
})

describe('fx289 repair 3: no known price asks', () => {
  const input = (over: Partial<ModelSwitchInput> = {}): ModelSwitchInput => ({
    wish: { group: 'facts', model: 'model-b', level: 'medium', prices: p12, reason: GOOD_REASON },
    passes: [pass({ group: 'facts', level: 'medium', promptMarks: ['m-facts'] })],
    presentPrices: null, promptMarks: ['m-facts'], family: 'sonnet', clearlyBetter: false, nowMs: NOW, ...over,
  })

  it('row 6: no known price without priceSeen: check_price; with priceSeen true: ok', () => {
    expect(checkModelSwitch(input())).toEqual({ ok: false, refused: 'check_price' })
    expect(checkModelSwitch(input({ wish: { ...input().wish, priceSeen: true } }))).toEqual({ ok: true })
  })
})
