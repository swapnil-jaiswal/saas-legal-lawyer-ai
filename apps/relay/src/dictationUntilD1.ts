// until D1 is joined: packages/core/src/dictationConfig.ts and packages/core/src/dictationWords.ts are D1's
// files and are not in this clone yet. These small stand-ins follow the contract in apiDictation.ts and are
// replaced when D1's patch joins. Every field is required; missing, odd or extra means off (null).
import type { DictationConfig, DictationLanguage, DictationLimits } from '@arzi/core/apiDictation'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const CONFIG_FIELDS = ['allowedMime', 'enabled', 'maxAudioBase64Chars', 'maxChunkMs', 'model', 'timeoutMs']

export const parseDictationConfig = (raw: string | undefined): DictationConfig | null => {
  if (raw === undefined || raw === '') return null
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!isObject(value)) return null
  const keys = Object.keys(value).sort()
  if (keys.length !== CONFIG_FIELDS.length || keys.some((key, index) => key !== CONFIG_FIELDS[index])) return null
  const { enabled, model, maxChunkMs, maxAudioBase64Chars, allowedMime, timeoutMs } = value
  if (typeof enabled !== 'boolean') return null
  if (typeof model !== 'string' || model.trim() === '') return null
  if (!isPositiveInt(maxChunkMs) || !isPositiveInt(maxAudioBase64Chars) || !isPositiveInt(timeoutMs)) return null
  if (!Array.isArray(allowedMime) || allowedMime.length === 0) return null
  if (!allowedMime.every((mime) => typeof mime === 'string' && mime.length > 0)) return null
  return { enabled, model, maxChunkMs, maxAudioBase64Chars, allowedMime: allowedMime as string[], timeoutMs }
}

export const parseDictationLimits = (raw: string | undefined): DictationLimits | null => {
  if (raw === undefined || raw === '') return null
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!isObject(value)) return null
  const perAccount = value.dictationSecondsPerDayPerAccount
  const total = value.dictationSecondsPerDayTotal
  if (!isPositiveInt(perAccount) || !isPositiveInt(total)) return null
  return { secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total }
}

const PROMPTS: Readonly<Record<DictationLanguage, string>> = {
  en: 'Court, petition, affidavit, order, notice, application, evidence, annexure.',
  hi: 'अदालत, याचिका, शपथ पत्र, आदेश, नोटिस, आवेदन, साक्ष्य, अनुलग्नक।',
  mix: 'Court, petition, adalat, aadesh, notice, affidavit, annexure.',
}

export const promptFor = (language: DictationLanguage): string => PROMPTS[language]
