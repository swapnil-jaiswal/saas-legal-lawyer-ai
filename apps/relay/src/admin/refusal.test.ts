import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdvocateCounts, PauseFlags } from '@arzi/core/apiAdmin'
import type { RefusalInput } from '../signaturesAdmin'
import { wouldRefuse } from './refusal'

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
