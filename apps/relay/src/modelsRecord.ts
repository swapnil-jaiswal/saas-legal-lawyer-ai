// M2a: the stored model settings record, laid over the settings file. Pure: never throws, never changes the values
// given. resolveModel stays untouched: the result is a ModelsConfig and Prices of the same shape, so reserve,
// estimate and bill read one price. Invented names only in comments.
//
// Record (version 1):
//   { v: 1, rev: number,
//     versions: { [id]: { family: 'haiku'|'sonnet'|'opus'|'fable', model, maxInputTokens, thinking, price, testedAt } },
//     groups: { draft?, facts?, change?, support?, read?: { version: id, level: 'low'|'medium'|'high'|null } },
//     previous: { [group]: { version: id, level, entry: <the whole former version entry> } } }
// A group's thinking is its own level (a level set = thinking on), never the version entry's thinking field.
// Groups and tasks: draft = draft_section; facts = extract; change = revise_section; support = support_check;
// read = reading_summary, reading_review, reading_followup, reading_join.
import type { ModelPrice, Prices } from '@arzi/core/types'
import { MODEL_TASK_NAMES, PROVIDER_ENDPOINTS, THINKING_LEVELS } from './signaturesProvider'
import type {
  BadChoice,
  ModelChoice,
  ModelTaskName,
  ModelsConfig,
  ModelUse,
  ThinkingLevel,
} from './signaturesProvider'
import type { ModelConfig } from './signatures'

export type RecordFamily = 'haiku' | 'sonnet' | 'opus' | 'fable'
const RECORD_FAMILIES: readonly RecordFamily[] = ['haiku', 'sonnet', 'opus', 'fable']

export type RecordGroupName = 'draft' | 'facts' | 'change' | 'support' | 'read'
const RECORD_GROUP_NAMES: readonly RecordGroupName[] = ['draft', 'facts', 'change', 'support', 'read']

export type RecordLevel = ThinkingLevel | null

export interface RecordVersion {
  family: RecordFamily
  model: string
  maxInputTokens: number
  thinking: boolean
  price: ModelPrice
  testedAt: string | null
}

export interface RecordGroupChoice {
  version: string
  level: RecordLevel
}

export type RecordGroups = Partial<Record<RecordGroupName, RecordGroupChoice>>

/** A former choice with the whole version entry it used (price, thinking, input ceiling), so Go back restores it. */
export interface RecordPreviousChoice extends RecordGroupChoice {
  entry: RecordVersion
}
export type RecordPreviousGroups = Partial<Record<RecordGroupName, RecordPreviousChoice>>

export interface ModelsRecord {
  v: 1
  rev: number
  versions: Record<string, RecordVersion>
  groups: RecordGroups
  previous: RecordPreviousGroups
}

export interface WithModelsRecordResult {
  models: ModelsConfig | null
  prices: Prices | null
  source: 'settings_file' | 'panel'
  damaged: boolean
  /** Exactly the tasks of the groups that stand in a good record, else empty. Only these take the new path. */
  covers: readonly ModelTaskName[]
}

export const GROUP_TASKS: Readonly<Record<RecordGroupName, readonly ModelTaskName[]>> = {
  draft: ['draft_section'],
  facts: ['extract'],
  change: ['revise_section'],
  support: ['support_check'],
  read: ['reading_summary', 'reading_review', 'reading_followup', 'reading_join'],
}

/** The prompt record's tier for each group's tasks, as the records carry it: drafted sections and the reading tasks
 *  are drafting; facts, a changed section and the support check are light. */
const GROUP_TIER: Readonly<Record<RecordGroupName, ModelUse>> = {
  draft: 'drafting',
  facts: 'light',
  change: 'light',
  support: 'light',
  read: 'drafting',
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isPositiveAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER

const isNonNegativeSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** An address in any text of the record: read as a URL, never allowed. */
const hasAddress = (value: string): boolean => value.includes('://') || value.startsWith('//')

const isGroupName = (value: string): value is RecordGroupName =>
  (RECORD_GROUP_NAMES as readonly string[]).includes(value)

const isFamily = (value: unknown): value is RecordFamily =>
  typeof value === 'string' && (RECORD_FAMILIES as readonly string[]).includes(value)

const isBadChoice = (value: unknown): value is BadChoice =>
  isPlainObject(value) && typeof value.bad === 'string'

const isModelChoice = (value: unknown): value is ModelChoice =>
  isPlainObject(value) && !isBadChoice(value) && typeof value.model === 'string'

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(value).every((key) => allowed.includes(key))

const hasAllKeys = (value: Record<string, unknown>, required: readonly string[]): boolean =>
  required.every((key) => Object.prototype.hasOwnProperty.call(value, key))

const RECORD_KEYS = ['v', 'rev', 'versions', 'groups', 'previous'] as const
const VERSION_KEYS = ['family', 'model', 'maxInputTokens', 'thinking', 'price', 'testedAt'] as const
const GROUP_ENTRY_KEYS = ['version', 'level'] as const
const PREVIOUS_ENTRY_KEYS = ['version', 'level', 'entry'] as const
const PRICE_REQUIRED_KEYS = ['inputUsdPerMTok', 'outputUsdPerMTok'] as const
const PRICE_OPTIONAL_KEYS = ['cachedInputUsdPerMTok', 'cacheWrite5mUsdPerMTok', 'cacheWrite1hUsdPerMTok'] as const
const PRICE_KEYS = [...PRICE_REQUIRED_KEYS, ...PRICE_OPTIONAL_KEYS] as const

/** A record price: required input/output, optional cache fields, every value a finite amount above 0. */
function readRecordPrice(value: unknown): ModelPrice | null {
  if (!isPlainObject(value)) return null
  if (!hasOnlyKeys(value, PRICE_KEYS) || !hasAllKeys(value, PRICE_REQUIRED_KEYS)) return null
  for (const key of PRICE_REQUIRED_KEYS) {
    if (!isPositiveAmount(value[key])) return null
  }
  const price: ModelPrice = { inputUsdPerMTok: value.inputUsdPerMTok as number,
    outputUsdPerMTok: value.outputUsdPerMTok as number }
  for (const key of PRICE_OPTIONAL_KEYS) {
    const field = value[key]
    if (field === undefined) continue
    if (!isPositiveAmount(field)) return null
    price[key] = field
  }
  return price
}

function readRecordVersion(value: unknown): RecordVersion | null {
  if (!isPlainObject(value)) return null
  if (!hasOnlyKeys(value, VERSION_KEYS) || !hasAllKeys(value, VERSION_KEYS)) return null
  if (!isFamily(value.family)) return null
  if (!isNonEmptyText(value.model) || hasAddress(value.model)) return null
  if (!isPositiveSafeInteger(value.maxInputTokens)) return null
  if (typeof value.thinking !== 'boolean') return null
  const price = readRecordPrice(value.price)
  if (price === null) return null
  const testedAt = value.testedAt
  if (testedAt !== null && (typeof testedAt !== 'string' || hasAddress(testedAt))) return null
  return {
    family: value.family,
    model: value.model,
    maxInputTokens: value.maxInputTokens,
    thinking: value.thinking,
    price,
    testedAt,
  }
}

function readRecordGroups(value: unknown, versions: Record<string, RecordVersion>): RecordGroups | null {
  if (!isPlainObject(value)) return null
  const groups: RecordGroups = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!isGroupName(key)) return null
    if (!isPlainObject(entry)) return null
    if (!hasOnlyKeys(entry, GROUP_ENTRY_KEYS) || !hasAllKeys(entry, GROUP_ENTRY_KEYS)) return null
    const version = entry.version
    if (!isNonEmptyText(version) || hasAddress(version)) return null
    if (!Object.prototype.hasOwnProperty.call(versions, version)) return null
    const level = entry.level
    if (level !== null) {
      if (typeof level !== 'string' || !(THINKING_LEVELS as readonly string[]).includes(level)) return null
    }
    groups[key] = { version, level: level as RecordLevel }
  }
  return groups
}

/** previous is history only: each choice carries the whole version entry it used, whether or not versions still names it. */
function readRecordPrevious(value: unknown): RecordPreviousGroups | null {
  if (!isPlainObject(value)) return null
  const previous: RecordPreviousGroups = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!isGroupName(key)) return null
    if (!isPlainObject(entry)) return null
    if (!hasOnlyKeys(entry, PREVIOUS_ENTRY_KEYS) || !hasAllKeys(entry, PREVIOUS_ENTRY_KEYS)) return null
    const version = entry.version
    if (!isNonEmptyText(version) || hasAddress(version)) return null
    const level = entry.level
    if (level !== null) {
      if (typeof level !== 'string' || !(THINKING_LEVELS as readonly string[]).includes(level)) return null
    }
    const entryVersion = readRecordVersion(entry.entry)
    if (entryVersion === null) return null
    previous[key] = { version, level: level as RecordLevel, entry: entryVersion }
  }
  return previous
}

/** The record or null: every field checked, unknown fields refused. Never throws. */
export function parseModelsRecord(raw: string | null | undefined): ModelsRecord | null {
  if (typeof raw !== 'string') return null
  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!isPlainObject(value)) return null
  if (!hasOnlyKeys(value, RECORD_KEYS) || !hasAllKeys(value, RECORD_KEYS)) return null
  if (value.v !== 1) return null
  if (!isNonNegativeSafeInteger(value.rev)) return null
  if (!isPlainObject(value.versions)) return null
  const versions: Record<string, RecordVersion> = {}
  for (const [id, entry] of Object.entries(value.versions)) {
    if (!isNonEmptyText(id) || hasAddress(id)) return null
    const version = readRecordVersion(entry)
    if (version === null) return null
    versions[id] = version
  }
  const groups = readRecordGroups(value.groups, versions)
  if (groups === null) return null
  const previous = readRecordPrevious(value.previous)
  if (previous === null) return null
  return { v: 1, rev: value.rev, versions, groups, previous }
}

const samePrice = (a: ModelPrice, b: ModelPrice): boolean => {
  const keys: readonly (keyof ModelPrice)[] = PRICE_KEYS
  return keys.every((key) => a[key] === b[key])
}

/** Whether any group outside the record sends one of its tasks to this model name through the given uses and tasks. */
function outsideGroupUsesName(uses: ModelsConfig['uses'], tasks: ModelsConfig['tasks'], groups: RecordGroups,
  name: string): boolean {
  const overrides = (isPlainObject(tasks) ? tasks : {}) as Partial<Record<ModelTaskName, ModelChoice | BadChoice>>
  for (const group of RECORD_GROUP_NAMES) {
    if (groups[group] !== undefined) continue
    for (const task of GROUP_TASKS[group]) {
      const override = overrides[task]
      const choice = override !== undefined ? override : uses[GROUP_TIER[group]]
      if (isModelChoice(choice) && choice.model === name) return true
    }
  }
  return false
}

/** Tasks of the groups that stand in the record, in MODEL_TASK_NAMES order. */
function coveredTasks(groups: RecordGroups): ModelTaskName[] {
  return MODEL_TASK_NAMES.filter((task) => {
    const group = RECORD_GROUP_NAMES.find((name) => GROUP_TASKS[name].includes(task)) as RecordGroupName
    return groups[group] !== undefined
  })
}

/** The versions the record's groups use, or null when the record is damaged: draft not Opus, or one name two prices. */
function usedVersions(record: ModelsRecord): RecordVersion[] | null {
  const used: RecordVersion[] = []
  for (const group of RECORD_GROUP_NAMES) {
    const choice = record.groups[group]
    if (choice === undefined) continue
    const version = record.versions[choice.version] as RecordVersion
    // Drafted sections stay on Opus.
    if (group === 'draft' && version.family !== 'opus') return null
    // Two versions of one name with two prices inside the record: the bill could not say which one holds.
    if (used.some((one) => one.model === version.model && !samePrice(one.price, version.price))) return null
    used.push(version)
  }
  return used
}

/** The record's group tasks laid over a task map; keptMaxOutput names the output limit a task keeps, if any. */
function recordTaskChoices(record: ModelsRecord, base: Partial<Record<ModelTaskName, ModelChoice | BadChoice>>,
  keptMaxOutput: (task: ModelTaskName, group: RecordGroupName) => number | undefined):
  Partial<Record<ModelTaskName, ModelChoice | BadChoice>> {
  const tasks = { ...base }
  for (const group of RECORD_GROUP_NAMES) {
    const groupChoice = record.groups[group]
    if (groupChoice === undefined) continue
    const version = record.versions[groupChoice.version] as RecordVersion
    for (const task of GROUP_TASKS[group]) {
      const choice: ModelChoice = {
        provider: 'anthropic',
        model: version.model,
        maxInputTokens: version.maxInputTokens,
        // Thinking belongs to the group's own choice (its level), never to the shared version entry.
        thinking: groupChoice.level !== null,
      }
      const maxOutputTokens = keptMaxOutput(task, group)
      if (maxOutputTokens !== undefined) choice.maxOutputTokens = maxOutputTokens
      if (groupChoice.level !== null) choice.thinkingLevel = groupChoice.level
      tasks[task] = choice
    }
  }
  return tasks
}

/** A copy of the prices with the record's used versions laid in under their names. */
function recordPrices(prices: Prices | null, used: readonly RecordVersion[]): Prices | null {
  if (prices === null) return null
  const modelPrices: Record<string, ModelPrice> = { ...prices.models }
  for (const version of used) modelPrices[version.model] = { ...version.price }
  return { ...prices, models: modelPrices }
}

/** The two uses the live MODEL_CONFIG_JSON names: Anthropic, no thinking, each with its own input ceiling. */
function legacyUses(legacy: ModelConfig): ModelsConfig['uses'] | null {
  const drafting = legacy.maxInputTokens[legacy.drafting]
  const light = legacy.maxInputTokens[legacy.light]
  if (!isPositiveSafeInteger(drafting) || !isPositiveSafeInteger(light)) return null
  return {
    drafting: { provider: 'anthropic', model: legacy.drafting, maxInputTokens: drafting, thinking: false },
    light: { provider: 'anthropic', model: legacy.light, maxInputTokens: light, thinking: false },
  }
}

/**
 * MODELS_JSON absent, MODEL_CONFIG_JSON present (the live case): the record is laid over a ModelsConfig built from the
 * legacy config, so only the tasks of the record's groups exist to take the new path. Any other address in the legacy
 * config than the provider's fixed one covers nothing, because the provider path never reads an address.
 */
function fromLegacy(prices: Prices | null, raw: string | null, legacy: ModelConfig | null,
  unchanged: WithModelsRecordResult): WithModelsRecordResult {
  if (legacy === null) return unchanged
  const damagedResult: WithModelsRecordResult = { models: null, prices, source: 'settings_file', damaged: true, covers: [] }
  try {
    if (typeof raw !== 'string') return unchanged
    const record = parseModelsRecord(raw)
    if (record === null) return damagedResult
    if (legacy.messagesUrl !== PROVIDER_ENDPOINTS.anthropic) return unchanged
    const uses = legacyUses(legacy)
    if (uses === null) return unchanged
    const used = usedVersions(record)
    if (used === null) return damagedResult
    // One name can't have two prices: a different price for a name a group outside the record uses in legacy is damage.
    for (const version of used) {
      const existing = prices === null ? undefined : prices.models[version.model]
      if (existing !== undefined && !samePrice(existing, version.price)
        && outsideGroupUsesName(uses, {}, record.groups, version.model)) return damagedResult
    }
    const nextModels: ModelsConfig = {
      whole: null,
      timeoutMs: legacy.timeoutMs,
      anthropic: { version: legacy.anthropicVersion, outputMode: legacy.outputMode },
      uses,
      // The legacy path reads the prompt record's output limit itself: no per-task limit is kept here.
      tasks: recordTaskChoices(record, {}, () => undefined),
    }
    return { models: nextModels, prices: recordPrices(prices, used), source: 'panel', damaged: false,
      covers: coveredTasks(record.groups) }
  } catch {
    return damagedResult
  }
}

function keptMaxOutputTokens(models: ModelsConfig, task: ModelTaskName,
  group: RecordGroupName): number | undefined {
  const tasks = isPlainObject(models.tasks) ? models.tasks : {}
  const override = (tasks as Partial<Record<ModelTaskName, ModelChoice | BadChoice>>)[task]
  if (isModelChoice(override) && typeof override.maxOutputTokens === 'number') return override.maxOutputTokens
  const use = models.uses[GROUP_TIER[group]]
  if (isModelChoice(use) && typeof use.maxOutputTokens === 'number') return use.maxOutputTokens
  return undefined
}

/**
 * The settings file with the stored record laid over it. A record that is absent, damaged, or cannot be laid over
 * the settings leaves both objects as they are (source 'settings_file', damaged true only when the record is bad).
 * With models null and a legacy config (MODEL_CONFIG_JSON, the live case), a good record builds the ModelsConfig
 * from the legacy config; messagesUrl is never read from the record or the legacy config: the provider path has its
 * fixed address, and a legacy config naming any other address covers nothing.
 */
export function withModelsRecord(models: ModelsConfig | null, prices: Prices | null,
  raw: string | null, legacy: ModelConfig | null = null): WithModelsRecordResult {
  const unchanged: WithModelsRecordResult = { models, prices, source: 'settings_file', damaged: false, covers: [] }
  if (models === null) return fromLegacy(prices, raw, legacy, unchanged)
  const damagedResult: WithModelsRecordResult = { models, prices, source: 'settings_file', damaged: true, covers: [] }
  try {
    // The settings file itself is unreadable: the record never repairs it.
    if (models.whole !== null || isBadChoice(models.tasks)) return unchanged
    if (typeof raw !== 'string') return unchanged
    const record = parseModelsRecord(raw)
    if (record === null) return damagedResult

    const used = usedVersions(record)
    if (used === null) return damagedResult
    // One name can't have two prices: a different price in the settings file for a name a group outside the record
    // uses is damage; otherwise the record's price goes into a copy of prices.models under the model's name.
    for (const version of used) {
      const existing = prices === null ? undefined : prices.models[version.model]
      if (existing !== undefined && !samePrice(existing, version.price)
        && outsideGroupUsesName(models.uses, models.tasks, record.groups, version.model)) return damagedResult
    }

    const tasks = recordTaskChoices(record, models.tasks, (task, group) => keptMaxOutputTokens(models, task, group))
    const nextModels: ModelsConfig = { ...models, tasks }
    return { models: nextModels, prices: recordPrices(prices, used), source: 'panel', damaged: false,
      covers: coveredTasks(record.groups) }
  } catch {
    return damagedResult
  }
}
