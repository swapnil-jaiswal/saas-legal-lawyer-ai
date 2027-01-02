// Piece M4a through the ledger act (applyAdminLaterOp over a Map): every row of the brief's table for
// switchModelGroup, backModelGroup and recordModelTest, the damaged passes text, a refused act writing nothing,
// and the audit row never holding a price. Made-up names only. The real ledgerAdminLater.ts,
// ledgerAdminGate.ts, ledgerModelsRecord.ts and modelSwitchRules.ts are exercised here.
import { describe, expect, it } from 'vitest'
import type { Prices } from '@arzi/core/types'
import type { ModelSwitchPrices } from '@arzi/core/limits'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import type { ModelsConfig } from './signaturesProvider'
import type { ModelEntry } from './upstream/modelsList'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { adminDoneKey, adminNonceKey } from './ledgerAdminGate'
import { MODELS_RECORD_KEY, MODELS_TESTS_KEY, readModelTestPasses } from './ledgerModelsRecord'
import { MODELS_LIST_KEY } from './ledgerModelsList'
import type { ModelTestPass } from './modelSwitchRules'
import type { ModelsRecord, RecordVersion } from './modelsRecord'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

const price = { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }
const prices: Prices = { models: { 'model-base': { ...price } },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 } }
const switchPrices: ModelSwitchPrices = {
  inputPerMillionUsd: 1, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null,
}
const GOOD_REASON = 'cheaper, checked by me'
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
const factsPrompts = [{ task: 'extract' as const, tier: 'light' as const, maxOutputTokens: 4000 }]
const draftPrompts = [{ task: 'draft_section' as const, tier: 'drafting' as const, maxOutputTokens: 4000 }]
const MARKS = ['mark-facts-1']

const version = (model: string, extra: Partial<RecordVersion> = {}): RecordVersion =>
  ({ family: 'sonnet', model, maxInputTokens: 100_000, thinking: false, price: { ...price }, testedAt: null, ...extra })

const record = (over: Partial<ModelsRecord> = {}): ModelsRecord => ({
  v: 1, rev: 2,
  versions: { 'model-a': version('model-a'), 'model-b': version('model-b'), 'model-draft': version('model-draft', { family: 'opus' }) },
  groups: { facts: { version: 'model-a', level: 'high' }, draft: { version: 'model-draft', level: null } },
  previous: {},
  ...over,
})

const pass = (over: Partial<ModelTestPass> = {}): ModelTestPass =>
  ({ group: 'facts', model: 'model-b', level: 'medium', prices: switchPrices, promptMarks: MARKS, atMs: NOW - 1000,
    costMicroUsd: 5, ...over })

const listEntry = (id: string, lifecycle: string): ModelEntry =>
  ({ id, displayName: id, line: 'sonnet', lifecycle, createdAt: null, deprecatedAt: null, retiresAt: null,
    structuredOutputs: false })
const modelsList = (entries: ModelEntry[]) =>
  ({ lastGoodAtMs: NOW - 5000, lastTryAtMs: NOW - 5000, failed: false, entries })

function store(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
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

interface SwitchExtra {
  idempotencyId?: string
  rev?: number
  group?: 'draft' | 'facts' | 'change' | 'support' | 'read'
  model?: string
  level?: 'low' | 'medium' | 'high' | null
  prices?: ModelSwitchPrices
  priceSeen?: true
  reason?: string
  version?: RecordVersion
  prompts?: { task: 'extract' | 'draft_section'; tier: 'drafting' | 'light'; maxOutputTokens: number }[]
  presentPrices?: ModelSwitchPrices | null
  promptMarks?: string[] | null
}
let nextId = 1
const switchAct = (extra: SwitchExtra = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'switchModelGroup' as const,
      group: extra.group ?? 'facts',
      model: extra.model ?? 'model-b',
      level: extra.level === undefined ? 'medium' as const : extra.level,
      prices: extra.prices ?? switchPrices,
      ...(extra.priceSeen === true ? { priceSeen: true as const } : {}),
      reason: extra.reason ?? GOOD_REASON,
      version: extra.version ?? version(extra.model ?? 'model-b', extra.prices === undefined ? {} : { price: {
        inputUsdPerMTok: extra.prices.inputPerMillionUsd, outputUsdPerMTok: extra.prices.outputPerMillionUsd } }),
      rev: extra.rev ?? 2,
      settings,
      prompts: extra.prompts ?? factsPrompts,
      presentPrices: extra.presentPrices === undefined ? switchPrices : extra.presentPrices,
      promptMarks: extra.promptMarks === undefined ? MARKS : extra.promptMarks,
    },
  }
}
const backAct = (extra: { idempotencyId?: string; rev?: number; group?: 'draft' | 'facts'; prompts?: typeof factsPrompts } = {}) => {
  const idempotencyId = extra.idempotencyId ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId,
    act: {
      act: 'backModelGroup' as const, group: extra.group ?? 'facts', rev: extra.rev ?? 2, settings,
      prompts: extra.prompts ?? (extra.group === 'draft' ? draftPrompts : factsPrompts),
    },
  }
}
const testAct = (p: unknown, given?: string) => {
  const idempotencyId = given ?? ID(nextId++)
  return {
    op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash: 'h-test-' + idempotencyId,
    act: { act: 'recordModelTest' as const, pass: p as ModelTestPass },
  }
}

const seed = (over: Partial<ModelsRecord> = {}, passes: ModelTestPass[] | string | null = [pass()], extra: Record<string, unknown> = {}) => ({
  ...withSession,
  [MODELS_RECORD_KEY]: JSON.stringify(record(over)),
  ...(passes === null ? {} : { [MODELS_TESTS_KEY]: typeof passes === 'string' ? passes : JSON.stringify(passes) }),
  ...extra,
})

describe('switchModelGroup through the ledger act', () => {
  it('row 1: a matching pass and a reason: stored, the audit row holds who, when, old, new and the reason', () => {
    const s = store(seed())
    const res = s.run(switchAct({ idempotencyId: ID(1) })) as { ok: true; value: { result: string; after: unknown } }
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', after: { version: 'model-b', level: 'medium' } } })
    const saved = JSON.parse(s.data.get(MODELS_RECORD_KEY) as string) as ModelsRecord
    expect(saved.rev).toBe(3)
    expect(saved.groups.facts).toEqual({ version: 'model-b', level: 'medium' })
    expect(saved.previous.facts).toEqual({ version: 'model-a', level: 'high', entry: version('model-a') })
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      by: ADMIN_EMAIL, atMs: NOW, action: 'switch-model-group', outcome: 'applied',
      group: 'facts', beforeModel: 'model-a', beforeLevel: 'high', afterModel: 'model-b', afterLevel: 'medium',
      reason: GOOD_REASON,
    })
  })

  it('row 2: no pass; another level; other prices; another group: refused needs_test, nothing written', () => {
    for (const passes of [[], [pass({ level: 'low' })], [pass({ prices: { ...switchPrices, inputPerMillionUsd: 1.5 } })],
      [pass({ group: 'change' })]]) {
      const s = store(seed({}, passes))
      const before = s.snapshot()
      expect(s.run(switchAct())).toEqual({ ok: false, reason: 'needs_test' })
      expect(s.snapshot()).toBe(before)
    }
  })

  it('row 3: a live prompt of the group changed after the pass: needs_test, nothing written', () => {
    const s = store(seed())
    const before = s.snapshot()
    expect(s.run(switchAct({ promptMarks: [...MARKS, 'mark-facts-2'] }))).toEqual({ ok: false, reason: 'needs_test' })
    expect(s.snapshot()).toBe(before)
  })

  it('row 4: a pass older than 7 days: needs_test', () => {
    const old = pass({ atMs: NOW - 7 * 24 * 60 * 60 * 1000 - 1 })
    const s = store(seed({}, [old]))
    expect(s.run(switchAct())).toEqual({ ok: false, reason: 'needs_test' })
  })

  it('row 5: a pass, reason empty, spaces only or under 10 letters: needs_reason', () => {
    for (const reason of ['', '    ', 'short']) {
      const s = store(seed())
      const before = s.snapshot()
      expect(s.run(switchAct({ reason }))).toEqual({ ok: false, reason: 'needs_reason' })
      expect(s.snapshot()).toBe(before)
    }
  })

  it('row 6: group draft, any reason, no verdict: needs_verdict', () => {
    const s = store(seed({}, [], {}))
    expect(s.run(switchAct({
      group: 'draft', model: 'model-draft', level: null, version: version('model-draft', { family: 'opus' }),
      prompts: draftPrompts, reason: '  ',
    }))).toEqual({ ok: false, reason: 'needs_verdict' })
  })

  it('row 6: group draft, a passed test and a reason: still needs_verdict, nothing is written', () => {
    const s = store(seed({}, [pass({ group: 'draft', model: 'model-draft', level: null })]))
    const before = s.snapshot()
    expect(s.run(switchAct({ group: 'draft', model: 'model-draft', level: null,
      version: version('model-draft', { family: 'opus' }), prompts: draftPrompts }))).toEqual({ ok: false, reason: 'needs_verdict' })
    expect(s.snapshot()).toBe(before)
  })
  it('the version entry must be the tested one: another model or another price is refused', () => {
    const s = store(seed({}, [pass()]))
    const other = version('model-b')
    expect(s.run(switchAct({ version: version('model-a') }))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(switchAct({ version: { ...other, price: { ...other.price, outputUsdPerMTok: other.price.outputUsdPerMTok + 1 } } })))
      .toEqual({ ok: false, reason: 'bad_request' })
  })

  it('row 7: group draft, another line (Sonnet, Haiku): drafting_locked even with a pass', () => {
    const draftPass = pass({ group: 'draft', model: 'model-a', level: null })
    const s = store(seed({}, [draftPass]))
    expect(s.run(switchAct({
      group: 'draft', model: 'model-a', level: null, version: version('model-a', { family: 'sonnet' }), prompts: draftPrompts,
    }))).toEqual({ ok: false, reason: 'drafting_locked' })
  })

  it('row 8: price 0, blank, negative or not a number: bad_price, nothing written', () => {
    const bads = [{ ...switchPrices, inputPerMillionUsd: 0 }, { ...switchPrices, outputPerMillionUsd: -1 },
      { ...switchPrices, inputPerMillionUsd: Number.NaN }]
    for (const p of bads) {
      const s = store(seed())
      const before = s.snapshot()
      expect(s.run(switchAct({ prices: p }))).toEqual({ ok: false, reason: 'bad_price' })
      expect(s.snapshot()).toBe(before)
    }
    const blank = { inputPerMillionUsd: 1, outputPerMillionUsd: 2 } as unknown as ModelSwitchPrices
    const s = store(seed())
    expect(s.run(switchAct({ prices: blank }))).toEqual({ ok: false, reason: 'bad_price' })
  })

  it('row 9: a price over 3 times or under a third of the present one without priceSeen: check_price', () => {
    const high = { ...switchPrices, inputPerMillionUsd: 4 }
    const s = store(seed({}, [pass({ prices: high })]))
    const before = s.snapshot()
    expect(s.run(switchAct({ prices: high }))).toEqual({ ok: false, reason: 'check_price' })
    expect(s.snapshot()).toBe(before)
    const seen = store(seed({}, [pass({ prices: high })]))
    expect(seen.run(switchAct({ prices: high, priceSeen: true }))).toMatchObject({ ok: true, value: { result: 'applied' } })
    const low = { ...switchPrices, outputPerMillionUsd: 0.5 }
    expect(store(seed({}, [pass({ prices: low })])).run(switchAct({ prices: low })))
      .toEqual({ ok: false, reason: 'check_price' })
  })

  it('row 10: a live prompt record that cannot be read: not_usable, nothing stored', () => {
    const s = store(seed())
    const before = s.snapshot()
    expect(s.run(switchAct({ promptMarks: null }))).toEqual({ ok: false, reason: 'not_usable' })
    expect(s.snapshot()).toBe(before)
  })

  it('row 14: same id twice answers once; a second tab with an old rev is refused changed', () => {
    const s = store(seed())
    const id = ID(80)
    const first = s.run(switchAct({ idempotencyId: id }))
    expect(first).toMatchObject({ ok: true, value: { result: 'applied' } })
    const after = s.snapshot()
    const again = s.run(switchAct({ idempotencyId: id }))
    expect(again).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
    expect(s.run(switchAct({ rev: 2 }))).toEqual({ ok: false, reason: 'changed' })
    expect(s.snapshot()).toBe(after)
  })

  it('a stored passes text that is damaged counts as no pass and never throws', () => {
    for (const damaged of ['{not json', '[]x', '{"a":1}', '[[', '"text"']) {
      const s = store(seed({}, damaged))
      expect(() => s.run(switchAct())).not.toThrow()
      expect(s.run(switchAct())).toEqual({ ok: false, reason: 'needs_test' })
      expect(readModelTestPasses(new Map([[MODELS_TESTS_KEY, damaged]]))).toEqual([])
    }
  })

  it('the audit row never holds a price', () => {
    const s = store(seed({}, [pass({ prices: { ...switchPrices, inputPerMillionUsd: 4 } })]))
    expect(s.run(switchAct({ prices: { ...switchPrices, inputPerMillionUsd: 4 }, priceSeen: true })))
      .toMatchObject({ ok: true })
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    const text = JSON.stringify(rows[0]).toLowerCase()
    expect(text).not.toContain('price')
    expect(text).not.toContain('permillion')
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'action', 'afterLevel', 'afterModel', 'amount', 'atMs', 'beforeLevel', 'beforeModel', 'by', 'email', 'group',
      'id', 'kind', 'outcome', 'paused', 'reason', 'service',
    ])
  })
})

describe('backModelGroup through the ledger act', () => {
  it('row 11: go back with a previous choice: the previous choice, no test, no reason; the present becomes previous', () => {
    const s = store(seed({ previous: { facts: { version: 'model-b', level: 'medium', entry: version('model-b') } } }, [], {}))
    const res = s.run(backAct({ idempotencyId: ID(83) }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', after: { version: 'model-b', level: 'medium' } } })
    const saved = JSON.parse(s.data.get(MODELS_RECORD_KEY) as string) as ModelsRecord
    expect(saved.rev).toBe(3)
    expect(saved.groups.facts).toEqual({ version: 'model-b', level: 'medium' })
    expect(saved.previous.facts).toEqual({ version: 'model-a', level: 'high', entry: version('model-a') })
    expect(s.auditRows()).toHaveLength(1)
    expect(s.auditRows()[0]).toMatchObject({
      action: 'back-model-group', beforeModel: 'model-a', afterModel: 'model-b', beforeLevel: 'high', afterLevel: 'medium',
    })
  })

  it('row 12: go back to the settings file: allowed, no test', () => {
    const s = store(seed({ previous: {} }, [], {}))
    const res = s.run(backAct())
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', after: { version: null, level: null } } })
    const saved = JSON.parse(s.data.get(MODELS_RECORD_KEY) as string) as ModelsRecord
    expect(saved.groups.facts).toBeUndefined()
    expect(saved.previous.facts).toEqual({ version: 'model-a', level: 'high', entry: version('model-a') })
  })

  it('row 13: go back with nothing before: refused nothing_before, nothing written', () => {
    const s = store(seed({ groups: {}, previous: {} }, [], {}))
    const before = s.snapshot()
    expect(s.run(backAct())).toEqual({ ok: false, reason: 'nothing_before' })
    expect(s.snapshot()).toBe(before)
  })

  it('row 15: the previous version has been retired (stored list says so): refused stopped, nothing written', () => {
    const s = store(seed({ previous: { facts: { version: 'model-b', level: 'medium', entry: version('model-b') } } }, [], {
      [MODELS_LIST_KEY]: modelsList([listEntry('model-a', 'active'), listEntry('model-b', 'retired')]),
    }))
    const before = s.snapshot()
    expect(s.run(backAct())).toEqual({ ok: false, reason: 'stopped' })
    expect(s.snapshot()).toBe(before)
  })

  it('row 14 for back: an old rev is refused changed; the same id twice answers once', () => {
    const s = store(seed({ previous: { facts: { version: 'model-b', level: 'medium', entry: version('model-b') } } }, [], {}))
    const id = ID(81)
    expect(s.run(backAct({ idempotencyId: id }))).toMatchObject({ ok: true, value: { result: 'applied' } })
    const after = s.snapshot()
    expect(s.run(backAct({ idempotencyId: id }))).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(s.snapshot()).toBe(after)
    expect(s.run(backAct({ rev: 2 }))).toEqual({ ok: false, reason: 'changed' })
    expect(s.auditRows()).toHaveLength(1)
  })
})

describe('recordModelTest through the ledger act', () => {
  it('keeps the newest 20 passes under admin:modelsTests and writes one audit row', () => {
    // 19 passes already stored, 2 new ones: the oldest of the 21 is dropped (the hour rate cap allows 2 acts).
    const seeded = Array.from({ length: 19 }, (_, i) => pass({ atMs: NOW - (30 - i) * 1000 }))
    const s = store({ ...withSession, [MODELS_TESTS_KEY]: JSON.stringify(seeded) })
    for (const atMs of [NOW - 2000, NOW - 1000]) {
      const res = s.run(testAct(pass({ atMs })))
      expect(res).toMatchObject({ ok: true, value: { result: 'applied' } })
    }
    const kept = readModelTestPasses(s.data)
    expect(kept).toHaveLength(20)
    expect(kept[0]?.atMs).toBe(NOW - 1000)
    expect(kept[1]?.atMs).toBe(NOW - 2000)
    expect(kept[19]?.atMs).toBe(NOW - 29 * 1000)
    expect(s.auditRows()).toHaveLength(2)
    expect(s.auditRows()[0]).toMatchObject({ action: 'record-model-test', group: 'facts', afterModel: 'model-b' })
    const text = JSON.stringify(s.auditRows()[0]).toLowerCase()
    expect(text).not.toContain('price')
  })

  it('a damaged stored passes text is replaced, never thrown on', () => {
    const s = store({ ...withSession, [MODELS_TESTS_KEY]: '{not json' })
    expect(s.run(testAct(pass()))).toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(readModelTestPasses(s.data)).toHaveLength(1)
  })

  it('a bad pass is refused bad_request and writes nothing', () => {
    const s = store({ ...withSession })
    const before = s.snapshot()
    expect(s.run(testAct({ ...pass(), prices: { ...switchPrices, inputPerMillionUsd: 0 } })))
      .toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('the same id twice answers repeat and stores the pass once', () => {
    const s = store({ ...withSession })
    const id = ID(82)
    expect(s.run(testAct(pass(), id))).toMatchObject({ ok: true, value: { result: 'applied' } })
    const after = s.snapshot()
    expect(s.run(testAct(pass(), id))).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(s.snapshot()).toBe(after)
    expect(readModelTestPasses(s.data)).toHaveLength(1)
    expect(adminDoneKey(id)).toContain(id)
  })
})
