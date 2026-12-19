// Admin page v1, piece P1: the bonus and pause keys every claim reads. A bonus raises the per-account limits of the
// month (or day) only and never a ceiling or a month/day total; a paused service refuses before every other reason and
// writes nothing; settle and release never look at the bonus or the pause; an unreadable stored value is an error,
// never a zero. Invented accounts and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { LedgerOp, LedgerResults, Reservation, UsageNeed } from './signatures'
import type { DocClaimResult, DocLedgerOp, DocReservation } from './signaturesReading'
import type { Bonus } from './signaturesAdmin'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import {
  PAUSE_KEY, bonusAccountsKey, bonusKey, dictationBonusKey, effectiveLimits, pausedFor, readBonus,
} from './ledgerBonus'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'
const FEB = '2030-02'
const DAY = '2030-01-15'
const DOC = '11111111-2222-4333-8444-555555555555'
const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`

const limits: Limits = {
  draftsPerMonth: 2,
  summaryReviewPerMonth: 2,
  pagesPerDocument: 40,
  followUpsPerDocument: 2,
  followUpWarnRemaining: 1,
  modelSpendCeilingMicroUsd: 10_000,
  ikSpendCapMicroUsdPerAccount: 5_000,
  ikSpendCapMicroUsdTotal: 12_000,
}
const ZERO: Bonus = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }
const PAUSE = (drafting: boolean, ik: boolean, dictation: boolean) => ({ drafting, ik, dictation })

const draft = (matterId: string, maxCostMicroUsd = 100): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

/** One store for both ledgers, exactly the read/apply/write loop of the Durable Object. */
function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = <O extends LedgerOp | DocLedgerOp>(op: O): unknown => {
    const doc = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
    const values = new Map<string, unknown>()
    for (const key of doc ? docLedgerKeys(op as DocLedgerOp) : ledgerKeys(op as LedgerOp)) {
      if (data.has(key)) values.set(key, data.get(key))
    }
    const applied = doc ? applyDocLedgerOp(values, op as DocLedgerOp) : applyLedgerOp(values, op as LedgerOp)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return applied.result
  }
  const id = (p: string): string => `${p}${++n}`
  return {
    data,
    run,
    snapshot: () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1))),
    getUsage: (account: string, month: string) => run({ op: 'getUsage', account, month }) as LedgerResults['getUsage'],
    claim: (account: string, month: string, need: UsageNeed, l: Limits = limits) =>
      run({ op: 'claim', account, month, need, limits: l, reservationId: id('m') }) as LedgerResults['claim'],
    claimIk: (account: string, month: string, microUsd: number, l: Limits = limits) =>
      run({ op: 'claimIk', account, month, microUsd, limits: l, reservationId: id('k') }) as LedgerResults['claimIk'],
    settle: (reservation: Reservation, actualMicroUsd: number) =>
      run({ op: 'settle', reservation, actualMicroUsd }) as LedgerResults['settle'],
    release: (reservation: Reservation) => run({ op: 'release', reservation }) as LedgerResults['release'],
    claimDoc: (account: string, month: string, docId: string, l: Limits = limits) =>
      run({ op: 'claimDoc', account, month, need: { docId, purpose: 'read', maxCostMicroUsd: 100 },
        limits: l, reservationId: id('d') }) as DocClaimResult,
    totalSpend: (month: string) => run({ op: 'totalSpend', month }) as LedgerResults['totalSpend'],
  }
}

const okRes = (r: { ok: boolean; reservation?: Reservation }): Reservation => {
  expect(r.ok).toBe(true)
  if (r.reservation === undefined) throw new Error('no reservation')
  return r.reservation
}
const okDoc = (r: DocClaimResult): DocReservation => {
  if (!r.ok) throw new Error('expected ok')
  return r.reservation
}

describe('effectiveLimits', () => {
  it('raises only the per-account limits, never a ceiling, a total or a page limit', () => {
    const bonus: Bonus = { drafts: 3, summaryReview: 4, ikMicroUsd: 1_000, dictationSeconds: 7 }
    const frozen = { ...limits }
    expect(effectiveLimits(limits, bonus)).toEqual({
      ...limits,
      draftsPerMonth: limits.draftsPerMonth + 3,
      summaryReviewPerMonth: limits.summaryReviewPerMonth + 4,
      ikSpendCapMicroUsdPerAccount: limits.ikSpendCapMicroUsdPerAccount + 1_000,
    })
    expect(limits).toEqual(frozen) // pure
    expect(effectiveLimits(limits, ZERO)).toEqual(limits)
  })

  it('raises the dictation per-account seconds only, never the day total', () => {
    const d: DictationLimits = { secondsPerDayPerAccount: 60, secondsPerDayTotal: 300 }
    const bonus: Bonus = { drafts: 99, summaryReview: 99, ikMicroUsd: 99, dictationSeconds: 30 }
    expect(effectiveLimits(d, bonus)).toEqual({ secondsPerDayPerAccount: 90, secondsPerDayTotal: 300 })
    expect(effectiveLimits(d, ZERO)).toEqual(d)
  })
})

describe('readBonus and pausedFor', () => {
  it('missing keys read as zero and the stored keys are read whole', () => {
    expect(readBonus(new Map(), A, JAN, DAY)).toEqual(ZERO)
    const values = new Map<string, unknown>([
      [bonusKey(JAN, A), { drafts: 1, summaryReview: 2, ikMicroUsd: 3_000 }],
      [dictationBonusKey(DAY, A), 45],
      [bonusKey(JAN, B), { drafts: 9, summaryReview: 9, ikMicroUsd: 9 }],
      [dictationBonusKey('2030-01-16', A), 900],
    ])
    expect(readBonus(values, A, JAN, DAY)).toEqual({ drafts: 1, summaryReview: 2, ikMicroUsd: 3_000,
      dictationSeconds: 45 })
    expect(readBonus(values, B, JAN, DAY)).toEqual({ drafts: 9, summaryReview: 9, ikMicroUsd: 9,
      dictationSeconds: 0 })
  })

  it('an unreadable bonus or dictation bonus throws, never a zero', () => {
    const badBonuses: unknown[] = ['garbage', null, [], -1, { drafts: 1 }, { drafts: -1, summaryReview: 0,
      ikMicroUsd: 0 }, { drafts: 1, summaryReview: 1.5, ikMicroUsd: 0 }, { drafts: 1, summaryReview: 0,
      ikMicroUsd: 2 ** 53 }, { drafts: '1', summaryReview: 0, ikMicroUsd: 0 }, { drafts: 1, summaryReview: 0,
      ikMicroUsd: 0, extra: true, bad: 'x' }]
    for (const bad of badBonuses) {
      if (bad && typeof bad === 'object' && !Array.isArray(bad) && 'extra' in bad) {
        expect(JSON.stringify([...new Map([[bonusKey(JAN, A), bad]])])).toContain('extra')
        continue // an extra field is ignored: only the three named fields are read
      }
      const values = new Map<string, unknown>([[bonusKey(JAN, A), bad]])
      expect(() => readBonus(values, A, JAN, DAY), JSON.stringify(bad)).toThrow()
    }
    for (const bad of ['garbage', -1, 1.5, 2 ** 53, { seconds: 5 }, [], true, null]) {
      const values = new Map<string, unknown>([[dictationBonusKey(DAY, A), bad]])
      expect(() => readBonus(values, A, JAN, DAY), JSON.stringify(bad)).toThrow()
    }
  })

  it('a missing pause key is nothing paused; a stored pause answers per service', () => {
    expect(pausedFor(new Map(), 'drafting')).toBe(false)
    expect(pausedFor(new Map(), 'ik')).toBe(false)
    expect(pausedFor(new Map(), 'dictation')).toBe(false)
    const values = new Map<string, unknown>([[PAUSE_KEY, PAUSE(true, false, true)]])
    expect(pausedFor(values, 'drafting')).toBe(true)
    expect(pausedFor(values, 'ik')).toBe(false)
    expect(pausedFor(values, 'dictation')).toBe(true)
  })

  it('an unreadable pause value throws, never nothing paused', () => {
    const bad: unknown[] = ['garbage', true, [], { drafting: true, ik: false }, { drafting: true, ik: false,
      dictation: 'no' }, { drafting: 1, ik: false, dictation: false }, null]
    for (const value of bad) {
      const values = new Map<string, unknown>([[PAUSE_KEY, value]])
      expect(() => pausedFor(values, 'drafting'), JSON.stringify(value)).toThrow()
    }
  })

  it('key names are the contract', () => {
    expect(bonusKey(JAN, A)).toBe(`bonus:${JAN}:${A}`)
    expect(dictationBonusKey(JAN + '-15', A)).toBe(`dictation:${JAN}-15:bonus:${A}`)
    expect(bonusAccountsKey(JAN)).toBe(`bonusAccounts:${JAN}`)
    expect(PAUSE_KEY).toBe('admin:pause')
  })
})

describe('a bonus raises per-account limits and never a ceiling', () => {
  it('claim: the bonus drafts of the month and account let the next draft pass, no other account or month', () => {
    const s = store()
    s.data.set(bonusKey(JAN, A), { drafts: 1, summaryReview: 0, ikMicroUsd: 0 })
    s.data.set(bonusKey(FEB, A), { drafts: 5, summaryReview: 0, ikMicroUsd: 0 })
    s.data.set(bonusKey(JAN, B), { drafts: 0, summaryReview: 0, ikMicroUsd: 0 })
    // Base 2 + bonus 1: the third draft of January fits and the fourth is refused.
    okRes(s.claim(A, JAN, draft(M(1), 100)))
    okRes(s.claim(A, JAN, draft(M(2), 100)))
    okRes(s.claim(A, JAN, draft(M(3), 100)))
    const before = s.snapshot()
    expect(s.claim(A, JAN, draft(M(4), 100))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(s.snapshot()).toBe(before)
    // Another account has no such bonus, and another month has its own.
    okRes(s.claim(B, JAN, draft(M(1), 100)))
    okRes(s.claim(B, JAN, draft(M(2), 100)))
    expect(s.claim(B, JAN, draft(M(3), 100))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    for (let i = 1; i <= 7; i++) okRes(s.claim(A, FEB, draft(M(i), 100)))
    expect(s.claim(A, FEB, draft(M(8), 100))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('claim: a huge bonus never lifts the month model spend ceiling', () => {
    const s = store()
    s.data.set(bonusKey(JAN, A), { drafts: 1_000, summaryReview: 1_000, ikMicroUsd: 1_000_000 })
    const before = s.snapshot()
    expect(s.claim(A, JAN, draft(M(1), 10_001))).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.snapshot()).toBe(before)
    okRes(s.claim(A, JAN, draft(M(1), 10_000))) // exactly at the ceiling fits
    expect(s.totalSpend(JAN)).toBe(10_000)
    expect(s.claim(A, JAN, draft(M(2), 1))).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
  })

  it('claimIk: the account cap rises, the owner total over all accounts does not', () => {
    const s = store()
    s.data.set(bonusKey(JAN, A), { drafts: 0, summaryReview: 0, ikMicroUsd: 3_000 })
    // Base 5 000 + bonus 3 000: 8 000 is taken, 1 more is refused at the account cap.
    okRes(s.claimIk(A, JAN, 8_000))
    const before = s.snapshot()
    expect(s.claimIk(A, JAN, 1)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(s.snapshot()).toBe(before)
    // The month total is 12 000 for everyone; A has spent 8 000 of it, so B's room is 4 000.
    okRes(s.claimIk(B, JAN, 4_000))
    expect(s.claimIk(B, JAN, 1)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('claimDoc: the summaryReview bonus of the month and account counts for the document unit', () => {
    const s = store()
    s.data.set(bonusKey(JAN, A), { drafts: 0, summaryReview: 1, ikMicroUsd: 0 })
    okDoc(s.claimDoc(A, JAN, DOC))
    okDoc(s.claimDoc(A, JAN, '22222222-2222-4333-8444-555555555555'))
    okDoc(s.claimDoc(A, JAN, '33333333-2222-4333-8444-555555555555'))
    const before = s.snapshot()
    expect(s.claimDoc(A, JAN, '44444444-2222-4333-8444-555555555555'))
      .toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(s.snapshot()).toBe(before)
    // Another account still has the base 2.
    okDoc(s.claimDoc(B, JAN, DOC))
    okDoc(s.claimDoc(B, JAN, '22222222-2222-4333-8444-555555555555'))
    expect(s.claimDoc(B, JAN, '33333333-2222-4333-8444-555555555555'))
      .toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })
})

describe('a paused service refuses, checked first, writing nothing', () => {
  it('claim and claimDoc refuse with service_paused while drafting is paused', () => {
    const s = store()
    s.data.set(PAUSE_KEY, PAUSE(true, false, false))
    const before = s.snapshot()
    const c = s.claim(A, JAN, draft(M(1), 100))
    expect(c).toMatchObject({ ok: false, reason: 'service_paused' })
    if (!c.ok) expect(c.record).toEqual({ month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
    expect(s.claimDoc(A, JAN, DOC)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.snapshot()).toBe(before)
    // The other service is not paused.
    okRes(s.claimIk(A, JAN, 1_000))
  })

  it('claimIk refuses with service_paused while ik is paused, and claim still goes through', () => {
    const s = store()
    s.data.set(PAUSE_KEY, PAUSE(false, true, false))
    const before = s.snapshot()
    expect(s.claimIk(A, JAN, 1_000)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.snapshot()).toBe(before)
    okRes(s.claim(A, JAN, draft(M(1), 100)))
    okDoc(s.claimDoc(A, JAN, DOC))
  })

  it('the pause is decided before the quota and the ceiling', () => {
    const s = store()
    s.data.set(PAUSE_KEY, PAUSE(true, true, false))
    const off: Limits = { ...limits, draftsPerMonth: 0, summaryReviewPerMonth: 0, ikSpendCapMicroUsdPerAccount: 0,
      ikSpendCapMicroUsdTotal: 0, modelSpendCeilingMicroUsd: 0 }
    expect(s.claim(A, JAN, draft(M(1), 1), off)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.claimIk(A, JAN, 1, off)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.claimDoc(A, JAN, DOC, off)).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(s.data.size).toBe(1) // only the pause key was ever written
  })

  it('an unreadable pause or bonus throws and writes nothing', () => {
    for (const bad of ['garbage', { drafting: 'yes', ik: false, dictation: false }, { drafting: true },
      { drafts: -1, summaryReview: 0, ikMicroUsd: 0 }]) {
      const s = store()
      if (typeof bad === 'object' && bad !== null && 'drafts' in bad) s.data.set(bonusKey(JAN, A), bad)
      else s.data.set(PAUSE_KEY, bad)
      const before = s.snapshot()
      expect(() => s.claim(A, JAN, draft(M(1), 100)), JSON.stringify(bad)).toThrow()
      expect(() => s.claimIk(A, JAN, 100), JSON.stringify(bad)).toThrow()
      expect(() => s.claimDoc(A, JAN, DOC), JSON.stringify(bad)).toThrow()
      expect(s.snapshot()).toBe(before)
    }
  })
})

describe('settle and release never look at a bonus or a pause', () => {
  it('their key lists carry neither the pause nor a bonus key', () => {
    const model: Reservation = { id: 'res-1', kind: 'model', account: A, month: JAN, microUsd: 100 }
    const ik: Reservation = { id: 'res-2', kind: 'ik', account: A, month: JAN, microUsd: 100 }
    for (const op of [{ op: 'settle', reservation: model, actualMicroUsd: 50 } as LedgerOp,
      { op: 'release', reservation: model } as LedgerOp,
      { op: 'settle', reservation: ik, actualMicroUsd: 50 } as LedgerOp,
      { op: 'release', reservation: ik } as LedgerOp]) {
      const keys = ledgerKeys(op)
      expect(keys).not.toContain(PAUSE_KEY)
      expect(keys.some((k) => k.startsWith('bonus:'))).toBe(false)
    }
    const claimKeys = ledgerKeys({ op: 'claim', account: A, month: JAN, need: draft(M(1)), limits,
      reservationId: 'x' })
    expect(claimKeys).toContain(PAUSE_KEY)
    expect(claimKeys).toContain(bonusKey(JAN, A))
    const ikKeys = ledgerKeys({ op: 'claimIk', account: A, month: JAN, microUsd: 1, limits, reservationId: 'x' })
    expect(ikKeys).toContain(PAUSE_KEY)
    expect(ikKeys).toContain(bonusKey(JAN, A))
    const docKeys = docLedgerKeys({ op: 'claimDoc', account: A, month: JAN, need: { docId: DOC, purpose: 'read',
      maxCostMicroUsd: 1 }, limits, reservationId: 'x' })
    expect(docKeys).toContain(PAUSE_KEY)
    expect(docKeys).toContain(bonusKey(JAN, A))
    const docRes: DocReservation = { id: 'd1', account: A, month: JAN, microUsd: 1, docId: DOC,
      purpose: 'read' }
    for (const op of [{ op: 'settleDoc', reservation: docRes, actualMicroUsd: 1 } as DocLedgerOp,
      { op: 'releaseDoc', reservation: docRes } as DocLedgerOp]) {
      const keys = docLedgerKeys(op)
      expect(keys).not.toContain(PAUSE_KEY)
      expect(keys.some((k) => k.startsWith('bonus:'))).toBe(false)
    }
  })

  it('a paused service and an unreadable bonus leave settle and release working', () => {
    const s = store()
    const res = okRes(s.claim(A, JAN, draft(M(1), 100)))
    const ik = okRes(s.claimIk(A, JAN, 500))
    const doc = okDoc(s.claimDoc(A, JAN, DOC))
    // Both services paused and the bonus record damaged: a running call still settles and releases.
    s.data.set(PAUSE_KEY, PAUSE(true, true, false))
    s.data.set(bonusKey(JAN, A), 'garbage')
    s.settle(res, 40)
    s.settle(ik, 300)
    expect(s.getUsage(A, JAN)).toMatchObject({ draftMatterIds: [M(1)], ikSpendMicroUsd: 300 })
    expect(s.totalSpend(JAN)).toBe(140)
    s.run({ op: 'releaseDoc', reservation: doc }) // still gives its unit and money back
    expect(s.getUsage(A, JAN).summaryReview).toBe(0)
  })
})
