// PROV-1. MODELS_JSON, read once per request, each use on its own. Contract: signaturesProvider.ts.
// Nothing here throws on a broken file: a bad field is named, and the name of a setting is the only thing a
// refusal ever carries (never a model id, a provider value, an address or a key).
import type { ModelPrice } from '@arzi/core/types'
import {
  MAX_OUTPUT_TOKENS,
  MIN_OUTPUT_TOKENS,
  MODEL_TASK_NAMES,
  PROVIDER_ENDPOINTS,
  PROVIDER_IDS,
  PROVIDER_KEY_NAMES,
  THINKING_LEVELS,
  THINKING_MIN_OUTPUT_TOKENS,
} from './signaturesProvider'
import type {
  BadChoice,
  ModelChoice,
  ModelTaskName,
  ModelsConfig,
  ParseModelsConfig,
  ProviderId,
  ProviderOptions,
  Resolution,
  ResolveInput,
  ResolveModel,
  ThinkingLevel,
} from './signaturesProvider'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A whole number of at least 1, exactly representable: a limit, a ceiling or a timeout. */
const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isProviderId = (value: unknown): value is ProviderId =>
  typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value)

const isTaskName = (value: string): value is ModelTaskName =>
  (MODEL_TASK_NAMES as readonly string[]).includes(value)

const bad = (setting: string): BadChoice => ({ bad: setting })

/** A use or block that could not be read. A number or an object is never searched with `in`. */
const isBadChoice = (value: unknown): value is BadChoice =>
  isPlainObject(value) && typeof value.bad === 'string'

/** A use, read field by field: the first bad field gives its own name and stops the read. */
function readChoice(source: unknown, path: string): ModelChoice | BadChoice {
  if (!isPlainObject(source)) return bad(path)
  if (!isProviderId(source.provider)) return bad(`${path}.provider`)
  if (!isNonEmptyText(source.model)) return bad(`${path}.model`)
  const maxInputTokens = source.maxInputTokens
  if (!isPositiveSafeInteger(maxInputTokens)) return bad(`${path}.maxInputTokens`)
  const thinking = source.thinking
  if (typeof thinking !== 'boolean') return bad(`${path}.thinking`)
  const limit = source.maxOutputTokens
  if (limit !== undefined && !isPositiveSafeInteger(limit)) return bad(`${path}.maxOutputTokens`)
  const effort = source.reasoningEffort
  // Effort means something to OpenAI alone. Refused for anthropic rather than sent where it is ignored.
  if (effort !== undefined) {
    if (source.provider !== 'openai' || !isNonEmptyText(effort)) return bad(`${path}.reasoningEffort`)
  }
  const level = source.thinkingLevel
  // A thinking level means something to anthropic alone, and only the three words the contract names.
  if (level !== undefined) {
    if (source.provider !== 'anthropic' || typeof level !== 'string'
      || !(THINKING_LEVELS as readonly string[]).includes(level)) return bad(`${path}.thinkingLevel`)
  }
  const choice: ModelChoice = { provider: source.provider, model: source.model, maxInputTokens, thinking }
  if (limit !== undefined) choice.maxOutputTokens = limit
  if (effort !== undefined) choice.reasoningEffort = effort
  if (level !== undefined) choice.thinkingLevel = level as ThinkingLevel
  return choice
}

/** The whole file was unreadable: every use is refused with the one name MODELS_JSON. */
const unreadable = (): ModelsConfig => {
  const whole = bad('MODELS_JSON')
  return { whole: 'MODELS_JSON', timeoutMs: whole, anthropic: null, uses: { drafting: whole, light: whole }, tasks: whole }
}

export const parseModelsConfig: ParseModelsConfig = (raw) => {
  if (raw === undefined) return null
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return unreadable()
  }
  if (!isPlainObject(value)) return unreadable()

  const timeoutMs = value.timeoutMs
  const anthropicValue = value.anthropic
  let anthropic: ModelsConfig['anthropic'] = null
  if (anthropicValue !== undefined) {
    anthropic = isPlainObject(anthropicValue) && isNonEmptyText(anthropicValue.version)
      && (anthropicValue.outputMode === 'json_schema' || anthropicValue.outputMode === 'forced_tool')
      ? { version: anthropicValue.version, outputMode: anthropicValue.outputMode }
      : bad('MODELS_JSON.anthropic')
  }

  let tasks: ModelsConfig['tasks'] = {}
  const tasksValue = value.tasks
  if (tasksValue !== undefined) {
    if (!isPlainObject(tasksValue)) {
      tasks = bad('MODELS_JSON.tasks')
    } else {
      const overrides: Partial<Record<ModelTaskName, ModelChoice | BadChoice>> = {}
      // A task name that is not one of MODEL_TASK_NAMES is a typo that would leave a task on another model.
      const unknown = Object.keys(tasksValue).find((key) => !isTaskName(key))
      if (unknown !== undefined) {
        tasks = bad('MODELS_JSON.tasks')
      } else {
        for (const [name, entry] of Object.entries(tasksValue)) {
          if (!isTaskName(name)) continue
          overrides[name] = readChoice(entry, `MODELS_JSON.tasks.${name}`)
        }
        tasks = overrides
      }
    }
  }

  return {
    whole: null,
    timeoutMs: isPositiveSafeInteger(timeoutMs) ? timeoutMs : bad('MODELS_JSON.timeoutMs'),
    anthropic,
    uses: {
      drafting: readChoice(value.drafting, 'MODELS_JSON.drafting'),
      light: readChoice(value.light, 'MODELS_JSON.light'),
    },
    tasks,
  }
}

/** A price from PRICES_JSON, checked as the cost functions will read it. */
const readPrice = (value: unknown): ModelPrice | null => {
  if (!isPlainObject(value)) return null
  const amount = (field: unknown): field is number =>
    typeof field === 'number' && Number.isFinite(field) && field >= 0 && field <= Number.MAX_SAFE_INTEGER
  if (!amount(value.inputUsdPerMTok) || !amount(value.outputUsdPerMTok)) return null
  const price: ModelPrice = { inputUsdPerMTok: value.inputUsdPerMTok, outputUsdPerMTok: value.outputUsdPerMTok }
  if (value.cachedInputUsdPerMTok !== undefined) {
    if (!amount(value.cachedInputUsdPerMTok)) return null
    price.cachedInputUsdPerMTok = value.cachedInputUsdPerMTok
  }
  // Each cache-write kind's own optional price; either may be above the input price. A bad one refuses the price.
  for (const field of ['cacheWrite5mUsdPerMTok', 'cacheWrite1hUsdPerMTok'] as const) {
    const write = value[field]
    if (write !== undefined) {
      if (!amount(write)) return null
      price[field] = write
    }
  }
  return price
}

const refuse = (setting: string): Resolution => ({ ok: false, setting })

export const resolveModel: ResolveModel = (input: ResolveInput) => {
  const { models, task, tier, promptMaxOutputTokens, prices, keys } = input
  if (models.whole !== null) return refuse('MODELS_JSON')
  // A typo in a task name leaves a task on the wrong model, so a bad tasks block stops every task.
  if (isBadChoice(models.tasks)) return refuse('MODELS_JSON.tasks')

  const override = models.tasks[task]
  // A bad override is refused under its own name and never falls back to the use.
  const path = override === undefined ? `MODELS_JSON.${tier}` : `MODELS_JSON.tasks.${task}`
  const choice = override === undefined ? models.uses[tier] : override
  if (isBadChoice(choice)) return refuse(choice.bad)

  if (isBadChoice(models.timeoutMs)) return refuse('MODELS_JSON.timeoutMs')
  // Provider options are read here so the anthropic block is checked in its place in the order.
  let options: ProviderOptions
  if (choice.provider === 'anthropic') {
    const block = models.anthropic
    if (block === null || isBadChoice(block)) return refuse('MODELS_JSON.anthropic')
    options = {
      provider: 'anthropic',
      version: block.version,
      outputMode: block.outputMode,
      // Fixed in code, never read from MODELS_JSON: a key only goes to its own service.
      messagesUrl: PROVIDER_ENDPOINTS.anthropic,
      ...(choice.thinkingLevel === undefined ? {} : { thinkingLevel: choice.thinkingLevel }),
    }
  } else {
    options = { provider: 'openai', reasoningEffort: choice.reasoningEffort ?? null }
  }

  // The key of its own provider only: the other provider's key is never used in its place.
  const keyName = PROVIDER_KEY_NAMES[choice.provider]
  const apiKey = keys[keyName]
  if (!isNonEmptyText(apiKey)) return refuse(keyName)

  // The refusal names the setting and the use, never the model id: a name is not a value.
  const price = readPrice(prices === null ? undefined : prices.models[choice.model])
  if (price === null) return refuse(`PRICES_JSON.models (${path})`)

  const maxOutputTokens = choice.maxOutputTokens ?? promptMaxOutputTokens
  const outOfRange = !isPositiveSafeInteger(maxOutputTokens) || maxOutputTokens < MIN_OUTPUT_TOKENS
    || maxOutputTokens > MAX_OUTPUT_TOKENS
  // A thinking model spends its limit on thinking first: REFUSED, never raised behind the owner's back.
  const tooLowForThinking = choice.thinking && maxOutputTokens < THINKING_MIN_OUTPUT_TOKENS
  if (outOfRange || tooLowForThinking) return refuse(`${path}.maxOutputTokens`)

  return {
    ok: true,
    target: {
      provider: choice.provider,
      model: choice.model,
      maxInputTokens: choice.maxInputTokens,
      maxOutputTokens,
      price,
      apiKey,
      timeoutMs: models.timeoutMs,
      options,
    },
  }
}