// K3b part 2b: the run file, the lock, the key file facts and the send/status/collect/recover/report steps of the
// comparison (laptop only; never part of the site or the relay bundle).
import { createHash } from 'node:crypto'
import { chmodSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import process from 'node:process'
import { readResult, type CollectedResult, type ResultKind } from '@arzi/core/compare/collect'
import { checkKeyFile, safeError } from '@arzi/core/compare/keyFile'
import { MAX_LIMIT_DOLLARS, MICRO_USD_PER_DOLLAR, planRun, spentSoFar, type BatchFactor, type CaseSpec, type LedgerLine, type PlanItem, type PlanResult, type PriceSpec, type SideInput, type Sums } from '@arzi/core/compare/plan'
import { buildReport, itemCostMicroUsd, renderReport, type ReportItem } from '@arzi/core/compare/report'
import { MAY_HAVE_SENT, chooseRecovered, customIdFor, fetchResults, getBatch, listBatches, postBatch, type FetchLike } from './batch'

export const RUN_FILE = 'run.json'
export const LOCK_FILE = 'compare.lock'

/** The settings file of a run: everything planRun takes, plus the service host and the live key file to compare with. */
export interface RunSettings {
  host: string
  limitDollars?: number | null
  sides?: { left?: SideInput; right?: SideInput } | null
  prices?: Record<string, PriceSpec | undefined> | null
  batchFactor?: BatchFactor
  cases?: CaseSpec[]
  language?: string
  liveKeyFile?: string
  /** The judge model and its caps: judge requests are planned and checked with these. */
  judge?: { model: string; level: string; inputTokens: number; outputLimitTokens: number }
  /** Output mode of the upstream body (prepare builds with it); json_schema when absent. */
  outputMode?: 'json_schema' | 'forced_tool'
}

/** One collected answer as the run file keeps it. The answer text stays in the run file and never goes to the report. */
export interface StoredResult extends CollectedResult {
  costMicroUsd: number
  costBasis: 'tokens' | 'highest' | 'zero'
  missing?: boolean
}

/** The line written to disk (fsync) before the POST. Its item ids and highest cost count until recover links a batch. */
export interface PendingSend {
  itemIds: string[]
  highestMicroUsd: number
  at: string
}

export interface RunState {
  version: 1
  host: string
  settings: RunSettings
  items: PlanItem[]
  /** Short custom id to full item id, so the full id stands in the run file. */
  customIds: Record<string, string>
  ledger: LedgerLine[]
  pendingSend: PendingSend | null
  results: Record<string, StoredResult>
  /** What prepare stored: the fixed day of the requests and each case's prompt and case version print. */
  prepared?: { day: string; fingerprints: Record<string, string> }
  /** The clock of the first send: the rule has to be stored before it. */
  firstSendAt?: string
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function newRun(settings: RunSettings): RunState {
  return { version: 1, host: settings.host, settings, items: [], customIds: {}, ledger: [], pendingSend: null, results: {} }
}

function checksumOf(state: RunState): string {
  return sha256Hex(JSON.stringify(state))
}

/** Reads the run file. A missing file is null; a broken one or one changed by hand is refused. */
export function readRun(dir: string): { ok: true; state: RunState | null } | { ok: false; error: string } {
  const path = join(dir, RUN_FILE)
  if (!existsSync(path)) return { ok: true, state: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return { ok: false, error: 'run file is broken; nothing sent' }
  }
  const file = parsed as { checksum?: unknown; state?: unknown } | null
  if (file === null || typeof file !== 'object' || typeof file.checksum !== 'string' || file.state === null || typeof file.state !== 'object') {
    return { ok: false, error: 'run file is broken; nothing sent' }
  }
  const state = file.state as RunState
  if (state.version !== 1 || checksumOf(state) !== file.checksum) {
    return { ok: false, error: 'run file changed by hand or broken; nothing sent' }
  }
  return { ok: true, state }
}

/** Writes the run file whole: temp file, fsync, rename, fsync of the folder. Mode 600. */
export function saveRun(dir: string, state: RunState): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, RUN_FILE)
  const temp = path + '.tmp'
  const text = JSON.stringify({ checksum: checksumOf(state), state })
  const fd = openSync(temp, 'w', 0o600)
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, path)
  const dirFd = openSync(dir, 'r')
  try {
    fsyncSync(dirFd)
  } finally {
    closeSync(dirFd)
  }
}

/** The ledger as the plan reads it: a pending send counts at its highest cost until recover links a real batch. */
export function plannedLedger(state: RunState): LedgerLine[] {
  const lines: LedgerLine[] = [...state.ledger]
  if (state.pendingSend !== null) {
    lines.push({ kind: 'batch_sent', batchId: 'about-to-send', itemIds: state.pendingSend.itemIds, worstCaseMicroUsd: state.pendingSend.highestMicroUsd })
  }
  return lines
}

export function planFor(state: RunState, now: string): PlanResult {
  return planRun({ ...state.settings, now, ledgerLines: plannedLedger(state) })
}

/** The private answers folder (mode 700); a folder inside the repository is refused. */
export function prepareOutDir(dir: string, repoRoot: string): { ok: true; dir: string } | { ok: false; error: string } {
  const target = resolve(dir)
  const root = resolve(repoRoot)
  if (target === root || target.startsWith(root + sep)) return { ok: false, error: 'a folder inside the repository is refused' }
  try {
    mkdirSync(target, { recursive: true, mode: 0o700 })
    chmodSync(target, 0o700)
  } catch (error) {
    return { ok: false, error: `cannot make the out folder: ${(error as Error).message}` }
  }
  return { ok: true, dir: target }
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** One command at a time in a run folder. A lock left by a dead process is named with how to remove it. */
export function acquireLock(dir: string, pid: number, isAlive: (pid: number) => boolean): { ok: true; release: () => void } | { ok: false; error: string } {
  const path = join(dir, LOCK_FILE)
  try {
    writeFileSync(path, JSON.stringify({ pid }), { flag: 'wx', mode: 0o600 })
    return { ok: true, release: () => { try { unlinkSync(path) } catch { /* already gone */ } } }
  } catch (error) {
    if ((error as { code?: string }).code !== 'EEXIST') return { ok: false, error: `cannot take the lock: ${(error as Error).message}` }
  }
  let holder: number
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { pid?: unknown }
    holder = typeof parsed.pid === 'number' ? parsed.pid : 0
  } catch {
    holder = 0
  }
  if (Number.isInteger(holder) && holder > 0 && isAlive(holder)) return { ok: false, error: `another command is running (pid ${holder})` }
  return { ok: false, error: `a lock left by a dead process is at ${path}; remove it with: rm ${path}` }
}

/** The refusal when the settings name no live key hash (the field left out or no settings given). */
export const LIVE_HASH_MISSING = "The settings must name the live key's hash."

/** The key file facts for checkKeyFile; a refusal names the file only, never its text. */
export function readKeyFile(path: string, liveKeyHash: string): { ok: true; key: string } | { ok: false; error: string } {
  let facts: { path: string; exists: boolean; mode: number; text: string; liveKeyHash: string; sha256: (text: string) => string }
  try {
    const stat = statSync(path)
    facts = { path, exists: true, mode: stat.mode & 0o777, text: readFileSync(path, 'utf8'), liveKeyHash, sha256: sha256Hex }
  } catch {
    facts = { path, exists: false, mode: 0, text: '', liveKeyHash, sha256: sha256Hex }
  }
  const result = checkKeyFile(facts)
  if (result.ok) return { ok: true, key: result.key }
  if (result.reason === 'live_hash_missing') return { ok: false, error: LIVE_HASH_MISSING }
  return { ok: false, error: `key file refused (${result.reason}): ${result.path}` }
}

export interface SendDeps {
  dir: string
  settings?: RunSettings | null
  fetch: FetchLike
  now: string
  keyFile: string
  liveKeyHash: string
  /** The request body of one planned item, built by the caller; undefined when there is none for that item. */
  bodies: (item: PlanItem) => Record<string, unknown> | undefined
  /** Settings used only for the plan (e.g. the judge's cases and model); the run file's settings stay as they are. */
  planSettings?: RunSettings
}

export type SendOutcome =
  | { ok: false; refused: 'run_file' | 'key' | 'body' | 'may_have_sent' | 'post_failed'; error: string; sums?: Sums }
  | { ok: false; refused: 'plan'; result: Extract<PlanResult, { ok: false }> }
  | { ok: true; sent: false; result: PlanResult }
  | { ok: true; sent: true; batchId: string; worstCaseMicroUsd: number; itemIds: string[] }

/** The size in UTF-8 bytes of one request body's JSON: a safe upper bound for its input tokens. */
export function bodyBytes(body: Record<string, unknown>): number {
  return new TextEncoder().encode(JSON.stringify(body)).length
}

/**
 * The real request against its planned item: the same model, a whole max_tokens within the item's output limit, and
 * JSON bytes within its input limit. Returns one plain line naming case and section, or null when the body fits.
 */
export function bodyProblem(item: PlanItem, body: Record<string, unknown>): string | null {
  const where = `${item.caseId} ${item.section}`
  if (body.model !== item.model) {
    return `refused: ${where}: the request model is not the item's model; nothing sent`
  }
  const maxTokens: unknown = body.max_tokens
  if (typeof maxTokens !== 'number' || !Number.isInteger(maxTokens) || maxTokens < 0) {
    const shown = maxTokens === undefined
      ? 'the request has no max_tokens'
      : `the request max_tokens ${String(maxTokens)} is not a whole number`
    return `refused: ${where}: ${shown}; the settings allow ${item.outputLimitTokens} output tokens; nothing sent`
  }
  if (maxTokens > item.outputLimitTokens) {
    return `refused: ${where}: the request max_tokens ${maxTokens} is above the settings' ${item.outputLimitTokens} output tokens; nothing sent`
  }
  const bytes = bodyBytes(body)
  if (bytes > item.inputTokens) {
    return `refused: ${where}: the request is ${bytes} bytes, above the settings' ${item.inputTokens} input tokens; nothing sent`
  }
  return null
}

/**
 * One send: planRun first; a refusal sends nothing and shows both sums; the "about to send" line is on disk (fsync)
 * before the POST; an item already in the ledger is never planned again.
 */
export async function sendRun(deps: SendDeps): Promise<SendOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, refused: 'run_file', error: read.error }
  let state = read.state
  if (state === null) {
    if (deps.settings === undefined || deps.settings === null) return { ok: false, refused: 'run_file', error: 'run file missing; run plan first' }
    state = newRun(deps.settings)
  }
  const planState: RunState = deps.planSettings === undefined ? state : { ...state, settings: deps.planSettings }
  const plan = planFor(planState, deps.now)
  if (state.pendingSend !== null) {
    return { ok: false, refused: 'may_have_sent', error: MAY_HAVE_SENT, sums: plan.ok ? undefined : plan.sums }
  }
  // A plan refused only for the limit still names the items: the money check below is done on the items actually sent.
  let items: PlanItem[]
  if (plan.ok) items = plan.items
  else if (plan.reason === 'over_limit') {
    const wide = planFor({ ...planState, settings: { ...planState.settings, limitDollars: MAX_LIMIT_DOLLARS } }, deps.now)
    if (!wide.ok) return { ok: false, refused: 'plan', result: plan }
    items = wide.items
  } else return { ok: false, refused: 'plan', result: plan }

  const requests: { id: string; params: Record<string, unknown> }[] = []
  const sentItems: PlanItem[] = []
  try {
    for (const item of items) {
      const params = deps.bodies(item)
      if (params === undefined) continue
      requests.push({ id: item.id, params })
      sentItems.push(item)
    }
  } catch (error) {
    return { ok: false, refused: 'run_file', error: `no body for a planned item: ${safeError(error, '')}` }
  }
  if (requests.length === 0) {
    if (!plan.ok) return { ok: false, refused: 'plan', result: plan }
    return { ok: true, sent: false, result: plan }
  }
  // Only the items with a body are sent and only their cost is reserved; the rest stay planned.
  // The real body is checked against its item before the money check, before the key is read and before anything is
  // written: a larger max_tokens or body size than the settings name would otherwise pass the limit unnoticed.
  for (let i = 0; i < requests.length; i++) {
    const problem = bodyProblem(sentItems[i]!, requests[i]!.params)
    if (problem !== null) return { ok: false, refused: 'body', error: problem }
  }
  const worstCaseMicroUsd = sentItems.reduce((sum, one) => sum + one.highestMicroUsd, 0)
  const limitDollars = state.settings.limitDollars
  if (typeof limitDollars !== 'number' || !Number.isInteger(limitDollars)) {
    return { ok: false, refused: 'plan', result: { ok: false, reason: 'bad_input', sums: { limitMicroUsd: 0, spentMicroUsd: 0, estimateMicroUsd: worstCaseMicroUsd, totalMicroUsd: worstCaseMicroUsd } } }
  }
  const spent = plan.ok ? spentSoFar(plannedLedger(state)) : plan.sums.spentMicroUsd
  const sums: Sums = {
    limitMicroUsd: limitDollars * MICRO_USD_PER_DOLLAR,
    spentMicroUsd: spent,
    estimateMicroUsd: worstCaseMicroUsd,
    totalMicroUsd: spent + worstCaseMicroUsd,
  }
  if (sums.totalMicroUsd > sums.limitMicroUsd) return { ok: false, refused: 'plan', result: { ok: false, reason: 'over_limit', sums } }
  const keyResult = readKeyFile(deps.keyFile, deps.liveKeyHash)
  if (!keyResult.ok) return { ok: false, refused: 'key', error: keyResult.error }

  for (const item of items) {
    if (!state.items.some(one => one.id === item.id)) state.items.push(item)
    state.customIds[customIdFor(item.id)] = item.id
  }
  const sentIds = sentItems.map(one => one.id)
  state.pendingSend = { itemIds: sentIds, highestMicroUsd: worstCaseMicroUsd, at: deps.now }
  if (state.firstSendAt === undefined) state.firstSendAt = deps.now
  saveRun(deps.dir, state)

  const posted = await postBatch(deps.fetch, state.host, keyResult.key, requests)
  if (!posted.ok) return { ok: false, refused: 'post_failed', error: `${posted.error} ${MAY_HAVE_SENT}` }

  state.ledger.push({ kind: 'batch_sent', batchId: posted.value.batchId, itemIds: sentIds, worstCaseMicroUsd })
  state.pendingSend = null
  saveRun(deps.dir, state)
  return { ok: true, sent: true, batchId: posted.value.batchId, worstCaseMicroUsd, itemIds: sentIds }
}

function outstanding(state: RunState): string[] {
  const done = new Set(state.ledger.flatMap(line => (line.kind === 'batch_cost' ? [line.batchId] : [])))
  const ids: string[] = []
  for (const line of state.ledger) {
    if (line.kind === 'batch_sent' && !done.has(line.batchId) && !ids.includes(line.batchId)) ids.push(line.batchId)
  }
  return ids
}

export function itemCost(
  item: PlanItem,
  result: CollectedResult,
  succeededWithoutUsage: boolean,
  prices: RunSettings['prices'],
  batchFactor?: BatchFactor,
): { cost: number; basis: 'tokens' | 'highest' | 'zero' } {
  if (result.kind === 'errored' || result.kind === 'canceled' || result.kind === 'expired') return { cost: 0, basis: 'zero' }
  if (succeededWithoutUsage) return { cost: item.highestMicroUsd, basis: 'highest' }
  // A line that cannot be read (no result, no type) has no usage to bill: book it at its highest cost.
  if (result.kind === 'format_broken' && !result.counts && result.inputTokens === 0 && result.outputTokens === 0) {
    return { cost: item.highestMicroUsd, basis: 'highest' }
  }
  const price = prices?.[result.modelAnswered ?? item.model] ?? prices?.[item.model]
  const cost = itemCostMicroUsd(result.inputTokens, result.outputTokens, price, batchFactor)
  if (cost === null) return { cost: item.highestMicroUsd, basis: 'highest' }
  return { cost, basis: 'tokens' }
}

function lineFacts(line: string): { customId: string | null; type: string | null; hasUsage: boolean } {
  try {
    const parsed = JSON.parse(line) as {
      custom_id?: unknown
      result?: { type?: unknown; message?: { usage?: { input_tokens?: unknown; output_tokens?: unknown } } }
    }
    const customId = typeof parsed.custom_id === 'string' ? parsed.custom_id : null
    const type = typeof parsed.result?.type === 'string' ? parsed.result.type : null
    const usage = parsed.result?.message?.usage
    const hasUsage = usage != null && typeof usage.input_tokens === 'number' && typeof usage.output_tokens === 'number'
    return { customId, type, hasUsage }
  } catch {
    return { customId: null, type: null, hasUsage: false }
  }
}

export interface CollectDeps {
  dir: string
  fetch: FetchLike
  keyFile: string
  liveKeyHash: string
}

export type CollectOutcome =
  | { ok: true; stillRunning: string[]; collected: number; costMicroUsd: number; results: number }
  | { ok: false; error: string }

/** Reads each ended batch's results by readResult, costs them and writes the real cost to the ledger; a second run does nothing twice. */
export async function collectRun(deps: CollectDeps): Promise<CollectOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing; nothing to collect' }
  const state = read.state
  if (state.pendingSend !== null) return { ok: false, error: MAY_HAVE_SENT }
  const keyResult = readKeyFile(deps.keyFile, deps.liveKeyHash)
  if (!keyResult.ok) return { ok: false, error: keyResult.error }
  const byId = new Map(state.items.map(item => [item.id, item]))
  const stillRunning: string[] = []
  let collected = 0
  let costTotal = 0

  for (const batchId of outstanding(state)) {
    const sentLine = state.ledger.find(line => line.kind === 'batch_sent' && line.batchId === batchId)
    if (sentLine === undefined || sentLine.kind !== 'batch_sent') continue
    const view = await getBatch(deps.fetch, state.host, keyResult.key, batchId)
    if (!view.ok) return { ok: false, error: view.error }
    if (!view.value.state.ended) {
      stillRunning.push(batchId)
      continue
    }
    const resultsUrl = view.value.resultsUrl
    if (resultsUrl === null) return { ok: false, error: `batch ${batchId} ended with no results_url` }
    const fetched = await fetchResults(deps.fetch, state.host, keyResult.key, resultsUrl)
    if (!fetched.ok) return { ok: false, error: fetched.error }

    const byShort = new Map<string, { line: string; facts: ReturnType<typeof lineFacts> }>()
    for (const raw of fetched.value) {
      const facts = lineFacts(raw)
      if (facts.customId !== null && !byShort.has(facts.customId)) byShort.set(facts.customId, { line: raw, facts })
    }
    let batchCost = 0
    for (const fullId of sentLine.itemIds) {
      const item = byId.get(fullId)
      if (item === undefined || state.results[fullId] !== undefined) continue
      const short = customIdFor(fullId)
      const entry = byShort.get(short)
      if (entry === undefined) {
        state.results[fullId] = {
          kind: 'format_broken', id: fullId, modelAsked: item.model, modelAnswered: null, inputTokens: 0, outputTokens: 0,
          text: null, counts: false, costMicroUsd: item.highestMicroUsd, costBasis: 'highest', missing: true,
        }
        batchCost += item.highestMicroUsd
        collected++
        continue
      }
      const result = readResult(entry.line, { id: short, model: item.model })
      const costed = itemCost(item, result, entry.facts.type === 'succeeded' && !entry.facts.hasUsage, state.settings.prices, state.settings.batchFactor)
      state.results[fullId] = { ...result, id: fullId, costMicroUsd: costed.cost, costBasis: costed.basis }
      batchCost += costed.cost
      collected++
    }
    state.ledger.push({ kind: 'batch_cost', batchId, actualMicroUsd: batchCost })
    costTotal += batchCost
    saveRun(deps.dir, state)
  }
  return { ok: true, stillRunning, collected, costMicroUsd: costTotal, results: Object.keys(state.results).length }
}

export type StatusOutcome = { ok: true; lines: string[] } | { ok: false; error: string }

/** One read per waiting batch: "still running" or "ended", at once, no waiting loop. */
export async function statusRun(deps: { dir: string; fetch: FetchLike; keyFile: string; liveKeyHash: string }): Promise<StatusOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  if (state.pendingSend !== null) return { ok: false, error: MAY_HAVE_SENT }
  const keyResult = readKeyFile(deps.keyFile, deps.liveKeyHash)
  if (!keyResult.ok) return { ok: false, error: keyResult.error }
  const lines: string[] = []
  for (const batchId of outstanding(state)) {
    const view = await getBatch(deps.fetch, state.host, keyResult.key, batchId)
    if (!view.ok) return { ok: false, error: view.error }
    lines.push(`${batchId}: ${view.value.state.status}`)
  }
  if (lines.length === 0) lines.push('no batch waiting')
  return { ok: true, lines }
}

export interface RecoverDeps {
  dir: string
  fetch: FetchLike
  keyFile: string
  liveKeyHash: string
  batchId?: string | null
}

export type RecoverOutcome =
  | { ok: true; lines: string[]; linked: string | null; message: string }
  | { ok: false; error: string; lines: string[]; needId?: boolean }

/** Reads the service's list of batches; links one only when exactly one matches time and number, else the person names the id. */
export async function recoverRun(deps: RecoverDeps): Promise<RecoverOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error, lines: [] }
  if (read.state === null) return { ok: false, error: 'run file missing', lines: [] }
  const state = read.state
  if (state.pendingSend === null) return { ok: true, lines: [], linked: null, message: 'nothing to recover' }
  const keyResult = readKeyFile(deps.keyFile, deps.liveKeyHash)
  if (!keyResult.ok) return { ok: false, error: keyResult.error, lines: [] }
  const listed = await listBatches(deps.fetch, state.host, keyResult.key)
  if (!listed.ok) return { ok: false, error: listed.error, lines: [] }
  const bookedIds = new Set(state.ledger.map(line => line.batchId))
  const offered = listed.value.filter(one => !bookedIds.has(one.id))
  const lines = offered.map(one => `${one.id} at ${one.createdAt} requests ${one.count}`)
  const pending = state.pendingSend

  let chosen: { id: string }
  if (typeof deps.batchId === 'string' && deps.batchId !== '') {
    const named = listed.value.find(one => one.id === deps.batchId)
    if (named === undefined) return { ok: false, error: `no batch ${deps.batchId} in the service's list; name one of the listed ids with --batch-id`, lines, needId: true }
    if (bookedIds.has(named.id)) return { ok: false, error: `batch ${named.id} is already booked; name another id with --batch-id`, lines, needId: true }
    chosen = named
  } else {
    const matched = chooseRecovered(offered, pending.at, pending.itemIds.length)
    if (matched === null) return { ok: false, error: 'no single batch matches time and number; name the id with --batch-id', lines, needId: true }
    chosen = matched
  }
  state.ledger.push({ kind: 'batch_sent', batchId: chosen.id, itemIds: pending.itemIds, worstCaseMicroUsd: pending.highestMicroUsd })
  state.pendingSend = null
  saveRun(deps.dir, state)
  return { ok: true, lines, linked: chosen.id, message: `linked batch ${chosen.id}` }
}

const NO_ANSWER: CollectedResult = {
  kind: 'format_broken', id: '', modelAsked: '', modelAnswered: null, inputTokens: 0, outputTokens: 0, text: null, counts: false,
}

/** buildReport and renderReport over the run file: no prompt text, no answer text, no key. */
export function reportRun(dir: string, key?: string): { ok: true; text: string } | { ok: false; error: string } {
  const read = readRun(dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  const language = typeof state.settings.language === 'string' ? state.settings.language : ''
  const items: ReportItem[] = state.items.map(item => {
    const stored = state.results[item.id]
    const result: CollectedResult = stored === undefined
      ? { ...NO_ANSWER, id: item.id, modelAsked: item.model }
      : {
          kind: stored.kind, id: stored.id, modelAsked: stored.modelAsked, modelAnswered: stored.modelAnswered,
          inputTokens: stored.inputTokens, outputTokens: stored.outputTokens, text: stored.text, counts: stored.counts,
        }
    return { id: item.id, caseId: item.caseId, section: item.section, language, side: item.side, level: item.level, model: item.model, result, timeMs: 0 }
  })
  const report = buildReport({ items, prices: state.settings.prices, batchFactor: state.settings.batchFactor, key })
  return { ok: true, text: renderReport(report) }
}

export type { ResultKind }
