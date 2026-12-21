// S2: the shared limits set on the admin page (admin:sharedLimits) decide the document claim. Invented ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocClaimResult, DocLedgerOp, DocNeed } from './signaturesReading'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { withAdminSwitch } from './ledgerOverride'
import { SHARED_LIMITS_KEY } from './ledgerShared'

const A = 'sub-0001'
const M = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 150,
  followUpsPerDocument: 15,
  followUpWarnRemaining: 3,
  modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

/** The Durable Object's read/apply/write loop: only the keys the op names are loaded. */
function docStore() {
  const data = new Map<string, unknown>()
  let n = 0
  function run(l: Limits = limits, max = 100_000): DocClaimResult {
    const op: Extract<DocLedgerOp, { op: 'claimDoc' }> = {
      op: 'claimDoc', account: A, month: M,
      need: { docId: DOC, purpose: 'read', maxCostMicroUsd: max } as DocNeed,
      limits: l, reservationId: 'd' + String(++n),
    }
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyDocLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, value)
    }
    return result
  }
  return {
    data,
    snapshot: () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1))),
    claim: run,
  }
}

const claimKeys = (): string[] => docLedgerKeys({
  op: 'claimDoc', account: A, month: M, need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 1 },
  limits, reservationId: 'd1',
})

describe('shared limits on the document claim', () => {
  it('claimDoc loads admin:sharedLimits; settleDoc and releaseDoc do not', () => {
    expect(claimKeys()).toContain(SHARED_LIMITS_KEY)
    const reservation = { id: 'd1', account: A, month: M, microUsd: 1, docId: DOC, purpose: 'read' as const }
    expect(docLedgerKeys({ op: 'settleDoc', reservation, actualMicroUsd: 1 })).not.toContain(SHARED_LIMITS_KEY)
    expect(docLedgerKeys({ op: 'releaseDoc', reservation })).not.toContain(SHARED_LIMITS_KEY)
  })

  it('a stored drafting limit below LIMITS_JSON refuses a document claim above it, and allows one at it', () => {
    const s = docStore()
    s.data.set(SHARED_LIMITS_KEY, { drafting: 500_000 })
    expect(s.claim(limits, 500_001)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.data.size).toBe(1) // nothing written for the refusal
    expect(s.claim(limits, 500_000)).toMatchObject({ ok: true })
  })

  it('a stored drafting limit above LIMITS_JSON raises the ceiling', () => {
    const s = docStore()
    s.data.set(SHARED_LIMITS_KEY, { drafting: 3_000_000 })
    expect(s.claim(limits, 2_500_000)).toMatchObject({ ok: true })
  })

  it('a damaged stored value throws and writes nothing', () => {
    for (const bad of ['damaged', -1, 1.5, { drafting: -1 }, { other: 1 }, []]) {
      const s = docStore()
      s.data.set(SHARED_LIMITS_KEY, bad)
      const before = s.snapshot()
      let thrown: unknown
      try {
        s.claim()
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(thrown).not.toBeInstanceOf(RangeError)
      expect(s.snapshot()).toBe(before)
    }
  })

  it('with the admin off the stored value is ignored, even a damaged one', () => {
    const s = docStore()
    const off = withAdminSwitch(limits, false)
    s.data.set(SHARED_LIMITS_KEY, { drafting: 1 })
    expect(s.claim(off, 500_000)).toMatchObject({ ok: true })
    s.data.set(SHARED_LIMITS_KEY, 'damaged')
    expect(s.claim(off, 200_000)).toMatchObject({ ok: true })
  })

  it('the pause still refuses first, before the stored value is read', () => {
    const s = docStore()
    s.data.set('admin:pause', { drafting: true, ik: false, dictation: false })
    s.data.set(SHARED_LIMITS_KEY, { drafting: 0 })
    expect(s.claim()).toMatchObject({ ok: false, reason: 'service_paused' })
    s.data.set(SHARED_LIMITS_KEY, 'damaged')
    const before = s.snapshot()
    expect(s.claim()).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.snapshot()).toBe(before)
  })
})
