import type { ModelConfig, ParseModelConfig } from './signatures'

/**
 * MODEL_CONFIG_JSON is the only source of model ids, the Messages URL and the timeouts. Nothing here has a default:
 * a field that is missing or has the wrong shape makes the whole config null, and the route that needed it answers
 * not_configured instead of calling a model with a guess.
 */

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isOutputMode = (value: unknown): value is ModelConfig['outputMode'] =>
  value === 'json_schema' || value === 'forced_tool'

/** An absolute http(s) address; anything else would reach fetch as a relative path or a bad scheme. */
const isHttpUrl = (value: unknown): value is string => {
  if (!isNonEmptyString(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/** A plain object of model id to token bound. Arrays, nulls and negative or fractional bounds are rejected. */
const parseMaxInputTokens = (value: unknown): Record<string, number> | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const bounds: Record<string, number> = {}
  for (const [model, bound] of Object.entries(value)) {
    if (model.length === 0 || !isAmount(bound)) return null
    bounds[model] = bound
  }
  return bounds
}

export const parseModelConfig: ParseModelConfig = (raw) => {
  if (typeof raw !== 'string' || raw.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const fields = parsed as Record<string, unknown>

  if (!isNonEmptyString(fields.drafting)) return null
  if (!isNonEmptyString(fields.light)) return null
  if (!isNonEmptyString(fields.anthropicVersion)) return null
  if (!isCount(fields.timeoutMs)) return null
  if (!isHttpUrl(fields.messagesUrl)) return null
  if (!isOutputMode(fields.outputMode)) return null
  const maxInputTokens = parseMaxInputTokens(fields.maxInputTokens)
  if (maxInputTokens === null) return null

  return {
    drafting: fields.drafting,
    light: fields.light,
    anthropicVersion: fields.anthropicVersion,
    timeoutMs: fields.timeoutMs,
    messagesUrl: fields.messagesUrl,
    maxInputTokens,
    outputMode: fields.outputMode,
  }
}
