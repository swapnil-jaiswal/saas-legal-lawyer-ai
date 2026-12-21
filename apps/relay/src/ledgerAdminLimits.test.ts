// Admin page shared limits, piece S4: the setSharedLimit act of the one ledger object, pure (applyAdminLaterOp over
// a Map). Made-up data only. The real ledgerAdminGate.ts, ledgerShared.ts and ledgerAdminLimits.ts are tested here.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { SHARED_LIMITS_KEY, sharedLimitInfo } from './ledgerShared'
import { sharedLimitActKeys } from './ledgerAdminLimits'
import { adminDoneKey, adminRateKey } from './ledgerAdminGate'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 1_000_000,
  ikSpendCapMicroUsdTotal: 3_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 1200 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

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

const setLimit = (idempotencyId: string, limit: 'drafting' | 'ik' | 'dictation', value: number | null,
  extra: { aboveOwnerAmount?: boolean; dictationLimits?: DictationLimits | null; limits?: Limits } = {},
  bodyHash = 'h-' + idempotencyId) => ({
  op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash,
  act: {
    act: 'setSharedLimit' as const, limit, value, aboveOwnerAmount: extra.aboveOwnerAmount ?? false,
    ...adminLimits, dictationLimits: extra.dictationLimits === undefined ? dictationLimits : extra.dictationLimits,
    limits: extra.limits ?? limits,
  },
}) as const

describe('setSharedLimit', () => {
  it('sets a drafting limit, audits it with no email and the new value, and stores the done record', () => {
    const s = store()
    const res = s.run(setLimit(ID(1), 'drafting', 30_000_000))
    expect(res).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: 30_000_000, stored: true } },
    })
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ drafting: 30_000_000 })
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'set-limit', by: ADMIN_EMAIL, service: 'drafting', amount: 30_000_000, email: null, kind: null,
      paused: null, outcome: 'applied',
    })
    expect(s.data.get(adminDoneKey(ID(1)))).toMatchObject({
      op: 'setSharedLimit', kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h-' + ID(1),
    })
  })

  it('a repeat of the same id and body answers the first answer and writes nothing; another body is bad_request', () => {
    const s = store()
    s.run(setLimit(ID(1), 'drafting', 30_000_000))
    const after = s.snapshot()
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    expect(s.run(setLimit(ID(1), 'drafting', 30_000_000))).toMatchObject({
      ok: true, kvStep: null, value: { result: 'repeat', after: { value: 30_000_000, stored: true } },
    })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
    // Rate counted once.
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    // Same id, other body: bad_request and nothing written.
    expect(s.run(setLimit(ID(1), 'drafting', 40_000_000, {}, 'h-other'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(after)
  })

  it('setting a value equal to the default while nothing is stored stores it (the admin chose it)', () => {
    const s = store()
    expect(s.run(setLimit(ID(2), 'drafting', 20_000_000))).toMatchObject({
      ok: true, value: { result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: 20_000_000, stored: true } },
    })
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ drafting: 20_000_000 })
    // Now it is stored: the same value again reads as stored before and after.
    expect(s.run(setLimit(ID(3), 'drafting', 20_000_000))).toMatchObject({
      ok: true, value: { result: 'applied', before: { value: 20_000_000, stored: true }, after: { value: 20_000_000, stored: true } },
    })
  })

  it('below what is already used is refused with nothing written; equal to it is applied', () => {
    const s = store({ [`spend:${MONTH}`]: 5_000_000 })
    const before = s.snapshot()
    expect(s.run(setLimit(ID(4), 'drafting', 4_999_999))).toEqual({ ok: false, reason: 'limit_below_used' })
    expect(s.snapshot()).toBe(before)
    expect(s.data.has('auditSeq')).toBe(false)
    expect(s.run(setLimit(ID(5), 'drafting', 5_000_000))).toMatchObject({
      ok: true, value: { result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: 5_000_000, stored: true } },
    })
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ drafting: 5_000_000 })
  })

  it('above the highest allowed is refused with nothing written; the highest itself is applied', () => {
    const s = store()
    const before = s.snapshot()
    expect(s.run(setLimit(ID(6), 'drafting', 100_000_001))).toEqual({ ok: false, reason: 'limit_above_max' })
    expect(s.snapshot()).toBe(before)
    expect(s.run(setLimit(ID(7), 'drafting', 100_000_000))).toMatchObject({ ok: true, value: { result: 'applied' } })
  })

  it('back to the default removes the field and deletes the key when it is empty; only its own field goes', () => {
    const s = store()
    s.run(setLimit(ID(8), 'drafting', 30_000_000))
    s.run(setLimit(ID(9), 'ik', 2_000_000))
    s.run(setLimit(ID(10), 'dictation', 2400))
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ drafting: 30_000_000, ik: 2_000_000, dictation: 2400 })
    const first = s.run(setLimit(ID(11), 'drafting', null))
    expect(first).toMatchObject({
      ok: true, value: { result: 'applied', before: { value: 30_000_000, stored: true }, after: { value: 20_000_000, stored: false } },
    })
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ ik: 2_000_000, dictation: 2400 })
    s.run(setLimit(ID(12), 'ik', null))
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ dictation: 2400 })
    s.run(setLimit(ID(13), 'dictation', null))
    expect(s.data.has(SHARED_LIMITS_KEY)).toBe(false)
  })

  it('back to the default is refused when the default is below what is used now', () => {
    const lowLimits: Limits = { ...limits, modelSpendCeilingMicroUsd: 4_000_000 }
    const s = store({ [`spend:${MONTH}`]: 5_000_000, [SHARED_LIMITS_KEY]: { drafting: 6_000_000 } })
    const before = s.snapshot()
    expect(s.run(setLimit(ID(14), 'drafting', null, { limits: lowLimits }))).toEqual({ ok: false, reason: 'limit_below_used' })
    expect(s.snapshot()).toBe(before)
  })

  it('ik above the owner amount needs the second confirmation; at or below it does not', () => {
    const s = store()
    const before = s.snapshot()
    // Without a rupee rate the owner amount is the setting itself (3_000_000): 4_000_000 is above it.
    expect(s.run(setLimit(ID(15), 'ik', 4_000_000))).toEqual({ ok: false, reason: 'confirm_needed' })
    expect(s.snapshot()).toBe(before)
    expect(s.run(setLimit(ID(16), 'ik', 4_000_000, { aboveOwnerAmount: true }))).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 4_000_000, stored: true } },
    })
    // With a rate the owner amount is the rupee conversion, not the setting.
    const rated: Limits = { ...limits, microUsdPerRupee: 10_000 }
    expect(sharedLimitInfo('ik', {}, rated, null, 0)?.ownerAmount).toBe(5_000_000)
    expect(s.run(setLimit(ID(17), 'ik', 4_500_000, { limits: rated }))).toMatchObject({ ok: true })
    expect(s.run(setLimit(ID(18), 'ik', 6_000_000, { limits: rated }))).toEqual({ ok: false, reason: 'confirm_needed' })
    expect(s.run(setLimit(ID(19), 'ik', 6_000_000, { limits: rated, aboveOwnerAmount: true }))).toMatchObject({ ok: true })
  })

  it('back to the default never asks for the second confirmation, even when the default is above the owner amount', () => {
    const s = store()
    const rated: Limits = { ...limits, microUsdPerRupee: 5_999 }
    expect(sharedLimitInfo('ik', {}, rated, null, 0)?.ownerAmount).toBe(2_999_500)
    expect(s.run(setLimit(ID(60), 'ik', 1_000_000, { limits: rated }))).toMatchObject({ ok: true })
    expect(s.run(setLimit(ID(61), 'ik', null, { limits: rated }))).toMatchObject({
      ok: true, value: { after: { value: 3_000_000, stored: false } },
    })
  })

  it('ik 0 with nothing used is allowed (it turns lookups off)', () => {
    const s = store()
    expect(s.run(setLimit(ID(20), 'ik', 0))).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 0, stored: true } },
    })
    expect(s.data.get(SHARED_LIMITS_KEY)).toEqual({ ik: 0 })
  })

  it('ik used reads the sum of the account records when no month total was written', () => {
    const s = store({ [`ikAccounts:${MONTH}`]: { 'sub-1': 2_000_000, 'sub-2': 1_500_000 } })
    expect(s.run(setLimit(ID(21), 'ik', 3_000_000, { aboveOwnerAmount: true }))).toEqual({ ok: false, reason: 'limit_below_used' })
    expect(s.run(setLimit(ID(22), 'ik', 3_500_000, { aboveOwnerAmount: true }))).toMatchObject({ ok: true })
  })

  it('dictation while dictation has no limits is bad_request; its lowest is max(1, used)', () => {
    const none = store()
    const before = none.snapshot()
    expect(none.run(setLimit(ID(23), 'dictation', 600, { dictationLimits: null }))).toEqual({ ok: false, reason: 'bad_request' })
    expect(none.snapshot()).toBe(before)
    // 0 seconds is below the lowest (1), never stored (risk R8).
    expect(none.run(setLimit(ID(24), 'dictation', 0))).toEqual({ ok: false, reason: 'limit_below_used' })
    expect(none.data.has(SHARED_LIMITS_KEY)).toBe(false)
    expect(none.run(setLimit(ID(25), 'dictation', 1))).toMatchObject({ ok: true })
    // Used 700: 600 is below it; 700 is applied.
    const used = store({ [`dictation:${DAY}:total`]: 700 })
    expect(used.run(setLimit(ID(26), 'dictation', 600))).toEqual({ ok: false, reason: 'limit_below_used' })
    expect(used.run(setLimit(ID(27), 'dictation', 700))).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 700, stored: true } },
    })
    // Above the highest (4 x 1200 = 4800).
    expect(used.run(setLimit(ID(28), 'dictation', 4801))).toEqual({ ok: false, reason: 'limit_above_max' })
  })

  it('a damaged stored value throws and writes nothing', () => {
    const s = store({ [SHARED_LIMITS_KEY]: { drafting: -1 } })
    const before = s.snapshot()
    expect(() => s.run(setLimit(ID(29), 'drafting', 30_000_000))).toThrow('unreadable: admin:sharedLimits')
    expect(s.snapshot()).toBe(before)
  })

  it('a v1 done record under the same id is bad_request and nothing is written', () => {
    const s = store({
      [adminDoneKey(ID(30))]: {
        response: { result: 'applied', before: 1, after: 2 }, kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h',
      },
    })
    const before = s.snapshot()
    expect(s.run(setLimit(ID(30), 'drafting', 30_000_000))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('a value that is not a whole non-negative number is bad_request; an unknown limit name too', () => {
    const s = store()
    const before = s.snapshot()
    expect(s.run(setLimit(ID(31), 'drafting', 1.5))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(setLimit(ID(32), 'drafting', -1))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(setLimit(ID(33), 'other' as 'drafting', 1))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('getMeAdmin returns the stored shared limits and reads admin:sharedLimits', () => {
    const s = store({ [SHARED_LIMITS_KEY]: { drafting: 30_000_000 } })
    const me = s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })
    expect(me.shared).toEqual({ drafting: 30_000_000 })
    expect(adminLaterKeys({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })).toContain(SHARED_LIMITS_KEY)
  })

  it('sharedLimitActKeys names the stored limits and the used amount of that limit only', () => {
    const keysOf = (limit: 'drafting' | 'ik' | 'dictation') =>
      sharedLimitActKeys(setLimit(ID(40), limit, 5).act, NOW)
    expect(keysOf('drafting')).toEqual([SHARED_LIMITS_KEY, `spend:${MONTH}`])
    expect(keysOf('ik')).toEqual([SHARED_LIMITS_KEY, `ikSpend:${MONTH}`, `ikAccounts:${MONTH}`])
    expect(keysOf('dictation')).toEqual([SHARED_LIMITS_KEY, `dictation:${DAY}:total`])
    expect(adminLaterKeys(setLimit(ID(41), 'ik', 5))).toEqual(expect.arrayContaining(
      [SHARED_LIMITS_KEY, `ikSpend:${MONTH}`, `ikAccounts:${MONTH}`]))
  })
})
