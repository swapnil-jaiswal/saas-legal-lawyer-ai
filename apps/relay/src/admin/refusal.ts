// Admin page v1, piece P4: which limit would refuse an advocate's next call, per service. Counts only, no ids.
// The order is the order every claim checks: not allowed, paused, the account's own limits, then the totals.
import type { AdvocateRefusals, BonusKind, RefusedBy } from '@arzi/core/apiAdmin'
import type { RefusalInput, WouldRefuse, WouldRefuseKind } from '../signaturesAdmin'

/** counts already hold limit + bonus. totals: the month's model spend, the month's Indian Kanoon spend of all
 *  accounts and today's dictation seconds of all accounts. A dictation service with no limits configured (null)
 *  is not refused by a limit: its counters read 0 and its ceiling is shown as 0 in the overview. */
export const wouldRefuse: WouldRefuse = (input: RefusalInput): AdvocateRefusals => {
  const { allowed, paused, counts, totals, limits, dictationLimits } = input

  const drafting: RefusedBy = !allowed ? 'not_allowed'
    : paused.drafting ? 'paused'
      : counts.drafts.used >= counts.drafts.limit ? 'drafts'
        : counts.summaryReview.used >= counts.summaryReview.limit ? 'summaryReview'
          : totals.modelSpendMicroUsd >= limits.modelSpendCeilingMicroUsd ? 'modelSpend' : null

  const ik: RefusedBy = !allowed ? 'not_allowed'
    : paused.ik ? 'paused'
      : counts.ikMicroUsd.used >= counts.ikMicroUsd.limit ? 'ikAccount'
        : totals.ikSpendMicroUsd >= (limits.ikSpendCapMicroUsdTotal ?? 0) ? 'ikTotal' : null

  const dictation: RefusedBy = !allowed ? 'not_allowed'
    : paused.dictation ? 'paused'
      : dictationLimits === null ? null
        : counts.dictationSeconds.used >= counts.dictationSeconds.limit ? 'dictationAccount'
          : totals.dictationSeconds >= dictationLimits.secondsPerDayTotal ? 'dictationTotal' : null

  return { drafting, ik, dictation }
}

/**
 * Decision (fix round AF2, Fable M5 / Opus M7 / DeepSeek M2): the preview of a bonus judges only the kind being
 * given, because the relay's claims are per kind (a drafts claim never looks at summaryReview and the reverse).
 * drafts: not_allowed, paused, drafts, modelSpend. summaryReview: not_allowed, paused, summaryReview, modelSpend.
 * ikMicroUsd and dictationSeconds keep their own service's chain.
 */
export const wouldRefuseKind: WouldRefuseKind = (input: RefusalInput, kind: BonusKind): RefusedBy => {
  const { allowed, paused, counts, totals, limits, dictationLimits } = input
  if (!allowed) return 'not_allowed'
  if (kind === 'drafts') {
    return paused.drafting ? 'paused'
      : counts.drafts.used >= counts.drafts.limit ? 'drafts'
        : totals.modelSpendMicroUsd >= limits.modelSpendCeilingMicroUsd ? 'modelSpend' : null
  }
  if (kind === 'summaryReview') {
    return paused.drafting ? 'paused'
      : counts.summaryReview.used >= counts.summaryReview.limit ? 'summaryReview'
        : totals.modelSpendMicroUsd >= limits.modelSpendCeilingMicroUsd ? 'modelSpend' : null
  }
  if (kind === 'ikMicroUsd') {
    return paused.ik ? 'paused'
      : counts.ikMicroUsd.used >= counts.ikMicroUsd.limit ? 'ikAccount'
        : totals.ikSpendMicroUsd >= (limits.ikSpendCapMicroUsdTotal ?? 0) ? 'ikTotal' : null
  }
  return paused.dictation ? 'paused'
    : dictationLimits === null ? null
      : counts.dictationSeconds.used >= counts.dictationSeconds.limit ? 'dictationAccount'
        : totals.dictationSeconds >= dictationLimits.secondsPerDayTotal ? 'dictationTotal' : null
}
