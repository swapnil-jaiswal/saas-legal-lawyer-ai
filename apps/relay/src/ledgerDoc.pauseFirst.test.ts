// Admin page: the owner's pause refuses a document claim first, before any stored limit is read. Invented ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocLedgerOp } from './signaturesReading'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { overrideKey } from './ledgerOverride'

const A = 'sub-0001'
const M = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 1_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

describe('pause before stored limits on the document claim', () => {
  it('a paused drafting claim answers service_paused when the stored override is damaged', () => {
    const data = new Map<string, unknown>()
    data.set('admin:pause', { drafting: true, ik: false, dictation: false })
    data.set(overrideKey(A), 'damaged')
    const op: Extract<DocLedgerOp, { op: 'claimDoc' }> = {
      op: 'claimDoc', account: A, month: M,
      need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 100 }, limits, reservationId: 'd1', nowMs: 1000,
    }
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyDocLedgerOp(values, op)
    expect(result).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(writes.size).toBe(0)
  })

  it('a paused drafting claim answers service_paused when the stored usage is damaged', () => {
    const data = new Map<string, unknown>()
    data.set('admin:pause', { drafting: true, ik: false, dictation: false })
    data.set('usage:2026-03:sub-0001', 'damaged')
    const op: Extract<DocLedgerOp, { op: 'claimDoc' }> = {
      op: 'claimDoc', account: A, month: M,
      need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 100 }, limits, reservationId: 'd1', nowMs: 1000,
    }
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyDocLedgerOp(values, op)
    expect(result).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(writes.size).toBe(0)
  })
})
