// S2: the shared limits set on the admin page (admin:sharedLimits) decide the money claims. Invented ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, LedgerResults, Reservation, UsageNeed } from './signatures'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { withAdminSwitch } from './ledgerOverride'
import { SHARED_LIMITS_KEY } from './ledgerShared'

const A = 'sub-0001'
const JAN = '2030-01'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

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

const draft = (matterId: string, maxCostMicroUsd: number): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

/** The Durable Object's read/apply/write loop: only the keys the op names are loaded. */
function memoryLedger() {
  const data = new Map<string, unknown>()
  let n = 0
  function run<O extends LedgerOp>(op: O): LedgerResults[O['op']] {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, value)
    }
    return result
  }
  const id = () => 'res-' + String(++n)
  return {
    data,
    snapshot: () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1))),
    claim: (l: Limits = limits, max = 100_000, matterId = M1) =>
      run({ op: 'claim', account: A, month: JAN, need: draft(matterId, max), limits: l, reservationId: id() }),
    claimIk: (microUsd: number, l: Limits = limits) =>
      run({ op: 'claimIk', account: A, month: JAN, microUsd, limits: l, reservationId: id() }),
    rawClaim: (l: Limits = limits) => ({ op: 'claim', account: A, month: JAN, need: draft(M1, 100_000), limits: l,
      reservationId: 'res-raw' }) as Extract<LedgerOp, { op: 'claim' }>,
    rawClaimIk: (l: Limits = limits) => ({ op: 'claimIk', account: A, month: JAN, microUsd: 1_000, limits: l,
      reservationId: 'res-raw-ik' }) as Extract<LedgerOp, { op: 'claimIk' }>,
  }
}

describe('shared limits on the money claims', () => {
  it('claim and claimIk load admin:sharedLimits; settle and release do not', () => {
    const l = memoryLedger()
    const res = l.claim()
    expect(res.ok).toBe(true)
    const reservation = (res as { reservation: Reservation }).reservation
    expect(ledgerKeys(l.rawClaim())).toContain(SHARED_LIMITS_KEY)
    expect(ledgerKeys(l.rawClaimIk())).toContain(SHARED_LIMITS_KEY)
    expect(ledgerKeys({ op: 'settle', reservation, actualMicroUsd: 1 })).not.toContain(SHARED_LIMITS_KEY)
    expect(ledgerKeys({ op: 'release', reservation })).not.toContain(SHARED_LIMITS_KEY)
  })

  it('a stored drafting limit below LIMITS_JSON refuses a claim above it, and allows one at it', () => {
    const l = memoryLedger()
    l.data.set(SHARED_LIMITS_KEY, { drafting: 500_000 })
    expect(l.claim(limits, 500_001)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(l.claim(limits, 500_000)).toMatchObject({ ok: true })
    // The LIMITS_JSON ceiling alone would have allowed this: the stored value is what refused it.
    expect(l.claim(limits, 200_000)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
  })

  it('a stored drafting limit above LIMITS_JSON raises the ceiling', () => {
    const l = memoryLedger()
    l.data.set(SHARED_LIMITS_KEY, { drafting: 3_000_000 })
    expect(l.claim(limits, 2_500_000)).toMatchObject({ ok: true })
  })

  it('a stored ik total of 0 refuses every lookup, whatever LIMITS_JSON says', () => {
    const l = memoryLedger()
    l.data.set(SHARED_LIMITS_KEY, { ik: 0 })
    const before = l.snapshot()
    expect(l.claimIk(0)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(1_000)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.snapshot()).toBe(before)
  })

  it('a stored ik total below LIMITS_JSON caps the month total', () => {
    const l = memoryLedger()
    l.data.set(SHARED_LIMITS_KEY, { ik: 1_000_000 })
    expect(l.claimIk(600_000)).toMatchObject({ ok: true })
    expect(l.claimIk(400_001)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(l.claimIk(400_000)).toMatchObject({ ok: true })
  })

  it('a damaged stored value throws and writes nothing', () => {
    for (const bad of ['damaged', -1, 1.5, { drafting: -1 }, { other: 1 }, []]) {
      const l = memoryLedger()
      l.data.set(SHARED_LIMITS_KEY, bad)
      const before = l.snapshot()
      let thrown: unknown
      try {
        l.claim()
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(thrown).not.toBeInstanceOf(RangeError)
      expect(() => l.claimIk(1_000)).toThrow('unreadable: admin:sharedLimits')
      expect(l.snapshot()).toBe(before)
    }
  })

  it('with the admin off the stored value is ignored, even a damaged one', () => {
    const l = memoryLedger()
    const off = withAdminSwitch(limits, false)
    l.data.set(SHARED_LIMITS_KEY, { drafting: 1, ik: 0 })
    // LIMITS_JSON rules: the claim fits its 1_000_000 ceiling and the ik total is still 10_000_000.
    expect(l.claim(off, 500_000)).toMatchObject({ ok: true })
    expect(l.claimIk(1_000, off)).toMatchObject({ ok: true })
    l.data.set(SHARED_LIMITS_KEY, 'damaged')
    expect(l.claim(off, 100_000, M2)).toMatchObject({ ok: true })
  })

  it('the pause still refuses first, before the stored value is read', () => {
    const l = memoryLedger()
    l.data.set('admin:pause', { drafting: true, ik: true, dictation: false })
    l.data.set(SHARED_LIMITS_KEY, { drafting: 0, ik: 0 })
    expect(l.claim(limits, 1)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(l.claimIk(1_000)).toMatchObject({ ok: false, reason: 'service_paused' })
    // A damaged stored value is not read either: the pause answers and writes nothing.
    l.data.set(SHARED_LIMITS_KEY, 'damaged')
    const before = l.snapshot()
    expect(l.claim(limits, 1)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(l.claimIk(1_000)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(l.snapshot()).toBe(before)
  })
})
