// ledger.ts is pure. What the router relies on: a refused or rejected claim or claimIk means no call is made; a rejected
// settle or release never withholds finished text, and the reservation then stays counted. One stored record per
// reservation; a stored value that cannot be read is an error, never 0.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, LedgerResults, Reservation, UsageNeed } from './signatures'
import { applyLedgerOp, ledgerKeys } from './ledger'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'
const FEB = '2030-02'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const M3 = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const BAD_AMOUNTS: unknown[] = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '5', null]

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

const draft = (matterId: string, maxCostMicroUsd = 100_000): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

/** Runs ops one at a time over an in-memory map, the way the Durable Object must (values pass through JSON). */
function memoryLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends LedgerOp>(op: O): LedgerResults[O['op']] {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw))
    }
    const before = JSON.stringify([...values])
    const { result, writes } = applyLedgerOp(values, op)
    expect(JSON.stringify([...values])).toBe(before) // pure: the values it was given are not mutated
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return JSON.parse(JSON.stringify(result)) as LedgerResults[O['op']]
  }
  const id = () => 'res-' + String(++n)
  return {
    data,
    snapshot: () => JSON.stringify([...data].sort()),
    getUsage: (account: string, month: string) => run({ op: 'getUsage', account, month }),
    claim: (account: string, month: string, need: UsageNeed, l: Limits = limits) =>
      run({ op: 'claim', account, month, need, limits: l, reservationId: id() }),
    claimIk: (account: string, month: string, microUsd: number, l: Limits = limits) =>
      run({ op: 'claimIk', account, month, microUsd, limits: l, reservationId: id() }),
    settle: (reservation: Reservation, actualMicroUsd: number, failed?: 'failed') =>
      run({ op: 'settle', reservation, actualMicroUsd, failed }),
    release: (reservation: Reservation) => run({ op: 'release', reservation }),
    totalSpend: (month: string) => run({ op: 'totalSpend', month }),
  }
}

function okReservation(r: { ok: boolean; reservation?: Reservation }): Reservation {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

describe('ledger state logic', () => {
  it('empty usage and spend', () => {
    const l = memoryLedger()
    expect(l.getUsage(A, JAN)).toEqual({ month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
    expect(l.totalSpend(JAN)).toBe(0)
  })

  it('claim holds a place and reserves the money; the draft counts only once an answer came back', () => {
    const l = memoryLedger()
    const r = l.claim(A, JAN, draft(M1, 250_000))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.countsNew).toBe(true)
    expect(r.reservation).toMatchObject({ kind: 'model', account: A, month: JAN, microUsd: 250_000 })
    // Nothing is counted yet: the meter must not show a draft that has not answered.
    expect(r.record.draftMatterIds).toEqual([])
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(250_000)
    // The answer is what counts it, once, at the cost it turned out to be.
    l.settle(r.reservation, 120_000)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(120_000)
  })

  it("a failed call gives the place back and keeps the money: settle(res, actual, 'failed')", () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 250_000)))
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    l.settle(res, 90_000, 'failed')
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(90_000)
    // The place is free again, so the eleventh draft is not refused by this one.
    for (let i = 0; i < limits.draftsPerMonth; i++) okReservation(l.claim(A, JAN, draft('m-' + String(i), 0)))
    expect(l.claim(A, JAN, draft(M2, 0))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('a word a settle does not know is refused and changes nothing', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 250_000)))
    const before = l.snapshot()
    expect(() => l.settle(res, 90_000, 'ok' as unknown as 'failed')).toThrow(RangeError)
    expect(l.snapshot()).toBe(before)
  })

  it('a matter whose call is running takes no second place, and reserves again', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1))
    const r = l.claim(A, JAN, draft(M1))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.countsNew).toBe(false)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(200_000)
    // A counted matter is the same: a re-draft of it costs no new place either.
    l.settle(r.reservation, 1_000)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    const again = l.claim(A, JAN, draft(M1, 10_000))
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.countsNew).toBe(false)
  })

  it('summaryReview counts one each time', () => {
    const l = memoryLedger()
    l.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: 1_000 })
    const r = l.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: 1_000 })
    expect(r.ok && r.countsNew).toBe(true)
    expect(l.getUsage(A, JAN).summaryReview).toBe(2)
  })

  it('quota refusal changes nothing', () => {
    const l = memoryLedger()
    const held = []
    for (let i = 0; i < limits.draftsPerMonth; i++) held.push(okReservation(l.claim(A, JAN, draft('m-' + String(i), 1_000))))
    // The tenth place is taken although only one draft has answered so far.
    for (const res of held.slice(0, 1)) l.settle(res, 1_000)
    expect(l.getUsage(A, JAN).draftMatterIds).toHaveLength(1)
    const before = l.snapshot()
    const r = l.claim(A, JAN, draft(M2, 1_000))
    expect(r).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(l.snapshot()).toBe(before)
    // Ten running calls hold the allowance as surely as ten counted drafts.
    expect(l.getUsage(A, JAN).draftMatterIds).toHaveLength(1)
    expect(r.ok === false && r.record.draftMatterIds).toHaveLength(1)
  })

  it('ceiling refusal changes nothing, and the ceiling is global across accounts', () => {
    const l = memoryLedger()
    okReservation(l.claim(A, JAN, draft(M1, 900_000)))
    const before = l.snapshot()
    expect(l.claim(B, JAN, draft(M2, 100_001))).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(l.snapshot()).toBe(before)
    expect(l.getUsage(B, JAN).draftMatterIds).toEqual([])
    expect(l.claim(B, JAN, draft(M2, 100_000)).ok).toBe(true) // exactly at the ceiling fits
    expect(l.totalSpend(JAN)).toBe(1_000_000)
  })

  it('quota is checked before the ceiling', () => {
    const l = memoryLedger()
    for (let i = 0; i < limits.draftsPerMonth; i++) l.claim(A, JAN, draft('m-' + String(i), 0))
    expect(l.claim(A, JAN, draft(M2, 5_000_000))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('accounts and months are separate', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1))
    expect(l.getUsage(B, JAN).draftMatterIds).toEqual([])
    expect(l.getUsage(A, FEB).draftMatterIds).toEqual([])
    expect(l.totalSpend(FEB)).toBe(0)
  })

  it('settle replaces the reservation; settling twice changes nothing the second time', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 300_000)))
    l.settle(res, 120_000)
    expect(l.totalSpend(JAN)).toBe(120_000)
    const before = l.snapshot()
    l.settle(res, 999_000)
    expect(l.snapshot()).toBe(before)
    expect(l.totalSpend(JAN)).toBe(120_000)
  })

  it('settle above the reservation is recorded in full, even past the ceiling', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 900_000)))
    l.settle(res, 1_400_000)
    expect(l.totalSpend(JAN)).toBe(1_400_000)
    expect(l.claim(A, JAN, draft(M2, 0))).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
  })

  it('release gives back money and the place at once, and counts nothing', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(later)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(100_000)
    l.release(first)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(0)
    // Both places are free, so the allowance is whole again.
    for (let i = 0; i < limits.draftsPerMonth; i++) okReservation(l.claim(A, JAN, draft('m-' + String(i), 0)))
    expect(l.claim(A, JAN, draft(M2, 0))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('a counted matter stays counted when another call for it is released', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(first)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(50_000)
    l.settle(later, 40_000) // this call answered, so the matter counts now
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(40_000)
    const third = okReservation(l.claim(A, JAN, draft(M1, 10_000)))
    l.release(third)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
  })

  it('a draft never settled is never counted, whatever the order of the releases', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(first)
    l.release(first) // a repeated release must not give the second place back
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    l.release(later)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(0)
    // A success after a failure counts, and the same draft keeps its one count after it.
    const again = okReservation(l.claim(A, JAN, draft(M1)))
    l.settle(again, 0)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    const later2 = okReservation(l.claim(A, JAN, draft(M1)))
    l.settle(later2, 0, 'failed')
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
  })

  it('a passed reservation that differs from the stored one in any field is unknown and changes nothing', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const ik = okReservation(l.claimIk(A, JAN, 1_000))
    const before = l.snapshot()
    const variants: Reservation[] = [
      { ...res, kind: 'ik' }, { ...res, account: B }, { ...res, month: FEB }, { ...res, microUsd: 99_999 },
      { ...ik, kind: 'model' }, { ...ik, account: B }, { ...ik, month: FEB }, { ...ik, microUsd: 1 },
    ]
    for (const v of variants) {
      l.settle(v, 5)
      l.release(v)
      expect(l.snapshot()).toBe(before)
    }
    // The stored reservation itself still works afterwards.
    l.settle(res, 60_000)
    expect(l.totalSpend(JAN)).toBe(60_000)
  })

  it('a stored value that cannot be read, is negative or is not a safe integer rejects and changes nothing', () => {
    const BAD_STORED: unknown[] = ['garbage', -1, 1.5, 2 ** 53, { broken: true }, [], true]
    const build = () => {
      const l = memoryLedger()
      const res = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
      const ik = okReservation(l.claimIk(A, JAN, 1_000))
      // Admin page v1 (P1) key list: claim and claimIk also read the month's bonus and admin:pause. Seeded valid so
      // the loop below checks both keys strip by strip like the rest (decision: a bonus only adds to per-account
      // limits, a paused service refuses first, and an unreadable value of either throws).
      l.data.set(`bonus:${JAN}:${A}`, JSON.stringify({ drafts: 0, summaryReview: 0, ikMicroUsd: 0 }))
      l.data.set('admin:pause', JSON.stringify({ drafting: false, ik: false, dictation: false }))
      return { l, res, ik }
    }
    const ops = (x: ReturnType<typeof build>): LedgerOp[] => [
      { op: 'getUsage', account: A, month: JAN },
      { op: 'claim', account: A, month: JAN, need: draft(M2, 1_000), limits, reservationId: 'res-x' },
      { op: 'claimIk', account: A, month: JAN, microUsd: 1_000, limits, reservationId: 'res-y' },
      { op: 'settle', reservation: x.res, actualMicroUsd: 50_000 },
      { op: 'release', reservation: x.res },
      { op: 'settle', reservation: x.ik, actualMicroUsd: 500 },
      { op: 'totalSpend', month: JAN },
    ]
    let checked = 0
    for (const opIndex of [0, 1, 2, 3, 4, 5, 6]) {
      const keys = ledgerKeys(ops(build())[opIndex] as LedgerOp)
      for (const key of keys) {
        for (const bad of BAD_STORED) {
          const x = build()
          if (!x.l.data.has(key)) continue
          // The counting keys only count (ledger.period.test.ts): a damaged one never stops a claim.
          // PLAN3 3b: with the rule off the advocate's plan and the cap keys only count too (dry run).
          if (/^(period|periodHist|periodPlan|advPlan|spendBy|spendSplit|daysUsed|paperCost|throttle|limitHits):/.test(key)) continue
          x.l.data.set(key, JSON.stringify(bad))
          const before = x.l.snapshot()
          const op = ops(x)[opIndex] as LedgerOp
          const values = new Map<string, unknown>()
          for (const k of ledgerKeys(op)) {
            const raw = x.l.data.get(k)
            if (raw !== undefined) values.set(k, JSON.parse(raw))
          }
          expect(() => applyLedgerOp(values, op), `${op.op} with ${key} = ${JSON.stringify(bad)}`).toThrow()
          expect(x.l.snapshot()).toBe(before)
          checked += 1
        }
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('a settle whose total would leave the safe integer range rejects and changes nothing', () => {
    const l = memoryLedger()
    const big: Limits = { ...limits, modelSpendCeilingMicroUsd: Number.MAX_SAFE_INTEGER }
    okReservation(l.claim(A, JAN, draft(M1, 1_000), big))
    const res = okReservation(l.claim(A, JAN, draft(M2, 1_000), big))
    const before = l.snapshot()
    expect(() => l.settle(res, Number.MAX_SAFE_INTEGER)).toThrow(RangeError)
    expect(l.snapshot()).toBe(before)
    const ikBig: Limits = { ...limits, ikSpendCapMicroUsdPerAccount: Number.MAX_SAFE_INTEGER }
    okReservation(l.claimIk(A, JAN, 1_000, ikBig))
    const ik = okReservation(l.claimIk(A, JAN, 1_000, ikBig))
    const beforeIk = l.snapshot()
    expect(() => l.settle(ik, Number.MAX_SAFE_INTEGER)).toThrow(RangeError)
    expect(l.snapshot()).toBe(beforeIk)
  })

  it('claimIk: cap 0 refuses everything, also amount 0; otherwise spent + amount may reach the cap but not pass it', () => {
    const l = memoryLedger()
    const off: Limits = { ...limits, ikSpendCapMicroUsdPerAccount: 0 }
    for (const amount of [0, 1, 1_000]) {
      const r = l.claimIk(A, JAN, amount, off)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toBe('ik_cap_reached')
    }
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(0)
    const cap: Limits = { ...limits, ikSpendCapMicroUsdPerAccount: 10_000 }
    okReservation(l.claimIk(A, JAN, 6_000, cap))
    okReservation(l.claimIk(A, JAN, 4_000, cap)) // exactly the cap
    expect(l.claimIk(A, JAN, 1, cap).ok).toBe(false)
    expect(l.claimIk(A, JAN, 0, cap).ok).toBe(true)
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(10_000)
  })

  it('release of a summaryReview claim gives the count back', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: 1_000 }))
    l.release(res)
    expect(l.getUsage(A, JAN).summaryReview).toBe(0)
    expect(l.totalSpend(JAN)).toBe(0)
  })

  it('release of a summaryReview claim never lowers the stored count below zero', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: 1_000 }))
    // A stored count already at zero (a damaged or older write) must not be driven to -1 by the give back.
    l.data.set(`usage:${JAN}:${A}`, JSON.stringify({ month: JAN, draftMatterIds: [], summaryReview: 0,
      ikSpendMicroUsd: 0 }))
    const before = l.snapshot()
    expect(() => l.release(res)).toThrow()
    expect(l.snapshot()).toBe(before)
  })

  it('release after settle changes nothing; settle after release changes nothing; release twice changes nothing', () => {
    const l = memoryLedger()
    const settled = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    l.settle(settled, 80_000)
    let before = l.snapshot()
    l.release(settled)
    expect(l.snapshot()).toBe(before)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])

    const released = okReservation(l.claim(A, JAN, draft(M2, 100_000)))
    l.release(released)
    before = l.snapshot()
    l.settle(released, 70_000)
    l.release(released)
    expect(l.snapshot()).toBe(before)
    expect(l.totalSpend(JAN)).toBe(80_000)
  })

  it('unknown reservation changes nothing', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1))
    const before = l.snapshot()
    const ghost: Reservation = { id: 'res-unknown', kind: 'model', account: A, month: JAN, microUsd: 100_000 }
    l.settle(ghost, 5)
    l.release(ghost)
    expect(l.snapshot()).toBe(before)
  })

  it('a claim never settled keeps its money and its place, and counts no draft', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1, 400_000))
    l.claim(B, FEB, draft(M2, 1_000))
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(400_000)
    // The place it holds still counts against the account's allowance.
    for (let i = 0; i < limits.draftsPerMonth - 1; i++) okReservation(l.claim(A, JAN, draft('m-' + String(i), 0)))
    expect(l.claim(A, JAN, draft(M3, 0))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('a claim made in one month and settled in the next lands in the first, count and money', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const feb = okReservation(l.claim(A, FEB, draft(M2, 10_000)))
    l.settle(res, 60_000)
    expect(l.totalSpend(JAN)).toBe(60_000)
    expect(l.totalSpend(FEB)).toBe(10_000)
    // January holds the draft January's call answered; February's own call has not answered yet.
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.getUsage(A, FEB).draftMatterIds).toEqual([])
    l.settle(feb, 10_000)
    expect(l.getUsage(A, FEB).draftMatterIds).toEqual([M2])
  })

  it('bad amounts are refused and change nothing', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const ik = okReservation(l.claimIk(A, JAN, 1_000))
    const before = l.snapshot()
    for (const bad of BAD_AMOUNTS) {
      const n = bad as number
      expect(() => l.claim(A, JAN, draft(M2, n))).toThrow(RangeError)
      expect(() => l.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: n })).toThrow(RangeError)
      expect(() => l.claimIk(A, JAN, n)).toThrow(RangeError)
      expect(() => l.settle(res, n)).toThrow(RangeError)
      expect(() => l.settle(ik, n)).toThrow(RangeError)
    }
    expect(l.snapshot()).toBe(before)
    l.settle(res, 0) // zero is a valid amount
    expect(l.totalSpend(JAN)).toBe(0)
  })

  it('Indian Kanoon: per-account cap, 0 means no lookups, settle and release, not in totalSpend', () => {
    const l = memoryLedger()
    expect(l.claimIk(A, JAN, 1, { ...limits, ikSpendCapMicroUsdPerAccount: 0 })).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    const first = l.claimIk(A, JAN, 1_500_000)
    const r1 = okReservation(first)
    expect(r1).toMatchObject({ kind: 'ik', account: A, month: JAN, microUsd: 1_500_000 })
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(1_500_000)
    const before = l.snapshot()
    expect(l.claimIk(A, JAN, 600_000)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.snapshot()).toBe(before)
    expect(l.claimIk(B, JAN, 600_000).ok).toBe(true) // the cap is per account
    l.settle(r1, 400_000)
    l.settle(r1, 900_000)
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(400_000)
    const r2 = okReservation(l.claimIk(A, JAN, 1_000_000))
    l.release(r2)
    l.release(r2)
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(400_000)
    expect(l.totalSpend(JAN)).toBe(0)
  })

  it('deterministic: same values and op give the same result and writes', () => {
    // The clock is part of the op (M13): the claim time is stored on the reservation and in the cap keys (3b).
    const op: LedgerOp = { op: 'claim', account: A, month: JAN, need: draft(M1), limits, reservationId: 'res-x',
      nowMs: Date.UTC(2030, 0, 15) }
    const a = applyLedgerOp(new Map(), op)
    const b = applyLedgerOp(new Map(), op)
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result))
    expect(JSON.stringify([...a.writes])).toBe(JSON.stringify([...b.writes]))
    expect(a.result).toMatchObject({ ok: true, reservation: { id: 'res-x' } })
  })

  it('read-only ops write nothing', () => {
    expect(applyLedgerOp(new Map(), { op: 'getUsage', account: A, month: JAN }).writes.size).toBe(0)
    expect(applyLedgerOp(new Map(), { op: 'totalSpend', month: JAN }).writes.size).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The owner's Indian Kanoon amount for ALL accounts together. The month's total is one record, `ikSpend:<month>`,
// reserved plus settled, and a reservation is granted only when the account's own cap AND the total both hold.

/** The same limits with the owner's whole amount set (or with the field left out for undefined). */
const withTotal = (total: number | undefined): Limits => {
  const next: Limits = { ...limits }
  if (total === undefined) delete next.ikSpendCapMicroUsdTotal
  else next.ikSpendCapMicroUsdTotal = total
  return next
}

const ikTotal = (l: ReturnType<typeof memoryLedger>, month: string): unknown =>
  l.data.get('ikSpend:' + month) === undefined ? undefined : JSON.parse(l.data.get('ikSpend:' + month) as string)

describe('Indian Kanoon: one amount for all accounts together', () => {
  it('two accounts whose spend together reaches the amount: the next reservation from either is refused', () => {
    const l = memoryLedger()
    const both = withTotal(10_000)
    okReservation(l.claimIk(A, JAN, 6_000, both))
    okReservation(l.claimIk(B, JAN, 4_000, both)) // exactly the owner's amount, across two accounts
    const before = l.snapshot()
    expect(l.claimIk(A, JAN, 1, both)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(B, JAN, 1, both)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    // The refusal answers with the account's record and writes nothing at all: no reservation, no money.
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(6_000)
    expect(l.getUsage(B, JAN).ikSpendMicroUsd).toBe(4_000)
    expect(ikTotal(l, JAN)).toBe(10_000)
    expect(l.snapshot()).toBe(before)
    // A free lookup costs nothing, so it is still granted: what is refused is money, not the question.
    expect(l.claimIk(A, JAN, 0, both).ok).toBe(true)
    expect(ikTotal(l, JAN)).toBe(10_000)
  })

  it('the account cap still holds on its own: an account below the total is refused at its own cap', () => {
    const l = memoryLedger()
    const caps = { ...withTotal(1_000_000), ikSpendCapMicroUsdPerAccount: 10_000 }
    okReservation(l.claimIk(A, JAN, 9_000, caps))
    expect(l.claimIk(A, JAN, 2_000, caps)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(B, JAN, 2_000, caps).ok).toBe(true) // another account has its own room
    expect(ikTotal(l, JAN)).toBe(11_000)
  })

  it('settle lower, settle higher and release move the account and the month total by the same difference, once', () => {
    const l = memoryLedger()
    const both = withTotal(20_000)
    const lower = okReservation(l.claimIk(A, JAN, 5_000, both))
    const higher = okReservation(l.claimIk(B, JAN, 5_000, both))
    expect(ikTotal(l, JAN)).toBe(10_000)
    l.settle(lower, 2_000)
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(2_000)
    expect(ikTotal(l, JAN)).toBe(7_000)
    // Above the reservation: recorded in full, and the total follows the same difference.
    l.settle(higher, 8_000)
    expect(l.getUsage(B, JAN).ikSpendMicroUsd).toBe(8_000)
    expect(ikTotal(l, JAN)).toBe(10_000)
    expect(l.totalSpend(JAN)).toBe(0)

    // A repeated settle, a settle after a release, a release after a settle and an expired id change nothing twice.
    const before = l.snapshot()
    l.settle(lower, 9_999)
    l.settle(lower, 0)
    l.release(lower)
    l.release(higher)
    l.settle(higher, 1)
    const expired: Reservation = { id: 'res-expired', kind: 'ik', account: A, month: JAN, microUsd: 5_000 }
    l.settle(expired, 5_000)
    l.release(expired)
    expect(l.snapshot()).toBe(before)
    expect(ikTotal(l, JAN)).toBe(10_000)

    const third = okReservation(l.claimIk(A, JAN, 1_000, both))
    l.release(third)
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(2_000)
    expect(ikTotal(l, JAN)).toBe(10_000) // A 2 000 and B 8 000: the release gave its own money back
    l.release(third)
    expect(ikTotal(l, JAN)).toBe(10_000)
  })

  it('the change of month starts a new total, and a claim of one month settled in the next lands in its own', () => {
    const l = memoryLedger()
    const both = withTotal(10_000)
    const jan = okReservation(l.claimIk(A, JAN, 4_000, both))
    expect(ikTotal(l, JAN)).toBe(4_000)
    expect(ikTotal(l, FEB)).toBeUndefined()
    expect(l.claimIk(A, FEB, 4_000, both).ok).toBe(true) // February has its own room
    expect(ikTotal(l, FEB)).toBe(4_000)
    l.settle(jan, 1_000)
    expect(ikTotal(l, JAN)).toBe(1_000)
    expect(ikTotal(l, FEB)).toBe(4_000)
  })

  it('old records without a total start from the spend they already carry, never from 0', () => {
    const l = memoryLedger()
    // A month written by the older build: the account's spend is stored, and there is no month total at all.
    l.data.set('usage:' + JAN + ':' + A, JSON.stringify({
      month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 7_000, openClaims: {},
    }))
    expect(ikTotal(l, JAN)).toBeUndefined()
    expect(l.claimIk(A, JAN, 4_000, withTotal(10_000))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    // The 7 000 already spent counts, so only 3 000 is left of the owner's 10 000.
    okReservation(l.claimIk(A, JAN, 3_000, withTotal(10_000)))
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(10_000)
    expect(ikTotal(l, JAN)).toBe(10_000)

    // A stored total smaller than this account's own spend cannot be right and is read as this account's spend.
    l.data.set('ikSpend:' + JAN, JSON.stringify(1))
    expect(l.claimIk(A, JAN, 1, withTotal(10_000))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('a month with no spend starts the total at 0, and the older month keeps its own', () => {
    const l = memoryLedger()
    l.data.set('usage:' + JAN + ':' + B, JSON.stringify({
      month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 5_000, openClaims: {},
    }))
    okReservation(l.claimIk(A, FEB, 1_000, withTotal(10_000)))
    expect(ikTotal(l, FEB)).toBe(1_000)
    // January's older record was not touched by a February claim.
    expect(l.getUsage(B, JAN).ikSpendMicroUsd).toBe(5_000)
    expect(ikTotal(l, JAN)).toBeUndefined()
  })

  it('a total of 0, a total left out and a total of 1', () => {
    const l = memoryLedger()
    for (const amount of [0, 1, 1_000]) {
      expect(l.claimIk(A, JAN, amount, withTotal(0))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
      expect(l.claimIk(A, JAN, amount, withTotal(undefined))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    }
    // Nothing was written by any of those refusals.
    expect(l.getUsage(A, JAN).ikSpendMicroUsd).toBe(0)
    expect(ikTotal(l, JAN)).toBeUndefined()

    // A total of 1: a single micro-USD fits, a second does not, and a free lookup is still refused once it is spent.
    const one = withTotal(1)
    okReservation(l.claimIk(A, JAN, 1, one))
    expect(l.claimIk(A, JAN, 1, one)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(B, JAN, 1, one)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(ikTotal(l, JAN)).toBe(1)
  })

  it('the model ceiling and the Indian Kanoon total never touch each other', () => {
    const l = memoryLedger()
    const both = withTotal(10_000)
    const model = okReservation(l.claim(A, JAN, draft(M1, 900_000)))
    okReservation(l.claimIk(A, JAN, 9_000, both))
    expect(l.totalSpend(JAN)).toBe(900_000) // lookups add nothing to model spend
    expect(ikTotal(l, JAN)).toBe(9_000)
    // The model's own money is not counted against the owner's lookup amount.
    expect(l.claimIk(A, JAN, 1_000, both).ok).toBe(true)
    expect(l.claimIk(A, JAN, 1, both).ok).toBe(false)
    // And the model ceiling is still judged on model spend alone...
    expect(l.claim(A, JAN, draft(M2, 100_001))).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    l.settle(model, 0)
    expect(l.totalSpend(JAN)).toBe(0)
    expect(ikTotal(l, JAN)).toBe(10_000) // settling a model claim leaves the lookup total alone
  })

  it('a stored total that cannot be read is an error, never a fresh start', () => {
    for (const bad of ['garbage', -1, 1.5, 2 ** 53, { n: 1 }, [], true]) {
      const l = memoryLedger()
      okReservation(l.claimIk(A, JAN, 1_000))
      l.data.set('ikSpend:' + JAN, JSON.stringify(bad))
      const before = l.snapshot()
      expect(() => l.claimIk(A, JAN, 1, withTotal(10_000)), JSON.stringify(bad)).toThrow()
      expect(() => l.settle({ id: 'res-1', kind: 'ik', account: A, month: JAN, microUsd: 1_000 }, 5)).toThrow()
      expect(l.snapshot()).toBe(before)
    }
  })
})
