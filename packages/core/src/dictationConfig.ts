// Dictation configuration from the relay's two JSON settings. A missing, odd or damaged value is null, which the
// relay reads as "dictation is off": no limit is ever guessed. Unknown extra fields are left out of the result.
import type {
  DictationConfig,
  DictationLimits,
  ParseDictationConfig,
  ParseDictationLimits,
} from './apiDictation'
import { DICTATION_MAX_MS } from './apiDictation'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveWholeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isMimeList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.length > 0 && value.every((item) => isNonEmptyText(item))

function readJson(raw: string | undefined): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  return isPlainObject(value) ? value : null
}

export const parseDictationConfig: ParseDictationConfig = (raw) => {
  const source = readJson(raw)
  if (source === null) return null
  const { enabled, model, maxChunkMs, maxAudioBase64Chars, allowedMime, timeoutMs } = source
  if (typeof enabled !== 'boolean') return null
  if (!isNonEmptyText(model)) return null
  if (!isPositiveWholeNumber(maxChunkMs) || maxChunkMs > DICTATION_MAX_MS) return null
  if (!isPositiveWholeNumber(maxAudioBase64Chars)) return null
  if (!isMimeList(allowedMime)) return null
  if (!isPositiveWholeNumber(timeoutMs)) return null
  return {
    enabled,
    model,
    maxChunkMs,
    maxAudioBase64Chars,
    allowedMime: [...allowedMime],
    timeoutMs,
  } satisfies DictationConfig
}

export const parseDictationLimits: ParseDictationLimits = (limitsJson) => {
  const source = readJson(limitsJson)
  if (source === null) return null
  const account = source.dictationSecondsPerDayPerAccount
  const total = source.dictationSecondsPerDayTotal
  if (!isPositiveWholeNumber(account) || !isPositiveWholeNumber(total)) return null
  // The override cap factor travels with the dictation limits so a dictation claim clamps a stored override by
  // the same live setting as the other claims. Missing or damaged keeps the default (AG LOW 5): a bad factor is
  // refused here and leaves dictation on with the default factor, rather than turning dictation off.
  const factor = source.overrideMaxFactor
  // The highest day total for the admin page follows the same rule: damaged keeps the default in apiAdminLimits.ts. It is
  // the total of all advocates together, so it may be more than the 86,400 seconds of one day.
  const highest = source.dictationSecondsPerDayTotalMax
  return {
    secondsPerDayPerAccount: account,
    secondsPerDayTotal: total,
    ...(isPositiveWholeNumber(factor) && factor <= 20 ? { overrideMaxFactor: factor } : {}),
    ...(isPositiveWholeNumber(highest) ? { secondsPerDayTotalMax: highest } : {}),
  } satisfies DictationLimits
}
