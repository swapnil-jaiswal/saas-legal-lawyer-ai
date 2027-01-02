// Piece M1 (relay half): the models admin read. Pure: the live prompt records, the parsed settings and the month's
// fnSpend counter rows in; the answer of /v1/admin/models out. No I/O, no clock, no mutation of the values given.
//
// The answer is about counts and setting names only: never prompt text, a key, an address, a price, an account or an
// email. A damaged prompt record, a damaged MODELS_JSON or a bad task override leaves model (and level) null for the
// rows it touches; the answer is still built. Model and level come from resolveModel itself (tasks[task] when the
// configuration overrides the task, else uses[tier]) or, when MODELS_JSON is absent, from the old MODEL_CONFIG_JSON
// (drafting/light by the record's tier, no level).
import type { MonthKey, Prices } from '@arzi/core/types'
import type { ModelConfig, PromptRecord } from './signatures'
import type { ModelTaskName, ModelsConfig } from './signaturesProvider'
import { resolveModel } from './modelsConfig'
import { withModelsRecord, parseModelsRecord } from './modelsRecord'
import { parsePromptRecord } from './prompts'
import type { FnSpendRow } from './ledgerFunctionSpend'

/** One live prompt record under `prompt:<name>`: its name, and the stored JSON text (null when it could not be read). */
export interface AdminModelsPrompt { name: string; raw: string | null }

export interface AdminModelsRow {
  fn: string
  task: ModelTaskName
  model: string | null
  level: string | null
  calls: number | null
  microUsd: number | null
  answeredModel: string | null
}

export interface AdminModelsOther {
  fn: string
  model: string
  calls: number
  microUsd: number
  answeredModel: string | null
}

export interface AdminModelsResponse {
  month: MonthKey
  source: 'settings_file' | 'panel' | 'damaged'
  rows: AdminModelsRow[]
  otherModels: AdminModelsOther[]
  /** M4b: per group present prices, level, a previous choice and the record's rev. */
  switching?: Record<string, { prices: { inputPerMillionUsd: number; outputPerMillionUsd: number
    cacheReadPerMillionUsd: number | null; cacheWritePerMillionUsd: number | null } | null
    level: string | null; hasPrevious: boolean; rev: number }>
}

export interface AdminModelsInput {
  month: MonthKey
  prompts: readonly AdminModelsPrompt[]
  /** parseModelsConfig(MODELS_JSON): null when MODELS_JSON is absent (then the legacy path is read). */
  models: ModelsConfig | null
  /** parseModelConfig(MODEL_CONFIG_JSON): the old setting file. */
  config: ModelConfig | null
  prices: Prices | null
  keys: { ANTHROPIC_API_KEY?: string; OPENAI_API_KEY?: string }
  /** The stored model settings record text, laid over the settings the same way the routes lay it. */
  modelsRecord?: string | null
  /** The month's fnSpend counter rows; null when there are none yet or the counter is damaged. */
  rows: readonly FnSpendRow[] | null
}

/** The prompt records read only for their text: never sent as a request of their own. */
const TEXT_ONLY_PROMPTS: ReadonlySet<string> = new Set(['system.common', 'system.language.hi'])

const TASK_OF_PROMPT: Readonly<Record<string, ModelTaskName>> = {
  extract: 'extract',
  support_check: 'support_check',
  revise: 'revise_section',
  'revise.changes': 'revise_section',
  'reading.summary': 'reading_summary',
  'reading.review': 'reading_review',
  'reading.followup': 'reading_followup',
  'reading.join': 'reading_join',
}

/**
 * The task a prompt record is sent for (promptNameFor, docPromptName and READING_PROMPTS), or null when the record is
 * never sent as a request of its own: the two text-only records and any name no route asks for.
 */
export function promptTaskOf(name: string): ModelTaskName | null {
  if (TEXT_ONLY_PROMPTS.has(name)) return null
  if ((name.startsWith('section.') && name.length > 'section.'.length)
    || (name.startsWith('doc.') && name.length > 'doc.'.length)) return 'draft_section'
  return TASK_OF_PROMPT[name] ?? null
}

const recordOf = (raw: string | null): PromptRecord | null => {
  if (typeof raw !== 'string') return null
  try {
    return parsePromptRecord(JSON.parse(raw) as unknown)
  } catch {
    return null
  }
}

/** The model and level a real call of this prompt record uses, by resolveModel's own rules, or null for each. */
function choiceOf(record: PromptRecord | null, task: ModelTaskName, input: AdminModelsInput):
  { model: string | null; level: string | null } {
  if (record === null) return { model: null, level: null }
  if (input.models !== null) {
    const resolved = resolveModel({
      models: input.models, task, tier: record.tier, promptMaxOutputTokens: record.maxOutputTokens,
      prices: input.prices, keys: input.keys,
    })
    if (!resolved.ok) return { model: null, level: null }
    const options = resolved.target.options
    const level = options.provider === 'anthropic'
      ? options.thinkingLevel ?? null
      : options.reasoningEffort ?? null
    return { model: resolved.target.model, level }
  }
  if (input.config === null) return { model: null, level: null }
  const model = record.tier === 'drafting' ? input.config.drafting : input.config.light
  return { model: typeof model === 'string' && model.length > 0 ? model : null, level: null }
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The models admin answer from the prompt records, the parsed settings and the counter rows. Pure. */
export function adminModelsOf(input: AdminModelsInput): AdminModelsResponse {
  // The stored record is laid over the settings with the same withModelsRecord the routes use, so the rows show
  // the model and level a real request would use. A damaged record leaves the settings rows and says so.
  const laid = withModelsRecord(input.models, input.prices, input.modelsRecord ?? null, input.config)
  const effective: AdminModelsInput = { ...input, models: laid.models, prices: laid.prices }
  const source: AdminModelsResponse['source'] = laid.damaged ? 'damaged' : laid.source
  const counts = input.rows
  const used = new Set<number>()
  const seen = new Set<string>()
  const ordered = [...input.prompts].sort((a, b) => byText(a.name, b.name))
  const rows: AdminModelsRow[] = []
  for (const prompt of ordered) {
    if (seen.has(prompt.name)) continue
    const task = promptTaskOf(prompt.name)
    if (task === null) continue
    seen.add(prompt.name)
    const { model, level } = choiceOf(recordOf(prompt.raw), task, effective)
    let calls: number | null = null
    let microUsd: number | null = null
    let answeredModel: string | null = null
    if (counts !== null && model !== null) {
      const index = counts.findIndex((row, i) => !used.has(i) && row.fn === prompt.name && row.model === model)
      if (index >= 0) {
        used.add(index)
        const row = counts[index] as FnSpendRow
        calls = row.calls
        microUsd = row.microUsd
        answeredModel = row.answeredModel ?? null
      }
    }
    rows.push({ fn: prompt.name, task, model, level, calls, microUsd, answeredModel })
  }
  const otherModels: AdminModelsOther[] = counts === null
    ? []
    : counts
      .filter((_, i) => !used.has(i))
      .map((row) => ({
        fn: row.fn, model: row.model, calls: row.calls, microUsd: row.microUsd,
        answeredModel: row.answeredModel ?? null,
      }))
      .sort((a, b) => byText(a.fn, b.fn) || byText(a.model, b.model))
  // M4b: per group the facts the AI version screen lacks: present prices of the model in use, level, whether a
  // previous choice exists and the record's rev (0 when none).
  const parsedRecord = input.modelsRecord == null ? null : parseModelsRecordOf(input.modelsRecord)
  const groupOfTask = (task: string): string =>
    task === 'draft_section' ? 'draft' : task === 'extract' ? 'facts' : task === 'revise_section' ? 'change'
      : task === 'support_check' ? 'support' : 'read'
  const switching: Record<string, { prices: ReturnType<typeof switchPricesInUse> | null; level: string | null
    hasPrevious: boolean; rev: number }> = {}
  for (const group of ['draft', 'facts', 'change', 'support', 'read'] as const) {
    const groupRows = rows.filter((row) => groupOfTask(row.task) === group)
    const model = groupRows.find((row) => row.model !== null)?.model ?? null
    const level = groupRows.find((row) => row.level !== null)?.level ?? null
    const price = model === null ? undefined : effective.prices?.models[model]
    switching[group] = {
      prices: price === undefined ? null : switchPricesInUse(price),
      level,
      hasPrevious: parsedRecord?.previous[group] !== undefined,
      rev: parsedRecord?.rev ?? 0,
    }
  }
  return { month: input.month, source, rows, otherModels, switching }
}

const parseModelsRecordOf = (raw: string) => {
  try {
    return parseModelsRecord(raw)
  } catch {
    return null
  }
}

const switchPricesInUse = (price: { inputUsdPerMTok: number; outputUsdPerMTok: number; cachedInputUsdPerMTok?: number
  cacheWrite5mUsdPerMTok?: number; cacheWrite1hUsdPerMTok?: number }) => ({
  inputPerMillionUsd: price.inputUsdPerMTok,
  outputPerMillionUsd: price.outputUsdPerMTok,
  cacheReadPerMillionUsd: price.cachedInputUsdPerMTok ?? null,
  cacheWritePerMillionUsd: price.cacheWrite5mUsdPerMTok ?? price.cacheWrite1hUsdPerMTok ?? null,
})
