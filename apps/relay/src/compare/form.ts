// K3e: the dry run of the request form (laptop only): every request of a full comparison is built through the real
// builders -- all six cases, both sides, both drafts, stage 1, stage 2 with pretend saved sections, the facts task,
// the changes, the judge's self-test and the judge's pairs -- and each body is checked against the rules the newer
// models enforce. It sends nothing, reads no key, never touches the network and stores nothing.
import { definitionFor } from '@arzi/core/buildDocument'
import { itemId, type PlanItem } from '@arzi/core/compare/plan'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import { K5_QUESTIONS, buildRequest } from '@arzi/core/modelCompare/judge'
import type { K2Case } from '@arzi/core/modelCompare/keyTypes'
import { judgeBodyFor, selfTestRequests } from './judgeRun'
import { buildCompareRequest, savedSectionsFrom, type CompareSide, type SideName } from './requests'
import { readPromptsFolder, planSectionNames, stageRequests, type StageNo, type StageRequest } from './stages'
import type { RunSettings } from './runFile'
import { readFileSync } from 'node:fs'
import type { CliIo } from './cli'
import type { PromptRecord } from '../signatures'

export type Place = SideName | 'judge'
export const PLACES: readonly Place[] = ['old side', 'new side', 'judge']
export const MIN_ANSWER_TOKENS = 2000

const SCHEMA_WORDS = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const',
  'description', 'anyOf', '$defs', '$ref'])

function schemaWalk(node: unknown, onNode: (obj: Record<string, unknown>) => void, onWord: (word: string) => void): void {
  if (Array.isArray(node)) {
    for (const one of node) schemaWalk(one, onNode, onWord)
    return
  }
  if (node === null || typeof node !== 'object') return
  const obj = node as Record<string, unknown>
  onNode(obj)
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'properties' || key === '$defs') {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        for (const child of Object.values(value as Record<string, unknown>)) schemaWalk(child, onNode, onWord)
      }
      continue
    }
    if (!SCHEMA_WORDS.has(key)) {
      onWord(key)
      continue
    }
    if (key === 'items' || key === 'anyOf' || (key === 'additionalProperties' && value !== null && typeof value === 'object')) {
      schemaWalk(value, onNode, onWord)
    }
  }
}

/** Checks one upstream body against the table. Returns one plain line per kind of problem, never the model or a text. */
export function formProblems(body: Record<string, unknown>, kind: 'draft' | 'judge'): string[] {
  const problems: string[] = []
  const toolChoice = body.tool_choice as { type?: unknown } | undefined
  if (toolChoice !== undefined && toolChoice !== null && typeof toolChoice === 'object'
    && (toolChoice.type === 'tool' || toolChoice.type === 'any')) problems.push('forced tool: newer models refuse it')
  if (body.temperature !== undefined || body.top_p !== undefined || body.top_k !== undefined) {
    problems.push('sampling setting: refused')
  }
  const thinking = body.thinking as { type?: unknown; budget_tokens?: unknown } | undefined
  if (thinking !== undefined && thinking !== null && typeof thinking === 'object'
    && (thinking.type === 'disabled' || thinking.budget_tokens !== undefined)) problems.push('thinking setting: refused')
  const outputConfig = body.output_config as { effort?: unknown; format?: { schema?: unknown } } | undefined
  const effort = outputConfig !== undefined && outputConfig !== null && typeof outputConfig === 'object'
    ? outputConfig.effort : undefined
  if (effort !== 'low' && effort !== 'medium' && effort !== 'high') problems.push('no level')
  const messages = body.messages
  if (Array.isArray(messages) && messages.length > 0) {
    const last = messages[messages.length - 1] as { role?: unknown } | null
    if (last !== null && typeof last === 'object' && last.role === 'assistant') problems.push('prefilled answer: refused')
  }
  const schema = outputConfig !== undefined && outputConfig !== null && typeof outputConfig === 'object'
    && outputConfig.format !== undefined && outputConfig.format !== null && typeof outputConfig.format === 'object'
    ? outputConfig.format.schema : undefined
  if (schema !== undefined && schema !== null && typeof schema === 'object') {
    const badWords = new Set<string>()
    let openObject = false
    schemaWalk(schema, (obj) => {
      const isObject = obj.type === 'object' || (obj.properties !== undefined && obj.properties !== null && typeof obj.properties === 'object')
      if (!isObject) return
      const required = Array.isArray(obj.required) ? obj.required.map(String) : []
      let open = obj.additionalProperties !== false
      if (obj.properties !== null && typeof obj.properties === 'object' && !Array.isArray(obj.properties)) {
        for (const name of Object.keys(obj.properties as Record<string, unknown>)) {
          if (!required.includes(name)) open = true
        }
      }
      if (open) openObject = true
    }, (word) => { badWords.add(word) })
    for (const word of Array.from(badWords).sort()) problems.push(`schema word ${word}`)
    if (openObject) problems.push('open object in the schema')
  }
  const maxTokens = body.max_tokens
  if (typeof maxTokens !== 'number' || !Number.isInteger(maxTokens) || maxTokens < MIN_ANSWER_TOKENS) {
    problems.push('answer limit too small')
  }
  if (body.stream === true) problems.push('stream in a batch')
  void kind
  return problems
}

export interface FormDeps {
  settings: RunSettings
  prompts: Readonly<Record<string, PromptRecord>>
  day: string
}

export interface FormOutcome {
  requests: number
  problems: number
  lines: string[]
  counts: Record<Place, number>
  byKind: Record<string, number>
  problemCounts: Record<string, number>
}

const PRETEND_SAVED = 'The record states the facts as pleaded.'
const PRETEND_OLD = 'Pretend grounds draft of the old side.'
const PRETEND_NEW = 'Pretend grounds draft of the new side.'

function draftItemsFor(kase: K2Case, settings: RunSettings, repeat: 1 | 2): PlanItem[] {
  const spec = settings.cases?.find((one) => one.caseId === kase.id)
  const items: PlanItem[] = []
  for (const section of planSectionNames(kase)) {
    for (const side of ['left', 'right'] as const) {
      const cfg = settings.sides?.[side]
      const model = cfg?.model ?? ''
      const level = cfg?.level ?? ''
      const key = { caseId: kase.id, section, model, level, promptVersion: cfg?.promptVersion ?? '',
        caseVersion: spec?.caseVersion ?? '', side, repeat }
      items.push({ ...key, id: itemId(key), inputTokens: 0, outputLimitTokens: 0, highestMicroUsd: 0 })
    }
  }
  return items
}

/** Builds and checks every request of a full run with the given settings. Pure: no key, no network, no writes. */
export function checkForm(deps: FormDeps): FormOutcome {
  const counts: Record<Place, number> = { 'old side': 0, 'new side': 0, judge: 0 }
  const problemCounts: Record<string, number> = {}
  const placeCounts: Record<Place, Record<string, number>> = { 'old side': {}, 'new side': {}, judge: {} }
  const byKind: Record<string, number> = { facts: 0, sectionStage1: 0, sectionStage2: 0, change: 0, judgeSelfTest: 0, judgePairs: 0 }
  let requests = 0
  const add = (place: Place, kindKey: string, built: string[] | null): void => {
    requests += 1
    counts[place] += 1
    byKind[kindKey] = (byKind[kindKey] ?? 0) + 1
    for (const problem of built === null ? ['request not built'] : built) {
      problemCounts[problem] = (problemCounts[problem] ?? 0) + 1
      placeCounts[place][problem] = (placeCounts[place][problem] ?? 0) + 1
    }
  }
  const settings = { outputMode: (deps.settings.outputMode ?? 'json_schema') as 'json_schema' | 'forced_tool', prompts: deps.prompts }

  for (const kase of K2_CASES) {
    const def = definitionFor(kase.docTypeId)
    if (def === null) continue
    for (const repeat of [1, 2] as const) {
      const items = draftItemsFor(kase, deps.settings, repeat)
      const modelByKey = new Map(def.sections.map((one) => [one.key, one]))
      for (const stage of [1, 2] as StageNo[]) {
        const planned = stageRequests(kase, def, items, stage)
        if (!planned.ok) continue
        for (const req of planned.requests as StageRequest[]) {
          const place: Place = req.side
          const item = items.find((one) => one.id === req.id)
          const side: CompareSide = { model: item?.model ?? '', level: item?.level ?? '' }
          const kindKey = req.task === 'facts' ? 'facts' : req.task === 'change' ? 'change'
            : req.stage === 2 ? 'sectionStage2' : 'sectionStage1'
          let savedSections: Record<string, string> | undefined
          if (req.stage === 2) {
            const needed = modelByKey.get(req.section)?.contextFrom ?? []
            const saved = savedSectionsFrom(needed.map((section) => ({ side: 'old side' as SideName, section, draftNo: 1 as const,
              stopReason: 'end_turn', text: PRETEND_SAVED })))
            if (!saved.ok) { add(place, kindKey, null); continue }
            savedSections = saved.savedSections
          }
          const built = buildCompareRequest({
            case: kase, task: req.task, section: req.task === 'facts' ? undefined : req.section, changeId: req.changeId,
            side, settings, savedSections, requestId: req.id, today: deps.day, hindiLines: false,
          })
          add(place, kindKey, built.ok ? formProblems(built.body, 'draft') : null)
        }
      }
    }
  }

  const j = deps.settings.judge
  const judgeReady = j !== undefined && j !== null && typeof j.model === 'string' && j.model.trim() !== ''
    && typeof j.level === 'string' && j.level.trim() !== '' && Number.isInteger(j.outputLimitTokens)
  if (!judgeReady) {
    requests += 1
    counts.judge += 1
    problemCounts['judge setting missing'] = (problemCounts['judge setting missing'] ?? 0) + 1
  } else {
    for (const req of selfTestRequests()) {
      const body = judgeBodyFor({ model: j.model, level: j.level, outputLimitTokens: j.outputLimitTokens }, req)
      add('judge', 'judgeSelfTest', formProblems(body, 'judge'))
    }
    for (const kase of K2_CASES) {
      for (const q of K5_QUESTIONS) {
        for (const order of ['old-new', 'new-old'] as const) {
          const req = buildRequest({ id: kase.id, source: kase.source }, q, PRETEND_OLD, PRETEND_NEW, order)
          const body = judgeBodyFor({ model: j.model, level: j.level, outputLimitTokens: j.outputLimitTokens }, req)
          add('judge', 'judgePairs', formProblems(body, 'judge'))
        }
      }
    }
  }

  const lines: string[] = []
  // Problem lines name only the kind, the place and the count: never a model name or any text of a request.
  for (const place of PLACES) {
    for (const problem of Object.keys(placeCounts[place]).sort()) {
      lines.push(`${problem} | ${place} | ${placeCounts[place][problem]}`)
    }
  }
  const problems = Object.values(problemCounts).reduce((sum, n) => sum + n, 0)
  lines.push(`form: ${requests} requests, ${problems} problems`)
  return { requests, problems, lines, counts, byKind, problemCounts }
}

/** Reads the settings file and the prompts folder from the command line flags and prints the form result. */
export function formCommand(opts: Map<string, string>, io: CliIo): number {
  const settingsPath = opts.get('settings')
  if (settingsPath === undefined || settingsPath === 'true') {
    io.print('--settings <file> is needed for form')
    return 1
  }
  const promptsDir = opts.get('prompts')
  if (promptsDir === undefined || promptsDir === '' || promptsDir === 'true') {
    io.print('--prompts <folder> is needed for form')
    return 1
  }
  let settings: RunSettings
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf8')) as RunSettings
  } catch {
    io.print('the settings file is not readable JSON')
    return 1
  }
  if (settings === null || typeof settings !== 'object') {
    io.print('the settings file is not readable JSON')
    return 1
  }
  const outcome = checkForm({ settings, prompts: readPromptsFolder(promptsDir), day: io.now().slice(0, 10) })
  for (const line of outcome.lines) io.print(line)
  return outcome.problems === 0 ? 0 : 1
}
