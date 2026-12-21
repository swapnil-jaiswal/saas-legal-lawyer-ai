// Part 3a, upgrade test: records stored by the live version (P2, commit 321db402) must work with the new code.
// Every fixture below is written by hand from what ledger.ts, ledgerDoc.ts and ledgerDo.ts at 321db402 stored:
// usage with drafts and openClaims, spend, ikSpend/ikAccounts, model and ik reservations, doc records and their
// reservations, and admin records. Invented ids, amounts and dates only. The old readers' rules are copied from
// 321db402 to check that a rollback can still read every old key the new code writes.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, LedgerResults, Reservation, UsageNeed } from './signatures'
import type { DocLedgerOp } from './signaturesReading'
import { applyLedgerOp, ikAccountsKey, ikSpendKey, ledgerKeys, usageKey } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'

const A = 'sub-a'
const B = 'sub-b'
const M = '2030-01'
const M1 = 'matter-one'
const M2 = 'matter-two'
const M3 = 'matter-three'
const DOC = '11111111-2222-4333-8444-555555555555'
const NOW = 1_800_000_000_000
const DOC_KEY = `doc:${M}:${A}:${DOC}`
const ADMIN_EMAIL = 'advocate@example.com'
const ADMIN_SUB = 'admin-sub-1'
const AUDIT_MONTH = '2030-01'

const LIMITS: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const limits = (over: Partial<Limits> = {}): Limits => ({ ...LIMITS, ...over })

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** The records of the live version (321db402): no period, paper, spendBy, spendSplit or daysUsed keys exist yet. */
function oldStore(): Map<string, unknown> {
  const data = new Map<string, unknown>()
  // usage records: A has one counted draft and one open claim place; B carries Indian Kanoon money only.
  data.set(`usage:${M}:${A}`, { month: M, draftMatterIds: [M1], summaryReview: 2, ikSpendMicroUsd: 1000,
    openClaims: { [M2]: 1 } })
  data.set(`usage:${M}:${B}`, { month: M, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 4000,
    openClaims: {} })
  data.set(`spend:${M}`, 100_000)
  data.set(`ikSpend:${M}`, 5000)
  data.set(`ikAccounts:${M}`, { [A]: 1000, [B]: 4000 })
  // model reservations: a draft holding a place for M2, a summary (no matter), and an Indian Kanoon reservation.
  data.set('reservation:r-draft', { state: 'reserved', kind: 'model', account: A, month: M, microUsd: 40_000,
    matterId: M2, countedUnit: true })
  data.set('reservation:r-sum', { state: 'reserved', kind: 'model', account: A, month: M, microUsd: 30_000,
    matterId: null, countedUnit: true })
  data.set('reservation:r-ik', { state: 'reserved', kind: 'ik', account: A, month: M, microUsd: 500,
    matterId: null, countedUnit: false })
  // a document record and its reservation (no period/paper on either in the live version).
  data.set(DOC_KEY, { counted: true, open: 1, settled: 0, followUps: 0, reads: 0, tries: 1, pages: [1] })
  data.set('docReservation:r-doc', { state: 'reserved', account: A, month: M, microUsd: 20_000, docId: DOC,
    purpose: 'read' })
  return data
}

/** Admin records stored by the live admin code: bonus, pause, override, shared limits and gate records. */
function adminRecords(): Map<string, unknown> {
  const entries = new Map<string, unknown>()
  entries.set(`bonus:${M}:${A}`, { drafts: 1, summaryReview: 1, ikMicroUsd: 500 })
  entries.set(`bonusAccounts:${M}`, [A])
  entries.set('admin:pause', { drafting: false, ik: false, dictation: false })
  entries.set(`override:${A}`, { draftsPerMonth: 5, summaryReviewPerMonth: 4, ikSpendCapMicroUsdPerAccount: 3000 })
  entries.set('overrideAccounts', [A])
  entries.set('admin:sharedLimits', { drafting: 250_000, ik: 7000 })
  entries.set(`adminAllowSeq:${ADMIN_EMAIL}`, 3)
  entries.set(`adminOwner:${ADMIN_EMAIL}`, ADMIN_SUB)
  entries.set(`adminRate:${ADMIN_SUB}:2030-01-01T10`, 2)
  entries.set(`adminAdds:${ADMIN_SUB}:2030-01-01`, 1)
  entries.set(`audit:${AUDIT_MONTH}:1`, { id: `${AUDIT_MONTH}:1`, atMs: NOW, by: ADMIN_EMAIL, action: 'pause',
    outcome: 'applied', email: null, service: 'ik', kind: null, amount: null, paused: false })
  return entries
}

function withAdmin(data: Map<string, unknown>, entries: Map<string, unknown>): Map<string, unknown> {
  for (const [key, value] of entries) data.set(key, clone(value))
  return data
}

/** One op through ledgerKeys + applyLedgerOp, the way the Durable Object reads and writes storage. */
function runLedger(data: Map<string, unknown>, op: LedgerOp): { result: LedgerResults[LedgerOp['op']]; writes: Map<string, unknown> } {
  const values = new Map<string, unknown>()
  for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, clone(data.get(key)))
  const applied = applyLedgerOp(values, op)
  const writes = new Map<string, unknown>()
  for (const [key, value] of applied.writes) {
    writes.set(key, clone(value))
    if (value === null) data.delete(key)
    else data.set(key, clone(value))
  }
  return { result: applied.result, writes }
}

function runDoc(data: Map<string, unknown>, op: DocLedgerOp): { result: unknown; writes: Map<string, unknown> } {
  const values = new Map<string, unknown>()
  for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, clone(data.get(key)))
  const applied = applyDocLedgerOp(values, op)
  const writes = new Map<string, unknown>()
  for (const [key, value] of applied.writes) {
    writes.set(key, clone(value))
    if (value === null) data.delete(key)
    else data.set(key, clone(value))
  }
  return { result: applied.result, writes }
}

const claimOp = (need: UsageNeed, over: Partial<Limits> = {}, reservationId = 'new-res'): LedgerOp => ({
  op: 'claim', account: A, month: M, need, limits: limits(over), reservationId, nowMs: NOW,
})
const claimIkOp = (microUsd: number, over: Partial<Limits> = {}, reservationId = 'new-ik'): LedgerOp => ({
  op: 'claimIk', account: A, month: M, microUsd, limits: limits(over), reservationId, nowMs: NOW,
})
const settleOp = (reservation: Reservation, actualMicroUsd: number, failed?: 'failed'): LedgerOp => ({
  op: 'settle', reservation, actualMicroUsd, nowMs: NOW, ...(failed === undefined ? {} : { failed }),
})
const releaseOp = (reservation: Reservation): LedgerOp => ({ op: 'release', reservation, nowMs: NOW })

const oldRes = {
  draft: { id: 'r-draft', kind: 'model' as const, account: A, month: M, microUsd: 40_000 },
  sum: { id: 'r-sum', kind: 'model' as const, account: A, month: M, microUsd: 30_000 },
  ik: { id: 'r-ik', kind: 'ik' as const, account: A, month: M, microUsd: 500 },
  doc: { id: 'r-doc', account: A, month: M, microUsd: 20_000, docId: DOC, purpose: 'read' as const },
}

/** The NEW counting keys of PLAN3 3a: none of them existed in the live version. */
const COUNTING = /^(period:|periodHist:|periodPlan:|spendBy:|spendSplit:|daysUsed:)/
const newKeys = (keys: Iterable<string>): string[] => [...keys].filter((key) => COUNTING.test(key)).sort()

// ---- old readers' rules, copied from 321db402 (ledger.ts, ledgerDoc.ts, ledgerBonus/Override/Shared) ----------

function oldUsageOk(raw: unknown, month: string): boolean {
  if (!isRecord(raw)) return false
  if (raw.month !== month) return false
  if (!isAmount(raw.summaryReview) || !isAmount(raw.ikSpendMicroUsd)) return false
  const ids = raw.draftMatterIds
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return false
  const claims = raw.openClaims ?? {}
  if (!isRecord(claims)) return false
  return Object.values(claims).every((c) => isAmount(c))
}

function oldReservationOk(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  if (raw.state === 'settled' || raw.state === 'released') return true
  if (raw.state !== 'reserved') return false
  if (raw.kind !== 'model' && raw.kind !== 'ik') return false
  if (typeof raw.account !== 'string' || typeof raw.month !== 'string') return false
  if (!isAmount(raw.microUsd)) return false
  if (raw.matterId !== null && typeof raw.matterId !== 'string') return false
  return typeof raw.countedUnit === 'boolean'
}

function oldDocOk(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  if (typeof raw.counted !== 'boolean') return false
  if (!isAmount(raw.open) || !isAmount(raw.settled) || !isAmount(raw.followUps)) return false
  if (raw.reads !== undefined && !isAmount(raw.reads)) return false
  if (raw.tries !== undefined && !isAmount(raw.tries)) return false
  return raw.pages === undefined || (Array.isArray(raw.pages) && raw.pages.every((n) => isAmount(n)))
}

function oldDocReservationOk(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  if (raw.state === 'settled' || raw.state === 'released') return true
  if (raw.state !== 'reserved') return false
  if (typeof raw.account !== 'string' || typeof raw.month !== 'string') return false
  if (!isAmount(raw.microUsd) || typeof raw.docId !== 'string') return false
  return raw.purpose === 'read' || raw.purpose === 'followup'
}

function oldBonusOk(raw: unknown): boolean {
  return isRecord(raw) && isAmount(raw.drafts) && isAmount(raw.summaryReview) && isAmount(raw.ikMicroUsd)
}
function oldPauseOk(raw: unknown): boolean {
  return isRecord(raw) && typeof raw.drafting === 'boolean' && typeof raw.ik === 'boolean'
    && typeof raw.dictation === 'boolean'
}
const OVERRIDE_FIELDS = new Set(['draftsPerMonth', 'summaryReviewPerMonth', 'ikSpendCapMicroUsdPerAccount',
  'secondsPerDayPerAccount'])
function oldOverrideOk(raw: unknown): boolean {
  return isRecord(raw) && Object.entries(raw).every(([field, value]) => OVERRIDE_FIELDS.has(field) && isAmount(value))
}
const SHARED_NAMES = new Set(['drafting', 'ik', 'dictation'])
function oldSharedOk(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  return Object.entries(raw).every(([field, value]) =>
    SHARED_NAMES.has(field) && typeof value === 'number' && Number.isSafeInteger(value)
    && value >= (field === 'dictation' ? 1 : 0))
}

/** Every old key in the store still reads back by the rules of the live version (rollback check). */
function expectOldKeysReadable(data: Map<string, unknown>): void {
  for (const [key, raw] of data) {
    if (key.startsWith('usage:')) expect([key, oldUsageOk(raw, M)]).toEqual([key, true])
    else if (key.startsWith('spend:') || key.startsWith('ikSpend:')) expect([key, isAmount(raw)]).toEqual([key, true])
    else if (key.startsWith('ikAccounts:')) {
      expect([key, isRecord(raw) && Object.values(raw as Record<string, unknown>).every(isAmount)])
        .toEqual([key, true])
    } else if (key.startsWith('reservation:')) expect([key, oldReservationOk(raw)]).toEqual([key, true])
    else if (key.startsWith('docReservation:')) expect([key, oldDocReservationOk(raw)]).toEqual([key, true])
    else if (key.startsWith('doc:')) expect([key, oldDocOk(raw)]).toEqual([key, true])
    else if (key.startsWith('bonus:')) expect([key, oldBonusOk(raw)]).toEqual([key, true])
    else if (key === 'admin:pause') expect([key, oldPauseOk(raw)]).toEqual([key, true])
    else if (key.startsWith('override:')) expect([key, oldOverrideOk(raw)]).toEqual([key, true])
    else if (key === 'admin:sharedLimits') expect([key, oldSharedOk(raw)]).toEqual([key, true])
  }
}

/** Every old key of the base fixture is exactly equal to what it was before the op except the allowed ones. */
function snapshot(data: Map<string, unknown>): Map<string, unknown> {
  return new Map([...data].map(([key, value]) => [key, clone(value)]))
}

describe('old reservations under the new code (PLAN3 C2 / K12: an old reservation touches no counting key)', () => {
  it('settle of an old draft reservation: old keys as the old rules give, place freed, draft counted', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, settleOp(oldRes.draft, 35_000))
    expect(result).toBeNull()
    expect([...writes.keys()].sort()).toEqual([`reservation:r-draft`, `spend:${M}`, usageKey(A, M)].sort())
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(95_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1, M2], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: {} })
    expect(data.get('reservation:r-draft')).toEqual({ state: 'settled', countedUnit: true })
    expectOldKeysReadable(data)
  })

  it('settle failed of an old draft reservation: place freed, draft not counted, money still recorded', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, settleOp(oldRes.draft, 35_000, 'failed'))
    expect(result).toBeNull()
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(95_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: {} })
    expect(data.get('reservation:r-draft')).toEqual({ state: 'settled', countedUnit: true })
    expectOldKeysReadable(data)
  })

  it('settle of an old summary reservation: only spend and the reservation move', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, settleOp(oldRes.sum, 12_000))
    expect(result).toBeNull()
    expect([...writes.keys()].sort()).toEqual([`reservation:r-sum`, `spend:${M}`].sort())
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(82_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expect(data.get('reservation:r-sum')).toEqual({ state: 'settled', countedUnit: true })
    expectOldKeysReadable(data)
  })

  it('release of an old draft reservation: reserve returned, place freed, nothing counted', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, releaseOp(oldRes.draft))
    expect(result).toBeNull()
    expect([...writes.keys()].sort()).toEqual([`reservation:r-draft`, `spend:${M}`, usageKey(A, M)].sort())
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(60_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: {} })
    expect(data.get('reservation:r-draft')).toEqual({ state: 'released' })
    expectOldKeysReadable(data)
  })

  it('release of an old summary reservation: its counted unit drops back', () => {
    const data = oldStore()
    const { writes } = runLedger(data, releaseOp(oldRes.sum))
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(70_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 1,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expect(data.get('reservation:r-sum')).toEqual({ state: 'released' })
    expectOldKeysReadable(data)
  })

  it('settle of an old Indian Kanoon reservation: old keys as the old rules give, no new counting key', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, settleOp(oldRes.ik, 300))
    expect(result).toBeNull()
    // A reservation from the live version carries no period or paper: it must touch no counting key.
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 800, openClaims: { [M2]: 1 } })
    expect(data.get(ikSpendKey(M))).toBe(4800)
    expect(data.get(ikAccountsKey(M))).toEqual({ [A]: 800, [B]: 4000 })
    expect(data.get('reservation:r-ik')).toEqual({ state: 'settled', countedUnit: false })
    expectOldKeysReadable(data)
  })

  it('release of an old Indian Kanoon reservation: old keys as the old rules give, no new counting key', () => {
    const data = oldStore()
    const { result, writes } = runLedger(data, releaseOp(oldRes.ik))
    expect(result).toBeNull()
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 500, openClaims: { [M2]: 1 } })
    expect(data.get(ikSpendKey(M))).toBe(4500)
    expect(data.get(ikAccountsKey(M))).toEqual({ [A]: 500, [B]: 4000 })
    expect(data.get('reservation:r-ik')).toEqual({ state: 'released' })
    expectOldKeysReadable(data)
  })

  it('double settle of an old model reservation: the second settle changes nothing', () => {
    const data = oldStore()
    runLedger(data, settleOp(oldRes.draft, 35_000))
    const afterFirst = snapshot(data)
    const second = runLedger(data, settleOp(oldRes.draft, 35_000))
    expect(second.result).toBeNull()
    expect(second.writes.size).toBe(0)
    expect(data).toEqual(afterFirst)
  })

  it('settle of an old document reservation: old doc keys as the old rules give, no new counting key', () => {
    const data = oldStore()
    const { result, writes } = runDoc(data, { op: 'settleDoc', reservation: oldRes.doc, actualMicroUsd: 15_000,
      nowMs: NOW } as unknown as DocLedgerOp)
    expect(result).toBeNull()
    expect([...writes.keys()].sort()).toEqual(['docReservation:r-doc', DOC_KEY, `spend:${M}`].sort())
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(95_000)
    expect(data.get(DOC_KEY)).toEqual({ counted: true, open: 0, settled: 1, followUps: 0, reads: 1, tries: 1,
      pages: [1] })
    expect(data.get('docReservation:r-doc')).toEqual({ state: 'settled' })
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expectOldKeysReadable(data)
  })

  it('settle failed of an old document reservation: unit given back, money kept, no new counting key', () => {
    const data = oldStore()
    const { result, writes } = runDoc(data, { op: 'settleDoc', reservation: oldRes.doc, actualMicroUsd: 15_000,
      failed: 'failed', nowMs: NOW } as unknown as DocLedgerOp)
    expect(result).toBeNull()
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(95_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 1,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expect(data.get(DOC_KEY)).toEqual({ counted: false, open: 0, settled: 0, followUps: 0, reads: 0, tries: 0,
      pages: [1] })
    expect(data.get('docReservation:r-doc')).toEqual({ state: 'settled' })
    expectOldKeysReadable(data)
  })

  it('release of an old document reservation: old keys as the old rules give, no new counting key', () => {
    const data = oldStore()
    const { result, writes } = runDoc(data, { op: 'releaseDoc', reservation: oldRes.doc, nowMs: NOW } as unknown as DocLedgerOp)
    expect(result).toBeNull()
    expect(newKeys(writes.keys())).toEqual([])
    expect(data.get(`spend:${M}`)).toBe(80_000)
    expect(data.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 1,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expect(data.get(DOC_KEY)).toEqual({ counted: false, open: 0, settled: 0, followUps: 0, reads: 0, tries: 0,
      pages: [1] })
    expect(data.get('docReservation:r-doc')).toEqual({ state: 'released' })
    expectOldKeysReadable(data)
  })

  it('double settle of an old document reservation: the second settle changes nothing', () => {
    const data = oldStore()
    const op = { op: 'settleDoc', reservation: oldRes.doc, actualMicroUsd: 15_000, nowMs: NOW } as unknown as DocLedgerOp
    runDoc(data, op)
    const afterFirst = snapshot(data)
    const second = runDoc(data, op)
    expect(second.result).toBeNull()
    expect(second.writes.size).toBe(0)
    expect(data).toEqual(afterFirst)
  })
})

describe('claim on top of old usage: one below, at and above each limit (old rules decide, old keys as before)', () => {
  it('drafts limit: one place left allows; at the limit and above it refuse with no write', () => {
    const draft: UsageNeed = { kind: 'draft', matterId: M3, maxCostMicroUsd: 50_000, paper: 'petition' }
    // Old usage counts M1 (counted) and M2 (place held in openClaims): 2 used.
    const okData = oldStore()
    const ok = runLedger(okData, claimOp(draft, { draftsPerMonth: 3 }))
    expect(ok.result).toMatchObject({ ok: true, countsNew: true,
      record: { month: M, draftMatterIds: [M1], summaryReview: 2, ikSpendMicroUsd: 1000 } })
    expect(okData.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1, [M3]: 1 } })
    expect(okData.get(`spend:${M}`)).toBe(150_000)
    expect(okData.get('reservation:new-res')).toMatchObject({ state: 'reserved', kind: 'model', account: A, month: M,
      microUsd: 50_000, matterId: M3, countedUnit: true, paper: 'petition', period: 1 })
    // A new call is what may write the new counting keys.
    expect(newKeys(ok.writes.keys())).toEqual([`period:${A}`, `spendBy:${M}:${A}`].sort())
    expectOldKeysReadable(okData)

    for (const draftLimit of [2, 1]) {
      const refusedData = oldStore()
      const before = snapshot(refusedData)
      const refused = runLedger(refusedData, claimOp(draft, { draftsPerMonth: draftLimit }))
      expect(refused.result).toMatchObject({ ok: false, reason: 'quota_exceeded',
        record: { month: M, draftMatterIds: [M1], summaryReview: 2, ikSpendMicroUsd: 1000 } })
      expect(refused.writes.size).toBe(0)
      expect(refusedData).toEqual(before)
    }
  })

  it('drafts limit: an old open claim place blocks a new matter, and a second call for it takes no new place', () => {
    // At the limit of 2 because the old place for M2 counts like a counted draft.
    const blocked = oldStore()
    const refused = runLedger(blocked, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 10_000 },
      { draftsPerMonth: 2 }))
    expect(refused.result).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(refused.writes.size).toBe(0)
    // A call for the same matter M2 the place is held for is allowed and counts no new draft.
    const same = oldStore()
    const again = runLedger(same, claimOp({ kind: 'draft', matterId: M2, maxCostMicroUsd: 10_000 },
      { draftsPerMonth: 2 }))
    expect(again.result).toMatchObject({ ok: true, countsNew: false })
    expect(same.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 2 } })
  })

  it('summaryReview limit: one below allows and counts one, at and above refuse with no write', () => {
    const need: UsageNeed = { kind: 'summaryReview', maxCostMicroUsd: 50_000 }
    const okData = oldStore()
    const ok = runLedger(okData, claimOp(need, { summaryReviewPerMonth: 3 }))
    expect(ok.result).toMatchObject({ ok: true, countsNew: true, record: { summaryReview: 3 } })
    expect(okData.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 3,
      ikSpendMicroUsd: 1000, openClaims: { [M2]: 1 } })
    expect(okData.get(`spend:${M}`)).toBe(150_000)
    expect(okData.get('reservation:new-res')).toMatchObject({ state: 'reserved', kind: 'model', account: A, month: M,
      microUsd: 50_000, matterId: null, countedUnit: true, paper: 'other' })
    expect('period' in (okData.get('reservation:new-res') as object)).toBe(false)
    expect(newKeys(ok.writes.keys())).toEqual([`spendBy:${M}:${A}`])
    expectOldKeysReadable(okData)

    for (const srLimit of [2, 1]) {
      const refusedData = oldStore()
      const before = snapshot(refusedData)
      const refused = runLedger(refusedData, claimOp(need, { summaryReviewPerMonth: srLimit }))
      expect(refused.result).toMatchObject({ ok: false, reason: 'quota_exceeded', record: { summaryReview: 2 } })
      expect(refused.writes.size).toBe(0)
      expect(refusedData).toEqual(before)
    }
  })

  it('model spend ceiling: exactly at it allows, one below and far below refuse with no write', () => {
    // Old spend is 100_000 and the reserve is 50_000: 150_000 is the ceiling that fits exactly.
    const need: UsageNeed = { kind: 'summaryReview', maxCostMicroUsd: 50_000 }
    const okData = oldStore()
    const ok = runLedger(okData, claimOp(need, { modelSpendCeilingMicroUsd: 150_000, summaryReviewPerMonth: 30 }))
    expect(ok.result).toMatchObject({ ok: true })
    expect(okData.get(`spend:${M}`)).toBe(150_000)
    expectOldKeysReadable(okData)

    for (const ceiling of [149_999, 100_000]) {
      const refusedData = oldStore()
      const before = snapshot(refusedData)
      const refused = runLedger(refusedData, claimOp(need, { modelSpendCeilingMicroUsd: ceiling,
        summaryReviewPerMonth: 30 }))
      expect(refused.result).toMatchObject({ ok: false, reason: 'spend_ceiling_reached',
        record: { month: M, draftMatterIds: [M1], summaryReview: 2, ikSpendMicroUsd: 1000 } })
      expect(refused.writes.size).toBe(0)
      expect(refusedData).toEqual(before)
    }
  })

  it('Indian Kanoon per-account cap: one below allows, at and above refuse with no write', () => {
    // A has spent 1000; a lookup reserves 500: 1500 is the cap that fits exactly.
    const okData = oldStore()
    const ok = runLedger(okData, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 1500 }))
    expect(ok.result).toMatchObject({ ok: true, record: { ikSpendMicroUsd: 1500 } })
    expect(okData.get(usageKey(A, M))).toEqual({ month: M, draftMatterIds: [M1], summaryReview: 2,
      ikSpendMicroUsd: 1500, openClaims: { [M2]: 1 } })
    expect(okData.get(ikSpendKey(M))).toBe(5500)
    expect(okData.get(ikAccountsKey(M))).toEqual({ [A]: 1500, [B]: 4000 })
    expect(okData.get('reservation:new-ik')).toEqual({ state: 'reserved', kind: 'ik', account: A, month: M,
      microUsd: 500, matterId: null, countedUnit: false, atMs: expect.any(Number) })
    expect(newKeys(ok.writes.keys())).toEqual([])
    expectOldKeysReadable(okData)

    for (const cap of [1000, 999]) {
      const refusedData = oldStore()
      const before = snapshot(refusedData)
      const refused = runLedger(refusedData, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: cap }))
      expect(refused.result).toMatchObject({ ok: false, reason: 'ik_cap_reached',
        record: { month: M, draftMatterIds: [M1], summaryReview: 2, ikSpendMicroUsd: 1000 } })
      expect(refused.writes.size).toBe(0)
      expect(refusedData).toEqual(before)
    }
  })

  it('Indian Kanoon month total: one below allows, at and above refuse with no write', () => {
    // Month total is 5000 over all accounts; a lookup reserves 500: 5500 is the total that fits exactly.
    const okData = oldStore()
    const ok = runLedger(okData, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 10_000,
      ikSpendCapMicroUsdTotal: 5500 }))
    expect(ok.result).toMatchObject({ ok: true })
    expect(okData.get(ikSpendKey(M))).toBe(5500)
    expectOldKeysReadable(okData)

    for (const total of [5000, 4999]) {
      const refusedData = oldStore()
      const before = snapshot(refusedData)
      const refused = runLedger(refusedData, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 10_000,
        ikSpendCapMicroUsdTotal: total }))
      expect(refused.result).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
      expect(refused.writes.size).toBe(0)
      expect(refusedData).toEqual(before)
    }
  })
})

describe('admin records stored by the old code still apply, and come out unchanged', () => {
  it('old bonus raises the per-account limits and leaves every admin record alone', () => {
    const admin = adminRecords()
    // WITHOUT the bonus (same store, bonus removed): drafts limit 2 refuses, summary 2 refuses, ik cap 1000 refuses.
    // WITH the old bonus (drafts +1, summary +1, ikMicroUsd +500): all three fit at the old boundary.
    const withBonus = withAdmin(oldStore(), admin)
    const before = new Map([...admin].map(([k, v]) => [k, clone(v)]))
    const draft = runLedger(withBonus, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 10_000 },
      { draftsPerMonth: 2 }))
    expect(draft.result).toMatchObject({ ok: true, countsNew: true })
    const summary = runLedger(withBonus, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 10_000 },
      { summaryReviewPerMonth: 2 }))
    expect(summary.result).toMatchObject({ ok: true })
    const ik = runLedger(withBonus, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 1000 }))
    expect(ik.result).toMatchObject({ ok: true })
    for (const [key, value] of before) expect(withBonus.get(key)).toEqual(value)
    expectOldKeysReadable(withBonus)
  })

  it('old pause refuses the claim and claimIk before anything else, writes nothing, leaves admin alone', () => {
    const admin = adminRecords()
    admin.set('admin:pause', { drafting: true, ik: true, dictation: false })
    const data = withAdmin(oldStore(), admin)
    const before = snapshot(data)
    const draft = runLedger(data, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 10_000 }))
    expect(draft.result).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(draft.writes.size).toBe(0)
    const ik = runLedger(data, claimIkOp(500))
    expect(ik.result).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(ik.writes.size).toBe(0)
    expect(data).toEqual(before)
  })

  it('old override replaces the base limits (with non-matching base limits) and old shared limits cap spend and ik', () => {
    const admin = new Map<string, unknown>()
    admin.set(`override:${A}`, { draftsPerMonth: 2, summaryReviewPerMonth: 2, ikSpendCapMicroUsdPerAccount: 1500 })
    admin.set('overrideAccounts', [A])
    const data = withAdmin(oldStore(), admin)
    // Base limits are huge; the stored override replaces them: used 2 drafts / 2 summary / 1000 ik at 2.
    expect(runLedger(data, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 10_000 },
      { draftsPerMonth: 100 })).result).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(runLedger(data, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 10_000 },
      { summaryReviewPerMonth: 100 })).result).toMatchObject({ ok: false, reason: 'quota_exceeded' })

    const shared = withAdmin(oldStore(), new Map([['admin:sharedLimits', { drafting: 150_000, ik: 5500 }]]))
    expect(runLedger(shared, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 50_000 })).result)
      .toMatchObject({ ok: true })
    const over = withAdmin(oldStore(), new Map([['admin:sharedLimits', { drafting: 149_999, ik: 5499 }]]))
    expect(runLedger(over, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 50_000 })).result)
      .toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(runLedger(over, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 10_000 })).result)
      .toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('every admin record of the live version is unchanged after new claims, settles and releases', () => {
    const data = withAdmin(oldStore(), adminRecords())
    const adminKeys = [...adminRecords().keys()]
    const before = new Map(adminKeys.map((key) => [key, clone(data.get(key))]))
    const draft = runLedger(data, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 10_000 }))
    expect(draft.result).toMatchObject({ ok: true })
    const r = (draft.result as unknown as { reservation: Reservation }).reservation
    runLedger(data, settleOp(r, 8_000))
    const ik = runLedger(data, claimIkOp(500))
    expect(ik.result).toMatchObject({ ok: true })
    for (const key of adminKeys) expect(data.get(key)).toEqual(before.get(key))
    expectOldKeysReadable(data)
  })
})

describe('new calls alone write the counting keys, and old keys keep their old shape for rollback', () => {
  it('a new claim writes period and spendBy; its settle writes period, spendBy, spendSplit and daysUsed', () => {
    const data = oldStore()
    const claim = runLedger(data, claimOp({ kind: 'draft', matterId: M3, maxCostMicroUsd: 50_000,
      paper: 'petition' }))
    expect(claim.result).toMatchObject({ ok: true, countsNew: true })
    expect(newKeys(claim.writes.keys())).toEqual([`period:${A}`, `spendBy:${M}:${A}`].sort())
    const r = (claim.result as unknown as { reservation: Reservation }).reservation
    // Rollback: the new reservation has paper/period, fields the old reader ignores (it reads every old field).
    expectOldKeysReadable(data)
    const settle = runLedger(data, settleOp(r, 30_000))
    expect(settle.result).toBeNull()
    expect(newKeys(settle.writes.keys())).toEqual([`daysUsed:${M}:${A}`, `period:${A}`, `spendBy:${M}:${A}`,
      `spendSplit:${M}`].sort())
    expectOldKeysReadable(data)
    // And a new release writes period and spendBy, not a day of use.
    const data2 = oldStore()
    const claim2 = runLedger(data2, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 50_000 }))
    const r2 = (claim2.result as unknown as { reservation: Reservation }).reservation
    const release = runLedger(data2, releaseOp(r2))
    expect(release.result).toBeNull()
    expect(newKeys(release.writes.keys())).toEqual([`spendBy:${M}:${A}`].sort())
    expectOldKeysReadable(data2)
  })

  it('reads, refusals and totalSpend write nothing at all', () => {
    const data = oldStore()
    const before = snapshot(data)
    runLedger(data, { op: 'getUsage', account: A, month: M })
    runLedger(data, { op: 'totalSpend', month: M })
    runLedger(data, claimOp({ kind: 'summaryReview', maxCostMicroUsd: 50_000 }, { summaryReviewPerMonth: 2 }))
    runLedger(data, claimIkOp(500, { ikSpendCapMicroUsdPerAccount: 1000 }))
    expect(data).toEqual(before)
  })
})
