// PLAN3 3b: the largest reserve of one model call, for the admin Spending answer's `largestCallMicroUsd`.
// Pure: configured prices, input ceiling, output limit and the measured-request bound in, one whole number of
// micro-USD or null out. The sum is the reserve's own: reserveInputTokens caps the measured request at the input
// ceiling, and estimateMaxCost prices that input with the output limit. Never a second copy of the formula.
// The output limit of every choice is the one a real call of it uses: its own maxOutputTokens when the configuration
// gives one, otherwise the prompt record the call reads (its tier's use, or its task's record). A prompt record read
// only for its text (system.common, system.language.hi) never sets an output limit, and no record is priced on a use
// its task cannot reach. Where a setting is damaged the higher figure is kept, so the bound is never under-counted.
// A setting that is missing or damaged leaves nothing this call can use; when no use can be bounded the answer is
// null and the field is left out of the answer, so the form shows the "Largest call unknown" note instead of the warning.
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { estimateMaxCost } from '@arzi/core/prices'
import { reserveInputTokens } from '@arzi/core/reserve'
import type { ModelPrice, Prices } from '@arzi/core/types'
import { MAX_OUTPUT_TOKENS } from './signaturesProvider'
import type { ModelChoice, ModelTaskName, ModelsConfig } from './signaturesProvider'
import type { ModelConfig } from './signatures'

/** One readable prompt record: its name under `prompt:`, its tier when readable and its own output limit. A tier
 *  that could not be read is null, and such a record is counted for every use and task, so the bound stays high. */
export interface PromptOutputLimit {
  name: string
  tier: 'drafting' | 'light' | null
  maxOutputTokens: number
}

export interface LargestCallInput {
  prices: Prices | null
  config: ModelConfig | null
  models: ModelsConfig | null
  /** The prompt records that could be read: which output limit each one carries. */
  promptLimits: readonly PromptOutputLimit[]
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

/**
 * The prompt records read only for their text: routes/model.ts and routes/reading.ts prepend system.common and
 * system.language.hi to the task record, and never send their maxOutputTokens as a call's output limit. Their
 * limit bounds no call.
 */
const TEXT_ONLY_PROMPTS: ReadonlySet<string> = new Set(['system.common', 'system.language.hi'])

/** The prompt record(s) each task reads: routes/model.ts promptNameFor and docPromptName, routes/reading.ts
 *  READING_PROMPTS. A task override with no maxOutputTokens of its own takes the largest limit among its own
 *  task's records, never another task's. */
const PROMPT_READERS: Readonly<Record<ModelTaskName, (name: string) => boolean>> = {
  extract: (name) => name === 'extract',
  support_check: (name) => name === 'support_check',
  revise_section: (name) => name === 'revise',
  draft_section: (name) => name.startsWith('section.') || name.startsWith('doc.'),
  reading_summary: (name) => name === 'reading.summary',
  reading_review: (name) => name === 'reading.review',
  reading_followup: (name) => name === 'reading.followup',
  reading_join: (name) => name === 'reading.join',
}

/** What a task named outside the known list may read: every record (in doubt, keep the higher figure). */
const ANY_PROMPT = (): boolean => true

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

/** The largest reserve of one configured call, or null when no setting it needs can be read. */
export function largestCallMicroUsdOf(input: LargestCallInput): number | null {
  const { prices, config, models } = input
  if (prices === null || !isObject(prices.models)) return null
  // Records read only for their text bound no call; every other record is a candidate output limit.
  const records = input.promptLimits.filter((record) => !TEXT_ONLY_PROMPTS.has(record.name))

  if (models !== null) {
    // MODELS_JSON refuses output limits above the ceiling, so clamping there cannot understate the reserve.
    // MODELS_JSON takes the place of MODEL_CONFIG_JSON, as on the model and reading routes. A damaged file or
    // tasks block refuses every use: nothing to bound.
    if (models.whole !== null || typeof models.timeoutMs !== 'number' || isBadChoice(models.tasks)) return null
    // A use with no maxOutputTokens of its own takes the prompt record's limit of the task it serves: the route
    // picks uses[prompt.tier] for a task the configuration overrides not at all, so a record of the other tier never
    // runs on this use. A record whose tier could not be read is counted for both uses (in doubt, keep the higher).
    const useLimit = (use: 'drafting' | 'light'): number | null =>
      largestLimit(
        records.filter((record) => record.tier === use || record.tier === null).map((record) => record.maxOutputTokens),
        clampedOutputLimitOf,
      )
    // A task override with no maxOutputTokens of its own takes the prompt record's limit of its own task's records.
    // A record whose tier could not be read is counted for every task (in doubt, keep the higher figure).
    const taskLimit = (task: string): number | null => {
      const reads = PROMPT_READERS[task as ModelTaskName] ?? ANY_PROMPT
      return largestLimit(
        records.filter((record) => record.tier === null || reads(record.name))
          .map((record) => record.maxOutputTokens),
        clampedOutputLimitOf,
      )
    }
    const bounds: (number | null)[] = []
    const addChoice = (choice: unknown, fallback: () => number | null): void => {
      if (!isChoice(choice)) return
      // The effective output limit is this use's own maxOutputTokens when the configuration gives a usable one,
      // otherwise the largest usable limit of the prompt records this use or task can read.
      const outputLimit = clampedOutputLimitOf(choice.maxOutputTokens) ?? fallback()
      bounds.push(reserveOf(prices.models[choice.model], choice.maxInputTokens, outputLimit))
    }
    addChoice(models.uses.drafting, () => useLimit('drafting'))
    addChoice(models.uses.light, () => useLimit('light'))
    if (isObject(models.tasks)) {
      for (const [task, choice] of Object.entries(models.tasks)) addChoice(choice, () => taskLimit(task))
    }
    return largest(bounds)
  }

  if (config === null) return null
  // The legacy path: each prompt record's tier names the configured model its call runs on (routes/model.ts and
  // routes/reading.ts pick config.drafting for a drafting-tier record, else config.light), so both models are
  // priced with only the records that can run on them. The legacy routes never enforce MAX_OUTPUT_TOKENS, so the
  // limit is priced unclamped as it is sent and reserved. A record whose tier could not be read is priced on both.
  const limitFor = (use: 'drafting' | 'light'): number | null =>
    largestLimit(
      records.filter((record) => record.tier === use || record.tier === null).map((record) => record.maxOutputTokens),
      usableOutputLimitOf,
    )
  const ceilings = isObject(config.maxInputTokens) ? config.maxInputTokens : {}
  const bounds: (number | null)[] = []
  for (const [model, use] of [[config.drafting, 'drafting'], [config.light, 'light']] as const) {
    bounds.push(reserveOf(prices.models[model], ceilings[model], limitFor(use)))
  }
  return largest(bounds)
}
