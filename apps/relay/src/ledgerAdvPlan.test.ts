// Admin page: one advocate's own drafting-period values (ledgerAdvPlan.ts), pure over a Map. Made-up data only.
import { describe, expect, it } from 'vitest'
import { PERIOD_BOUNDS, PERIOD_DEFAULTS } from '@arzi/core/period'
import type { PeriodPlan } from '@arzi/core/period'
import { advPlanKey, readAdvPlan, setAdvPlan } from './ledgerAdvPlan'
import type { PlanChange } from './ledgerAdvPlan'

const A = 'sub-1001'
const B = 'sub-1002'
const DEFAULTS: PeriodPlan = {
  microUsd: 5_000_000, drafts: 40, days: 20, perDocumentMicroUsd: 400_000, perHourMicroUsd: 300_000,
  perDayMicroUsd: 800_000, draftsPerDay: 6, autoRenew: false,
}
const stored = (plan: Partial<PeriodPlan>) => ({ v: 1 as const, ...plan })
const valuesOf = (raw: unknown, account = A) => new Map<string, unknown>([[advPlanKey(account), raw]])

describe('ledgerAdvPlan key and reader', () => {
  it('the key is advPlan:<account>', () => {
    expect(advPlanKey(A)).toBe('advPlan:sub-1001')
  })

  it('missing reads as {}; stored own values are read field by field for that account only', () => {
    expect(readAdvPlan(new Map(), A)).toEqual({})
    const values = new Map<string, unknown>([
      [advPlanKey(A), stored({ microUsd: 0, drafts: 999, autoRenew: true })],
      [advPlanKey(B), stored({ days: 1 })],
    ])
    expect(readAdvPlan(values, A)).toEqual({ microUsd: 0, drafts: 999, autoRenew: true })
    expect(readAdvPlan(values, B)).toEqual({ days: 1 })
    expect(readAdvPlan(values, 'sub-9999')).toEqual({})
  })

  it('a stored value with only { v: 1 } reads as {}', () => {
    expect(readAdvPlan(valuesOf({ v: 1 }), A)).toEqual({})
  })

  it('a damaged value or an unknown field throws instead of reading as none', () => {
    const bad: unknown[] = [
      'garbage', null, [], 7, {}, { microUsd: 5 },
      { v: 2, microUsd: 5 }, { v: '1', microUsd: 5 }, { v: 1, extra: 5 }, { v: 1, rule: 'on' },
      { v: 1, microUsd: -1 }, { v: 1, microUsd: 1.5 }, { v: 1, microUsd: '5' },
      { v: 1, microUsd: Number.MAX_SAFE_INTEGER + 1 }, { v: 1, microUsd: NaN }, { v: 1, microUsd: Infinity },
      { v: 1, drafts: -1 }, { v: 1, drafts: 1001 }, { v: 1, drafts: 0.5 },
      { v: 1, days: 367 }, { v: 1, autoRenew: 'true' }, { v: 1, autoRenew: 1 },
    ]
    for (const value of bad) {
      expect(() => readAdvPlan(valuesOf(value), A), JSON.stringify(value)).toThrow(/unreadable/)
    }
  })

  it('reads the bounds exactly: 0 and the min and max are valid, outside them is damaged', () => {
    const valid: Partial<PeriodPlan>[] = [
      { microUsd: 0 }, { microUsd: 1 }, { microUsd: Number.MAX_SAFE_INTEGER },
      { drafts: 0 }, { drafts: 1 }, { drafts: 1000 },
      { days: 0 }, { days: 1 }, { days: 366 },
      { perDocumentMicroUsd: 0 }, { perDocumentMicroUsd: 1 },
      { perHourMicroUsd: 0 }, { perHourMicroUsd: Number.MAX_SAFE_INTEGER },
      { perDayMicroUsd: 0 }, { perDayMicroUsd: 1 },
      { draftsPerDay: 0 }, { draftsPerDay: 1 }, { draftsPerDay: 1000 },
      { autoRenew: true }, { autoRenew: false },
    ]
    for (const plan of valid) {
      expect(readAdvPlan(valuesOf(stored(plan)), A), JSON.stringify(plan)).toEqual(plan)
    }
  })
})

describe('ledgerAdvPlan setAdvPlan', () => {
  it('sets own values in one writes map under advPlan:<account> with v: 1', () => {
    const result = setAdvPlan(new Map(), A, { microUsd: 250_000, drafts: 3, autoRenew: true }, DEFAULTS)
    expect(result).toEqual({
      ok: true, plan: { microUsd: 250_000, drafts: 3, autoRenew: true },
      writes: new Map([[advPlanKey(A), { v: 1, microUsd: 250_000, drafts: 3, autoRenew: true }]]),
    })
  })

  it('null takes a value back to the default; the other own values stay', () => {
    const values = valuesOf(stored({ microUsd: 250_000, drafts: 3 }))
    const result = setAdvPlan(values, A, { microUsd: null }, DEFAULTS)
    expect(result).toEqual({
      ok: true, plan: { drafts: 3 },
      writes: new Map([[advPlanKey(A), { v: 1, drafts: 3 }]]),
    })
  })

  it('when nothing own is left the stored value becomes { v: 1 }', () => {
    const values = valuesOf(stored({ days: 12 }))
    const result = setAdvPlan(values, A, { days: null }, DEFAULTS)
    expect(result).toEqual({ ok: true, plan: {}, writes: new Map([[advPlanKey(A), { v: 1 }]]) })
    // The same from a change whose fields are all null.
    const both = valuesOf(stored({ microUsd: 9, autoRenew: true }))
    expect(setAdvPlan(both, A, { microUsd: null, autoRenew: null }, DEFAULTS)).toEqual({
      ok: true, plan: {}, writes: new Map([[advPlanKey(A), { v: 1 }]]),
    })
  })

  it('0 is no limit of this kind and is stored as 0', () => {
    const result = setAdvPlan(new Map(), A, { microUsd: 0, drafts: 0, days: 0, draftsPerDay: 0 }, DEFAULTS)
    // All three of microUsd, drafts and days at 0 at once is refused; a single 0 is accepted.
    expect(result).toEqual({ ok: false, reason: 'bad_request' })
    const one = setAdvPlan(new Map(), A, { drafts: 0, days: 4 }, DEFAULTS)
    expect(one).toEqual({
      ok: true, plan: { drafts: 0, days: 4 }, writes: new Map([[advPlanKey(A), { v: 1, drafts: 0, days: 4 }]]),
    })
  })

  it('every whole-number field accepts 0, 1 and its maximum, and one past either end is refused', () => {
    for (const field of Object.keys(PERIOD_BOUNDS) as (keyof typeof PERIOD_BOUNDS)[]) {
      const [min, max] = PERIOD_BOUNDS[field]
      expect(min).toBe(1)
      // Exactly at the minimum, one below it (0, the no-limit value), and one below zero.
      for (const value of [max - 1, max, 0, min]) {
        const result = setAdvPlan(new Map(), A, { [field]: value }, DEFAULTS)
        expect(result.ok, `${field}=${String(value)}`).toBe(true)
      }
      // One above the maximum, and one below zero.
      for (const value of [max + 1, -1]) {
        expect(setAdvPlan(new Map(), A, { [field]: value }, DEFAULTS), `${field}=${String(value)}`)
          .toEqual({ ok: false, reason: 'bad_request' })
      }
      for (const value of [1.5, '5', true, undefined, Number.MAX_SAFE_INTEGER + 1]) {
        expect(setAdvPlan(new Map(), A, { [field]: value } as PlanChange, DEFAULTS),
          `${field}=${String(value)}`).toEqual({ ok: false, reason: 'bad_request' })
      }
    }
  })

  it('autoRenew is true or false, nothing else', () => {
    for (const value of [true, false]) {
      const result = setAdvPlan(new Map(), A, { autoRenew: value }, DEFAULTS)
      expect(result).toEqual({
        ok: true, plan: { autoRenew: value }, writes: new Map([[advPlanKey(A), { v: 1, autoRenew: value }]]),
      })
    }
    for (const value of ['true', 1, 0, null as never, undefined, {}]) {
      if (value === null) continue // null takes the field back to the default (covered above)
      expect(setAdvPlan(new Map(), A, { autoRenew: value } as PlanChange, DEFAULTS))
        .toEqual({ ok: false, reason: 'bad_request' })
    }
  })

  it('an unknown field or a non-object change is refused and writes nothing', () => {
    const values = valuesOf(stored({ drafts: 3 }))
    const bads: unknown[] = [
      { rule: 'on' }, { extra: 1 }, { drafts: 4, unknown: null }, { v: 1 },
      'drafts', 5, null, [], undefined,
    ]
    for (const change of bads) {
      expect(setAdvPlan(values, A, change as PlanChange, DEFAULTS), JSON.stringify(change))
        .toEqual({ ok: false, reason: 'bad_request' })
    }
  })

  it('no change writes nothing', () => {
    const empty = setAdvPlan(new Map(), A, {}, DEFAULTS)
    expect(empty).toEqual({ ok: true, plan: {}, writes: new Map() })
    const values = valuesOf(stored({ drafts: 3 }))
    const same = setAdvPlan(values, A, {}, DEFAULTS)
    expect(same).toEqual({ ok: true, plan: { drafts: 3 }, writes: new Map() })
    // Setting a field to the value it already has is no change either.
    expect(setAdvPlan(values, A, { drafts: 3 }, DEFAULTS))
      .toEqual({ ok: true, plan: { drafts: 3 }, writes: new Map() })
    // Removing a value that was never own is no change either.
    expect(setAdvPlan(new Map(), A, { drafts: null }, DEFAULTS))
      .toEqual({ ok: true, plan: {}, writes: new Map() })
  })

  it('refused when microUsd, drafts and days would all be 0 after the defaults are filled in', () => {
    // Exactly: all three 0 is refused.
    expect(setAdvPlan(new Map(), A, { microUsd: 0, drafts: 0, days: 0 }, DEFAULTS))
      .toEqual({ ok: false, reason: 'bad_request' })
    // One above zero (or a nonzero default) for any one of them is accepted.
    for (const change of [
      { microUsd: 0, drafts: 0, days: 1 },
      { microUsd: 0, drafts: 1, days: 0 },
      { microUsd: 1, drafts: 0, days: 0 },
    ]) {
      expect(setAdvPlan(new Map(), A, change, DEFAULTS).ok, JSON.stringify(change)).toBe(true)
    }
    // The defaults fill a field the change leaves out: own two at 0, default for the third at 0 is refused.
    const zeroDays: PeriodPlan = { ...DEFAULTS, days: 0 }
    expect(setAdvPlan(new Map(), A, { microUsd: 0, drafts: 0 }, zeroDays))
      .toEqual({ ok: false, reason: 'bad_request' })
    // One above that default (days 1) is accepted.
    expect(setAdvPlan(new Map(), A, { microUsd: 0, drafts: 0 }, { ...DEFAULTS, days: 1 }).ok).toBe(true)
    // An own value already stored counts too: setting the last two to 0 while days is own 0 is refused.
    const values = valuesOf(stored({ days: 0 }))
    expect(setAdvPlan(values, A, { microUsd: 0, drafts: 0 }, DEFAULTS))
      .toEqual({ ok: false, reason: 'bad_request' })
    // Nulling one of them back to a nonzero default lifts the refusal.
    expect(setAdvPlan(values, A, { microUsd: 0, drafts: 0, days: null }, DEFAULTS).ok).toBe(true)
    // PERIOD_DEFAULTS itself is accepted as the defaults argument.
    expect(setAdvPlan(new Map(), A, { microUsd: 1 }, PERIOD_DEFAULTS).ok).toBe(true)
  })

  it('a refused change never writes, and values passed in are never changed', () => {
    const raw = stored({ drafts: 3 })
    const values = valuesOf(raw)
    expect(setAdvPlan(values, A, { drafts: 0, microUsd: 0, days: 0 }, DEFAULTS))
      .toEqual({ ok: false, reason: 'bad_request' })
    expect(values.get(advPlanKey(A))).toBe(raw)
    const result = setAdvPlan(values, A, { drafts: 4 }, DEFAULTS)
    expect(result.ok).toBe(true)
    // The reader still sees the stored value; only the writes map carries the change.
    expect(readAdvPlan(values, A)).toEqual({ drafts: 3 })
    expect(values.size).toBe(1)
  })

  it('a damaged stored value throws on set too, never reads as none and silently resets', () => {
    for (const bad of [{ v: 1, drafts: -1 }, { v: 1, extra: 5 }, { v: 2 }, 'garbage']) {
      const values = valuesOf(bad)
      expect(() => setAdvPlan(values, A, { drafts: 3 }, DEFAULTS), JSON.stringify(bad)).toThrow(/unreadable/)
    }
  })
})
