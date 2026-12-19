// Admin page v1 piece P2: the dictation ledger reads the owner's bonus and pause. Made-up accounts, days and
// seconds only. Every claim reads `admin:pause` and `dictation:<day>:bonus:<account>` (signaturesAdmin.ts).
import { describe, expect, it } from 'vitest'
import type { DictationClaim, DictationLimits } from '@arzi/core/apiDictation'
import {
  applyDictationLedgerOp,
  dictationExtraKeys,
  dictationLedgerKeys,
  staleDictationKeys,
  type DictationLedgerOp,
  type DictationLedgerResults,
} from './ledgerDictation'

const A = 'sub-0001'
const B = 'sub-0002'
const DAY = '2026-12-15'
const NEXT = '2026-12-16'

const limits = (perAccount: number, total: number): DictationLimits =>
  ({ secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total })
const bonusKey = (day: string, account: string): string => `dictation:${day}:bonus:${account}`
const PAUSE = 'admin:pause'
const paused = (dictation: boolean): Record<string, boolean> => ({ drafting: false, ik: false, dictation })

const okClaim = (result: DictationClaim): Extract<DictationClaim, { ok: true }> => {
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error('expected a claim')
  return result
}

function pureStore() {
  const data = new Map<string, unknown>()
  let n = 0
  let nowMs = 1_000_000
  const run = <O extends DictationLedgerOp>(op: O): DictationLedgerResults[O['op']] => {
    const values = new Map<string, unknown>()
    for (const key of dictationLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    for (const key of dictationExtraKeys(values, op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyDictationLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, value)
    }
    return result
  }
  const claim = (account: string, day: string, seconds: number, l: DictationLimits, claimId = `c${++n}`): DictationClaim =>
    run({ op: 'claimDictation', account, day, seconds, limits: l, claimId, nowMs })
  const release = (account: string, day: string, claimId: string): void => {
    run({ op: 'releaseDictation', account, day, claimId })
  }
  const settle = (account: string, day: string, claimId: string): void => {
    run({ op: 'settleDictation', account, day, claimId, textLength: 3 })
  }
  const left = (account: string, day: string, l: DictationLimits): number =>
    run({ op: 'dictationLeft', account, day, limits: l, nowMs })
  const snapshot = (): string => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  return { data, run, claim, release, settle, left, snapshot, setNow: (value: number) => { nowMs = value } }
}

describe('dictation bonus: raises the account limit for the day, never the day total', () => {
  it('the bonus raises the per-account limit for its account and day only', () => {
    const s = pureStore()
    s.data.set(bonusKey(DAY, A), 5)
    const l = limits(10, 100)
    expect(okClaim(s.claim(A, DAY, 15, l)).secondsLeft).toBe(0)
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    // Another account has no bonus, and the bonus of another day does not count.
    s.data.set(bonusKey(NEXT, B), 50)
    expect(s.claim(B, DAY, 11, l)).toEqual({ ok: false, secondsLeft: 10 })
    expect(s.left(B, DAY, l)).toBe(10)
    expect(s.left(A, NEXT, l)).toBe(10)
  })

  it('the day total is never raised by a bonus, and a paused-less claim still fails on the total', () => {
    const s = pureStore()
    s.data.set(bonusKey(DAY, A), 5)
    const l = limits(10, 12)
    expect(okClaim(s.claim(A, DAY, 12, l)).secondsLeft).toBe(0)
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    expect(s.left(A, DAY, l)).toBe(0)
    expect(s.left(B, DAY, l)).toBe(0)
  })

  it('an unreadable bonus value throws and writes nothing', () => {
    for (const bad of ['garbage', -1, 1.5, null, true]) {
      const s = pureStore()
      s.data.set(bonusKey(DAY, A), bad)
      const before = s.snapshot()
      expect(() => s.claim(A, DAY, 1, limits(10, 10))).toThrow()
      expect(() => s.left(A, DAY, limits(10, 10))).toThrow()
      expect(s.snapshot()).toBe(before)
    }
  })
})

describe('dictation pause: refuses first with service_paused and writes nothing', () => {
  it('a paused dictation claim answers service_paused with zero seconds left and changes no key', () => {
    const s = pureStore()
    s.data.set(PAUSE, paused(true))
    const before = s.snapshot()
    expect(s.claim(A, DAY, 1, limits(10, 10))).toEqual({ ok: false, secondsLeft: 0, reason: 'service_paused' })
    expect(s.left(A, DAY, limits(10, 10))).toBe(0)
    expect(s.snapshot()).toBe(before)
  })

  it('a pause of another service leaves dictation alone', () => {
    const s = pureStore()
    s.data.set(PAUSE, { drafting: true, ik: true, dictation: false })
    expect(okClaim(s.claim(A, DAY, 3, limits(10, 10))).secondsLeft).toBe(7)
    expect(s.left(A, DAY, limits(10, 10))).toBe(7)
  })

  it('the pause refuses before the sweep and before a pending refund, writing nothing at all', () => {
    const s = pureStore()
    s.setNow(1_000_000)
    const first = okClaim(s.claim(A, DAY, 4, limits(10, 10)))
    const second = okClaim(s.claim(A, DAY, 3, limits(10, 10)))
    s.run({ op: 'markDictationRefund', account: A, day: DAY, claimId: second.claimId })
    s.data.set(PAUSE, paused(true))
    // Past the grace time: the first claim is stale, and the second has a pending refund, yet nothing moves.
    s.setNow(1_000_000 + 120_001)
    const before = s.snapshot()
    expect(s.claim(A, DAY, 1, limits(10, 10))).toEqual({ ok: false, secondsLeft: 0, reason: 'service_paused' })
    expect(s.left(A, DAY, limits(10, 10))).toBe(0)
    expect(s.snapshot()).toBe(before)
    expect(first.claimId).not.toBe(second.claimId)
  })

  it('settle and release ignore the pause and the bonus', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const settled = okClaim(s.claim(A, DAY, 3, l))
    const released = okClaim(s.claim(A, DAY, 2, l))
    s.data.set(PAUSE, paused(true))
    s.settle(A, DAY, settled.claimId)
    s.release(A, DAY, released.claimId)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(3)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(3)
  })

  it('an unreadable admin:pause throws and writes nothing', () => {
    for (const bad of ['yes', 3, null, { dictation: 'yes' }, { dictation: 1 }]) {
      const s = pureStore()
      s.data.set(PAUSE, bad)
      const before = s.snapshot()
      expect(() => s.claim(A, DAY, 1, limits(10, 10))).toThrow()
      expect(() => s.left(A, DAY, limits(10, 10))).toThrow()
      expect(s.snapshot()).toBe(before)
    }
  })
})

describe('dictation keys and sweep: the bonus key and admin:pause', () => {
  it('claim and dictationLeft name admin:pause and the day bonus key; settle and release do not', () => {
    const claim = dictationLedgerKeys({ op: 'claimDictation', account: A, day: DAY, seconds: 1, limits: limits(10, 10),
      claimId: 'c1', nowMs: 1_000_000 })
    const left = dictationLedgerKeys({ op: 'dictationLeft', account: A, day: DAY, limits: limits(10, 10), nowMs: 1_000_000 })
    for (const keys of [claim, left]) {
      expect(keys).toContain(PAUSE)
      expect(keys).toContain(bonusKey(DAY, A))
    }
    for (const op of [
      { op: 'releaseDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'settleDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'dispatchDictation', account: A, day: DAY, claimId: 'c1' },
    ] as DictationLedgerOp[]) {
      expect(dictationLedgerKeys(op)).not.toContain(PAUSE)
      expect(dictationLedgerKeys(op)).not.toContain(bonusKey(DAY, A))
    }
  })

  it('the daily sweep removes an old day bonus key and keeps today, admin:pause and the month bonus', () => {
    const keys = [
      'dictation:2026-12-11:bonus:sub-0001',
      bonusKey(DAY, A),
      'dictation:2026-12-13:bonus:sub-0001',
      PAUSE,
      'bonus:2026-12:sub-0001',
      'bonusAccounts:2026-12',
    ]
    expect(staleDictationKeys(keys, DAY)).toEqual(['dictation:2026-12-11:bonus:sub-0001'])
  })
})
