// PLAN3 3b: the largest reserve of one model call, for the admin Spending answer's `largestCallMicroUsd`.
// Pure: configured prices, input ceiling, output limit and the measured-request bound in, one whole number of
// micro-USD or null out. The sum is the reserve's own: reserveInputTokens caps the measured request at the input
// ceiling, and estimateMaxCost prices that input with the output limit. Never a second copy of the formula.
// A setting that is missing or damaged leaves nothing this call can use; when no use can be bounded the answer is
// null and the field is left out of the answer, so the form shows the "Largest call unknown" note instead of the warning.
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { estimateMaxCost } from '@arzi/core/prices'
import { reserveInputTokens } from '@arzi/core/reserve'
import type { ModelPrice, Prices } from '@arzi/core/types'
import { MAX_OUTPUT_TOKENS } from './signaturesProvider'
import type { ModelChoice, ModelsConfig } from './signaturesProvider'
import type { ModelConfig } from './signatures'

export interface LargestCallInput {
  prices: Prices | null
  config: ModelConfig | null
  models: ModelsConfig | null
  /** The output limits (maxOutputTokens) of the prompt records that could be read. */
  promptOutputTokens: readonly number[]
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A use that could not be read carries `{ bad: <setting name> }` (modelsConfig.ts BadChoice). */
const isBadChoice = (value: unknown): boolean =>
  isObject(value) && typeof value.bad === 'string'

const isChoice = (value: unknown): value is ModelChoice =>
  isObject(value) && typeof value.model === 'string' && typeof value.maxInputTokens === 'number'

/**
 * A usable output limit: a positive whole number. Anything else is damaged and carries no limit: a negative
 * value, zero, a fraction, NaN, Infinity, a non-number or an unsafe integer is null.
 */
const usableOutputLimitOf = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null
  return value
}

/**
 * A usable output limit clamped to the configured output ceiling (MAX_OUTPUT_TOKENS). Only the MODELS_JSON path
 * clamps: modelsConfig.ts refuses a limit above the ceiling there, so clamping a damaged value cannot overstate
 * the reserve. The legacy MODEL_CONFIG_JSON routes do not enforce the ceiling, so that path keeps the prompt
 * record's own limit unclamped.
 */
const clampedOutputLimitOf = (value: unknown): number | null => {
  const usable = usableOutputLimitOf(value)
  return usable === null ? null : Math.min(usable, MAX_OUTPUT_TOKENS)
}

/** The largest usable limit under the given rule, or null when none is usable. */
const largestLimit = (
  limits: readonly number[],
  limitOf: (value: unknown) => number | null,
): number | null => {
  let best: number | null = null
  for (const limit of limits) {
    const usable = limitOf(limit)
    if (usable !== null && (best === null || usable > best)) best = usable
  }
  return best
}

/** The reserve of one call: the measured-request bound capped by the input ceiling, priced by estimateMaxCost. */
function reserveOf(price: ModelPrice | undefined, ceiling: unknown, outputLimit: unknown): number | null {
  if (!isObject(price)) return null
  if (typeof ceiling !== 'number' || !Number.isSafeInteger(ceiling) || ceiling <= 0) return null
  // Callers pass a limit already validated (and clamped on the MODELS_JSON path only).
  const limit = usableOutputLimitOf(outputLimit)
  if (limit === null) return null
  try {
    // The largest measured request the routes accept (MAX_MODEL_BODY_BYTES); reserveInputTokens caps it at the
    // configured input ceiling exactly as the routes do before estimateMaxCost. A ceiling above the measured-request
    // bound is capped by that bound (MAX_MODEL_BODY_BYTES + envelope = 401_000 tokens), never priced as itself.
    const maxInputTokens = reserveInputTokens({
      systemBytes: MAX_MODEL_BODY_BYTES, userBytes: 0, toolBytes: 0, ceiling,
    })
    // Safe whole numbers only: anything that would leave the exact-integer range is unknown, not a wrong figure.
    if (!Number.isSafeInteger(maxInputTokens) || maxInputTokens <= 0) return null
    if (!Number.isSafeInteger(maxInputTokens + limit)) return null
    const bound = estimateMaxCost({ maxInputTokens, maxOutputTokens: limit, price })
    return Number.isSafeInteger(bound) && bound > 0 ? bound : null
  } catch {
    return null
  }
}

const largest = (bounds: readonly (number | null)[]): number | null => {
  let best: number | null = null
  for (const bound of bounds) {
    if (bound !== null && (best === null || bound > best)) best = bound
  }
  return best
}

/** The smallest usable limit under the given rule, or null when none is usable. */
const smallestLimit = (
  limits: readonly number[],
  limitOf: (value: unknown) => number | null,
): number | null => {
  let best: number | null = null
  for (const limit of limits) {
    const usable = limitOf(limit)
    if (usable !== null && (best === null || usable < best)) best = usable
  }
  return best
}

const smallest = (bounds: readonly (number | null)[]): number | null => {
  let best: number | null = null
  for (const bound of bounds) {
    if (bound !== null && (best === null || bound < best)) best = bound
  }
  return best
}

/**
 * The smallest reserve one call can send: the least input tokens the route reserves (the 1000-token envelope,
 * reserveInputTokens with no measured bytes, capped by the input ceiling, as on a tiny request) priced with the
 * smallest output limit. A real draft request carries prompt and document bytes and reserves at least this much.
 */
function smallestReserveOf(price: ModelPrice | undefined, ceiling: unknown, outputLimit: unknown): number | null {
  if (!isObject(price)) return null
  if (typeof ceiling !== 'number' || !Number.isSafeInteger(ceiling) || ceiling <= 0) return null
  const limit = usableOutputLimitOf(outputLimit)
  if (limit === null) return null
  try {
    const maxInputTokens = reserveInputTokens({ systemBytes: 0, userBytes: 0, toolBytes: 0, ceiling })
    if (!Number.isSafeInteger(maxInputTokens) || maxInputTokens <= 0) return null
    if (!Number.isSafeInteger(maxInputTokens + limit)) return null
    const bound = estimateMaxCost({ maxInputTokens, maxOutputTokens: limit, price })
    return Number.isSafeInteger(bound) && bound > 0 ? bound : null
  } catch {
    return null
  }
}

/**
 * The smallest reserve a real draft claim can send, or null when no setting it needs can be read. A draft claim
 * reserves estimateMaxCost over the measured request (at least the 1000-token envelope) and the task prompt's
 * output limit, at the model its configured use picks (routes/model.ts), so the least of those configured bounds
 * is the smallest reserve any draft claim sends.
 */
export function smallestDraftCallMicroUsdOf(input: LargestCallInput): number | null {
  const { prices, config, models } = input
  if (prices === null || !isObject(prices.models)) return null

  if (models !== null) {
    const promptLimit = smallestLimit(input.promptOutputTokens, clampedOutputLimitOf)
    if (models.whole !== null || typeof models.timeoutMs !== 'number' || isBadChoice(models.tasks)) return null
    const choices: unknown[] = [models.uses.drafting, models.uses.light]
    if (isObject(models.tasks)) choices.push(...Object.values(models.tasks))
    const bounds: (number | null)[] = []
    for (const choice of choices) {
      if (!isChoice(choice)) continue
      const outputLimit = clampedOutputLimitOf(choice.maxOutputTokens) ?? promptLimit
      bounds.push(smallestReserveOf(prices.models[choice.model], choice.maxInputTokens, outputLimit))
    }
    return smallest(bounds)
  }

  if (config === null) return null
  const promptLimit = smallestLimit(input.promptOutputTokens, usableOutputLimitOf)
  const ceilings = isObject(config.maxInputTokens) ? config.maxInputTokens : {}
  const bounds: (number | null)[] = []
  for (const model of [config.drafting, config.light]) {
    bounds.push(smallestReserveOf(prices.models[model], ceilings[model], promptLimit))
  }
  return smallest(bounds)
}

/** The largest reserve of one configured call, or null when no setting it needs can be read. */
export function largestCallMicroUsdOf(input: LargestCallInput): number | null {
  const { prices, config, models } = input
  if (prices === null || !isObject(prices.models)) return null

  if (models !== null) {
    // MODELS_JSON refuses output limits above the ceiling, so clamping there cannot understate the reserve.
    const promptLimit = largestLimit(input.promptOutputTokens, clampedOutputLimitOf)
    // MODELS_JSON takes the place of MODEL_CONFIG_JSON, as on the model and reading routes. A damaged file or
    // tasks block refuses every use: nothing to bound.
    if (models.whole !== null || typeof models.timeoutMs !== 'number' || isBadChoice(models.tasks)) return null
    const choices: unknown[] = [models.uses.drafting, models.uses.light]
    if (isObject(models.tasks)) choices.push(...Object.values(models.tasks))
    const bounds: (number | null)[] = []
    for (const choice of choices) {
      if (!isChoice(choice)) continue
      // The effective output limit is this use's own maxOutputTokens when the configuration gives a usable one,
      // otherwise the largest usable prompt record limit (the bound the routes apply when a use sets none).
      const outputLimit = clampedOutputLimitOf(choice.maxOutputTokens) ?? promptLimit
      bounds.push(reserveOf(prices.models[choice.model], choice.maxInputTokens, outputLimit))
    }
    return largest(bounds)
  }

  if (config === null) return null
  // The legacy path: both configured models, each with its own input ceiling and the prompt records' output limit.
  // The legacy routes never enforce MAX_OUTPUT_TOKENS, so the limit is priced unclamped as it is sent and reserved.
  const promptLimit = largestLimit(input.promptOutputTokens, usableOutputLimitOf)
  const ceilings = isObject(config.maxInputTokens) ? config.maxInputTokens : {}
  const bounds: (number | null)[] = []
  for (const model of [config.drafting, config.light]) {
    bounds.push(reserveOf(prices.models[model], ceilings[model], promptLimit))
  }
  return largest(bounds)
}
