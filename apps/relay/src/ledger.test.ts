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
const BAD_AMOUNTS: unknown[] = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '5', null]

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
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
    settle: (reservation: Reservation, actualMicroUsd: number) => run({ op: 'settle', reservation, actualMicroUsd }),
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

  it('claim counts the unit and reserves the money', () => {
    const l = memoryLedger()
    const r = l.claim(A, JAN, draft(M1, 250_000))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.countsNew).toBe(true)
    expect(r.reservation).toMatchObject({ kind: 'model', account: A, month: JAN, microUsd: 250_000 })
    expect(r.record.draftMatterIds).toEqual([M1])
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(250_000)
  })

  it('a matter already counted is allowed without a new unit, and reserves again', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1))
    const r = l.claim(A, JAN, draft(M1))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.countsNew).toBe(false)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(200_000)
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
    for (let i = 0; i < limits.draftsPerMonth; i++) l.claim(A, JAN, draft('m-' + String(i), 1_000))
    const before = l.snapshot()
    const r = l.claim(A, JAN, draft(M2, 1_000))
    expect(r).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(l.snapshot()).toBe(before)
    expect(l.getUsage(A, JAN).draftMatterIds).toHaveLength(limits.draftsPerMonth)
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

  it('release gives back money at once and the matter only with its last claim', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(later)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(100_000)
    l.release(first)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(0)
  })

  it('releasing the first of two overlapping claims for a matter keeps the matter counted', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(first)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(50_000)
    l.settle(later, 40_000) // the later call produced text, so the matter must stay counted
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(40_000)
    const third = okReservation(l.claim(A, JAN, draft(M1, 10_000)))
    l.release(third)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
  })

  it('the last release gives the matter back, whatever the order', () => {
    const l = memoryLedger()
    const first = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    const later = okReservation(l.claim(A, JAN, draft(M1, 50_000)))
    l.release(first)
    l.release(first) // a repeated release must not count as the second one
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    l.release(later)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([])
    expect(l.totalSpend(JAN)).toBe(0)
    const again = l.claim(A, JAN, draft(M1))
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.countsNew).toBe(true)
    expect(again.record.draftMatterIds).toEqual([M1])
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

  it('a claim never settled stays counted', () => {
    const l = memoryLedger()
    l.claim(A, JAN, draft(M1, 400_000))
    l.claim(B, FEB, draft(M2, 1_000))
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.totalSpend(JAN)).toBe(400_000)
  })

  it('a claim made in one month and settled in the next lands in the first', () => {
    const l = memoryLedger()
    const res = okReservation(l.claim(A, JAN, draft(M1, 100_000)))
    l.claim(A, FEB, draft(M2, 10_000))
    l.settle(res, 60_000)
    expect(l.totalSpend(JAN)).toBe(60_000)
    expect(l.totalSpend(FEB)).toBe(10_000)
    const res2 = okReservation(l.claim(A, JAN, draft(M2, 100_000)))
    l.claim(A, FEB, draft(M1, 10_000))
    l.release(res2)
    expect(l.getUsage(A, JAN).draftMatterIds).toEqual([M1])
    expect(l.getUsage(A, FEB).draftMatterIds.sort()).toEqual([M1, M2].sort())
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
    const op: LedgerOp = { op: 'claim', account: A, month: JAN, need: draft(M1), limits, reservationId: 'res-x' }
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
