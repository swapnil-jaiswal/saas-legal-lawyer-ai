// PLAN3 3a, piece A3: ledger.ts counts the period and the advocate's spend beside the month counters, in ONE write
// set. Pieces A1 (ledgerPeriod.ts) and A2 (ledgerSpendBy.ts) are owned by other workers and are still stubs in this
// clone, so they are replaced here by stand-ins with the agreed signatures. Made-up ids, amounts and days only.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, LedgerResults, Reservation, UsageNeed } from './signatures'

const standIn = vi.hoisted(() => ({
  periodKey: (account: string): string => `period:${account}`,
  periodHistKey: (account: string, n: number): string => `periodHist:${account}:${n}`,
  periodPlanKey: (account: string): string => `periodPlan:${account}`,
  spendByKey: (month: string, account: string): string => `spendBy:${month}:${account}`,
  spendSplitKey: (month: string): string => `spendSplit:${month}`,
  daysUsedKey: (month: string, account: string): string => `daysUsed:${month}:${account}`,
  periodOnClaim: vi.fn(),
  periodOnSettle: vi.fn(),
  periodOnRelease: vi.fn(),
  spendOnClaim: vi.fn(),
  spendOnSettle: vi.fn(),
  spendOnRelease: vi.fn(),
  markDayUsed: vi.fn(),
}))

vi.mock('./ledgerPeriod', () => ({
  periodKey: standIn.periodKey,
  periodHistKey: standIn.periodHistKey,
  periodPlanKey: standIn.periodPlanKey,
  periodOnClaim: standIn.periodOnClaim,
  periodOnSettle: standIn.periodOnSettle,
  periodOnRelease: standIn.periodOnRelease,
}))

vi.mock('./ledgerSpendBy', () => ({
  spendByKey: standIn.spendByKey,
  spendSplitKey: standIn.spendSplitKey,
  daysUsedKey: standIn.daysUsedKey,
  spendOnClaim: standIn.spendOnClaim,
  spendOnSettle: standIn.spendOnSettle,
  spendOnRelease: standIn.spendOnRelease,
  markDayUsed: standIn.markDayUsed,
}))

import { applyLedgerOp, ledgerExtraKeys, ledgerKeys } from './ledger'

const A = 'sub-0001'
const JAN = '2030-01'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const NOW = 1_800_000_000_000

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

/** Adds the time the Durable Object stamps on every op (PLAN3 M13); the LedgerOp type of this clone has no such
 *  field yet (piece A5 adds the stamp). */
const timed = <O extends LedgerOp>(op: O): O & { nowMs: number } => ({ ...op, nowMs: NOW })

const draft = (matterId: string, maxCostMicroUsd = 100_000, paper?: string): UsageNeed =>
  ({ kind: 'draft', matterId, maxCostMicroUsd, ...(paper === undefined ? {} : { paper }) })

/** Runs ops over an in-memory map through ledgerKeys and applyLedgerOp, the way the Durable Object does. */
function memoryLedger() {
  const data = new Map<string, unknown>()
  let n = 0
  function run<O extends LedgerOp>(op: O): { result: LedgerResults[O['op']]; writes: Map<string, unknown> } {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, JSON.parse(JSON.stringify(data.get(key))) as unknown)
    // The one more read the Durable Object makes for an old caller that left the period out (L3).
    for (const key of ledgerExtraKeys(values, op)) if (data.has(key)) values.set(key, JSON.parse(JSON.stringify(data.get(key))) as unknown)
    const applied = applyLedgerOp(values, op)
    for (const [key, value] of applied.writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.parse(JSON.stringify(value)) as unknown)
    }
    return applied
  }
  const id = (): string => 'res-' + String(++n)
  return {
    data,
    claim: (need: UsageNeed, reservationId = id()) =>
      run(timed({ op: 'claim' as const, account: A, month: JAN, need, limits, reservationId })),
    claimIk: (microUsd = 1_000) =>
      run(timed({ op: 'claimIk' as const, account: A, month: JAN, microUsd, limits, reservationId: id() })),
    settle: (reservation: Reservation, actualMicroUsd: number, failed?: 'failed') =>
      run(timed({ op: 'settle' as const, reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }) })),
    release: (reservation: Reservation) => run(timed({ op: 'release' as const, reservation })),
    getUsage: () => run(timed({ op: 'getUsage' as const, account: A, month: JAN })),
  }
}

const okReservation = (r: { ok: boolean; reservation?: Reservation }): Reservation => {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

const keysOf = (writes: Map<string, unknown>): string[] => [...writes.keys()].sort()

beforeEach(() => {
  vi.clearAllMocks()
  standIn.periodOnClaim.mockImplementation((_values: unknown, account: string) => ({
    n: 1,
    refusal: null,
    writes: new Map<string, unknown>([
      [`period:${account}`, { v: 1, n: 1, drafts: 1 }],
      [`periodPlan:${account}`, { drafts: 100 }],
    ]),
  }))
  standIn.periodOnSettle.mockImplementation((_values: unknown, res: { account: string; period?: number }) =>
    new Map<string, unknown>([[`period:${res.account}`, { v: 1, n: res.period, settled: 1 }]]))
  standIn.periodOnRelease.mockImplementation((_values: unknown, res: { account: string }) =>
    new Map<string, unknown>([[`period:${res.account}`, { v: 1, n: 1, released: true }]]))
  standIn.spendOnClaim.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([
      [`spendBy:${month}:${account}`, { microUsd: 100_000 }],
      [`spendSplit:${month}`, { fromMs: NOW }],
    ]))
  standIn.spendOnSettle.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([[`spendBy:${month}:${account}`, { settledMicroUsd: 1 }]]))
  standIn.spendOnRelease.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([[`spendBy:${month}:${account}`, { microUsd: 0 }]]))
  standIn.markDayUsed.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([[`daysUsed:${month}:${account}`, { drafting: { n: 1, last: '2030-01-01' } }]]))
})

describe('ledger.ts counts the period and the advocate spend (PLAN3 3a, A3)', () => {
  it('one claim leaves ONE write set holding usage, spend, reservation, period, periodPlan, spendBy and spendSplit', () => {
    const values = new Map<string, unknown>()
    const op = timed({ op: 'claim' as const, account: A, month: JAN,
      need: { kind: 'draft' as const, matterId: M1, maxCostMicroUsd: 100_000, paper: 'petition' },
      limits, reservationId: 'res-one' })
    const { result, writes } = applyLedgerOp(values, op)
    expect(result).toMatchObject({ ok: true, countsNew: true })
    expect(keysOf(writes)).toEqual([
      `period:${A}`, `periodPlan:${A}`, 'reservation:res-one', `spend:${JAN}`,
      `spendBy:${JAN}:${A}`, `spendSplit:${JAN}`, `usage:${JAN}:${A}`,
    ])
    expect(writes.get(`period:${A}`)).toEqual({ v: 1, n: 1, drafts: 1 })
    expect(writes.get(`spendBy:${JAN}:${A}`)).toEqual({ microUsd: 100_000 })
    expect(writes.get('reservation:res-one')).toMatchObject({ state: 'reserved', period: 1, paper: 'petition', atMs: NOW })
    expect(result.ok && result.reservation).toMatchObject({ id: 'res-one', microUsd: 100_000, period: 1,
      paper: 'petition', atMs: NOW })
    // The counting modules are given the step's values, the paper of the call, the reserve and the stamped time.
    // PLAN3 3b (C7): and the month figures for a switch-over (effective draftsPerMonth, drafts counted).
    expect(standIn.periodOnClaim).toHaveBeenCalledWith(values, A, { matterId: M1, paper: 'petition', max: 100_000 },
      limits, NOW, { draftsPerMonth: 10, drafted: 0 })
    expect(standIn.spendOnClaim).toHaveBeenCalledWith(values, A, JAN, 'petition', 100_000, true)
  })

  it('a call without a paper counts as other, and a summary names no matter', () => {
    memoryLedger().claim({ kind: 'summaryReview', maxCostMicroUsd: 5_000 })
    expect(standIn.periodOnClaim).toHaveBeenCalledWith(expect.anything(), A,
      { matterId: null, paper: 'other', max: 5_000 }, limits, NOW, { draftsPerMonth: 10, drafted: 0 })
    expect(standIn.spendOnClaim).toHaveBeenCalledWith(expect.anything(), A, JAN, 'other', 5_000, true)
  })

  it('a damaged or unreadable counting key never stops a claim: the key is left alone and the claim goes on', () => {
    const l = memoryLedger()
    l.data.set('usage:' + JAN + ':' + A, { month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0,
      openClaims: {} })
    l.data.set(`period:${A}`, 'garbage')
    standIn.periodOnClaim.mockImplementation(() => { throw new Error('usage ledger storage is unreadable: period:' + A) })
    standIn.spendOnClaim.mockImplementation(() => { throw new Error('usage ledger storage is unreadable: spendBy') })
    const r = l.claim(draft(M1))
    expect(r.result).toMatchObject({ ok: true, countsNew: true })
    // The old keys are written as always; the damaged counting key is exactly as it was.
    expect(l.data.get(`period:${A}`)).toBe('garbage')
    expect(l.data.get(`spend:${JAN}`)).toBe(100_000)
    if (r.result.ok) {
      // PLAN3 3b (K12): the paper's id (the matter) and the claim time ride along.
      expect(r.result.reservation).toEqual({ id: 'res-1', kind: 'model', account: A, month: JAN, microUsd: 100_000,
        paper: 'other', paperId: M1, atMs: NOW })
    }
    expect(l.data.get('reservation:res-1')).toMatchObject({ state: 'reserved', paper: 'other' })
    expect(l.data.get('reservation:res-1')).not.toHaveProperty('period')
    // The claim had no period, so its money counts as outside a period in spendBy.
    expect(standIn.spendOnClaim).toHaveBeenCalledWith(expect.anything(), A, JAN, 'other', 100_000, false)
  })

  it('ledgerKeys names the keys read: claim 14 (3b caps), model settle 8, release 7, claimIk no day, ik settle 5, release 4', () => {
    const res: Reservation = { id: 'res-1', kind: 'model', account: A, month: JAN, microUsd: 1_000, period: 2,
      paper: 'summary' }
    const claimOp = timed({ op: 'claim' as const, account: A, month: JAN, need: draft(M1), limits, reservationId: 'r' })
    expect(ledgerKeys(claimOp)).toHaveLength(14)
    expect(ledgerKeys(claimOp)).toEqual(expect.arrayContaining([
      `period:${A}`, `periodPlan:${A}`, `spendBy:${JAN}:${A}`, `spendSplit:${JAN}`, `daysUsed:${JAN}:${A}`,
      `paperCost:${A}:${M1}`, `throttle:${A}`, `limitHits:${A}`,
    ]))
    // An Indian Kanoon claim marks no day: the day used is marked at settle only.
    const ikClaimKeys = ledgerKeys(timed({ op: 'claimIk' as const, account: A, month: JAN, microUsd: 1, limits,
      reservationId: 'r' }))
    expect(ikClaimKeys).toHaveLength(7)
    expect(ikClaimKeys.some((key) => key.startsWith('daysUsed:'))).toBe(false)

    const settle = ledgerKeys(timed({ op: 'settle' as const, reservation: res, actualMicroUsd: 1 }))
    expect(settle).toHaveLength(8)
    expect(settle).toEqual(expect.arrayContaining([
      'reservation:res-1', `usage:${JAN}:${A}`, `spend:${JAN}`, `period:${A}`, `periodHist:${A}:2`,
      `spendBy:${JAN}:${A}`, `spendSplit:${JAN}`, `daysUsed:${JAN}:${A}`,
    ]))
    expect(ledgerKeys(timed({ op: 'release' as const, reservation: res }))).toHaveLength(7)
    // A reservation from before this piece names no period: no history key, and no counting key at all is missing
    // from the read set.
    const old: Reservation = { id: 'res-old', kind: 'model', account: A, month: JAN, microUsd: 1_000 }
    expect(ledgerKeys(timed({ op: 'settle' as const, reservation: old, actualMicroUsd: 1 }))).toHaveLength(7)
    const ik: Reservation = { id: 'res-ik', kind: 'ik', account: A, month: JAN, microUsd: 1_000 }
    expect(keysOf(new Map(ledgerKeys(timed({ op: 'settle' as const, reservation: ik, actualMicroUsd: 1 }))
      .map((k) => [k, 1])))).toEqual([`daysUsed:${JAN}:${A}`, `ikAccounts:${JAN}`, `ikSpend:${JAN}`,
      'reservation:res-ik', `usage:${JAN}:${A}`])
    expect(keysOf(new Map(ledgerKeys(timed({ op: 'release' as const, reservation: ik }))
      .map((k) => [k, 1])))).toEqual([`ikAccounts:${JAN}`, `ikSpend:${JAN}`, 'reservation:res-ik', `usage:${JAN}:${A}`])
  })

  it('a reservation stores its period and paper; a settle uses them, and a tampered period is unknown', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    expect(res).toMatchObject({ period: 1, paper: 'petition' })
    expect(l.data.get('reservation:res-1')).toMatchObject({ period: 1, paper: 'petition' })

    // A reservation handed back with a different period than the stored one is unknown and changes nothing.
    const before = JSON.stringify([...l.data].sort())
    expect(l.settle({ ...res, period: 2 }, 10_000).writes.size).toBe(0)
    expect(l.settle({ ...res, paper: 'review' }, 10_000).writes.size).toBe(0)
    expect(JSON.stringify([...l.data].sort())).toBe(before)

    // The stored reservation settles: the counting modules are told its period, paper and the stamped time.
    const settled = l.settle(res, 40_000)
    expect(keysOf(settled.writes)).toEqual(expect.arrayContaining([
      'reservation:res-1', `usage:${JAN}:${A}`, `spend:${JAN}`, `period:${A}`, `spendBy:${JAN}:${A}`,
      `daysUsed:${JAN}:${A}`,
    ]))
    expect(standIn.periodOnSettle).toHaveBeenCalledWith(expect.anything(),
      { account: A, microUsd: 100_000, matterId: M1, paper: 'petition', period: 1, atMs: NOW }, 40_000, false, NOW)
    expect(standIn.spendOnSettle).toHaveBeenCalledWith(expect.anything(), A, JAN, 'petition', 100_000, 40_000, NOW, true)
    expect(standIn.markDayUsed).toHaveBeenCalledWith(expect.anything(), A, JAN, 'drafting', NOW)

    // A repeated settle changes nothing and calls no counting module again.
    const calls = standIn.periodOnSettle.mock.calls.length
    expect(l.settle(res, 999_000).writes.size).toBe(0)
    expect(standIn.periodOnSettle.mock.calls.length).toBe(calls)
    expect(l.getUsage().result).toMatchObject({ draftMatterIds: [M1] })
  })

  it('an older caller handing back no period or paper still settles what was stored for it', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    const handedBack: Reservation = { id: res.id, kind: res.kind, account: res.account, month: res.month,
      microUsd: res.microUsd }
    const settled = l.settle(handedBack, 30_000)
    expect(settled.writes.size).toBeGreaterThan(0)
    // The stored record's period and paper are what count, never a default.
    expect(standIn.periodOnSettle).toHaveBeenCalledWith(expect.anything(),
      { account: A, microUsd: 100_000, matterId: M1, paper: 'petition', period: 1, atMs: NOW }, 30_000, false, NOW)
  })

  it('REV3A L3: no period on the caller leaves the stored period; its history record is read and found (settle and release)', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    // The reservation names period 1, stored in history: the caller hands back no period.
    l.data.set(`periodHist:${A}:1`, { v: 1, n: 1, settledMicroUsd: 0 })
    const handedBack: Reservation = { id: res.id, kind: res.kind, account: res.account, month: res.month,
      microUsd: res.microUsd }
    expect(ledgerExtraKeys(new Map([['reservation:' + res.id, l.data.get('reservation:' + res.id)]]),
      timed({ op: 'settle', reservation: handedBack, actualMicroUsd: 1 }))).toEqual([`periodHist:${A}:1`])
    const settled = l.settle(handedBack, 30_000)
    expect(settled.writes.size).toBeGreaterThan(0)
    const settledValues = standIn.periodOnSettle.mock.calls[0]?.[0] as Map<string, unknown>
    expect(settledValues.has(`periodHist:${A}:1`)).toBe(true)
    expect(standIn.periodOnSettle).toHaveBeenLastCalledWith(expect.anything(),
      { account: A, microUsd: 100_000, matterId: M1, paper: 'petition', period: 1, atMs: NOW }, 30_000, false, NOW)

    // The same for a release: the stored period names the history record, and the one extra read brings it in.
    const l2 = memoryLedger()
    const res2 = okReservation(l2.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    l2.data.set(`periodHist:${A}:1`, { v: 1, n: 1, settledMicroUsd: 0 })
    const back2: Reservation = { id: res2.id, kind: res2.kind, account: res2.account, month: res2.month,
      microUsd: res2.microUsd }
    const released = l2.release(back2)
    expect(released.writes.size).toBeGreaterThan(0)
    const releasedValues = standIn.periodOnRelease.mock.calls[0]?.[0] as Map<string, unknown>
    expect(releasedValues.has(`periodHist:${A}:1`)).toBe(true)
  })

  it('a failed settle keeps the money, counts no draft, and tells the counting modules it failed', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    l.settle(res, 40_000, 'failed')
    expect(l.data.get(`spend:${JAN}`)).toBe(40_000)
    expect(l.getUsage().result).toMatchObject({ draftMatterIds: [] })
    expect(standIn.periodOnSettle).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ period: 1 }),
      40_000, true, NOW)
    expect(standIn.spendOnSettle).toHaveBeenCalledWith(expect.anything(), A, JAN, 'petition', 100_000, 40_000, NOW, true)
    // L2: a failed call is not a day of use in the drafting path either.
    expect(standIn.markDayUsed).not.toHaveBeenCalled()
  })

  it('a summary settle marks the summaryReview day, not the drafting day', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim({ kind: 'summaryReview', maxCostMicroUsd: 5_000, paper: 'summary' }).result as
      { ok: boolean; reservation?: Reservation })
    expect(l.settle(res, 3_000).writes.size).toBeGreaterThan(0)
    expect(standIn.markDayUsed).toHaveBeenCalledWith(expect.anything(), A, JAN, 'summaryReview', NOW)
  })

  it('a release gives the reserve back to the period and the paper total, once', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(draft(M1, 100_000, 'petition')).result as { ok: boolean; reservation?: Reservation })
    const released = l.release(res)
    expect(l.data.get(`spend:${JAN}`)).toBe(0)
    expect(l.getUsage().result).toMatchObject({ draftMatterIds: [] })
    expect(keysOf(released.writes)).toEqual(expect.arrayContaining([
      'reservation:res-1', `usage:${JAN}:${A}`, `spend:${JAN}`, `period:${A}`, `spendBy:${JAN}:${A}`,
    ]))
    expect(standIn.periodOnRelease).toHaveBeenCalledWith(expect.anything(),
      { account: A, microUsd: 100_000, matterId: M1, paper: 'petition', period: 1, atMs: NOW }, NOW)
    expect(standIn.spendOnRelease).toHaveBeenCalledWith(expect.anything(), A, JAN, 'petition', 100_000, true)
    const calls = standIn.periodOnRelease.mock.calls.length
    expect(l.release(res).writes.size).toBe(0)
    expect(standIn.periodOnRelease.mock.calls.length).toBe(calls)
  })

  it('a reservation from before 3a (no period, no paper) settles and releases as before, touching no new key', () => {
    const l = memoryLedger()
    l.data.set('usage:' + JAN + ':' + A, { month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0,
      openClaims: { [M1]: 1 } })
    l.data.set('spend:' + JAN, 50_000)
    l.data.set('reservation:old', { state: 'reserved', kind: 'model', account: A, month: JAN, microUsd: 50_000,
      matterId: M1, countedUnit: true })
    const old: Reservation = { id: 'old', kind: 'model', account: A, month: JAN, microUsd: 50_000 }
    const settled = l.settle(old, 30_000)
    expect(keysOf(settled.writes)).toEqual(['reservation:old', `spend:${JAN}`, `usage:${JAN}:${A}`])
    expect(l.getUsage().result).toMatchObject({ draftMatterIds: [M1] })
    expect(standIn.periodOnSettle).not.toHaveBeenCalled()
    expect(standIn.spendOnSettle).not.toHaveBeenCalled()
    expect(standIn.markDayUsed).not.toHaveBeenCalled()

    // The same for a release of an older reservation.
    l.data.set('reservation:old2', { state: 'reserved', kind: 'model', account: A, month: JAN, microUsd: 25_000,
      matterId: M2, countedUnit: true })
    const released = l.release({ id: 'old2', kind: 'model', account: A, month: JAN, microUsd: 25_000 })
    expect(keysOf(released.writes)).toEqual(['reservation:old2', `spend:${JAN}`, `usage:${JAN}:${A}`])
    expect(standIn.periodOnRelease).not.toHaveBeenCalled()
    expect(standIn.spendOnRelease).not.toHaveBeenCalled()
  })

  it('claimIk marks no day; an ik settle marks it once, a failed one never, and no period or spendBy key is touched', () => {
    const l = memoryLedger()
    const ik = l.claimIk(1_000)
    expect(keysOf(ik.writes)).toEqual([`ikAccounts:${JAN}`, `ikSpend:${JAN}`, 'reservation:res-1', `usage:${JAN}:${A}`])
    expect(standIn.markDayUsed).not.toHaveBeenCalled()
    expect(standIn.periodOnClaim).not.toHaveBeenCalled()
    expect(standIn.spendOnClaim).not.toHaveBeenCalled()

    vi.clearAllMocks()
    const res = okReservation(ik.result as { ok: boolean; reservation?: Reservation })
    expect(res.atMs).toBe(NOW)
    const settled = l.settle(res, 500)
    expect(keysOf(settled.writes)).toEqual([`daysUsed:${JAN}:${A}`, `ikAccounts:${JAN}`, `ikSpend:${JAN}`,
      'reservation:res-1', `usage:${JAN}:${A}`])
    expect(standIn.markDayUsed).toHaveBeenCalledWith(expect.anything(), A, JAN, 'ik', NOW)
    expect(standIn.periodOnSettle).not.toHaveBeenCalled()
    expect(standIn.spendOnSettle).not.toHaveBeenCalled()

    // A failed Indian Kanoon call is not a day of use; a release never marks one either.
    vi.clearAllMocks()
    const second = l.claimIk(1_000)
    expect(standIn.markDayUsed).not.toHaveBeenCalled()
    const secondRes = okReservation(second.result as { ok: boolean; reservation?: Reservation })
    l.settle(secondRes, 500, 'failed')
    expect(standIn.markDayUsed).not.toHaveBeenCalled()
    l.release(secondRes)
    expect(standIn.markDayUsed).not.toHaveBeenCalled()
  })
})
