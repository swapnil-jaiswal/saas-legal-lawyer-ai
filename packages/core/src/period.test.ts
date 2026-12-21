import { describe, expect, it } from 'vitest'
import type { Limits } from './types'
import { parseLimits } from './quota'
import { PAPER_KEYS_MAX, PERIOD_DEFAULTS, paperKeyOf, parseDraftPeriod, planOf, readPeriodFields } from './period'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 2_000_000,
  overrideMaxFactor: 4,
  overrideAccountsMax: 25,
}
const withPeriod = (draftPeriod: unknown): string => JSON.stringify({ ...limits, draftPeriod })

describe('LIMITS_JSON draftPeriod', () => {
  it('a limits JSON without draftPeriod parses exactly as before', () => {
    const parsed = parseLimits(JSON.stringify(limits))
    expect(parsed).toEqual(limits)
    expect('draftPeriod' in parsed).toBe(false)
  })

  it('defaults: rule off, $25, 100 drafts, 30 days, $3 a document, $2 an hour, $6 a day, 10 drafts a day, no renew', () => {
    expect(PERIOD_DEFAULTS).toEqual({
      rule: 'off', microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000,
      perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
    })
  })

  it('an empty object is completed with the defaults; given fields win', () => {
    expect(parseLimits(withPeriod({})).draftPeriod).toEqual(PERIOD_DEFAULTS)
    expect(parseLimits(withPeriod({ rule: 'on', drafts: 40, autoRenew: true, perHourMicroUsd: 1 })).draftPeriod)
      .toEqual({ ...PERIOD_DEFAULTS, rule: 'on', drafts: 40, autoRenew: true, perHourMicroUsd: 1 })
  })

  const damaged: [string, unknown][] = [
    ['draftPeriod', null], ['draftPeriod', []], ['draftPeriod', 'off'], ['draftPeriod', 5],
    ['draftPeriod.rule', { rule: 'yes' }], ['draftPeriod.rule', { rule: true }],
    ['draftPeriod.microUsd', { microUsd: 0 }], ['draftPeriod.microUsd', { microUsd: -1 }],
    ['draftPeriod.microUsd', { microUsd: 1.5 }], ['draftPeriod.microUsd', { microUsd: '25' }],
    ['draftPeriod.microUsd', { microUsd: Number.MAX_SAFE_INTEGER + 2 }],
    ['draftPeriod.drafts', { drafts: 0 }], ['draftPeriod.drafts', { drafts: 1001 }],
    ['draftPeriod.days', { days: 0 }], ['draftPeriod.days', { days: 367 }],
    ['draftPeriod.perDocumentMicroUsd', { perDocumentMicroUsd: 0 }],
    ['draftPeriod.perHourMicroUsd', { perHourMicroUsd: -5 }],
    ['draftPeriod.perDayMicroUsd', { perDayMicroUsd: 2.5 }],
    ['draftPeriod.draftsPerDay', { draftsPerDay: 0 }], ['draftPeriod.draftsPerDay', { draftsPerDay: 1001 }],
    ['draftPeriod.autoRenew', { autoRenew: 'false' }], ['draftPeriod.autoRenew', { autoRenew: 0 }],
    ['draftPeriod.dailyCap', { dailyCap: 3 }],
  ]
  it.each(damaged)('a damaged %s refuses the whole limits JSON (%j)', (field, value) => {
    expect(() => parseLimits(withPeriod(value))).toThrow(`invalid limits: ${field}`)
  })

  it('bounds are inclusive', () => {
    expect(parseDraftPeriod({ drafts: 1000, days: 366, draftsPerDay: 1, microUsd: 1 }))
      .toEqual({ ...PERIOD_DEFAULTS, drafts: 1000, days: 366, draftsPerDay: 1, microUsd: 1 })
  })

  it('a per-advocate plan takes the same fields but no rule', () => {
    expect(readPeriodFields({ drafts: 5, autoRenew: true }, false)).toEqual({ drafts: 5, autoRenew: true })
    expect(() => readPeriodFields({ rule: 'on' }, false)).toThrow('invalid limits: draftPeriod.rule')
  })

  it('planOf: per advocate over the setting over the defaults, never a rule', () => {
    expect(planOf(undefined)).toEqual({
      microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
      perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
    })
    const plan = planOf({ rule: 'on', drafts: 50, days: 10 }, { drafts: 7, autoRenew: true })
    expect(plan).toMatchObject({ drafts: 7, days: 10, autoRenew: true, microUsd: 25_000_000 })
    expect('rule' in plan).toBe(false)
  })
})

describe('paperKeyOf', () => {
  it('a draft without docType is the v1 petition; a registry id is itself', () => {
    expect(paperKeyOf({ kind: 'draft' })).toBe('petition')
    expect(paperKeyOf({ kind: 'draft', docType: 'first_appeal' })).toBe('first_appeal')
  })
  it('an unknown doc type is other', () => {
    expect(paperKeyOf({ kind: 'draft', docType: 'no_such_paper' })).toBe('other')
    expect(paperKeyOf({ kind: 'draft', docType: '' })).toBe('other')
    expect(paperKeyOf({ kind: 'draft', docType: '__proto__' })).toBe('other')
  })
  it('document work: read by task, follow-ups apart', () => {
    expect(paperKeyOf({ kind: 'doc', purpose: 'read', task: 'summary' })).toBe('summary')
    expect(paperKeyOf({ kind: 'doc', purpose: 'read', task: 'review' })).toBe('review')
    expect(paperKeyOf({ kind: 'doc', purpose: 'followup', task: 'summary' })).toBe('followup')
  })
  it('PAPER_KEYS_MAX is 40', () => { expect(PAPER_KEYS_MAX).toBe(40) })
})
