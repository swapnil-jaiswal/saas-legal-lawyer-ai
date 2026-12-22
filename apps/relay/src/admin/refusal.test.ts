import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdvocateCounts, PauseFlags } from '@arzi/core/apiAdmin'
import type { RefusalInput } from '../signaturesAdmin'
import { wouldRefuse, wouldRefuseKind } from './refusal'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 600_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }

const counts = (over: Partial<AdvocateCounts> = {}): AdvocateCounts => ({
  drafts: { used: 0, limit: 10, bonus: 0 },
  summaryReview: { used: 0, limit: 15, bonus: 0 },
  ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
  dictationSeconds: { used: 0, limit: 600, bonus: 0 },
  ...over,
})
const notPaused: PauseFlags = { drafting: false, ik: false, dictation: false }

const input = (over: Partial<RefusalInput> = {}): RefusalInput => ({
  allowed: true,
  paused: notPaused,
  counts: counts(),
  totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 0, dictationSeconds: 0 },
  limits,
  dictationLimits,
  ...over,
})

describe('wouldRefuse', () => {
  it('nothing reached: every service passes (null)', () => {
    expect(wouldRefuse(input())).toEqual({ drafting: null, ik: null, dictation: null })
  })

  it('not allowed refuses every service before anything else', () => {
    const result = wouldRefuse(input({ allowed: false, paused: { drafting: true, ik: true, dictation: true } }))
    expect(result).toEqual({ drafting: 'not_allowed', ik: 'not_allowed', dictation: 'not_allowed' })
  })

  it('paused comes before the account limits', () => {
    const result = wouldRefuse(input({
      paused: { drafting: true, ik: true, dictation: true },
      counts: counts({
        drafts: { used: 10, limit: 10, bonus: 0 },
        ikMicroUsd: { used: 2_000_000, limit: 2_000_000, bonus: 0 },
        dictationSeconds: { used: 600, limit: 600, bonus: 0 },
      }),
    }))
    expect(result).toEqual({ drafting: 'paused', ik: 'paused', dictation: 'paused' })
  })

  it('the account limits before the totals; drafts before summaryReview', () => {
    expect(wouldRefuse(input({
      counts: counts({ drafts: { used: 10, limit: 10, bonus: 0 } }),
      totals: { modelSpendMicroUsd: 600_000, ikSpendMicroUsd: 0, dictationSeconds: 0 },
    })).drafting).toBe('drafts')
    expect(wouldRefuse(input({
      counts: counts({
        drafts: { used: 10, limit: 10, bonus: 0 },
        summaryReview: { used: 15, limit: 15, bonus: 0 },
      }),
    })).drafting).toBe('drafts')
    expect(wouldRefuse(input({
      counts: counts({ summaryReview: { used: 15, limit: 15, bonus: 0 } }),
      totals: { modelSpendMicroUsd: 600_000, ikSpendMicroUsd: 0, dictationSeconds: 0 },
    })).drafting).toBe('summaryReview')
  })

  it('the model ceiling of the month refuses drafting when the account limits still hold', () => {
    expect(wouldRefuse(input({ totals: { modelSpendMicroUsd: 600_000, ikSpendMicroUsd: 0, dictationSeconds: 0 } })).drafting)
      .toBe('modelSpend')
  })

  it('a bonus raises the limit: used at the base limit passes when the limit holds the bonus', () => {
    const result = wouldRefuse(input({ counts: counts({ drafts: { used: 14, limit: 15, bonus: 5 } }) }))
    expect(result.drafting).toBeNull()
  })

  it('Indian Kanoon: the account cap first, then the month total over all accounts', () => {
    expect(wouldRefuse(input({
      counts: counts({ ikMicroUsd: { used: 2_000_000, limit: 2_000_000, bonus: 0 } }),
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 10_000_000, dictationSeconds: 0 },
    })).ik).toBe('ikAccount')
    expect(wouldRefuse(input({
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 10_000_000, dictationSeconds: 0 },
    })).ik).toBe('ikTotal')
  })

  it('dictation: the account day limit then the day total over all accounts', () => {
    expect(wouldRefuse(input({
      counts: counts({ dictationSeconds: { used: 600, limit: 600, bonus: 0 } }),
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 0, dictationSeconds: 3600 },
    })).dictation).toBe('dictationAccount')
    expect(wouldRefuse(input({
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 0, dictationSeconds: 3600 },
    })).dictation).toBe('dictationTotal')
  })

  it('no dictation limits configured: dictation is not refused by a limit', () => {
    const result = wouldRefuse(input({
      dictationLimits: null,
      counts: counts({ dictationSeconds: { used: 600, limit: 0, bonus: 0 } }),
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 0, dictationSeconds: 9999 },
    }))
    expect(result.dictation).toBeNull()
  })
})

describe('wouldRefuseKind, the preview refusal of the one kind being given', () => {
  const bothUsedUp = counts({
    drafts: { used: 10, limit: 10, bonus: 0 },
    summaryReview: { used: 15, limit: 15, bonus: 0 },
    ikMicroUsd: { used: 2_000_000, limit: 2_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 600, bonus: 0 },
  })

  it('drafts checks drafts only and summaryReview checks summaryReview only', () => {
    const onlySummaryUsed = input({ counts: counts({ summaryReview: { used: 15, limit: 15, bonus: 0 } }) })
    const onlyDraftsUsed = input({ counts: counts({ drafts: { used: 10, limit: 10, bonus: 0 } }) })
    // A spent summary-review limit never blocks a drafts bonus, and a spent drafts limit never blocks summaryReview.
    expect(wouldRefuseKind(onlySummaryUsed, 'drafts')).toBeNull()
    expect(wouldRefuseKind(onlyDraftsUsed, 'summaryReview')).toBeNull()
    expect(wouldRefuseKind(input({ counts: bothUsedUp }), 'drafts')).toBe('drafts')
    expect(wouldRefuseKind(input({ counts: bothUsedUp }), 'summaryReview')).toBe('summaryReview')
  })

  it('drafts and summaryReview both still see a paused drafting service and the model ceiling', () => {
    const paused = input({ paused: { drafting: true, ik: false, dictation: false } })
    expect(wouldRefuseKind(paused, 'drafts')).toBe('paused')
    expect(wouldRefuseKind(paused, 'summaryReview')).toBe('paused')
    const spent = input({ totals: { modelSpendMicroUsd: 600_000, ikSpendMicroUsd: 0, dictationSeconds: 0 } })
    expect(wouldRefuseKind(spent, 'drafts')).toBe('modelSpend')
    expect(wouldRefuseKind(spent, 'summaryReview')).toBe('modelSpend')
  })

  it('not allowed comes first for every kind', () => {
    const off = input({ allowed: false, paused: { drafting: true, ik: true, dictation: true } })
    expect(wouldRefuseKind(off, 'drafts')).toBe('not_allowed')
    expect(wouldRefuseKind(off, 'summaryReview')).toBe('not_allowed')
    expect(wouldRefuseKind(off, 'ikMicroUsd')).toBe('not_allowed')
    expect(wouldRefuseKind(off, 'dictationSeconds')).toBe('not_allowed')
  })

  it('ik and dictation kinds keep their own chains', () => {
    expect(wouldRefuseKind(input({ counts: bothUsedUp }), 'ikMicroUsd')).toBe('ikAccount')
    expect(wouldRefuseKind(input({
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 10_000_000, dictationSeconds: 0 },
    }), 'ikMicroUsd')).toBe('ikTotal')
    expect(wouldRefuseKind(input({ counts: bothUsedUp }), 'dictationSeconds')).toBe('dictationAccount')
    expect(wouldRefuseKind(input({
      totals: { modelSpendMicroUsd: 0, ikSpendMicroUsd: 0, dictationSeconds: 3600 },
    }), 'dictationSeconds')).toBe('dictationTotal')
    expect(wouldRefuseKind(input({ dictationLimits: null }), 'dictationSeconds')).toBeNull()
  })
})

describe('wouldRefuse when the draftPeriod rule is on: drafting follows the allowance check', () => {
  const ruleOn: Limits = { ...limits, draftPeriod: { rule: 'on' } }

  it('ignores the old monthly drafts limit and uses the allowance check, on both sides of it', () => {
    // Monthly drafts at the old limit, but the allowance has room: a real draft passes now.
    const monthlyAtLimit = counts({ drafts: { used: 10, limit: 10, bonus: 0 } })
    expect(wouldRefuse(input({ limits: ruleOn, allowanceBlocked: false, counts: monthlyAtLimit })).drafting).toBeNull()
    // Monthly drafts below the old limit, but the allowance is used up: a real draft is refused.
    const monthlyBelow = counts({ drafts: { used: 2, limit: 10, bonus: 0 } })
    expect(wouldRefuse(input({ limits: ruleOn, allowanceBlocked: true, counts: monthlyBelow })).drafting).toBe('drafts')
  })

  it('the model ceiling still comes before the allowance stop, as in a draft claim', () => {
    const result = wouldRefuse(input({
      limits: ruleOn,
      allowanceBlocked: true,
      totals: { modelSpendMicroUsd: 600_000, ikSpendMicroUsd: 0, dictationSeconds: 0 },
    }))
    expect(result.drafting).toBe('modelSpend')
  })

  it('rule off: the old monthly drafts limit decides, as before', () => {
    expect(wouldRefuse(input({ allowanceBlocked: true, counts: counts({ drafts: { used: 10, limit: 10, bonus: 0 } }) })).drafting)
      .toBe('drafts')
    expect(wouldRefuse(input({ allowanceBlocked: true, counts: counts({ drafts: { used: 9, limit: 10, bonus: 0 } }) })).drafting)
      .toBeNull()
  })

  it('the preview of a drafts bonus uses the allowance check too', () => {
    expect(wouldRefuseKind(input({
      limits: ruleOn, allowanceBlocked: true, counts: counts({ drafts: { used: 2, limit: 10, bonus: 0 } }),
    }), 'drafts')).toBe('drafts')
    expect(wouldRefuseKind(input({
      limits: ruleOn, allowanceBlocked: false, counts: counts({ drafts: { used: 10, limit: 10, bonus: 0 } }),
    }), 'drafts')).toBeNull()
  })
})
