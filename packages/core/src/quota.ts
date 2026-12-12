import type {
  CostMicroUsdFn,
  EmptyUsageFn,
  EvaluateQuotaFn,
  IkSpendCheckFn,
  MonthKeyFn,
  ParseLimitsFn,
  UsageSnapshotFn,
} from './signatures'
import type { Limits, UsageCounter } from './types'

const MICRO_UNITS_PER_USD = 1_000_000

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** Month key in UTC, so a draft filed near midnight lands in the same month for everybody. */
export const monthKey: MonthKeyFn = (now) => {
  if (Number.isNaN(now.getTime())) throw new Error('invalid date')
  return `${String(now.getUTCFullYear())}-${pad2(now.getUTCMonth() + 1)}`
}

/** A limit is a whole, non-negative number. Zero is allowed and means "none". */
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

function readLimit(source: Record<string, unknown>, field: keyof Limits): number {
  const value = source[field]
  if (!isCount(value)) throw new Error(`invalid limits: ${field}`)
  return value
}

/** Parses the limits JSON. Every field is required: no defaults hide a broken config. */
export const parseLimits: ParseLimitsFn = (raw) => {
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    throw new Error('invalid limits: not JSON')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('invalid limits: not an object')
  }
  const source = value as Record<string, unknown>
  return {
    draftsPerMonth: readLimit(source, 'draftsPerMonth'),
    summaryReviewPerMonth: readLimit(source, 'summaryReviewPerMonth'),
    pagesPerDocument: readLimit(source, 'pagesPerDocument'),
    followUpsPerDocument: readLimit(source, 'followUpsPerDocument'),
    followUpWarnRemaining: readLimit(source, 'followUpWarnRemaining'),
    modelSpendCeilingMicroUsd: readLimit(source, 'modelSpendCeilingMicroUsd'),
    ikSpendCapMicroUsdPerAccount: readLimit(source, 'ikSpendCapMicroUsdPerAccount'),
  }
}

export const emptyUsage: EmptyUsageFn = (month) => ({
  month,
  draftMatterIds: [],
  summaryReview: 0,
  ikSpendMicroUsd: 0,
})

const counter = (used: number, limit: number): UsageCounter => ({
  used,
  limit,
  remaining: Math.max(0, limit - used),
})

/**
 * Counters for the usage meter. `used` is the true count, so an overrun stays
 * visible; `remaining` never goes below zero.
 */
export const usageSnapshot: UsageSnapshotFn = (record, limits) => ({
  month: record.month,
  drafts: counter(new Set(record.draftMatterIds).size, limits.draftsPerMonth),
  summaryReview: counter(record.summaryReview, limits.summaryReviewPerMonth),
})

/**
 * Decides whether one more metered call may run, judging the per-account counts
 * only. Model spend is the relay's UsageLedger's job: it reserves before a call
 * and settles afterwards, so nothing here looks at spend.
 */
export const evaluateQuota: EvaluateQuotaFn = ({ kind, matterId, record, limits }) => {
  switch (kind) {
    case 'draft': {
      if (matterId === undefined || matterId.length === 0) {
        throw new Error('draft quota check needs a matterId')
      }
      // Re-drafting a matter already counted this month costs no new allowance.
      const counted = new Set(record.draftMatterIds).size
      const known = record.draftMatterIds.includes(matterId)
      if (!known && counted >= limits.draftsPerMonth) return { ok: false, reason: 'quota_exceeded' }
      return { ok: true, countsNew: !known }
    }
    case 'summaryReview': {
      if (record.summaryReview >= limits.summaryReviewPerMonth) {
        return { ok: false, reason: 'quota_exceeded' }
      }
      // Every review is a new unit of the allowance, unlike a re-draft of a known matter.
      return { ok: true, countsNew: true }
    }
    default: {
      const unexpected: never = kind
      throw new Error(`unknown usage kind: ${String(unexpected)}`)
    }
  }
}

/**
 * Caps Indian Kanoon lookups per account per month. A cap of 0 turns them off: everything is refused, also a
 * free lookup. Otherwise spent + amount must stay inside the cap, and a total that would leave the safe
 * integer range is past any ceiling, so it is refused too.
 */
export const ikSpendCheck: IkSpendCheckFn = (record, limits, costMicroUsd) => {
  if (limits.ikSpendCapMicroUsdPerAccount === 0) return { ok: false, reason: 'ik_cap_reached' }
  const total = record.ikSpendMicroUsd + costMicroUsd
  if (!Number.isSafeInteger(total)) return { ok: false, reason: 'ik_cap_reached' }
  return total > limits.ikSpendCapMicroUsdPerAccount
    ? { ok: false, reason: 'ik_cap_reached' }
    : { ok: true, countsNew: false }
}

/**
 * Cost in micro-USD, rounded up so a reservation never undershoots.
 *
 * Tokens times USD per million tokens is already micro-USD: (tokens / 1e6) USD
 * times 1e6. The rounding to six decimals drops binary-float noise that would
 * otherwise push the ceiling up by one micro-USD.
 */
export const costMicroUsd: CostMicroUsdFn = (usage, price) => {
  const total = usage.inputTokens * price.inputUsdPerMTok + usage.outputTokens * price.outputUsdPerMTok
  if (!Number.isFinite(total) || total < 0) throw new Error('invalid cost input')
  return Math.ceil(Math.round(total * MICRO_UNITS_PER_USD) / MICRO_UNITS_PER_USD)
}
