// Repair fx295: Go back checks only its own group's readable live prompts; switch and set keep the check of
// every group. Made-up names only. The real ledger acts, rules and resolveModel are exercised here.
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
import { resolveModel } from './modelsConfig'
import type { ModelTestPass } from './modelSwitchRules'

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
const record = (over: Partial<ModelsRecord> = {}): ModelsRecord => ({
  v: 1, rev: 2, versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
  groups: {}, previous: {}, ...over,
})

type Prompt = { task: 'extract' | 'revise_section' | 'support_check'; tier: 'light'; maxOutputTokens: number }
const EXTRACT_2000: Prompt = { task: 'extract', tier: 'light', maxOutputTokens: 2000 }
const REVISE_2000: Prompt = { task: 'revise_section', tier: 'light', maxOutputTokens: 2000 }
const REVISE_4000: Prompt = { task: 'revise_section', tier: 'light', maxOutputTokens: 4000 }

const pass = (over: Partial<ModelTestPass> = {}): ModelTestPass =>
  ({ group: 'change', model: 'model-b', level: 'high', prices: p12, promptMarks: ['m-change'], atMs: NOW - 1000,
    costMicroUsd: 5, ...over })

let nextId = 1
type BackGroup = 'draft' | 'facts' | 'change' | 'support' | 'read'
interface BackExtra {
  idempotencyId?: string; rev?: number; group?: BackGroup; prompts?: Prompt[]; promptsUnreadable?: true
}
const backAct = (extra: BackExtra = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'backModelGroup' as const, group: extra.group ?? 'facts', rev: extra.rev ?? 2, settings,
      prompts: extra.prompts ?? [EXTRACT_2000],
      ...(extra.promptsUnreadable === true ? { promptsUnreadable: true as const } : {}),
    },
  }
}
interface SwitchExtra {
  idempotencyId?: string; rev?: number; group?: BackGroup; prompts?: Prompt[]
  promptMarks?: string[] | null; promptsUnreadable?: true
}
const switchAct = (extra: SwitchExtra = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'switchModelGroup' as const, group: extra.group ?? 'change', model: 'model-b', level: 'high' as const,
      prices: p12, reason: GOOD_REASON, version: version('model-b'), rev: extra.rev ?? 2, settings,
      prompts: extra.prompts ?? [REVISE_4000],
      ...(extra.promptsUnreadable === true ? { promptsUnreadable: true as const } : {}),
      presentPrices: p12, promptMarks: extra.promptMarks === undefined ? ['m-change'] : extra.promptMarks,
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

describe('fx295: Go back checks only its own group\'s readable prompts', () => {
  it('row 1: change on version-b High, support on version-b with an unreadable live prompt: Go back on change applied', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { change: { version: 'model-b', level: 'high' }, support: { version: 'model-b', level: null } },
      previous: { change: { version: 'model-a', level: null, entry: version('model-a') } },
    })
    const s = store(seedOf(rec, []))
    const res = s.run(backAct({ group: 'change', prompts: [REVISE_4000], promptsUnreadable: true }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied' } })
    const saved = savedRecord(s.data)
    expect(saved.groups.change).toEqual({ version: 'model-a', level: null })
    expect(saved.groups.support).toEqual({ version: 'model-b', level: null })
  })

  it('row 2: facts and change both on High, live prompts replaced with a limit of 2,000: Go back works for each and both resolve again', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: 'high' }, change: { version: 'model-b', level: 'high' } },
      previous: {
        facts: { version: 'model-a', level: null, entry: version('model-a') },
        change: { version: 'model-a', level: null, entry: version('model-a') },
      },
    })
    const s = store(seedOf(rec, []))
    const prompts = [EXTRACT_2000, REVISE_2000]
    expect(s.run(backAct({ group: 'facts', rev: 2, prompts })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(s.run(backAct({ group: 'change', rev: 3, prompts })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    const text = s.data.get(MODELS_RECORD_KEY) as string
    expect(resolveTask(text, 'extract', 'light', 2000)).toMatchObject({ ok: true })
    expect(resolveTask(text, 'revise_section', 'light', 2000)).toMatchObject({ ok: true })
    const saved = savedRecord(s.data)
    expect(saved.groups.facts).toEqual({ version: 'model-a', level: null })
    expect(saved.groups.change).toEqual({ version: 'model-a', level: null })
  })

  it('row 3: Go back whose own readable prompt cannot be resolved with the former choice: refused not_usable, nothing written', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-a', level: null } },
      previous: { facts: { version: 'model-b', level: 'high', entry: version('model-b') } },
    })
    const s = store(seedOf(rec, []))
    const before = s.snapshot()
    expect(s.run(backAct({ group: 'facts', prompts: [EXTRACT_2000] })))
      .toEqual({ ok: false, reason: 'not_usable' })
    expect(s.snapshot()).toBe(before)
    expect(s.auditRows()).toHaveLength(0)
  })

  it('row 4: Go back with the own group\'s live prompt unreadable: applied', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: 'high' } },
      previous: { facts: { version: 'model-a', level: null, entry: version('model-a') } },
    })
    const s = store(seedOf(rec, []))
    expect(s.run(backAct({ group: 'facts', prompts: [], promptsUnreadable: true })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(savedRecord(s.data).groups.facts).toEqual({ version: 'model-a', level: null })
    expect(s.auditRows()).toHaveLength(1)
  })

  it('row 5: Switch keeps the check of every group: another group\'s prompt unresolvable or unreadable refused not_usable', () => {
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': version('model-b') },
      groups: { facts: { version: 'model-b', level: 'high' }, change: { version: 'model-a', level: null } },
      previous: {},
    })
    const s1 = store(seedOf(rec, [pass()]))
    const before1 = s1.snapshot()
    expect(s1.run(switchAct({ prompts: [EXTRACT_2000, REVISE_4000] })))
      .toEqual({ ok: false, reason: 'not_usable' })
    expect(s1.snapshot()).toBe(before1)
    const s2 = store(seedOf(rec, [pass()]))
    const before2 = s2.snapshot()
    expect(s2.run(switchAct({ prompts: [REVISE_4000], promptsUnreadable: true })))
      .toEqual({ ok: false, reason: 'not_usable' })
    expect(s2.snapshot()).toBe(before2)
  })

  it('row 6: Go back never changes another group\'s version, level or price', () => {
    const shared = version('model-b', { price: { inputUsdPerMTok: 2.5, outputUsdPerMTok: 2 } })
    const rec = record({
      versions: { 'model-a': version('model-a'), 'model-b': shared },
      groups: {
        facts: { version: 'model-b', level: 'high' },
        change: { version: 'model-a', level: 'low' },
        support: { version: 'model-b', level: 'medium' },
      },
      previous: { facts: { version: 'model-a', level: null, entry: version('model-a') } },
    })
    const s = store(seedOf(rec, []))
    expect(s.run(backAct({ group: 'facts', prompts: [EXTRACT_2000] })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    const saved = savedRecord(s.data)
    expect(saved.groups.change).toEqual(rec.groups.change)
    expect(saved.groups.support).toEqual(rec.groups.support)
    expect(saved.versions['model-b']).toEqual(shared)
    expect(saved.groups.facts).toEqual({ version: 'model-a', level: null })
  })
})
