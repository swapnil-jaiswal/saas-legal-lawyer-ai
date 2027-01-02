// Piece M2b + M4a: the model group acts of the one ledger object. The admin saves one model group's choice (a version
// entry and a thinking level, or null: the group goes back to the settings file) to `admin:modelsRecord` together
// with its audit row and done record in one writes map, so the Durable Object stores them in one transaction. The
// session gate, the done lookup and the rate check run in ledgerAdminLater.ts before this file's checks.
// Before anything is stored, the NEXT record is laid over the settings (withModelsRecord) and resolveModel is run
// for the live prompt records with a made-up key text: a choice resolveModel would refuse is refused here with
// not_usable, so a saved setting can never stop drafting. Set and switch check every group the next record holds;
// Go back is the way out of trouble, so it checks only its own group's prompts, and only the readable ones.
// Pure: no clock, no I/O (the caller passes nowMs).
// M4a adds the test passes store (`admin:modelsTests`, newest 20) and the two acts that use them: switchModelGroup
// (the rules of modelSwitchRules.checkModelSwitch, then the same write as setModelGroup) and backModelGroup (restores
// the group's previous choice; no test, no reason). setModelGroup itself is unchanged and has no route.
import type { ModelPrice, Prices } from '@arzi/core/types'
import type { ModelSwitchRefusal } from '@arzi/core/limits'
import { monthKey } from '@arzi/core/quota'
import { MODEL_TASK_NAMES, THINKING_LEVELS } from './signaturesProvider'
import type { ModelTaskName, ModelUse, ModelsConfig } from './signaturesProvider'
import { resolveModel } from './modelsConfig'
import { GROUP_TASKS, parseModelsRecord, withModelsRecord } from './modelsRecord'
import type { ModelsRecord, RecordGroupChoice, RecordGroupName, RecordGroups, RecordLevel, RecordPreviousGroups, RecordVersion } from './modelsRecord'
import {
  MODEL_TEST_MAX_PASSES, checkModelBack, checkModelSwitch, isValidSwitchPrices, modelTestPassesText, parseModelTestPass,
  parseModelTestPassesText,
} from './modelSwitchRules'
import type { ModelTestPass } from './modelSwitchRules'
import { MODELS_LIST_KEY, readModelsListStored } from './ledgerModelsList'
import { AUDIT_SEQ, adminDoneKey, auditKey } from './ledgerAdminGate'
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type { AdminRefused } from './signaturesAdmin'
import type {
  AdminLaterAct, AdminLaterOp, AdminLaterResults, ApplyBackModelGroup, ApplyRecordModelTest, ApplySetModelGroup,
  ApplySwitchModelGroup, ModelGroupChoiceState, ModelTestStoredState,
} from './signaturesAdminLater'

/** The one key: the stored ModelsRecord text (modelsRecord.ts), laid over the settings by the routes. */
export const MODELS_RECORD_KEY = 'admin:modelsRecord'
/** Piece M4a: the stored test passes text, newest first, at most MODEL_TEST_MAX_PASSES. */
export const MODELS_TESTS_KEY = 'admin:modelsTests'

/** The five group names of the record (modelsRecord.ts RECORD_GROUP_NAMES). */
const GROUP_NAMES: readonly RecordGroupName[] = ['draft', 'facts', 'change', 'support', 'read']
const TIERS: readonly ModelUse[] = ['drafting', 'light']
/** A made-up key text: the ledger holds no keys, and resolveModel only checks that a key is present. */
const MADE_UP_KEY = 'made-up-key-not-a-secret'

type SwitchRefusalReason = ModelSwitchRefusal | AdminRefused['reason']
type GroupAuditAction = 'set-model-group' | 'record-model-test' | 'switch-model-group' | 'back-model-group'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNonNegativeSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** The raw stored text, or null when nothing is stored or the stored value is not text (both read as damaged). */
export function readModelsRecord(values: ReadonlyMap<string, unknown>): string | null {
  const raw = values.get(MODELS_RECORD_KEY)
  return typeof raw === 'string' ? raw : null
}

/** The stored test passes, never a throw: missing, not text, damaged JSON or a bad entry counts as no pass. */
export function readModelTestPasses(values: ReadonlyMap<string, unknown>): ModelTestPass[] {
  return parseModelTestPassesText(values.get(MODELS_TESTS_KEY))
}

/** The keys the setModelGroup act reads besides the gate's, the done key and auditSeq: the stored record only. */
export const modelsRecordActKeys = (): string[] => [MODELS_RECORD_KEY]
/** M4b: the test spend key: { [utcDay]: microUsd }, one entry for the latest tested day. */
export const MODELS_TEST_SPEND_KEY = 'admin:modelsTestSpend'
export function readModelTestSpend(values: ReadonlyMap<string, unknown>, day: string): number {
  const raw = values.get(MODELS_TEST_SPEND_KEY)
  if (!isPlainObject(raw)) return 0
  const v = raw[day]
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0
}
/** record-model-test-spend (M4b): first takes the most a test may cost (refused when the day would pass its limit),
 *  then settles to the real cost with a negative amount. Never writes an advocate's account. */
export function applyRecordModelTestSpend(values: ReadonlyMap<string, unknown>, act: { day: string; microUsd: number; dayMaxMicroUsd: number },
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>): { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> } {
  if (typeof act.day !== 'string' || act.day.length === 0 || !Number.isSafeInteger(act.microUsd)
    || !isNonNegativeSafeInteger(act.dayMaxMicroUsd)) {
    return refused('bad_request')
  }
  const before = readModelTestSpend(values, act.day)
  const after = Math.max(0, before + act.microUsd)
  if (!Number.isSafeInteger(after)) return refused('bad_request')
  if (act.microUsd > 0 && after > act.dayMaxMicroUsd) return refused('test_limit')
  writes.set(MODELS_TEST_SPEND_KEY, { [act.day]: after })
  const response: AdminActResponse<number> = { result: 'applied', before, after }
  // The done record lets the same press be recognised (the route makes no second set of calls for it).
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'recordModelTestSpend', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}

/** The keys the M4a acts read besides the gate's, the done key and auditSeq: the stored record, the test passes and
 *  (switch and back) the stored version list. */
export const modelSwitchActKeys = (): string[] => [MODELS_RECORD_KEY, MODELS_TESTS_KEY, MODELS_LIST_KEY, MODELS_TEST_SPEND_KEY]

function refused(reason: SwitchRefusalReason): { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> } {
  return { result: { ok: false, reason } as AdminRefused, writes: new Map() }
}

const isVersionEntry = (value: unknown): value is RecordVersion =>
  isPlainObject(value) && typeof value.model === 'string' && value.model.trim().length > 0
  && !value.model.includes('://') && !value.model.startsWith('//')

const isSwitchLevel = (value: unknown): boolean =>
  value === null || (typeof value === 'string' && (THINKING_LEVELS as readonly string[]).includes(value))

const sameModelPrice = (a: ModelPrice, b: ModelPrice): boolean =>
  a.inputUsdPerMTok === b.inputUsdPerMTok && a.outputUsdPerMTok === b.outputUsdPerMTok
  && a.cachedInputUsdPerMTok === b.cachedInputUsdPerMTok && a.cacheWrite5mUsdPerMTok === b.cacheWrite5mUsdPerMTok
  && a.cacheWrite1hUsdPerMTok === b.cacheWrite1hUsdPerMTok

/** Keeps only the version entries some group or previous choice names. */
function pruneVersions(versions: Record<string, RecordVersion>, groups: RecordGroups,
  previous: RecordPreviousGroups): Record<string, RecordVersion> {
  const used = new Set<string>()
  for (const choice of [...Object.values(groups), ...Object.values(previous)]) {
    if (choice !== undefined) used.add(choice.version)
  }
  const kept: Record<string, RecordVersion> = {}
  for (const [id, entry] of Object.entries(versions)) if (used.has(id)) kept[id] = entry
  return kept
}

/** The audit row of the model group acts, in the exact stored shape of ledgerAdminLimits.appendLaterAudit plus the
 *  reason (switch-model-group only). Never a price, never a key. */
function appendGroupAudit(values: ReadonlyMap<string, unknown>, writes: Map<string, unknown>, row: {
  atMs: number; by: string; action: GroupAuditAction; group: RecordGroupName
  beforeModel: string | null; beforeLevel: RecordLevel; afterModel: string | null; afterLevel: RecordLevel
  reason: string | null
}): void {
  const rawSeq = values.get(AUDIT_SEQ)
  if (rawSeq !== undefined && !(typeof rawSeq === 'number' && Number.isSafeInteger(rawSeq) && rawSeq >= 0)) {
    throw new RangeError(`usage ledger storage is unreadable: ${AUDIT_SEQ}`)
  }
  const seq = rawSeq === undefined ? 0 : rawSeq as number
  const next = seq + 1
  const month = monthKey(new Date(row.atMs))
  const key = auditKey(month, next)
  if (values.get(key) !== undefined) throw new RangeError(`usage ledger storage is unreadable: ${key}`)
  writes.set(AUDIT_SEQ, next)
  const fields: Record<string, unknown> = {
    id: `${month}:${next}`, atMs: row.atMs, by: row.by, action: row.action, outcome: 'applied',
    email: null, service: null, kind: null, amount: null, paused: null,
    group: row.group, beforeModel: row.beforeModel, beforeLevel: row.beforeLevel,
    afterModel: row.afterModel, afterLevel: row.afterLevel,
  }
  if (row.action === 'switch-model-group') fields.reason = row.reason
  writes.set(key, fields)
}

interface GroupChangeAct {
  group: RecordGroupName
  next: { version: RecordVersion; level: RecordLevel } | null
  rev: number
  settings: Extract<AdminLaterAct, { act: 'setModelGroup' }>['settings']
  prompts: Extract<AdminLaterAct, { act: 'setModelGroup' }>['prompts']
  promptsUnreadable?: true
}
type GroupDoneOp = 'setModelGroup' | 'switchModelGroup' | 'backModelGroup'

/** The checks every group change shares (group, rev, settings, prompts, the next entry). */
function validGroupChange(act: GroupChangeAct): boolean {
  if (!GROUP_NAMES.includes(act.group)) return false
  if (!isNonNegativeSafeInteger(act.rev)) return false
  if (!isPlainObject(act.settings)) return false
  if (!Array.isArray(act.prompts)) return false
  if (act.promptsUnreadable !== undefined && act.promptsUnreadable !== true) return false
  for (const prompt of act.prompts) {
    if (!isPlainObject(prompt)) return false
    if (typeof prompt.task !== 'string' || !(MODEL_TASK_NAMES as readonly string[]).includes(prompt.task)) return false
    if (typeof prompt.tier !== 'string' || !(TIERS as readonly string[]).includes(prompt.tier)) return false
    if (!isPositiveSafeInteger(prompt.maxOutputTokens)) return false
  }
  const next = act.next
  if (next !== null) {
    if (!isPlainObject(next) || !isVersionEntry(next.version)) return false
    if (!isSwitchLevel(next.level)) return false
  }
  return true
}

/**
 * One atomic ledger step: checks the expected rev, builds the next record (rev + 1; the old choice of this group
 * moves to previous; version entries that neither groups nor previous use are dropped), lays it over the settings
 * with withModelsRecord and runs resolveModel for the given live prompt records, then writes the stored record
 * text, the audit row and the done record into `writes`. A refusal returns an empty writes map.
 * - set and switch check every group the next record holds; an unreadable live prompt (of any group) is refused.
 * - Go back checks only its own group's prompts, and only the readable ones (an unreadable one is not refused).
 * - no stored record: treated as rev 0 with no groups; another rev is refused changed.
 * - a stored record parseModelsRecord refuses (damaged): replaced, rev check skipped, its text never audited.
 * - any refusal of resolveModel (or a record the settings cannot lay over): not_usable.
 * - the audit row: who, when, group, old and new model name and level, and (switch only) the reason; never a price,
 *   never a key.
 */
function writeGroupChoice(
  values: ReadonlyMap<string, unknown>,
  act: GroupChangeAct,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>,
  auditAction: GroupAuditAction,
  doneOp: GroupDoneOp,
  reason: string | null,
): { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> } {
  if (!validGroupChange(act)) return refused('bad_request')
  const next = act.next

  const raw = readModelsRecord(values)
  const stored = raw === null ? null : parseModelsRecord(raw)
  const damaged = raw !== null && stored === null
  if (!damaged && act.rev !== (stored === null ? 0 : stored.rev)) return refused('changed')

  const group = act.group
  const oldChoice: RecordGroupChoice | null = stored === null ? null : stored.groups[group] ?? null
  const oldEntry = oldChoice === null || stored === null ? undefined : stored.versions[oldChoice.version]
  const versions: Record<string, RecordVersion> = { ...(stored === null ? {} : stored.versions) }
  const groups: RecordGroups = { ...(stored === null ? {} : stored.groups) }
  const previous: RecordPreviousGroups = { ...(stored === null ? {} : stored.previous) }
  if (oldChoice === null) delete previous[group]
  else if (oldEntry === undefined) return refused('not_usable')
  else previous[group] = { version: oldChoice.version, level: oldChoice.level, entry: oldEntry }
  let nextId: string | null = null
  if (next === null) {
    delete groups[group]
  } else {
    nextId = next.version.model
    const existing = versions[nextId]
    const usedByAnother = Object.entries(groups).some(([name, choice]) =>
      name !== group && choice?.version === nextId)
    // One version has one price: sharing a version already in use at the same price keeps its entry as it is.
    // Thinking belongs to the group's own level, so the version entry's thinking field is never set by a level.
    versions[nextId] = existing !== undefined && usedByAnother && sameModelPrice(existing.price, next.version.price)
      ? existing
      : { ...next.version, thinking: existing?.thinking ?? false }
    groups[group] = { version: nextId, level: next.level as RecordLevel }
  }
  const nextRecord: ModelsRecord = {
    v: 1,
    rev: (stored === null ? 0 : stored.rev) + 1,
    versions: pruneVersions(versions, groups, previous),
    groups,
    previous,
  }
  const text = JSON.stringify(nextRecord)
  // The stored text must be readable by parseModelsRecord: an entry the parser refuses is a bad request.
  if (parseModelsRecord(text) === null) return refused('bad_request')

  // The next record laid over the settings, then each live prompt record of every group it holds resolved.
  const settings = act.settings
  const laid = withModelsRecord(
    isPlainObject(settings.models) ? settings.models as unknown as ModelsConfig : null,
    isPlainObject(settings.prices) ? settings.prices as unknown as Prices : null,
    text,
    isPlainObject(settings.legacy) ? settings.legacy as Extract<AdminLaterAct, { act: 'setModelGroup' }>['settings']['legacy'] : null,
  )
  if (laid.damaged || laid.source !== 'panel' || laid.models === null) return refused('not_usable')
  // Go back is the way out of trouble: it checks only its own group's readable prompts, never another group's.
  const ownGroupOnly = auditAction === 'back-model-group'
  if (act.promptsUnreadable === true && !ownGroupOnly) return refused('not_usable')
  for (const prompt of act.prompts) {
    const promptGroup = GROUP_NAMES.find((name) => GROUP_TASKS[name].includes(prompt.task as ModelTaskName))
    if (promptGroup === undefined || nextRecord.groups[promptGroup] === undefined) continue
    if (ownGroupOnly && promptGroup !== group) continue
    const resolved = resolveModel({
      models: laid.models,
      task: prompt.task as ModelTaskName,
      tier: prompt.tier as ModelUse,
      promptMaxOutputTokens: prompt.maxOutputTokens,
      prices: laid.prices,
      keys: { ANTHROPIC_API_KEY: MADE_UP_KEY, OPENAI_API_KEY: MADE_UP_KEY },
    })
    if (!resolved.ok) return refused('not_usable')
  }

  const oldModel = oldChoice !== null && stored !== null ? stored.versions[oldChoice.version]?.model ?? null : null
  const before: ModelGroupChoiceState = {
    version: oldChoice === null ? null : oldChoice.version,
    level: oldChoice === null ? null : oldChoice.level,
  }
  const after: ModelGroupChoiceState = next === null ? { version: null, level: null } : { version: nextId, level: next.level as RecordLevel }
  writes.set(MODELS_RECORD_KEY, text)
  appendGroupAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: auditAction, group,
    beforeModel: oldModel, beforeLevel: before.level,
    afterModel: next === null ? null : next.version.model, afterLevel: after.level,
    reason,
  })
  const response: AdminActResponse<ModelGroupChoiceState> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: doneOp, response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}

/** set-model-group (piece M2b): one group's choice, no test rules (unchanged, no route). */
export const applySetModelGroup: ApplySetModelGroup = (values, act, op, writes) =>
  writeGroupChoice(values, act, op, writes, 'set-model-group', 'setModelGroup', null)

/** record-model-test (piece M4a): keeps one test pass under `admin:modelsTests`, newest first, at most 20. */
export const applyRecordModelTest: ApplyRecordModelTest = (values, act, op, writes) => {
  const pass = parseModelTestPass(act.pass)
  if (pass === null) return refused('bad_request')
  const existing = readModelTestPasses(values)
  const newestBefore = existing.length === 0 ? 0 : existing.reduce((max, one) => Math.max(max, one.atMs), 0)
  const kept = [pass, ...existing].sort((a, b) => b.atMs - a.atMs).slice(0, MODEL_TEST_MAX_PASSES)
  writes.set(MODELS_TESTS_KEY, modelTestPassesText(kept))
  appendGroupAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'record-model-test', group: pass.group,
    beforeModel: null, beforeLevel: null, afterModel: pass.model, afterLevel: pass.level, reason: null,
  })
  const before: ModelTestStoredState = { atMs: newestBefore, kept: existing.length }
  const after: ModelTestStoredState = { atMs: kept[0]?.atMs ?? pass.atMs, kept: kept.length }
  const response: AdminActResponse<ModelTestStoredState> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'recordModelTest', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}

/** switch-model-group (piece M4a): the switch rules, then the same write as setModelGroup in the same step. A
 *  refusal (any of the table's) returns an empty writes map: nothing stored, not even the rate count. */
export const applySwitchModelGroup: ApplySwitchModelGroup = (values, act, op, writes) => {
  if (!GROUP_NAMES.includes(act.group)) return refused('bad_request')
  if (!isNonNegativeSafeInteger(act.rev)) return refused('bad_request')
  if (typeof act.model !== 'string' || act.model.length === 0) return refused('bad_request')
  if (typeof act.reason !== 'string') return refused('bad_request')
  if (!isVersionEntry(act.version) || act.version.model !== act.model) return refused('bad_request')
  if (!Array.isArray(act.promptMarks) || !act.promptMarks.every((mark) => typeof mark === 'string')) {
    // promptMarks null is the "could not be read" case (not_usable below); another shape is a bad request.
    if (act.promptMarks !== null) return refused('bad_request')
  }
  if (act.presentPrices !== null && !isValidSwitchPrices(act.presentPrices)) return refused('bad_request')
  if (act.priceSeen !== undefined && act.priceSeen !== true) return refused('bad_request')

  const raw = readModelsRecord(values)
  const stored = raw === null ? null : parseModelsRecord(raw)
  const damaged = raw !== null && stored === null
  if (!damaged && act.rev !== (stored === null ? 0 : stored.rev)) return refused('changed')

  const entries = readModelsListStored(values).entries
  // The line comes from the service's own list, else from the entry; an entry that names another line is refused.
  const listed = entries?.find((one) => one.id === act.model)?.line ?? null
  if (listed !== null && listed !== act.version.family) return refused('bad_request')
  const family = act.version.family
  const check = checkModelSwitch({
    wish: {
      group: act.group, model: act.model, level: act.level, prices: act.prices,
      ...(act.priceSeen === true ? { priceSeen: true as const } : {}), reason: act.reason,
    },
    passes: readModelTestPasses(values),
    presentPrices: act.presentPrices,
    promptMarks: act.promptMarks,
    family,
    clearlyBetter: false, // no comparison is stored yet (K8)
    nowMs: op.nowMs,
  })
  if (!check.ok) return refused(check.refused)
  // The entry that is stored must be the one that was tested: its prices are the wished ones.
  if (act.version.price.inputUsdPerMTok !== act.prices.inputPerMillionUsd
    || act.version.price.outputUsdPerMTok !== act.prices.outputPerMillionUsd) return refused('bad_request')
  return writeGroupChoice(values, {
    group: act.group, next: { version: act.version, level: act.level as RecordLevel }, rev: act.rev,
    settings: act.settings, prompts: act.prompts,
    ...(act.promptsUnreadable === true ? { promptsUnreadable: true as const } : {}),
  }, op, writes, 'switch-model-group', 'switchModelGroup', act.reason)
}

/** back-model-group (piece M4a): restores the group's previous choice (or the settings file), no test, no reason;
 *  the present choice becomes the new previous. The stored version list comes from `admin:modelsList`. */
export const applyBackModelGroup: ApplyBackModelGroup = (values, act, op, writes) => {
  if (!GROUP_NAMES.includes(act.group)) return refused('bad_request')
  if (!isNonNegativeSafeInteger(act.rev)) return refused('bad_request')
  if (!isPlainObject(act.settings) || !Array.isArray(act.prompts)) return refused('bad_request')

  const raw = readModelsRecord(values)
  const stored = raw === null ? null : parseModelsRecord(raw)
  const damaged = raw !== null && stored === null
  if (!damaged && act.rev !== (stored === null ? 0 : stored.rev)) return refused('changed')

  const entries = readModelsListStored(values).entries
  const check = checkModelBack({ group: act.group, stored, versions: entries ?? null })
  if (!check.ok) return refused(check.refused)
  const previousChoice = stored?.previous[act.group] ?? null
  let next: { version: RecordVersion; level: RecordLevel } | null = null
  if (previousChoice !== null && stored !== null) {
    const sharedByOther = GROUP_NAMES.some((name) =>
      name !== act.group && stored.groups[name]?.version === previousChoice.version)
    // One version has one price: when another group uses this version now, its present entry stays as it is.
    const version = sharedByOther ? stored.versions[previousChoice.version] : previousChoice.entry
    if (version === undefined) return refused('not_usable')
    next = { version, level: previousChoice.level }
  }
  return writeGroupChoice(values, {
    group: act.group, next, rev: act.rev, settings: act.settings, prompts: act.prompts,
    ...(act.promptsUnreadable === true ? { promptsUnreadable: true as const } : {}),
  }, op, writes, 'back-model-group', 'backModelGroup', null)
}
