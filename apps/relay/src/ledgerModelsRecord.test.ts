// Piece M2b: the setModelGroup act of the one ledger object, pure (applyAdminLaterOp over a Map), and the
// admin:modelsRecord read. Made-up names only. The real ledgerAdminGate.ts, ledgerAdminLater.ts and
// ledgerModelsRecord.ts are tested here.
import { describe, expect, it } from 'vitest'
import type { Prices } from '@arzi/core/types'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import type { ModelsConfig } from './signaturesProvider'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { adminDoneKey, adminNonceKey } from './ledgerAdminGate'
import { MODELS_RECORD_KEY, readModelsRecord } from './ledgerModelsRecord'
import { parseModelsRecord } from './modelsRecord'
import type { ModelsRecord, RecordVersion } from './modelsRecord'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

const price = { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }
const prices: Prices = { models: { 'model-base': { ...price } },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 } }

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

const version = (model: string, extra: Partial<RecordVersion> = {}): RecordVersion =>
  ({ family: 'sonnet', model, maxInputTokens: 100_000, thinking: false, price: { ...price }, testedAt: null, ...extra })

const record = (over: Partial<ModelsRecord> = {}): ModelsRecord => ({
  v: 1, rev: 2,
  versions: { 'model-a': version('model-a'), 'model-b': version('model-b'), 'model-old': version('model-old'),
    'model-unused': version('model-unused') },
  groups: { facts: { version: 'model-a', level: 'high' } },
  previous: { draft: { version: 'model-old', level: null, entry: version('model-old') } },
  ...over,
})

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

interface Extra {
  rev?: number
  group?: 'draft' | 'facts' | 'change' | 'support' | 'read'
  next?: { version: RecordVersion; level: 'low' | 'medium' | 'high' | null } | null
  settings?: { models: ModelsConfig | null; legacy: null; prices: Prices | null }
  prompts?: { task: 'extract'; tier: 'drafting' | 'light'; maxOutputTokens: number }[]
  session?: AdminSessionClaim
}

const setGroup = (idempotencyId: string, extra: Extra = {}, bodyHash = 'h-' + idempotencyId) => ({
  op: 'adminLaterAct' as const, session: extra.session ?? session, nowMs: NOW, idempotencyId, bodyHash,
  act: {
    act: 'setModelGroup' as const,
    group: extra.group ?? 'facts',
    next: extra.next === undefined ? { version: version('model-b'), level: 'medium' as const } : extra.next,
    rev: extra.rev ?? 2,
    settings: extra.settings ?? settings,
    prompts: extra.prompts ?? factsPrompts,
  },
})

describe('setModelGroup', () => {
  it('not an admin: the usual no_session, nothing stored', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    const before = s.snapshot()
    expect(s.run(setGroup(ID(1), { session: { ...session, expMs: NOW - 1 } }))).toEqual({ ok: false, reason: 'no_session' })
    expect(s.snapshot()).toBe(before)
  })

  it('the same id twice: applied once, the same answer, nothing written the second time', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    const first = s.run(setGroup(ID(2)))
    expect(first).toMatchObject({ ok: true, kvStep: null, value: { result: 'applied' } })
    const after = s.snapshot()
    const second = s.run(setGroup(ID(2)))
    expect(second).toMatchObject({ ok: true, kvStep: null, value: { result: 'repeat' } })
    expect(second).toEqual({ ...(first as object), value: { ...(first as { value: object }).value, result: 'repeat' } })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
  })

  it('two tabs save, the second with an old revision: refused changed, nothing stored', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    expect(s.run(setGroup(ID(3)))).toMatchObject({ ok: true, value: { result: 'applied' } })
    const after = s.snapshot()
    const stale = s.run(setGroup(ID(4), { rev: 2, next: { version: version('model-a'), level: 'low' } }))
    expect(stale).toEqual({ ok: false, reason: 'changed' })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
  })

  it('a save that fails half way: neither the record nor the audit row is kept', () => {
    // The audit seq is damaged: appendLaterAudit throws after the record was laid in, and nothing is written.
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()), auditSeq: 'bad' })
    const before = s.snapshot()
    expect(() => s.run(setGroup(ID(5)))).toThrow('unreadable: auditSeq')
    expect(s.snapshot()).toBe(before)
  })

  it('a choice resolveModel would refuse for a live prompt of its group: not_usable, nothing stored', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    const before = s.snapshot()
    const thinkingTooLow = { version: version('model-c', { thinking: true }), level: 'high' as const }
    const res = s.run(setGroup(ID(6), { next: thinkingTooLow,
      prompts: [{ task: 'extract', tier: 'light', maxOutputTokens: 1000 }] }))
    expect(res).toEqual({ ok: false, reason: 'not_usable' })
    expect(s.snapshot()).toBe(before)
  })

  it('a good save: rev + 1, old choice to previous, unused versions dropped, audit row without a price or key', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    const res = s.run(setGroup(ID(7)))
    expect(res).toMatchObject({ ok: true, kvStep: null, value: { result: 'applied' } })
    expect(s.data.get(MODELS_RECORD_KEY)).toBeTypeOf('string')
    const stored = parseModelsRecord(s.data.get(MODELS_RECORD_KEY) as string)
    expect(stored).not.toBeNull()
    expect(stored?.rev).toBe(3)
    expect(stored?.groups.facts).toEqual({ version: 'model-b', level: 'medium' })
    expect(stored?.previous.facts).toEqual({ version: 'model-a', level: 'high', entry: version('model-a') })
    expect(stored?.previous.draft).toEqual({ version: 'model-old', level: null, entry: version('model-old') })
    // 'model-a' is still named by previous; nothing names a version outside groups and previous.
    expect(Object.keys(stored?.versions ?? {}).sort()).toEqual(['model-a', 'model-b', 'model-old'])
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'set-model-group', by: ADMIN_EMAIL, atMs: NOW, outcome: 'applied', email: null,
      group: 'facts', beforeModel: 'model-a', beforeLevel: 'high', afterModel: 'model-b', afterLevel: 'medium',
    })
    const text = JSON.stringify(rows[0])
    expect(text).not.toContain('UsdPerMTok')
    expect(text).not.toContain('key')
    expect(s.data.get(adminDoneKey(ID(7)))).toMatchObject({ op: 'setModelGroup', outcome: 'applied' })
  })

  it('a damaged stored record is replaced; the old text is not copied into the audit row', () => {
    const damaged = '{not json: old-record-text'
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: damaged })
    const res = s.run(setGroup(ID(8)))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied' } })
    const stored = parseModelsRecord(s.data.get(MODELS_RECORD_KEY) as string)
    expect(stored).not.toBeNull()
    expect(stored?.groups.facts).toEqual({ version: 'model-b', level: 'medium' })
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(JSON.stringify(rows[0])).not.toContain('old-record-text')
    expect(rows[0]).toMatchObject({ beforeModel: null, beforeLevel: null, afterModel: 'model-b' })
  })

  it('next null sends the group back to the settings file: no group left, old choice in previous', () => {
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: JSON.stringify(record()) })
    expect(s.run(setGroup(ID(9), { next: null }))).toMatchObject({ ok: true, value: { result: 'applied' } })
    const stored = parseModelsRecord(s.data.get(MODELS_RECORD_KEY) as string)
    expect(stored?.groups.facts).toBeUndefined()
    expect(stored?.previous.facts).toEqual({ version: 'model-a', level: 'high', entry: version('model-a') })
    expect(Object.keys(stored?.versions ?? {}).sort()).toEqual(['model-a', 'model-old'])
    expect(s.auditRows()[0]).toMatchObject({ afterModel: null, afterLevel: null })
  })

  it('the models read carries the raw record beside the rows, and its key list names the record', () => {
    const raw = JSON.stringify(record())
    const s = store({ ...withSession, [MODELS_RECORD_KEY]: raw })
    const res = s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'models', month: MONTH } })
    expect(res).toMatchObject({ ok: true, value: { rows: null, modelsRecord: raw } })
    expect(adminLaterKeys({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'models', month: MONTH } }))
      .toContain(MODELS_RECORD_KEY)
    expect(readModelsRecord(new Map())).toBeNull()
    expect(readModelsRecord(new Map([[MODELS_RECORD_KEY, raw]]))).toBe(raw)
    expect(readModelsRecord(new Map([[MODELS_RECORD_KEY, 5]]))).toBeNull()
  })
})
