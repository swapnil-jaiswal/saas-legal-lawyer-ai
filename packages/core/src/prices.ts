import type { IkOperation } from './api'
import type { CostMicroUsdFn, EstimateMaxCostFn, IkCostFn, ParsePricesFn } from './signatures'
import type { IkPrices, ModelPrice } from './types'

// Prices come from PRICES_JSON only. Nothing here carries a default: a value that is missing, negative,
// non-finite or unsafe is an error, and every bound is rounded up so a reservation never undershoots.

const MICRO_UNITS_PER_USD = 1_000_000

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
    models[name] = {
      inputUsdPerMTok: readAmount(entry, 'inputUsdPerMTok', `models.${name}.inputUsdPerMTok`),
      outputUsdPerMTok: readAmount(entry, 'outputUsdPerMTok', `models.${name}.outputUsdPerMTok`),
    }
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
 * (tokens / 1e6) USD times 1e6. Rounding to six decimals first drops binary-float noise that would
 * otherwise add one micro-USD to every call.
 */
export const costMicroUsd: CostMicroUsdFn = (usage, price) => {
  const input = usage.inputTokens
  const output = usage.outputTokens
  if (!Number.isSafeInteger(input) || input < 0) throw new Error('invalid cost input: inputTokens')
  if (!Number.isSafeInteger(output) || output < 0) throw new Error('invalid cost input: outputTokens')
  if (!isAmount(price.inputUsdPerMTok) || !isAmount(price.outputUsdPerMTok)) {
    throw new Error('invalid cost input: price')
  }
  const total = input * price.inputUsdPerMTok + output * price.outputUsdPerMTok
  const rounded = roundUpMicroUsd(total)
  if (!Number.isSafeInteger(rounded)) throw new Error('invalid cost input: cost')
  return rounded
}

/**
 * Rounds a micro-USD amount up to a whole number. A total that cannot be represented as a safe integer
 * has no bound any ceiling can use, so the caller refuses instead.
 */
function roundUpMicroUsd(total: number): number {
  if (!Number.isFinite(total) || total < 0) throw new Error('invalid cost input: cost')
  return Math.ceil(Math.round(total * MICRO_UNITS_PER_USD) / MICRO_UNITS_PER_USD)
}

/**
 * Upper bound on one uncached call: the configured input ceiling times the input price plus the enforced
 * output cap times the output price. maxInputTokens is the provider-enforced ceiling for the model, never a
 * local guess at the size of the request.
 */
export const estimateMaxCost: EstimateMaxCostFn = ({ maxInputTokens, maxOutputTokens, price }) => {
  if (!isTokenCount(maxInputTokens)) throw new Error('invalid estimate: maxInputTokens')
  if (!isTokenCount(maxOutputTokens)) throw new Error('invalid estimate: maxOutputTokens')
  const inputRate = price?.inputUsdPerMTok
  const outputRate = price?.outputUsdPerMTok
  if (!isAmount(inputRate)) throw new Error('invalid estimate: inputUsdPerMTok')
  if (!isAmount(outputRate)) throw new Error('invalid estimate: outputUsdPerMTok')
  const bound = roundUpMicroUsd(maxInputTokens * inputRate + maxOutputTokens * outputRate)
  if (!Number.isSafeInteger(bound)) throw new Error('invalid estimate: no safe bound')
  return bound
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
