import type { IkOperation } from './api'
import type { CostMicroUsdFn, EstimateMaxCostFn, IkCostFn, ParsePricesFn } from './signatures'
import type { IkPrices, ModelPrice } from './types'
import { costMicroUsd as exactCostMicroUsd } from './quota'

// Prices come from PRICES_JSON only. Nothing here carries a default: a value that is missing, negative,
// non-finite or unsafe is an error, and every bound is rounded up so a reservation never undershoots.

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A price is a finite, non-negative amount that stays inside the safe integer range. Fractions are allowed:
 * a currency conversion can leave one, and every bound is rounded up later.
 */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER

const isTokenCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

function readAmount(source: Record<string, unknown>, field: string, path: string): number {
  const value = source[field]
  if (!isAmount(value)) throw new Error(`invalid prices: ${path}`)
  return value
}

/** Parses the prices JSON. Every model and every Indian Kanoon operation needs its own price. */
export const parsePrices: ParsePricesFn = (raw) => {
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    throw new Error('invalid prices: not JSON')
  }
  if (!isPlainObject(value)) throw new Error('invalid prices: not an object')

  const modelsValue = value.models
  if (!isPlainObject(modelsValue)) throw new Error('invalid prices: models')
  const models: Record<string, ModelPrice> = {}
  for (const [name, entry] of Object.entries(modelsValue)) {
    if (!isPlainObject(entry)) throw new Error(`invalid prices: models.${name}`)
    const price: ModelPrice = {
      inputUsdPerMTok: readAmount(entry, 'inputUsdPerMTok', `models.${name}.inputUsdPerMTok`),
      outputUsdPerMTok: readAmount(entry, 'outputUsdPerMTok', `models.${name}.outputUsdPerMTok`),
    }
    // Cached input is priced only when its own price is given: it is never filled in from another price.
    if (entry.cachedInputUsdPerMTok !== undefined) {
      const cached = readAmount(entry, 'cachedInputUsdPerMTok', `models.${name}.cachedInputUsdPerMTok`)
      // A cached input price above the input price is a configuration fault: the reserve bounds every input token at
      // the input price, so a dearer cached token could cost more than the reserve. Refused like any other bad price.
      if (cached > price.inputUsdPerMTok) {
        throw new Error(`invalid prices: models.${name}.cachedInputUsdPerMTok`)
      }
      price.cachedInputUsdPerMTok = cached
    }
    // Cache-write prices are each their own kind's price, never filled in from another price, and either may be
    // above the input price. Refused when bad, like any other price.
    for (const field of ['cacheWrite5mUsdPerMTok', 'cacheWrite1hUsdPerMTok'] as const) {
      if (entry[field] !== undefined) price[field] = readAmount(entry, field, `models.${name}.${field}`)
    }
    models[name] = price
  }

  const ikValue = value.ik
  if (!isPlainObject(ikValue)) throw new Error('invalid prices: ik')
  const ik: IkPrices = {
    searchMicroUsd: readAmount(ikValue, 'searchMicroUsd', 'ik.searchMicroUsd'),
    docMicroUsd: readAmount(ikValue, 'docMicroUsd', 'ik.docMicroUsd'),
    fragmentMicroUsd: readAmount(ikValue, 'fragmentMicroUsd', 'ik.fragmentMicroUsd'),
    metaMicroUsd: readAmount(ikValue, 'metaMicroUsd', 'ik.metaMicroUsd'),
  }

  return { models, ik }
}

/**
 * Cost in micro-USD, rounded up. Tokens times USD per million tokens is already micro-USD:
 * (tokens / 1e6) USD times 1e6.
 *
 * Cached input is charged only when the reply says how much of the input came from the cache AND the model's price
 * carries a cached-input price; the rest of the input is charged at the full input price. With no cached price every
 * read token is charged at the full price. A cache write is charged at its own kind's price (5m or 1h) and is never
 * given another kind's price: a write kind with tokens and no price is a configuration fault and throws, so the route
 * settles the whole reserve. Each part is rounded up once, so the total is never less than exact and at most 4
 * micro-USD over it. Thinking tokens are inside outputTokens: nothing is added for them.
 */
export const costMicroUsd: CostMicroUsdFn = (usage, price) => {
  const input = usage.inputTokens
  const output = usage.outputTokens
  if (!Number.isSafeInteger(input) || input < 0) throw new Error('invalid cost input: inputTokens')
  if (!Number.isSafeInteger(output) || output < 0) throw new Error('invalid cost input: outputTokens')
  const cached = usage.cachedInputTokens
  if (cached !== undefined && (!Number.isSafeInteger(cached) || cached < 0)) {
    throw new Error('invalid cost input: cachedInputTokens')
  }
  const write5 = usage.cacheWrite5mInputTokens
  if (write5 !== undefined && (!Number.isSafeInteger(write5) || write5 < 0)) {
    throw new Error('invalid cost input: cacheWrite5mInputTokens')
  }
  const write1 = usage.cacheWrite1hInputTokens
  if (write1 !== undefined && (!Number.isSafeInteger(write1) || write1 < 0)) {
    throw new Error('invalid cost input: cacheWrite1hInputTokens')
  }
  const cachedCount = cached ?? 0
  const write5Count = write5 ?? 0
  const write1Count = write1 ?? 0
  if (cachedCount + write5Count + write1Count > input) {
    throw new Error('invalid cost input: cachedInputTokens')
  }
  if (!isAmount(price.inputUsdPerMTok) || !isAmount(price.outputUsdPerMTok)) {
    throw new Error('invalid cost input: price')
  }
  const cachedRate = price.cachedInputUsdPerMTok
  const write5Rate = price.cacheWrite5mUsdPerMTok
  const write1Rate = price.cacheWrite1hUsdPerMTok
  const cachedPriced = cachedCount > 0 && cachedRate !== undefined
  if (cachedPriced && !isAmount(cachedRate)) throw new Error('invalid cost input: price')
  if (write5Count > 0 && !isAmount(write5Rate)) throw new Error('invalid cost input: price')
  if (write1Count > 0 && !isAmount(write1Rate)) throw new Error('invalid cost input: price')
  const fullInput = input - write5Count - write1Count - (cachedPriced ? cachedCount : 0)
  let total = exactCost(fullInput, output, price)
  if (cachedPriced && cachedRate !== undefined) {
    total += exactCost(cachedCount, 0, { inputUsdPerMTok: cachedRate, outputUsdPerMTok: 0 })
  }
  if (write5Count > 0 && write5Rate !== undefined) {
    total += exactCost(write5Count, 0, { inputUsdPerMTok: write5Rate, outputUsdPerMTok: 0 })
  }
  if (write1Count > 0 && write1Rate !== undefined) {
    total += exactCost(write1Count, 0, { inputUsdPerMTok: write1Rate, outputUsdPerMTok: 0 })
  }
  return total
}

/** Read as the decimals the config holds and rounded up once, so no fraction is lost to binary rounding. */
function exactCost(inputTokens: number, outputTokens: number, price: ModelPrice): number {
  try {
    return exactCostMicroUsd({ inputTokens, outputTokens }, price)
  } catch {
    throw new Error('invalid cost input: cost')
  }
}

/**
 * Upper bound on one uncached call: the configured input ceiling times the input price plus the enforced
 * output cap times the output price. maxInputTokens is a ceiling the route enforces itself: a
 * larger request is refused before the claim.
 */
export const estimateMaxCost: EstimateMaxCostFn = ({ maxInputTokens, maxOutputTokens, price, cacheWrite }) => {
  if (!isTokenCount(maxInputTokens)) throw new Error('invalid estimate: maxInputTokens')
  if (!isTokenCount(maxOutputTokens)) throw new Error('invalid estimate: maxOutputTokens')
  const inputRate = price?.inputUsdPerMTok
  const outputRate = price?.outputUsdPerMTok
  if (!isAmount(inputRate)) throw new Error('invalid estimate: inputUsdPerMTok')
  if (!isAmount(outputRate)) throw new Error('invalid estimate: outputUsdPerMTok')
  if (cacheWrite === undefined) return exactCost(maxInputTokens, maxOutputTokens, price)
  // A request may write its whole input to the cache: bound every input token at the dearer of the input price and
  // that write kind's own price. A kind with no price is no bound and is refused.
  if (cacheWrite !== '5m' && cacheWrite !== '1h') throw new Error('invalid estimate: cacheWrite')
  const field = cacheWrite === '5m' ? 'cacheWrite5mUsdPerMTok' : 'cacheWrite1hUsdPerMTok'
  const writeRate = price[field]
  if (!isAmount(writeRate)) throw new Error(`invalid estimate: ${field}`)
  const dearer = writeRate > inputRate ? writeRate : inputRate
  return exactCost(maxInputTokens, maxOutputTokens, { inputUsdPerMTok: dearer, outputUsdPerMTok: outputRate })
}

const IK_PRICE_FIELD: Readonly<Record<IkOperation, keyof IkPrices>> = {
  search: 'searchMicroUsd',
  meta: 'metaMicroUsd',
  doc: 'docMicroUsd',
  fragment: 'fragmentMicroUsd',
}

/**
 * The private model config, as the relay reads it from MODEL_CONFIG_JSON. Same shape the relay route
 * depends on, so the two agree field for field. Model names live in the JSON, never here.
 */
export interface ModelConfig {
  drafting: string
  light: string
  anthropicVersion: string
  timeoutMs: number
  messagesUrl: string
  maxInputTokens: Record<string, number>
  outputMode: 'json_schema' | 'forced_tool'
}

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

/**
 * Parses the model config. Every field is required: a missing ceiling per model is no safe bound, so it is
 * refused here rather than guessed at in the reserve. The relay turns a throw into "not configured".
 */
export const parseModelConfig = (raw: string): ModelConfig => {
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    throw new Error('invalid model config: not JSON')
  }
  if (!isPlainObject(value)) throw new Error('invalid model config: not an object')

  const text = (field: keyof ModelConfig): string => {
    const entry = value[field]
    if (!isNonEmptyText(entry)) throw new Error(`invalid model config: ${field}`)
    return entry
  }

  const timeoutMs = value.timeoutMs
  if (!isTokenCount(timeoutMs)) throw new Error('invalid model config: timeoutMs')

  const messagesUrl = text('messagesUrl')
  let url: URL
  try {
    url = new URL(messagesUrl)
  } catch {
    throw new Error('invalid model config: messagesUrl')
  }
  if (url.protocol !== 'https:') throw new Error('invalid model config: messagesUrl')

  const ceilingsValue = value.maxInputTokens
  if (!isPlainObject(ceilingsValue) || Object.keys(ceilingsValue).length === 0) {
    throw new Error('invalid model config: maxInputTokens')
  }
  const maxInputTokens: Record<string, number> = {}
  for (const [model, ceiling] of Object.entries(ceilingsValue)) {
    if (!isTokenCount(ceiling)) throw new Error(`invalid model config: maxInputTokens.${model}`)
    maxInputTokens[model] = ceiling
  }

  const outputMode = value.outputMode
  if (outputMode !== 'json_schema' && outputMode !== 'forced_tool') {
    throw new Error('invalid model config: outputMode')
  }

  return {
    drafting: text('drafting'),
    light: text('light'),
    anthropicVersion: text('anthropicVersion'),
    timeoutMs,
    messagesUrl,
    maxInputTokens,
    outputMode,
  }
}

/** Upper bound on one Indian Kanoon lookup at that operation's listed price, rounded up. */
export const ikCost: IkCostFn = (op, p) => {
  const field = IK_PRICE_FIELD[op]
  if (field === undefined) throw new Error('invalid ik cost: op')
  const value = p[field]
  if (!isAmount(value)) throw new Error(`invalid ik cost: ${field}`)
  const bound = Math.ceil(value)
  if (!Number.isSafeInteger(bound)) throw new Error(`invalid ik cost: ${field}`)
  return bound
}
