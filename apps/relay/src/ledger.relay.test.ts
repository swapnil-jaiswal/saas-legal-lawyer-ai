// Relay ledger: amounts, stored records and document calls keep the month's true spend and allowance.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { READING_MAX_PARTS } from '@arzi/core/reading/contract'
import type { LedgerOp, LedgerResults } from './signatures'
import type { DocLedgerOp, DocReservation } from './signaturesReading'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'

const A = 'sub-0001'
const JAN = '2030-01'
const DOC = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 1_000, ikSpendCapMicroUsdTotal: 100,
}

function memoryLedger() {
  const data = new Map<string, unknown>()
  const runModel = <O extends LedgerOp>(op: O): LedgerResults[O['op']] => {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) if (value !== null) data.set(key, value)
    return result
  }
  const runDoc = (op: DocLedgerOp) => {
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyDocLedgerOp(values, op)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return applied.result
  }
  return {
    data,
    runModel,
    runDoc,
    claimDoc: (docId: string, purpose: 'read' | 'followup', id: string) =>
      runDoc({ op: 'claimDoc', account: A, month: JAN,
        need: { docId, purpose, maxCostMicroUsd: 100 }, limits, reservationId: id }) as
        { ok: boolean; reservation?: DocReservation },
  }
}

describe('relay ledger keeps the month true', () => {
  it('counts the month total of Indian Kanoon never below the sum of account records', () => {
    const l = memoryLedger()
    l.data.set(`usage:${JAN}:${A}`, { month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 100,
      openClaims: {} })
    l.data.set(`ikAccounts:${JAN}`, { [A]: 100 })
    l.data.set(`ikSpend:${JAN}`, 10)
    const r = l.runModel({ op: 'claimIk', account: A, month: JAN, microUsd: 50, limits, reservationId: 'r-ik' })
    expect(r).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('refuses a stored usage record whose Indian Kanoon spend is not an amount', () => {
    const l = memoryLedger()
    l.data.set(`usage:${JAN}:${A}`, { month: JAN, draftMatterIds: [], summaryReview: 0,
      ikSpendMicroUsd: '5', openClaims: {} })
    expect(() => l.runModel({ op: 'getUsage', account: A, month: JAN })).toThrow(/unreadable/)
  })

  it('answers a damaged period key while the period rule is on instead of lifting the limit', () => {
    const l = memoryLedger()
    l.data.set(`period:${A}`, 'damaged')
    const lOn: Limits = { ...limits, draftPeriod: { rule: 'on' } }
    expect(() => l.runModel({ op: 'claim', account: A, month: JAN,
      need: { kind: 'draft', matterId: DOC, maxCostMicroUsd: 100 }, limits: lOn, reservationId: 'r-p' }))
      .toThrow(/unreadable/)
  })

  it('lets every part and the join of one document be read', () => {
    const l = memoryLedger()
    for (let n = 0; n < READING_MAX_PARTS + 1; n += 1) {
      const claimed = l.claimDoc(DOC, 'read', `r-${n}`)
      expect(claimed.ok).toBe(true)
      l.runDoc({ op: 'settleDoc', reservation: claimed.reservation as DocReservation, actualMicroUsd: 10 })
    }
  })

  it('settles a document whose id was sent in uppercase and records its money', () => {
    const l = memoryLedger()
    const upper = DOC.toUpperCase()
    const claimed = l.claimDoc(upper, 'read', 'r-up')
    expect(claimed.ok).toBe(true)
    l.runDoc({ op: 'settleDoc', reservation: claimed.reservation as DocReservation, actualMicroUsd: 40 })
    expect(l.runModel({ op: 'totalSpend', month: JAN })).toBe(40)
  })

  it('keeps the unit when a failed call follows a settled one for the same document', () => {
    const l = memoryLedger()
    const first = l.claimDoc(DOC, 'read', 'r-one').reservation as DocReservation
    const second = l.claimDoc(DOC, 'read', 'r-two').reservation as DocReservation
    l.runDoc({ op: 'settleDoc', reservation: first, actualMicroUsd: 50 })
    l.runDoc({ op: 'settleDoc', reservation: second, actualMicroUsd: 20, failed: 'failed' })
    expect(l.runModel({ op: 'getUsage', account: A, month: JAN })).toMatchObject({ summaryReview: 1 })
  })
})
