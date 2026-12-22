// PLAN3 3b: the largest reserve of one model call, for the admin Spending answer's `largestCallMicroUsd`.
// Pure: configured prices, input ceiling, output limit and the measured-request bound in, one whole number of
// micro-USD or null out. The sum is the reserve's own: reserveInputTokens caps the measured request at the input
// ceiling, and estimateMaxCost prices that input with the output limit. Never a second copy of the formula.
// A setting that is missing or damaged leaves nothing this call can use; when no use can be bounded the answer is
// null and the field is left out of the answer (no warning on the form).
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
 * A usable output limit: a positive whole number, clamped to the configured output ceiling (MAX_OUTPUT_TOKENS).
 * Anything else is damaged and carries no limit: a negative value, zero, a fraction, NaN, Infinity, a non-number
 * or an unsafe integer is null, and a value above the ceiling counts as the ceiling only. A damaged prompt record
 * therefore never raises the figure past the ceiling the relay itself enforces.
 */
const outputLimitOf = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null
  return Math.min(value, MAX_OUTPUT_TOKENS)
}

/** The reserve of one call: the measured-request bound capped by the input ceiling, priced by estimateMaxCost. */
function reserveOf(price: ModelPrice | undefined, ceiling: unknown, outputLimit: unknown): number | null {
  if (!isObject(price)) return null
  if (typeof ceiling !== 'number' || !Number.isSafeInteger(ceiling) || ceiling <= 0) return null
  const limit = outputLimitOf(outputLimit)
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

/** The largest reserve of one configured call, or null when no setting it needs can be read. */
export function largestCallMicroUsdOf(input: LargestCallInput): number | null {
  const { prices, config, models } = input
  if (prices === null || !isObject(prices.models)) return null
  // Only usable prompt limits count, each clamped to the output ceiling.
  let promptLimit: number | null = null
  for (const limit of input.promptOutputTokens) {
    const usable = outputLimitOf(limit)
    if (usable !== null && (promptLimit === null || usable > promptLimit)) promptLimit = usable
  }

  if (models !== null) {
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
      const outputLimit = outputLimitOf(choice.maxOutputTokens) ?? promptLimit
      bounds.push(reserveOf(prices.models[choice.model], choice.maxInputTokens, outputLimit))
    }
    return largest(bounds)
  }

  if (config === null) return null
  // The legacy path: both configured models, each with its own input ceiling and the prompt records' output limit.
  const ceilings = isObject(config.maxInputTokens) ? config.maxInputTokens : {}
  const bounds: (number | null)[] = []
  for (const model of [config.drafting, config.light]) {
    bounds.push(reserveOf(prices.models[model], ceilings[model], promptLimit))
  }
  return largest(bounds)
}
