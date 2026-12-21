// S3: the shared dictation limit set on the admin page (admin:sharedLimits) decides claimDictation and dictationLeft.
import { describe, expect, it } from 'vitest'
import type { DictationLimits } from '@arzi/core/apiDictation'
import {
  applyDictationLedgerOp,
  dictationExtraKeys,
  dictationLedgerKeys,
  type DictationLedgerOp,
  type DictationLedgerResults,
} from './ledgerDictation'
import { withAdminSwitch } from './ledgerOverride'
import { SHARED_LIMITS_KEY } from './ledgerShared'

const A = 'sub-0001'
const B = 'sub-0002'
const DAY = '2026-12-15'
const NOW = 1_000_000

const limits = (perAccount: number, total: number): DictationLimits =>
  ({ secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total })

/** The Durable Object's read/apply/write loop: only the keys the op names are loaded. */
function pureStore() {
  const data = new Map<string, unknown>()
  let n = 0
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
  const claim = (account: string, seconds: number, l: DictationLimits, day = DAY) =>
    run({ op: 'claimDictation', account, day, seconds, limits: l, claimId: 'c' + String(++n), nowMs: NOW })
  const left = (account: string, l: DictationLimits, day = DAY) =>
    run({ op: 'dictationLeft', account, day, limits: l, nowMs: NOW })
  return {
    data,
    snapshot: () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1))),
    claim,
    left,
  }
}

describe('shared limits on dictation', () => {
  it('a configured highest above four times the default rules for claims as it does on the page', () => {
    const s = pureStore()
    s.data.set(SHARED_LIMITS_KEY, { dictation: 20_000 })
    const l: DictationLimits = { ...limits(50_000, 3_600), overrideMaxFactor: 4, secondsPerDayTotalMax: 36_000 }
    expect(s.left(A, l)).toBe(20_000)
    expect(s.claim(A, 15_000, l)).toMatchObject({ ok: true })
    expect(s.left(A, l)).toBe(5_000)
  })

  it('claimDictation and dictationLeft load admin:sharedLimits; release, settle and dispatch do not', () => {
    const claim = dictationLedgerKeys({ op: 'claimDictation', account: A, day: DAY, seconds: 1,
      limits: limits(10, 10), claimId: 'c1', nowMs: NOW })
    const left = dictationLedgerKeys({ op: 'dictationLeft', account: A, day: DAY, limits: limits(10, 10), nowMs: NOW })
    expect(claim).toContain(SHARED_LIMITS_KEY)
    expect(left).toContain(SHARED_LIMITS_KEY)
    for (const op of [
      { op: 'releaseDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'settleDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'dispatchDictation', account: A, day: DAY, claimId: 'c1' },
    ] as DictationLedgerOp[]) {
      expect(dictationLedgerKeys(op)).not.toContain(SHARED_LIMITS_KEY)
    }
  })

  it('a stored day total below LIMITS_JSON decides the claim refusal and the seconds left', () => {
    const s = pureStore()
    const l = limits(600, 1200)
    s.data.set(SHARED_LIMITS_KEY, { dictation: 100 })
    expect(s.left(A, l)).toBe(100)
    expect(s.claim(A, 101, l)).toEqual({ ok: false, secondsLeft: 100 })
    expect(s.claim(A, 100, l)).toEqual({ ok: true, claimId: 'c2', secondsLeft: 0 })
    expect(s.left(B, l)).toBe(0)
    expect(s.claim(B, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
  })

  it('a stored day total above LIMITS_JSON raises the day total (up to the highest allowed)', () => {
    const s = pureStore()
    const l = limits(5000, 1200)
    s.data.set(SHARED_LIMITS_KEY, { dictation: 4000 })
    expect(s.left(A, l)).toBe(4000)
    expect(s.claim(A, 3000, l)).toEqual({ ok: true, claimId: 'c1', secondsLeft: 1000 })
  })

  it('a missing key keeps the LIMITS_JSON behaviour unchanged', () => {
    const s = pureStore()
    const l = limits(10, 12)
    expect(s.left(A, l)).toBe(10)
    expect(s.claim(A, 11, l)).toEqual({ ok: false, secondsLeft: 10 })
    expect(s.claim(A, 10, l)).toEqual({ ok: true, claimId: 'c2', secondsLeft: 0 })
  })

  it('a damaged stored value throws and writes nothing', () => {
    for (const bad of ['damaged', -1, 1.5, { dictation: 0 }, { dictation: -1 }, { other: 1 }, []]) {
      const s = pureStore()
      s.data.set(SHARED_LIMITS_KEY, bad)
      const before = s.snapshot()
      let thrown: unknown
      try {
        s.claim(A, 1, limits(10, 10))
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(thrown).not.toBeInstanceOf(RangeError)
      expect(() => s.left(A, limits(10, 10))).toThrow('unreadable: admin:sharedLimits')
      expect(s.snapshot()).toBe(before)
    }
  })

  it('with the admin off the stored value is ignored, even a damaged one', () => {
    const s = pureStore()
    const off = withAdminSwitch(limits(10, 1200), false)
    s.data.set(SHARED_LIMITS_KEY, { dictation: 1 })
    // LIMITS_JSON rules: the day total is still 1200, so the per-account 10 decides alone.
    expect(s.claim(B, 6, off)).toEqual({ ok: true, claimId: 'c1', secondsLeft: 4 })
    s.data.set(SHARED_LIMITS_KEY, 'damaged')
    expect(() => s.left(B, off)).not.toThrow()
    expect(s.left(B, off)).toBe(4)
  })

  it('the pause still refuses first, before the stored value is read', () => {
    const s = pureStore()
    s.data.set('admin:pause', { drafting: false, ik: false, dictation: true })
    s.data.set(SHARED_LIMITS_KEY, { dictation: 1 })
    expect(s.claim(A, 2, limits(10, 10))).toEqual({ ok: false, secondsLeft: 0, reason: 'service_paused' })
    s.data.set(SHARED_LIMITS_KEY, 'damaged')
    const before = s.snapshot()
    expect(s.claim(A, 2, limits(10, 10))).toEqual({ ok: false, secondsLeft: 0, reason: 'service_paused' })
    expect(s.left(A, limits(10, 10))).toBe(0)
    expect(s.snapshot()).toBe(before)
  })
})
