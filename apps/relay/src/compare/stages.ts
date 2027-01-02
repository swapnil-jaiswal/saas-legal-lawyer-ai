// K3c: from the invented cases to the ready requests, in two stages (laptop only; pure building, no network).
// Stage 1 holds every request that needs no earlier section: the leaf model sections of the case's paper type, the
// extract task ('facts' of buildCompareRequest) and the key changes on leaf sections. Stage 2 holds the sections (and
// changes) that need earlier ones; both sides get the old side's first good draft of each earlier section, taken from
// what stage 1 collected. A refused stage writes nothing.
import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { definitionFor } from '@arzi/core/buildDocument'
import type { DocSectionDef, DocTypeDefinition } from '@arzi/core/doctype'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import { MAX_LIMIT_DOLLARS, planRun, type PlanItem, type PlanResult } from '@arzi/core/compare/plan'
import type { K2Case } from '@arzi/core/modelCompare/keyTypes'
import { customIdFor } from './batch'
import { buildCompareRequest, savedSectionsFrom, type SavedDraft, type SideName } from './requests'
import { bodyBytes, newRun, planFor, readRun, saveRun, type RunSettings, type RunState, type StoredResult } from './runFile'
import type { PromptRecord } from '../signatures'

/** The plan section name of the extract task ('facts' in buildCompareRequest). */
export const EXTRACT_SECTION = 'facts_from_source'
/** Prefix of the plan section name of a key change: change.<change id>. */
export const CHANGE_PREFIX = 'change.'
export const COLLECT_STAGE_1 = 'Collect stage 1 first.'
export const PROMPTS_CHANGED = 'This run was made with other prompts. Start a new run.'

export type StageNo = 1 | 2

/** Section titles (Hindi titles and one plain word) the invented key changes use, mapped to the section keys. */
const TITLE_ALIASES: Readonly<Record<string, string>> = {
  relief: 'prayer',
  grounds: 'grounds_of_appeal',
  'तथ्य': 'facts',
  'आधार': 'grounds',
  'राहत': 'prayer',
  'प्रार्थना': 'prayer',
  'अपील के आधार': 'grounds_of_appeal',
  'विधि के प्रश्न': 'questions_of_law',
}

export function caseOf(caseId: string): K2Case | null {
  return K2_CASES.find((one) => one.id === caseId) ?? null
}

/** The sections the paper type really drafts: the model ones, in document order. */
export function modelSections(def: DocTypeDefinition): DocSectionDef[] {
  return def.sections.filter((one) => one.source === 'model')
}

/** Resolves the section a key change names: a section key, a model section title, or a known title alias. */
export function resolveChangeSection(def: DocTypeDefinition, named: string): string | null {
  const model = modelSections(def)
  const byKey = model.find((one) => one.key === named || one.key === named.toLowerCase())
  if (byKey !== undefined) return byKey.key
  const lower = named.trim().toLowerCase()
  const byTitle = model.find((one) => one.title.trim().toLowerCase() === lower)
  if (byTitle !== undefined) return byTitle.key
  const aliased = TITLE_ALIASES[named.trim()] ?? TITLE_ALIASES[lower]
  if (aliased !== undefined && model.some((one) => one.key === aliased)) return aliased
  return null
}

/**
 * The sections the first run compares, per paper type: facts, grounds (or grounds of appeal), prayer, and for the
 * replication its reply. Synopsis, affidavit, verification and questions of law are not compared.
 */
const COMPARED_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  petition: ['facts', 'grounds', 'prayer'],
  first_appeal: ['facts', 'grounds_of_appeal', 'prayer'],
  replication: ['reply'],
}

/** The plan section names of one case: the compared model sections, the extract task, and each change of the key. */
export function planSectionNames(kase: K2Case): string[] {
  const def = definitionFor(kase.docTypeId)
  if (def === null) return []
  const compared = COMPARED_SECTIONS[def.id] ?? []
  const sections = modelSections(def).map((one) => one.key).filter((key) => compared.includes(key))
  return [...sections, EXTRACT_SECTION, ...kase.key.changes.map((ch) => CHANGE_PREFIX + ch.id)]
}

/** The plan stage a model section belongs to: 1 when it needs no earlier section. */
export function sectionStage(section: DocSectionDef): StageNo {
  return section.contextFrom.length === 0 ? 1 : 2
}

export interface StageRequest {
  id: string
  task: 'section' | 'facts' | 'change'
  section: string
  stage: StageNo
  side: SideName
  draftNo: 1 | 2
  changeId?: string
}

export interface PlannedItem {
  id: string
  section: string
  model: string
  level: string
  side: 'left' | 'right'
  repeat: number
}

/**
 * The requests of one stage for one case, taken only from the planned items (so every id is planRun's id). Code
 * sections the paper type does not draft are skipped. A change naming no model section refuses the whole case.
 */
export function stageRequests(kase: K2Case, def: DocTypeDefinition, items: readonly PlannedItem[], stage: StageNo):
  { ok: true; requests: StageRequest[] } | { ok: false; error: string } {
  const model = new Map(modelSections(def).map((one) => [one.key, one]))
  const requests: StageRequest[] = []
  for (const item of items) {
    const side: SideName = item.side === 'left' ? 'old side' : 'new side'
    if (item.repeat !== 1 && item.repeat !== 2) continue
    const draftNo = item.repeat
    if (item.section === EXTRACT_SECTION) {
      if (stage === 1) requests.push({ id: item.id, task: 'facts', section: EXTRACT_SECTION, stage: 1, side, draftNo })
      continue
    }
    if (item.section.startsWith(CHANGE_PREFIX)) {
      const changeId = item.section.slice(CHANGE_PREFIX.length)
      const change = kase.key.changes.find((ch) => ch.id === changeId)
      if (change === undefined) continue
      const target = resolveChangeSection(def, change.section)
      if (target === null) {
        return { ok: false, error: `refused: ${kase.id} change ${change.id}: the paper type drafts no section named ${change.section}` }
      }
      const targetDef = model.get(target)!
      if (sectionStage(targetDef) === stage) {
        requests.push({ id: item.id, task: 'change', section: target, stage, side, draftNo, changeId: change.id })
      }
      continue
    }
    const sectionDef = model.get(item.section)
    if (sectionDef === undefined) continue
    if (sectionStage(sectionDef) === stage) {
      requests.push({ id: item.id, task: 'section', section: item.section, stage, side, draftNo })
    }
  }
  return { ok: true, requests }
}

/** The prompts folder: one JSON per live prompt record, named <record key>.json. Only the names are read printed. */
export function readPromptsFolder(dir: string): Record<string, PromptRecord> {
  const prompts: Record<string, PromptRecord> = {}
  if (!existsSync(dir)) return prompts
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    const key = name.slice(0, -'.json'.length)
    prompts[key] = JSON.parse(readFileSync(join(dir, name), 'utf8')) as PromptRecord
  }
  return prompts
}

function fingerprintFor(kase: K2Case, settings: RunSettings, prompts: Readonly<Record<string, PromptRecord>>): string {
  const spec = settings.cases?.find((one) => one.caseId === kase.id)
  const promptFacts = Object.keys(prompts).sort().map((key) => {
    const record = prompts[key]
    const textHash = createHash('sha256').update(String(record?.text ?? ''), 'utf8').digest('hex')
    return `${key}=${String(record?.version ?? '')}:${textHash}`
  })
  const text = JSON.stringify({
    caseId: kase.id,
    caseVersion: spec?.caseVersion ?? '',
    promptVersions: [settings.sides?.left?.promptVersion ?? '', settings.sides?.right?.promptVersion ?? ''],
    promptFacts,
  })
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function wasSent(state: RunState): boolean {
  return state.ledger.length > 0 || state.pendingSend !== null || Object.keys(state.results).length > 0
}

function stopOfStored(result: StoredResult): string {
  if (result.kind === 'good') return 'end_turn'
  if (result.kind === 'cut_off') return 'max_tokens'
  return 'other'
}

/** The old side's collected drafts of the named sections, from what stage 1 stored. */
function oldSideDrafts(state: RunState, caseId: string, needed: readonly string[]): SavedDraft[] {
  const drafts: SavedDraft[] = []
  for (const section of needed) {
    let found = false
    for (const item of state.items) {
      if (item.caseId !== caseId || item.side !== 'left' || item.section !== section) continue
      const stored = state.results[item.id]
      if (stored === undefined) continue
      found = true
      drafts.push({ side: 'old side', section, draftNo: item.repeat === 2 ? 2 : 1, stopReason: stopOfStored(stored), text: stored.text ?? '' })
    }
    if (!found) drafts.push({ side: 'old side', section, draftNo: 1, stopReason: null, text: '' })
  }
  return drafts
}

function writeBodies(path: string, bodies: Record<string, Record<string, unknown>>): void {
  const temp = path + '.tmp'
  const fd = openSync(temp, 'w', 0o600)
  try {
    writeSync(fd, JSON.stringify(bodies))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, path)
}

/** Whether the old side has any collected answer for that case and section (stage 1 or an earlier stage 2 round). */
function hasCollected(state: RunState, caseId: string, section: string): boolean {
  return state.items.some((item) => item.caseId === caseId && item.side === 'left' && item.section === section
    && state.results[item.id] !== undefined)
}

export interface PrepareDeps {
  dir: string
  stage: StageNo
  caseId: string
  settings: RunSettings
  prompts: Readonly<Record<string, PromptRecord>>
  now: string
  day?: string
}

export type PrepareOutcome =
  | { ok: true; stage: StageNo; caseId: string; count: number; waiting: number; file: string; line: string; warnings: string[] }
  | { ok: false; error: string }

/** The items planned for one case only, so preparing a later case does not need an earlier one to be sent. A case
 * too dear for the limit still gets its bodies built (prepare spends nothing): the send does the money check. */
function casePlan(state: RunState, caseId: string, now: string): PlanResult {
  const single: RunState = { ...state, settings: { ...state.settings, cases: (state.settings.cases ?? []).filter((one) => one.caseId === caseId) } }
  const plan = planFor(single, now)
  if (plan.ok || plan.reason !== 'over_limit') return plan
  return planFor({ ...single, settings: { ...single.settings, limitDollars: MAX_LIMIT_DOLLARS } }, now)
}

/**
 * Builds the bodies of one stage for one case and writes them (mode 600) as { item id: body }, in a file per case and
 * stage, the file `send --bodies` reads. Refusals write nothing. No line ever holds prompt text, draft text, a party
 * name or a key.
 */
export function prepareRun(deps: PrepareDeps): PrepareOutcome {
  const kase = caseOf(deps.caseId)
  if (kase === null) return { ok: false, error: `refused: no case ${deps.caseId}` }
  const def = definitionFor(kase.docTypeId)
  if (def === null) return { ok: false, error: `refused: ${kase.id}: unknown paper type` }
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  const state = read.state ?? newRun(deps.settings)
  const fingerprint = fingerprintFor(kase, deps.settings, deps.prompts)
  const storedPrint = state.prepared?.fingerprints[kase.id]
  if (storedPrint !== undefined && storedPrint !== fingerprint && wasSent(state)) {
    return { ok: false, error: PROMPTS_CHANGED }
  }
  const plan = casePlan(state, kase.id, deps.now)
  if (!plan.ok) return { ok: false, error: `refused: ${plan.reason}` }
  const items = plan.items
  if (items.length === 0) {
    // Either every planned item of the case is already sent, or the case has no planned sections at all.
    const all = planRun({ ...state.settings, cases: (state.settings.cases ?? []).filter((one) => one.caseId === kase.id), now: deps.now, ledgerLines: [] })
    const sentIds = new Set(state.ledger.flatMap((line) => line.kind === 'batch_sent' ? line.itemIds : []))
    if (all.ok && all.items.length > 0 && all.items.every((one) => sentIds.has(one.id))) {
      const file = `prepared-stage${deps.stage}-${kase.id}.json`
      writeBodies(join(deps.dir, file), {})
      return { ok: true, stage: deps.stage, caseId: kase.id, count: 0, waiting: 0, file,
        line: `prepared stage ${deps.stage} for ${kase.id}: 0 requests, nothing left`, warnings: [] }
    }
    return { ok: false, error: `refused: no planned items for ${kase.id}` }
  }

  const first = stageRequests(kase, def, items, 1)
  if (!first.ok) return first
  const planned = deps.stage === 1 ? first : stageRequests(kase, def, items, 2)
  if (!planned.ok) return planned

  if (deps.stage === 2) {
    const collected = first.requests.every((one) => state.results[one.id] !== undefined)
    if (!collected) return { ok: false, error: COLLECT_STAGE_1 }
  }

  const day = state.prepared?.day ?? deps.day ?? deps.now.slice(0, 10)
  const prompts: Record<string, PromptRecord> = { ...deps.prompts }
  const settings = { outputMode: deps.settings.outputMode ?? ('json_schema' as const), prompts }
  const bodies: Record<string, Record<string, unknown>> = {}
  let waiting = 0
  const modelByKey = new Map(modelSections(def).map((one) => [one.key, one]))
  for (const req of planned.requests) {
    if (state.results[req.id] !== undefined) continue
    let savedSections: Record<string, string> | undefined
    if (req.stage === 2) {
      // Ready only once every earlier section it needs is collected on the old side; else a later stage 2 round.
      const ctx = modelByKey.get(req.section)?.contextFrom ?? []
      if (!ctx.every((key) => hasCollected(state, kase.id, key))) { waiting++; continue }
      const drafts = oldSideDrafts(state, kase.id, ctx)
      const saved = savedSectionsFrom(drafts)
      if (!saved.ok) return { ok: false, error: `refused: ${kase.id} ${req.section}: no good old side draft of ${saved.section ?? req.section}` }
      savedSections = saved.savedSections
    }
    const built = buildCompareRequest({
      case: kase,
      task: req.task,
      section: req.task === 'facts' ? undefined : req.section,
      changeId: req.changeId,
      side: { model: items.find((item) => item.id === req.id)!.model, level: items.find((item) => item.id === req.id)!.level },
      settings,
      savedSections,
      requestId: req.id,
      today: day,
      hindiLines: false,
    })
    if (!built.ok) {
      if (built.reason === 'prompt_missing') return { ok: false, error: `refused: a prompt record is missing: ${built.record ?? ''}` }
      return { ok: false, error: `refused: ${kase.id} ${req.section}: ${built.message}` }
    }
    bodies[req.id] = built.body
  }

  const next: RunState = {
    ...state,
    items: [...state.items, ...items.filter((item) => !state.items.some((one) => one.id === item.id))],
    customIds: { ...state.customIds },
    prepared: {
      day,
      fingerprints: { ...(state.prepared?.fingerprints ?? {}), [kase.id]: fingerprint },
    },
  }
  for (const item of items) next.customIds[customIdFor(item.id)] = item.id
  const file = `prepared-stage${deps.stage}-${kase.id}.json`
  writeBodies(join(deps.dir, file), bodies)
  saveRun(deps.dir, next)
  // A body larger than the settings allow is still written (prepare spends nothing), and one line per section names
  // what the settings allow and what this request needs: the input side is the body's JSON bytes.
  const sectionSizes = new Map<string, { item: PlanItem; bytes: number; maxTokens: number }>()
  for (const item of items) {
    const body = bodies[item.id]
    if (body === undefined) continue
    const bytes = bodyBytes(body)
    const raw: unknown = body.max_tokens
    const maxTokens = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
    const prev = sectionSizes.get(item.section)
    if (prev === undefined) sectionSizes.set(item.section, { item, bytes, maxTokens })
    else sectionSizes.set(item.section, { item: prev.item, bytes: Math.max(prev.bytes, bytes), maxTokens: Math.max(prev.maxTokens, maxTokens) })
  }
  const warnings: string[] = []
  for (const [section, sizes] of sectionSizes) {
    if (sizes.bytes <= sizes.item.inputTokens && sizes.maxTokens <= sizes.item.outputLimitTokens) continue
    warnings.push(`${kase.id} ${section}: the settings allow ${sizes.item.inputTokens} input and ${sizes.item.outputLimitTokens} output tokens, this request needs ${sizes.bytes} and ${sizes.maxTokens}`)
  }
  const count = Object.keys(bodies).length
  const waitLine = waiting > 0 ? `; ${waiting} wait: run collect, then prepare stage 2 once more` : ''
  return { ok: true, stage: deps.stage, caseId: kase.id, count, waiting, file,
    line: `prepared stage ${deps.stage} for ${kase.id}: ${count} requests${waitLine}`, warnings }
}
