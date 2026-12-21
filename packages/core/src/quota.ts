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
import { OVERRIDE_ACCOUNTS_MAX, OVERRIDE_MAX_FACTOR } from './apiAdminLater'
import { parseDraftPeriod } from './period'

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

/**
 * The owner's Indian Kanoon amount for all accounts together. Unlike every other limit, a MISSING field is not a
 * broken config: a relay that started before the field existed keeps its other limits. Missing is 0, and 0 means no
 * lookups at all, never "no limit". A value that is there but damaged is refused like the other limits.
 */
function readTotalLimit(source: Record<string, unknown>): number {
  const value = source.ikSpendCapMicroUsdTotal
  if (value === undefined) return 0
  if (!isCount(value)) throw new Error('invalid limits: ikSpendCapMicroUsdTotal')
  return value
}

/**
 * The admin override setting: missing keeps today's default, a present value must be a whole number inside
 * [min, max]. Anything else refuses the whole limits JSON like every other damaged field.
 */
function readOverrideSetting(source: Record<string, unknown>, field: 'overrideMaxFactor' | 'overrideAccountsMax',
  min: number, max: number, fallback: number): number {
  const value = source[field]
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`invalid limits: ${field}`)
  }
  return value
}

/** An optional whole number of at least `min`. Missing leaves the field out; damaged refuses the whole limits JSON. */
function readOptional(source: Record<string, unknown>, min: number,
  field: 'modelSpendCeilingMaxMicroUsd' | 'ikSpendCapMaxMicroUsdTotal' | 'microUsdPerRupee'): Partial<Limits> {
  const value = source[field]
  if (value === undefined) return {}
  if (!isCount(value) || !Number.isSafeInteger(value) || value < min) throw new Error(`invalid limits: ${field}`)
  return { [field]: value }
}

/**
 * Parses the limits JSON. Every required field must be there: no defaults hide a broken config. The two dictation
 * fields are read by parseDictationLimits in dictationConfig.ts, so a limits JSON with or without them works here.
 * The two admin override settings (overrideMaxFactor, overrideAccountsMax) are optional: missing keeps the
 * defaults 4 and 25; a present value must be a whole number (factor 1 to 20, accounts 1 to 500).
 */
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
  const draftPeriod = parseDraftPeriod(source.draftPeriod)
  return {
    draftsPerMonth: readLimit(source, 'draftsPerMonth'),
    summaryReviewPerMonth: readLimit(source, 'summaryReviewPerMonth'),
    pagesPerDocument: readLimit(source, 'pagesPerDocument'),
    followUpsPerDocument: readLimit(source, 'followUpsPerDocument'),
    followUpWarnRemaining: readLimit(source, 'followUpWarnRemaining'),
    modelSpendCeilingMicroUsd: readLimit(source, 'modelSpendCeilingMicroUsd'),
    ikSpendCapMicroUsdPerAccount: readLimit(source, 'ikSpendCapMicroUsdPerAccount'),
    ikSpendCapMicroUsdTotal: readTotalLimit(source),
    overrideMaxFactor: readOverrideSetting(source, 'overrideMaxFactor', 1, 20, OVERRIDE_MAX_FACTOR),
    overrideAccountsMax: readOverrideSetting(source, 'overrideAccountsMax', 1, 500, OVERRIDE_ACCOUNTS_MAX),
    ...readOptional(source, 0, 'modelSpendCeilingMaxMicroUsd'),
    ...readOptional(source, 0, 'ikSpendCapMaxMicroUsdTotal'),
    ...readOptional(source, 1, 'microUsdPerRupee'),
    ...(draftPeriod === undefined ? {} : { draftPeriod }),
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
 * integer range is past any ceiling, so it is refused too. The owner's amount for ALL accounts together is a
 * second cap, kept with the month's total by the ledger (ikTotalSpendFits below).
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
 * The owner's Indian Kanoon amount for one month over every account: 0 or a missing field refuses every lookup,
 * also a free one, and a reservation is granted only when spent + cost stays inside it. `spent` is the month's
 * total over all accounts, reserved plus settled. A sum past the safe integer range is past any amount, so it is
 * refused too.
 */
export const ikTotalSpendFits = (spent: number, limits: Limits, costMicroUsd: number): boolean => {
  const cap = limits.ikSpendCapMicroUsdTotal ?? 0
  if (cap === 0) return false
  const total = spent + costMicroUsd
  return Number.isSafeInteger(total) && total <= cap
}

/** A price as it is written in decimal: digits, then how many of them are past the point. */
const DECIMAL = /^(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/

const ZERO = BigInt(0)
const ONE = BigInt(1)
const TEN = BigInt(10)
const MAX_EXACT_MICRO_USD = BigInt(Number.MAX_SAFE_INTEGER)

interface PriceTerm { count: bigint; units: bigint; scale: number }

/**
 * One price read as the decimal it is, as units / 10^scale: no binary fraction is involved, so 0.07 and
 * 0.000003 are exactly the numbers the config holds. A price that is not a decimal at all is a broken config.
 */
function priceTerm(count: number, price: number): PriceTerm {
  const valid = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
  if (!valid || typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
    throw new Error('invalid cost input')
  }
  const match = DECIMAL.exec(String(price))
  if (match === null) throw new Error('invalid cost input')
  const [, whole = '0', fraction = '', exponent = '0'] = match
  return { count: BigInt(count), units: BigInt(whole + fraction), scale: fraction.length - Number(exponent) }
}

/**
 * Cost in micro-USD, rounded up so a reservation never undershoots.
 *
 * Tokens times USD per million tokens is already micro-USD: (tokens / 1e6) USD times 1e6. The arithmetic is
 * exact, on whole numbers, because a price with six decimals is a whole number of millionths and the rounding
 * up happens once, on the sum: 100 tokens at 0.07 USD per million is exactly 7 micro-USD, not 7.000000000000001,
 * and 1.0000001 rounds up to 2.
 */
export const costMicroUsd: CostMicroUsdFn = (usage, price) => {
  const terms = [
    priceTerm(usage.inputTokens, price.inputUsdPerMTok),
    priceTerm(usage.outputTokens, price.outputUsdPerMTok),
  ]
  const scale = Math.max(0, ...terms.map((term) => term.scale))
  let total = ZERO
  for (const term of terms) {
    // Bring every term to the same number of decimal places, then add them as whole numbers.
    total += term.count * term.units * TEN ** BigInt(scale - term.scale)
  }
  const divisor = TEN ** BigInt(scale)
  const microUsd = divisor === ONE ? total : (total + divisor - ONE) / divisor
  if (microUsd > MAX_EXACT_MICRO_USD) throw new Error('cost is past the largest exact whole number of micro-USD')
  return Number(microUsd)
}

/** A number read as the decimal it is written as, as units / 10^scale. Nothing is lost to a binary fraction. */
function decimalUnits(value: unknown, what: string): { units: bigint; scale: number } {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(what)
  const match = DECIMAL.exec(String(value))
  if (match === null) throw new Error(what)
  const [, whole = '0', fraction = '', exponent = '0'] = match
  return { units: BigInt(whole + fraction), scale: fraction.length - Number(exponent) }
}

/**
 * Rupees to micro-USD at ONE rate the caller gives: how many micro-USD one rupee is worth. The owner converts his
 * own amounts, so no rate, amount or price of his lives in this repository.
 *
 * 'limit' rounds DOWN, 'price' rounds UP. Together they keep the promise the owner's amount makes: if every price
 * is rounded up, then any number of calls whose prices add up to the limit in micro-USD cost at most that many
 * micro-USD, and the limit rounded down is never more rupees than he named (fractions of a rupee are not spent).
 * The arithmetic is exact, on the decimals as written, and the rounding happens once at the end.
 */
export const rupeesToMicroUsd = (rupees: number, microUsdPerRupee: number, rounding: 'limit' | 'price'): number => {
  if (rounding !== 'limit' && rounding !== 'price') throw new Error('invalid rounding')
  const amount = decimalUnits(rupees, 'invalid rupees')
  const rate = decimalUnits(microUsdPerRupee, 'invalid rate')
  let product = amount.units * rate.units
  let scale = amount.scale + rate.scale
  // A whole number of units with a negative scale is simply multiplied out, so the divisor is a power of ten.
  if (scale < 0) {
    product *= TEN ** BigInt(-scale)
    scale = 0
  }
  const divisor = TEN ** BigInt(scale)
  const microUsd = rounding === 'price' ? (product + divisor - ONE) / divisor : product / divisor
  if (microUsd > MAX_EXACT_MICRO_USD) throw new Error('amount is past the largest exact whole number of micro-USD')
  return Number(microUsd)
}
