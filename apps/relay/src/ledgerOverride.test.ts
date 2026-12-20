// Admin page LATER item (3), piece AL-1: persistent per-account limit overrides. Contract tests (AL-0), red until
// AL-1 builds ledgerOverride.ts and wires it into the claims of ledger.ts, ledgerDoc.ts and ledgerDictation.ts.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { LedgerOp, LedgerResults, UsageNeed } from './signatures'
import type { DocClaimResult, DocLedgerOp } from './signaturesReading'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { applyDictationLedgerOp, dictationLedgerKeys } from './ledgerDictation'
import type { DictationLedgerOp, DictationLedgerResults } from './ledgerDictation'
import { bonusKey, dictationBonusKey } from './ledgerBonus'
import { OVERRIDE_ACCOUNTS, applyOverride, checkOverride, overrideKey, readOverride, withAdminSwitch } from './ledgerOverride'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'
const FEB = '2030-02'
const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`
const DOC = (n: number) => `11111111-2222-4333-8444-5555555555${String(n).padStart(2, '0')}`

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
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 60, secondsPerDayTotal: 300 }
const draft = (matterId: string): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd: 100 })

function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = (op: LedgerOp | DocLedgerOp): unknown => {
    const doc = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
    const values = new Map<string, unknown>()
    for (const key of doc ? docLedgerKeys(op as DocLedgerOp) : ledgerKeys(op as LedgerOp)) {
      if (data.has(key)) values.set(key, data.get(key))
    }
    const applied = doc ? applyDocLedgerOp(values, op as DocLedgerOp) : applyLedgerOp(values, op as LedgerOp)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  return {
    data,
    snapshot: () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1))),
    claim: (account: string, month: string, need: UsageNeed, atLimits: Limits = limits) =>
      run({ op: 'claim', account, month, need, limits: atLimits, reservationId: `m${++n}` }) as LedgerResults['claim'],
    claimIk: (account: string, month: string, microUsd: number, atLimits: Limits = limits) =>
      run({ op: 'claimIk', account, month, microUsd, limits: atLimits, reservationId: `k${++n}` }) as LedgerResults['claimIk'],
    claimDoc: (account: string, month: string, docId: string, atLimits: Limits = limits) =>
      run({ op: 'claimDoc', account, month, need: { docId, purpose: 'read', maxCostMicroUsd: 100 }, limits: atLimits,
        reservationId: `d${++n}` }) as DocClaimResult,
  }
}

describe('ledgerOverride: keys, reading and applying', () => {
  it('key names are the contract', () => {
    expect(overrideKey(A)).toBe(`override:${A}`)
    expect(OVERRIDE_ACCOUNTS).toBe('overrideAccounts')
  })

  it('a missing override reads as {}; a stored one is read field by field', () => {
    expect(readOverride(new Map(), A)).toEqual({})
    const values = new Map<string, unknown>([[overrideKey(A), { draftsPerMonth: 5, secondsPerDayPerAccount: 0 }]])
    expect(readOverride(values, A)).toEqual({ draftsPerMonth: 5, secondsPerDayPerAccount: 0 })
    expect(readOverride(values, B)).toEqual({})
  })

  it('an unreadable override throws, never reads as no override', () => {
    const bad: unknown[] = ['garbage', null, [], 7, { draftsPerMonth: -1 }, { draftsPerMonth: 1.5 },
      { draftsPerMonth: '3' }, { draftsPerMonth: 2 ** 53 }, { modelSpendCeilingMicroUsd: 1 }, { pagesPerDocument: 9 }]
    for (const value of bad) {
      const values = new Map<string, unknown>([[overrideKey(A), value]])
      expect(() => readOverride(values, A), JSON.stringify(value)).toThrow(/unreadable/)
    }
  })

  it('replaces the per-account limits only; ceilings, totals and page limits never change; pure', () => {
    const frozen = { ...limits }
    expect(applyOverride(limits, { draftsPerMonth: 7, summaryReviewPerMonth: 0, ikSpendCapMicroUsdPerAccount: 9_000 }))
      .toEqual({ ...limits, draftsPerMonth: 7, summaryReviewPerMonth: 0, ikSpendCapMicroUsdPerAccount: 9_000 })
    expect(applyOverride(limits, {})).toEqual(limits)
    expect(applyOverride(limits, { secondsPerDayPerAccount: 99 })).toEqual(limits)
    expect(limits).toEqual(frozen)
    expect(applyOverride(dictationLimits, { secondsPerDayPerAccount: 120, draftsPerMonth: 9 }))
      .toEqual({ secondsPerDayPerAccount: 120, secondsPerDayTotal: 300 })
  })

  it('checkOverride: up to the parsed factor times the base, any lower value, nothing else', () => {
    expect(checkOverride({}, limits, dictationLimits)).toBeNull()
    expect(checkOverride({ draftsPerMonth: 8, secondsPerDayPerAccount: 240 }, limits, dictationLimits)).toBeNull()
    expect(checkOverride({ draftsPerMonth: 0 }, limits, dictationLimits)).toBeNull()
    expect(checkOverride({ draftsPerMonth: 9 }, limits, dictationLimits)).toBe('too_high')
    expect(checkOverride({ secondsPerDayPerAccount: 241 }, limits, dictationLimits)).toBe('too_high')
    expect(checkOverride({ ikSpendCapMicroUsdPerAccount: 20_001 }, limits, dictationLimits)).toBe('too_high')
    expect(checkOverride({ draftsPerMonth: -1 }, limits, dictationLimits)).toBe('bad_value')
    expect(checkOverride({ draftsPerMonth: 1.5 }, limits, dictationLimits)).toBe('bad_value')
    expect(checkOverride({ pagesPerDocument: 3 } as never, limits, dictationLimits)).toBe('bad_value')
    // Dictation off (no dictation limits): a seconds override cannot be checked, so it is refused.
    expect(checkOverride({ secondsPerDayPerAccount: 10 }, limits, null)).toBe('bad_value')
  })

  it('checkOverride and applyOverride use the parsed factor: 2x and 6x', () => {
    const two: Limits = { ...limits, overrideMaxFactor: 2 }
    expect(checkOverride({ draftsPerMonth: 4, secondsPerDayPerAccount: 120 }, two, dictationLimits)).toBeNull()
    expect(checkOverride({ draftsPerMonth: 5 }, two, dictationLimits)).toBe('too_high')
    expect(applyOverride(two, { draftsPerMonth: 100 }).draftsPerMonth).toBe(4)
    // The dictation field is judged by the dictation limits' own factor (here the default 4), not limits' 2.
    expect(checkOverride({ secondsPerDayPerAccount: 240 }, two, dictationLimits)).toBeNull()
    expect(checkOverride({ secondsPerDayPerAccount: 241 }, two, dictationLimits)).toBe('too_high')
    const twoDictation: DictationLimits = { ...dictationLimits, overrideMaxFactor: 2 }
    expect(checkOverride({ secondsPerDayPerAccount: 120 }, two, twoDictation)).toBeNull()
    expect(checkOverride({ secondsPerDayPerAccount: 121 }, two, twoDictation)).toBe('too_high')
    expect(applyOverride(twoDictation, { secondsPerDayPerAccount: 1000 }).secondsPerDayPerAccount).toBe(120)
    const six: Limits = { ...limits, overrideMaxFactor: 6 }
    expect(checkOverride({ draftsPerMonth: 12, secondsPerDayPerAccount: 240 }, six, dictationLimits)).toBeNull()
    expect(checkOverride({ secondsPerDayPerAccount: 241 }, six, dictationLimits)).toBe('too_high')
    expect(checkOverride({ draftsPerMonth: 13 }, six, dictationLimits)).toBe('too_high')
    expect(applyOverride(six, { draftsPerMonth: 100 }).draftsPerMonth).toBe(12)
    const sixDictation: DictationLimits = { ...dictationLimits, overrideMaxFactor: 6 }
    expect(checkOverride({ secondsPerDayPerAccount: 360 }, six, sixDictation)).toBeNull()
    expect(checkOverride({ secondsPerDayPerAccount: 361 }, six, sixDictation)).toBe('too_high')
    // Dictation limits carry the factor on their own path too.
    expect(applyOverride(sixDictation, { secondsPerDayPerAccount: 1000 }))
      .toEqual({ ...sixDictation, secondsPerDayPerAccount: 360 })
  })

  it('checkOverride reads the dictation cap factor from dictationLimits, the same limits the claims use (AG LOW 4)',
    () => {
      // A partly parsed pair: limits says 6x, dictationLimits carries no factor (the default 4x). The dictation claim
      // caps at 4 x base, so checkOverride must refuse above that, not accept 6x.
      const six: Limits = { ...limits, overrideMaxFactor: 6 }
      const base: DictationLimits = { secondsPerDayPerAccount: 1800, secondsPerDayTotal: 36_000 }
      expect(checkOverride({ secondsPerDayPerAccount: 7200 }, six, base)).toBeNull()
      expect(checkOverride({ secondsPerDayPerAccount: 7201 }, six, base)).toBe('too_high')
      expect(checkOverride({ secondsPerDayPerAccount: 10_800 }, six, { ...base, overrideMaxFactor: 6 })).toBeNull()
      expect(checkOverride({ secondsPerDayPerAccount: 10_801 }, six, { ...base, overrideMaxFactor: 6 })).toBe('too_high')
      // Each field takes the factor of its own parsed limits object.
      const two: Limits = { ...limits, overrideMaxFactor: 2 }
      const sixBase = { ...base, overrideMaxFactor: 6 }
      expect(checkOverride({ draftsPerMonth: 4, secondsPerDayPerAccount: 10_800 }, two, sixBase)).toBeNull()
      expect(checkOverride({ draftsPerMonth: 5, secondsPerDayPerAccount: 10_800 }, two, sixBase)).toBe('too_high')
    })

  it('lowering the factor below a stored override keeps the stored value and caps it when read', () => {
    const stored = { draftsPerMonth: 10 }
    expect(applyOverride({ ...limits, overrideMaxFactor: 6 }, stored).draftsPerMonth).toBe(10)
    expect(applyOverride({ ...limits, overrideMaxFactor: 2 }, stored).draftsPerMonth).toBe(4)
    expect(readOverride(new Map([[overrideKey(A), stored]]), A)).toEqual(stored)
  })
})

describe('claims read the override in every month, the bonus on top', () => {
  it('claim: an override of 3 drafts lets the third draft of every month pass, for that account only', () => {
    const s = store()
    s.data.set(overrideKey(A), { draftsPerMonth: 3 })
    for (const month of [JAN, FEB]) {
      s.claim(A, month, draft(M(1)))
      s.claim(A, month, draft(M(2)))
      expect(s.claim(A, month, draft(M(3)))).toMatchObject({ ok: true })
      const before = s.snapshot()
      expect(s.claim(A, month, draft(M(4)))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
      expect(s.snapshot()).toBe(before)
    }
    s.claim(B, JAN, draft(M(1)))
    s.claim(B, JAN, draft(M(2)))
    expect(s.claim(B, JAN, draft(M(3)))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('claim: effective = override + bonus', () => {
    const s = store()
    s.data.set(overrideKey(A), { draftsPerMonth: 3 })
    s.data.set(bonusKey(JAN, A), { drafts: 1, summaryReview: 0, ikMicroUsd: 0 })
    for (let i = 1; i <= 4; i++) expect(s.claim(A, JAN, draft(M(i)))).toMatchObject({ ok: true })
    expect(s.claim(A, JAN, draft(M(5)))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('a stored override is clamped to 4 x the base a claim now sees: 400 under base 100, base cut to 50, the claim sees 200 (AF-3, Opus M3)', () => {
    const s = store()
    // Stored while the base was 100 (400 = 4 x 100); the owner then lowers the base to 50.
    s.data.set(overrideKey(A), { draftsPerMonth: 400 })
    const low: Limits = { ...limits, draftsPerMonth: 50, modelSpendCeilingMicroUsd: 1_000_000 }
    expect(applyOverride(low, { draftsPerMonth: 400 }).draftsPerMonth).toBe(200)
    const uid = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-${n.toString(16).padStart(12, '0')}`
    for (let i = 1; i <= 200; i += 1) expect(s.claim(A, JAN, draft(uid(i)), low)).toMatchObject({ ok: true })
    expect(s.claim(A, JAN, draft(uid(201)), low)).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    // Dictation is clamped the same way: 400 s stored under 100 s/day is 200 today, not 400.
    expect(applyOverride({ secondsPerDayPerAccount: 50, secondsPerDayTotal: 10_000 }, { secondsPerDayPerAccount: 400 }))
      .toEqual({ secondsPerDayPerAccount: 200, secondsPerDayTotal: 10_000 })
  })

  it('claim: an override of 0 refuses the first draft; the ceiling still binds above an override', () => {
    const s = store()
    s.data.set(overrideKey(A), { draftsPerMonth: 0 })
    expect(s.claim(A, JAN, draft(M(1)))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('claimIk and claimDoc read the override too, and every claim names the key', () => {
    const s = store()
    s.data.set(overrideKey(A), { ikSpendCapMicroUsdPerAccount: 1_000, summaryReviewPerMonth: 0 })
    expect(s.claimIk(A, JAN, 1_500)).toMatchObject({ ok: false })
    expect(s.claimIk(B, JAN, 1_500)).toMatchObject({ ok: true })
    expect(s.claimDoc(A, JAN, DOC(1))).toMatchObject({ ok: false })
    expect(ledgerKeys({ op: 'claim', account: A, month: JAN, need: draft(M(1)), limits, reservationId: 'r' }))
      .toContain(overrideKey(A))
    expect(ledgerKeys({ op: 'claimIk', account: A, month: JAN, microUsd: 1, limits, reservationId: 'r' }))
      .toContain(overrideKey(A))
  })

  it('an unreadable override makes the claim throw and write nothing', () => {
    const s = store()
    s.data.set(overrideKey(A), 'garbage')
    const before = s.snapshot()
    expect(() => s.claim(A, JAN, draft(M(1)))).toThrow(/unreadable/)
    expect(s.snapshot()).toBe(before)
  })
})

// Piece AL-1: the dictation claims read the same override key (secondsPerDayPerAccount only; the day total binds).
describe('dictation reads the override: secondsPerDayPerAccount, the day total still binds (AL-1)', () => {
  const DAY = '2030-01-15'
  const dictLimits: DictationLimits = { secondsPerDayPerAccount: 60, secondsPerDayTotal: 150 }
  const NOW = 1_000_000

  function dictationStore() {
    const data = new Map<string, unknown>()
    let n = 0
    const run = <O extends DictationLedgerOp>(op: O): DictationLedgerResults[O['op']] => {
      const values = new Map<string, unknown>()
      for (const key of dictationLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
      const applied = applyDictationLedgerOp(values, op)
      for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
      return applied.result
    }
    return {
      data,
      claim: (account: string, seconds: number): DictationLedgerResults['claimDictation'] =>
        run({ op: 'claimDictation', account, day: DAY, seconds, limits: dictLimits, claimId: `c${++n}`, nowMs: NOW }),
      left: (account: string): DictationLedgerResults['dictationLeft'] =>
        run({ op: 'dictationLeft', account, day: DAY, limits: dictLimits, nowMs: NOW }),
    }
  }

  it('claimDictation and dictationLeft name the override key', () => {
    expect(dictationLedgerKeys({ op: 'claimDictation', account: A, day: DAY, seconds: 1, limits: dictLimits,
      claimId: 'c1', nowMs: NOW })).toContain(overrideKey(A))
    expect(dictationLedgerKeys({ op: 'dictationLeft', account: A, day: DAY, limits: dictLimits, nowMs: NOW }))
      .toContain(overrideKey(A))
  })

  it('an override raises the account limit for dictationLeft and claimDictation; the day total still binds', () => {
    const s = dictationStore()
    s.data.set(overrideKey(A), { secondsPerDayPerAccount: 120 })
    expect(s.left(A)).toBe(120)
    expect(s.left(B)).toBe(60)
    expect(s.claim(A, 100)).toMatchObject({ ok: true })
    expect(s.left(A)).toBe(20)
    expect(s.claim(A, 21)).toMatchObject({ ok: false })
    expect(s.claim(B, 50)).toMatchObject({ ok: true })
    // The day total (150) binds over all accounts: A's override leaves 20 of its own, but none of the day.
    expect(s.left(A)).toBe(0)
    expect(s.claim(A, 1)).toMatchObject({ ok: false })
  })

  it('the day bonus is added on top of the override, and an unreadable override throws', () => {
    const s = dictationStore()
    s.data.set(overrideKey(A), { secondsPerDayPerAccount: 120 })
    s.data.set(dictationBonusKey(DAY, A), 30)
    expect(s.left(A)).toBe(150)
    s.data.set(overrideKey(B), 'garbage')
    expect(() => s.left(B)).toThrow(/unreadable/)
    expect(() => s.claim(B, 1)).toThrow(/unreadable/)
  })
})


describe('admin off: stored overrides are inert on every claim path (AF-1)', () => {
  const off = withAdminSwitch(limits, false)
  const on = withAdminSwitch(limits, true)
  const dictLimits: DictationLimits = { secondsPerDayPerAccount: 60, secondsPerDayTotal: 300 }
  const dictOff = withAdminSwitch(dictLimits, false)

  function dictationStore(atLimits: DictationLimits) {
    const data = new Map<string, unknown>()
    let n = 0
    const run = <O extends DictationLedgerOp>(op: O): DictationLedgerResults[O['op']] => {
      const values = new Map<string, unknown>()
      for (const key of dictationLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
      const applied = applyDictationLedgerOp(values, op)
      for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
      return applied.result
    }
    return {
      data,
      claim: (seconds: number): DictationLedgerResults['claimDictation'] =>
        run({ op: 'claimDictation', account: A, day: JAN + '-15', seconds, limits: atLimits, claimId: `c${++n}`, nowMs: 1_000_000 }),
      left: (): DictationLedgerResults['dictationLeft'] =>
        run({ op: 'dictationLeft', account: A, day: JAN + '-15', limits: atLimits, nowMs: 1_000_000 }),
    }
  }

  it('with admin off a stored {draftsPerMonth: 0} does not refuse a claim; the plan base stands', () => {
    const s = store()
    s.data.set(overrideKey(A), { draftsPerMonth: 0 })
    expect(s.claim(A, JAN, draft(M(1)), off).ok).toBe(true)
    expect(s.claim(A, JAN, draft(M(2)), off).ok).toBe(true)
    expect(s.claim(A, JAN, draft(M(3)), off).ok).toBe(false)
    // Admin on, or no switch at all (the default on the admin screen), still applies the stored override.
    expect(s.claim(A, JAN, draft(M(4)), on).ok).toBe(false)
    expect(s.claim(A, JAN, draft(M(5)), on).ok).toBe(false)
  })

  it('claimIk, claimDoc and the dictation claim and left ignore stored overrides with admin off', () => {
    const s = store()
    s.data.set(overrideKey(A), { ikSpendCapMicroUsdPerAccount: 0, summaryReviewPerMonth: 0 })
    expect(s.claimIk(A, JAN, 100, off).ok).toBe(true)
    expect(s.claimIk(A, JAN, 100, on).ok).toBe(false)
    expect(s.claimDoc(A, JAN, DOC(1), off).ok).toBe(true)
    expect(s.claimDoc(A, JAN, DOC(2), on).ok).toBe(false)

    const dOn = dictationStore(dictLimits)
    dOn.data.set(overrideKey(A), { secondsPerDayPerAccount: 0 })
    expect(dOn.left()).toBe(0)
    expect(dOn.claim(1).ok).toBe(false)

    const dOff = dictationStore(dictOff)
    dOff.data.set(overrideKey(A), { secondsPerDayPerAccount: 0 })
    expect(dOff.left()).toBe(60)
    expect(dOff.claim(60).ok).toBe(true)
  })

  it('an unreadable stored override is ignored while the admin is off', () => {
    const s = store()
    s.data.set(overrideKey(A), 'garbage')
    expect(s.claim(A, JAN, draft(M(1)), off).ok).toBe(true)
    expect(s.claimIk(A, JAN, 100, off).ok).toBe(true)
    // AG M1: the document and reading claim does not even read it while the admin is off.
    expect(s.claimDoc(A, JAN, DOC(1), off).ok).toBe(true)
    expect(() => s.claim(A, JAN, draft(M(2)), on)).toThrow(/unreadable/)
    const d = dictationStore(dictOff)
    d.data.set(overrideKey(A), 'garbage')
    expect(d.left()).toBe(60)
    expect(d.claim(1).ok).toBe(true)
  })
})
