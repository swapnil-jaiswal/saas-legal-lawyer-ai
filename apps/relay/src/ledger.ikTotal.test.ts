// FX5: the month's Indian Kanoon total when a month holds account records but no total record. It must start from the
// spend of every account of that month, never from the one account that happens to be asking. Every case runs the
// read/apply/write loop of the Durable Object over one store. Invented accounts and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, LedgerResults, Reservation } from './signatures'
import { applyLedgerOp, ledgerKeys } from './ledger'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'

const limits = (perAccount: number, total: number): Limits => ({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: perAccount, ikSpendCapMicroUsdTotal: total,
})

/** The Durable Object's loop: read the keys the op names, apply, write. Values pass through JSON. Admin page v1 (P1):
 *  claim and claimIk now name the month's bonus key and admin:pause in their key list, and settle and release do not
 *  (decision: a bonus only adds to per-account limits and a paused claim refuses first, writing nothing). */
function memoryLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends LedgerOp>(op: O): LedgerResults[O['op']] {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw))
    }
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return JSON.parse(JSON.stringify(result)) as LedgerResults[O['op']]
  }
  const id = (): string => 'res-' + String(++n)
  return {
    data,
    seedAccount: (account: string, month: string, ikSpendMicroUsd: number): void => {
      data.set(`usage:${month}:${account}`, JSON.stringify({ month, draftMatterIds: [], summaryReview: 1,
        ikSpendMicroUsd, openClaims: {} }))
    },
    claimIk: (account: string, month: string, microUsd: number, l: Limits) =>
      run({ op: 'claimIk', account, month, microUsd, limits: l, reservationId: id() }),
    settle: (reservation: Reservation, actualMicroUsd: number) => run({ op: 'settle', reservation, actualMicroUsd }),
    release: (reservation: Reservation) => run({ op: 'release', reservation }),
    total: (month: string): number => {
      const raw = data.get('ikSpend:' + month)
      return raw === undefined ? 0 : (JSON.parse(raw) as number)
    },
  }
}

const granted = (r: { ok: boolean; reservation?: Reservation }): Reservation => {
  expect(r.ok).toBe(true)
  if (r.reservation === undefined) throw new Error('no reservation')
  return r.reservation
}

describe('a month with account records and no total record', () => {
  it('starts from the sum of every account record it is given, not from the one that asks', () => {
    // The month's two records handed to one step, no month total: the real spend of the month is 6,000. In the store
    // the month's records are read through ikAccounts, which claimIk writes in the same step as the account's record.
    const data = new Map<string, unknown>()
    const seed = (account: string): void => {
      data.set(`usage:${JAN}:${account}`, { month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 3_000,
        openClaims: {} })
    }
    seed(A)
    seed(B)
    const claim = (account: string, microUsd: number, l: Limits): { ok: boolean; reason?: string } => {
      const op: LedgerOp = { op: 'claimIk', account, month: JAN, microUsd, limits: l, reservationId: 'res-' + account }
      const values = new Map<string, unknown>()
      for (const key of [...ledgerKeys(op), `usage:${JAN}:${A}`, `usage:${JAN}:${B}`]) {
        if (data.has(key)) values.set(key, data.get(key))
      }
      const applied = applyLedgerOp(values, op)
      for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
      return applied.result as { ok: boolean; reason?: string }
    }
    const l12 = limits(20_000, 12_000)
    // 6,000 already spent, so 9,000 cannot be granted: 15,000 is past the owner's 12,000.
    expect(claim(B, 9_000, l12)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    // The room left is 6,000 exactly, and a claim of it is taken to the amount and not past it.
    expect(claim(B, 6_000, l12).ok).toBe(true)
    expect(data.get('ikSpend:' + JAN)).toBe(12_000)
    expect(claim(A, 1, l12)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('starts from the accounts written by the new build when the total is lost, and keeps a settle in step', () => {
    const l = memoryLedger()
    const wide = limits(20_000, 20_000)
    const first = granted(l.claimIk(A, JAN, 6_000, wide))
    l.claimIk(B, JAN, 6_000, wide)
    expect(l.total(JAN)).toBe(12_000)
    // The total record is lost as a month is restored from an older copy, and the account records stay.
    l.data.delete('ikSpend:' + JAN)
    expect(l.total(JAN)).toBe(0)
    // The month is read again from its account records: 12,000 is spent over the two, so its amount is used up.
    const l12 = limits(20_000, 12_000)
    expect(l.claimIk(A, JAN, 1, l12)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    // A settle of the first reservation gives back what it did not spend, in the same step as the account's record.
    l.settle(first, 1_000)
    expect(l.total(JAN)).toBe(7_000)
    const afterSettle = JSON.parse(l.data.get(`usage:${JAN}:${A}`) ?? '{}') as { ikSpendMicroUsd: number }
    expect(afterSettle.ikSpendMicroUsd).toBe(1_000)
    // 5,000 is the room left, and no more.
    expect(l.claimIk(A, JAN, 5_001, l12)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(A, JAN, 5_000, l12).ok).toBe(true)
    expect(l.total(JAN)).toBe(12_000)
  })

  it('reads a month with one account record and no total as before, from that one account', () => {
    const l = memoryLedger()
    l.seedAccount(A, JAN, 7_000)
    const l10 = limits(20_000, 10_000)
    expect(l.claimIk(A, JAN, 4_000, l10)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(A, JAN, 3_000, l10).ok).toBe(true)
    expect(l.total(JAN)).toBe(10_000)
  })

  it('never reads a damaged month record as zero', () => {
    const l = memoryLedger()
    l.claimIk(A, JAN, 1_000, limits(20_000, 20_000))
    l.data.set(`ikAccounts:${JAN}`, JSON.stringify({ [A]: 'lots' }))
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys({ op: 'claimIk', account: A, month: JAN, microUsd: 1,
      limits: limits(20_000, 20_000), reservationId: 'res-x' })) {
      const raw = l.data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw))
    }
    expect(() => applyLedgerOp(values, { op: 'claimIk', account: A, month: JAN, microUsd: 1,
      limits: limits(20_000, 20_000), reservationId: 'res-x' })).toThrow()
  })
})
