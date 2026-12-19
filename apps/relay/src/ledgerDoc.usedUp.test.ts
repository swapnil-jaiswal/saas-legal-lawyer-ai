// FX5: a document that has used its own calls. A tenth read of a document that already had its parts and its join is
// not a spent month: it is a finished reading, and it says so with its own reason code and its own words in English
// and Hindi. Every case runs the read/apply/write loop of the Durable Object over one store. Invented ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { READING_MAX_PARTS } from '@arzi/core/reading/contract'
import { messageIn } from '@arzi/core/messages'
import { DOCUMENT_USED_UP, DOCUMENT_USED_UP_WORDS, isDocumentUsedUp } from '@arzi/core/reading/docUsedUp'
import type { LedgerOp } from './signatures'
import type { DocClaimResult, DocLedgerOp } from './signaturesReading'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'

const ACCOUNT = 'sub-fx5-1'
const MONTH = '2030-05'
const DOC = '11111111-2222-4333-8444-555555555555'
const OTHER = '66666666-7777-4888-9999-aaaaaaaaaaaa'

const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150,
  followUpsPerDocument: 15, followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 0 }

/** One store, both op families: exactly the read/apply/write loop the Durable Object runs. Admin page v1 (P1): claim
 *  and claimDoc now name the month's bonus key and admin:pause in their key lists, and settle and release do not
 *  (decision: a bonus only adds to per-account limits and a paused claim refuses first, writing nothing). */
function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = (op: LedgerOp | DocLedgerOp): unknown => {
    const doc = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
    const values = new Map<string, unknown>()
    for (const key of doc ? docLedgerKeys(op) : ledgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const applied = doc ? applyDocLedgerOp(values, op) : applyLedgerOp(values, op)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return applied.result
  }
  const claim = (docId: string, purpose: 'read' | 'followup'): DocClaimResult => run({
    op: 'claimDoc', account: ACCOUNT, month: MONTH, need: { docId, purpose, maxCostMicroUsd: 100 }, limits,
    reservationId: 'r' + String(++n),
  }) as DocClaimResult
  return {
    data,
    claim,
    readOnce: (docId: string): DocClaimResult => {
      const claimed = claim(docId, 'read')
      if (claimed.ok) run({ op: 'settleDoc', reservation: claimed.reservation, actualMicroUsd: 90 })
      return claimed
    },
  }
}

const reasonOf = (result: DocClaimResult): string => (result.ok ? 'ok' : result.reason)

describe('a document that has used its own calls', () => {
  it('gives its own reason code, not the words of a spent month', () => {
    const s = store()
    for (let part = 0; part < READING_MAX_PARTS + 1; part += 1) s.readOnce(DOC)
    const past = s.claim(DOC, 'read')
    expect(past.ok).toBe(false)
    expect(reasonOf(past)).toBe(DOCUMENT_USED_UP)
    expect(reasonOf(past)).not.toBe('quota_exceeded')
    expect(isDocumentUsedUp(DOCUMENT_USED_UP)).toBe(true)
    expect(isDocumentUsedUp('quota_exceeded')).toBe(false)
  })

  it('says so after the attempts of failed calls are used up as well', () => {
    const s = store()
    // The parts, the join, and as many attempts again while the earlier calls failed: claimed and never settled.
    for (let n = 0; n < (READING_MAX_PARTS + 1) * 2; n += 1) s.claim(DOC, 'read')
    expect(reasonOf(s.claim(DOC, 'read'))).toBe(DOCUMENT_USED_UP)
  })

  it('keeps the month, which the advocate reads to wait, out of the document s words', () => {
    const s = store()
    // A month of one unit: a second document is refused as a spent month, not as a finished document.
    const oneUnit: Limits = { ...limits, summaryReviewPerMonth: 1 }
    const data = s.data
    data.set(`usage:${MONTH}:${ACCOUNT}`, { month: MONTH, draftMatterIds: [], summaryReview: 1,
      ikSpendMicroUsd: 0, openClaims: {} })
    const op: DocLedgerOp = { op: 'claimDoc', account: ACCOUNT, month: MONTH,
      need: { docId: OTHER, purpose: 'read', maxCostMicroUsd: 100 }, limits: oneUnit, reservationId: 'r-x' }
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const result = applyDocLedgerOp(values, op).result as DocClaimResult
    expect(reasonOf(result)).toBe('quota_exceeded')
    expect(reasonOf(result)).not.toBe(DOCUMENT_USED_UP)
  })

  it('words it in English and in Hindi, and neither is the words of a used-up month', () => {
    expect(DOCUMENT_USED_UP_WORDS.en.trim().length).toBeGreaterThan(20)
    expect(DOCUMENT_USED_UP_WORDS.hi.trim().length).toBeGreaterThan(20)
    expect(DOCUMENT_USED_UP_WORDS.en).not.toBe(DOCUMENT_USED_UP_WORDS.hi)
    // Both say what happened to the document, and neither tells the advocate to wait for the month to start again.
    expect(DOCUMENT_USED_UP_WORDS.en.toLowerCase()).toContain('document')
    expect(DOCUMENT_USED_UP_WORDS.hi).toContain('दस्तावेज़')
    expect(DOCUMENT_USED_UP_WORDS.en.toLowerCase()).not.toContain('wait for the month')
    expect(DOCUMENT_USED_UP_WORDS.en.toLowerCase()).not.toContain('allowance for this month')
    // The catalogue of the relay's own words carries both, key for key, so no screen falls back on a spent month.
    expect(messageIn('en', 'document_used_up')).toBe(DOCUMENT_USED_UP_WORDS.en)
    expect(messageIn('hi', 'document_used_up')).toBe(DOCUMENT_USED_UP_WORDS.hi)
    expect(messageIn('en', 'document_used_up')).not.toBe(messageIn('en', 'quota_exceeded'))
    expect(messageIn('hi', 'document_used_up')).not.toBe(messageIn('hi', 'quota_exceeded'))
  })
})
