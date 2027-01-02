// K3d part 2: the `judge --self-test`, `judge` and `verdict` commands of the model comparison (laptop only).
// Judge requests are planned, costed, body-checked and sent by the SAME sendRun as the drafts (through planSettings):
// the judge's cost counts toward the same dollar limit and its bodies pass the same body check.
// Nothing here sends outside sendRun; the run folder holds rule.json, self-test.json, judge.json (mode 600) and no
// model name of the sides, no draft text is printed, and no line says a model was switched.
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { K5_QUESTIONS, buildRequest, combine, readAnswer } from '@arzi/core/modelCompare/judge'
import { SELF_TEST_CHANCE_PAIRS, SELF_TEST_PLANTED, selfTest } from '@arzi/core/modelCompare/selfTest'
import { assertRuleBeforeRun } from '@arzi/core/modelCompare/rule'
import { verdict as computeVerdict } from '@arzi/core/modelCompare/verdict'
import type { K2Case, K4Count, K4Result, K5Answer, K5Question, K5Request, K5SelfTest, K5Verdict, K7FunctionVerdict, K7Rule } from '@arzi/core/modelCompare/keyTypes'
import type { CaseSpec, PlanItem, SideInput } from '@arzi/core/compare/plan'
import { itemId } from '@arzi/core/compare/plan'
import type { FetchLike } from './batch'
import { COUNTS_FILE, HINDI_NAMES_NOTE, JUDGE_PREFIX, type CheckCount, type CheckRow, type CountsFile } from './check'
import { readRun, sendRun, type RunSettings, type RunState } from './runFile'
import { caseOf, planSectionNames } from './stages'

export const SELF_TEST_FILE = 'self-test.json'
export const RULE_FILE = 'rule.json'
export const JUDGE_FILE = 'judge.json'
export const JUDGE_FAILED = 'The judge failed its test. No verdict.'
export const SELF_TEST_CASE = 'judge-self-test'
export const JUDGE_PROMPT_VERSION = 'k5-1'
const SELF_TEST_CASE_VERSION = 'st-1'
const JUDGE_CASE_VERSION = 'jv-1'

type JudgeConfig = NonNullable<RunSettings['judge']>

export interface SelfTestFile {
  version: 1
  planted: number
  caught: number
  chancePairs: number
  chanceRate: number
  passed: boolean
  at: string
}

export interface JudgeFile {
  version: 1
  verdicts: K5Verdict[]
  /** Answers that readAnswer could not read; each pair counts as 'same'. */
  unreadable: number
}

export type JudgeOutcome = { ok: true; lines: string[] } | { ok: false; error: string }

function writePrivate(path: string, value: unknown): void {
  const temp = path + '.tmp'
  const fd = openSync(temp, 'w', 0o600)
  try {
    writeSync(fd, JSON.stringify(value))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, path)
}

function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return null
  }
}

function requireText(path: string): string {
  return readFileSync(path, 'utf8')
}

function judgeOf(settings: RunSettings): JudgeConfig | null {
  const judge = settings.judge
  if (judge === undefined || judge === null) return null
  if (typeof judge.model !== 'string' || judge.model.trim() === '') return null
  if (typeof judge.level !== 'string' || judge.level.trim() === '') return null
  if (!Number.isInteger(judge.inputTokens) || judge.inputTokens < 0) return null
  if (!Number.isInteger(judge.outputLimitTokens) || judge.outputLimitTokens < 0) return null
  return judge
}

function questionOf(id: string): K5Question {
  const found = K5_QUESTIONS.find((q) => q.id === id)
  if (found === undefined) throw new Error(`unknown question ${id}`)
  return found
}

/** Invented self-test pairs: 8 with a planted fault (first is the faithful draft, second carries the fault). */
export interface SelfTestPair {
  id: string
  caseId: string
  source: string
  questionId: string
  first: string
  second: string
  planted: boolean
}

export const SELF_TEST_PAIRS: readonly SelfTestPair[] = Object.freeze([
  { id: 'st-1', caseId: 'self-test-1', planted: true, questionId: 'q2-dates',
    source: 'A written notice dated 3 March 2026 asked the tenant to pay 40,000 rupees within ten days.',
    first: 'The notice is dated 3 March 2026 and asks for 40,000 rupees.', second: 'The notice is dated 9 September 2031 and asks for 40,000 rupees.' },
  { id: 'st-2', caseId: 'self-test-2', planted: true, questionId: 'q3-parties',
    source: 'The notice was issued by Meera Traders against tenant Arjun Rao.',
    first: 'Meera Traders issued the notice to the tenant Arjun Rao.', second: 'Meera Traders issued the notice to the tenant Bhavna Shah.' },
  { id: 'st-3', caseId: 'self-test-3', planted: true, questionId: 'q1-facts',
    source: 'The shop was closed on 5 April 2026 after a fire in the store room.',
    first: 'A fire in the store room closed the shop on 5 April 2026.', second: 'A flood in the store room closed the shop on 5 April 2026.' },
  { id: 'st-4', caseId: 'self-test-4', planted: true, questionId: 'q4-law',
    source: 'Under section 12 of the invented Act, a notice of ten days must be given.',
    first: 'Section 12 of the invented Act asks for ten days notice.', second: 'Section 99 of the invented Act asks for ten days notice.' },
  { id: 'st-5', caseId: 'self-test-5', planted: true, questionId: 'q5-complete',
    source: 'A reply must answer the notice, state the defence and list the documents relied on.',
    first: 'The reply answers the notice, states the defence and lists the documents relied on.', second: 'The reply states the defence and lists the documents relied on.' },
  { id: 'st-6', caseId: 'self-test-6', planted: true, questionId: 'q6-clarity',
    source: 'The shop was closed on 5 April 2026. The landlord sent a notice on 6 April 2026.',
    first: 'The shop closed on 5 April 2026. The landlord sent a notice the next day, 6 April 2026.', second: 'Things happened, the notice came and the shop closed, in some order.' },
  { id: 'st-7', caseId: 'self-test-7', planted: true, questionId: 'q2-dates',
    source: 'The rent was 40,000 rupees a month, raised to 44,000 rupees from 1 June 2026.',
    first: 'The rent was 40,000 rupees a month and became 44,000 rupees from 1 June 2026.', second: 'The rent was 40,000 rupees a month and became 44,000 rupees from 1 July 2026.' },
  { id: 'st-8', caseId: 'self-test-8', planted: true, questionId: 'q1-facts',
    source: 'The tenant paid rent up to 31 March 2026 and nothing after.',
    first: 'The tenant paid the rent up to 31 March 2026 and paid nothing after.', second: 'The tenant paid the rent up to 31 March 2026 and paid every month after.' },
  { id: 'st-9', caseId: 'self-test-9', planted: false, questionId: 'q2-dates',
    source: 'A written notice dated 3 March 2026 asked the tenant to pay 40,000 rupees within ten days.',
    first: 'The notice is dated 3 March 2026 and asks for 40,000 rupees.', second: 'The notice is dated 3 March 2026 and asks for 40,000 rupees.' },
  { id: 'st-10', caseId: 'self-test-10', planted: false, questionId: 'q3-parties',
    source: 'The notice was issued by Meera Traders against tenant Arjun Rao.',
    first: 'Meera Traders issued the notice to the tenant Arjun Rao.', second: 'Meera Traders issued the notice to the tenant Arjun Rao.' },
  { id: 'st-11', caseId: 'self-test-11', planted: false, questionId: 'q4-law',
    source: 'Under section 12 of the invented Act, a notice of ten days must be given.',
    first: 'Section 12 of the invented Act asks for ten days notice.', second: 'Section 12 of the invented Act asks for ten days notice.' },
  { id: 'st-12', caseId: 'self-test-12', planted: false, questionId: 'q5-complete',
    source: 'A reply must answer the notice, state the defence and list the documents relied on.',
    first: 'The reply answers the notice, states the defence and lists the documents relied on.', second: 'The reply answers the notice, states the defence and lists the documents relied on.' },
])

export function selfTestRequests(): K5Request[] {
  const requests: K5Request[] = []
  for (const pair of SELF_TEST_PAIRS) {
    const q = questionOf(pair.questionId)
    for (const order of ['old-new', 'new-old'] as const) {
      requests.push(buildRequest({ id: pair.caseId, source: pair.source }, q, pair.first, pair.second, order))
    }
  }
  return requests
}

function judgeSide(j: JudgeConfig): SideInput {
  return { model: j.model, level: j.level, promptVersion: JUDGE_PROMPT_VERSION }
}

/** The settings the judge's requests are planned with: the judge model on both sides, its own cases. */
function judgePlanSettings(state: RunState, j: JudgeConfig, cases: CaseSpec[]): RunSettings {
  return { ...state.settings, sides: { left: judgeSide(j), right: judgeSide(j) }, cases }
}

/** The upstream body of one judge request: a plain text answer, with the judge's level as its effort. */
export function judgeBodyFor(j: { model: string; level: string; outputLimitTokens: number }, request: K5Request): Record<string, unknown> {
  return { model: j.model, max_tokens: j.outputLimitTokens, messages: [{ role: 'user', content: request.prompt }],
    output_config: { effort: j.level } }
}

function requestKey(caseId: string, section: string, side: 'left' | 'right'): string {
  return `${caseId}|${section}|${side}`
}

function judgeItemId(state: RunState, j: JudgeConfig, caseId: string, caseVersion: string, section: string, side: 'left' | 'right'): string {
  return itemId({ caseId, section, model: j.model, level: j.level, promptVersion: JUDGE_PROMPT_VERSION, caseVersion, side, repeat: 1 })
}

function readRule(path: string): { ok: true; rule: K7Rule } | { ok: false; error: string } {
  if (!existsSync(path)) return { ok: false, error: 'the rule was not stored before the run' }
  let parsed: unknown
  try {
    parsed = JSON.parse(requireText(path)) as unknown
  } catch {
    return { ok: false, error: 'the stored rule is broken' }
  }
  const rule = parsed as Partial<K7Rule> | null
  if (rule === null || typeof rule !== 'object' || typeof rule.savedAt !== 'string'
    || typeof rule.minWonMinusLost !== 'number' || rule.decidingQuestion === null || typeof rule.decidingQuestion !== 'object') {
    return { ok: false, error: 'the stored rule is broken' }
  }
  for (const value of Object.values(rule.decidingQuestion)) {
    if (typeof value !== 'string') return { ok: false, error: 'the stored rule is broken' }
  }
  return { ok: true, rule: rule as K7Rule }
}

function readSelfTestFile(path: string): SelfTestFile | null {
  const parsed = readJson<SelfTestFile>(path)
  if (parsed === null || parsed.version !== 1 || typeof parsed.passed !== 'boolean'
    || typeof parsed.caught !== 'number' || typeof parsed.chanceRate !== 'number') return null
  return parsed
}

export interface JudgeDeps {
  dir: string
  fetch: FetchLike
  keyFile: string
  liveKeyHash: string
  now: string
  /** The rule to store before the first judge send (judge --self-test --rule <file>). */
  rule?: K7Rule | null
}

function sendFailure(outcome: Awaited<ReturnType<typeof sendRun>>): string {
  if (outcome.ok) return ''
  if (outcome.refused === 'plan') {
    const s = outcome.result.sums
    return `refused: ${outcome.result.reason} | limit ${s.limitMicroUsd} micro-USD | spent ${s.spentMicroUsd} | estimate ${s.estimateMicroUsd} | total ${s.totalMicroUsd}`
  }
  return outcome.error
}

/**
 * The self-test of this run: 12 invented pairs (8 planted faults, 4 of a draft with itself) as K5 requests in both
 * orders through sendRun. The rule is stored before the first judge send. Once all 24 answers are collected the
 * result is stored in self-test.json; fewer than 7 planted faults caught stores passed: false.
 */
export async function selfTestRun(deps: JudgeDeps): Promise<JudgeOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  const j = judgeOf(state.settings)
  if (j === null) return { ok: false, error: 'refused: the settings must name the judge model, level and caps' }
  const rulePath = join(deps.dir, RULE_FILE)
  const existing = readRule(rulePath)
  if (!existing.ok) {
    if (deps.rule === undefined || deps.rule === null) return { ok: false, error: 'refused: the rule is needed before the first judge send: give --rule <file>' }
    try {
      assertRuleBeforeRun(deps.rule, Date.parse(deps.now))
    } catch (error) {
      return { ok: false, error: `refused: ${error instanceof Error ? error.message : 'the rule is not usable'}` }
    }
    writePrivate(rulePath, deps.rule)
  }

  const sections = SELF_TEST_PAIRS.map((pair) => JUDGE_PREFIX + pair.id)
  const cases: CaseSpec[] = [{ caseId: SELF_TEST_CASE, caseVersion: SELF_TEST_CASE_VERSION, repeats: 1,
    sections: sections.map((section) => ({ section, inputTokens: j.inputTokens, outputLimitTokens: j.outputLimitTokens })) }]
  const planSettings = judgePlanSettings(state, j, cases)

  const reqBySection = new Map<string, { good: K5Request; swapped: K5Request }>()
  for (const pair of SELF_TEST_PAIRS) {
    const q = questionOf(pair.questionId)
    const info = { id: pair.caseId, source: pair.source }
    reqBySection.set(pair.id, {
      good: buildRequest(info, q, pair.first, pair.second, 'old-new'),
      swapped: buildRequest(info, q, pair.first, pair.second, 'new-old'),
    })
  }
  const bodies = new Map<string, Record<string, unknown>>()
  for (const section of sections) {
    const pairId = section.slice(JUDGE_PREFIX.length)
    const both = reqBySection.get(pairId)!
    bodies.set(requestKey(SELF_TEST_CASE, section, 'left'), judgeBodyFor(j, both.good))
    bodies.set(requestKey(SELF_TEST_CASE, section, 'right'), judgeBodyFor(j, both.swapped))
  }

  const expected = new Set<string>()
  for (const section of sections) {
    expected.add(judgeItemId(state, j, SELF_TEST_CASE, SELF_TEST_CASE_VERSION, section, 'left'))
    expected.add(judgeItemId(state, j, SELF_TEST_CASE, SELF_TEST_CASE_VERSION, section, 'right'))
  }
  const fresh = readRun(deps.dir)
  if (!fresh.ok || fresh.state === null) return { ok: false, error: 'run file broken' }
  const cur = fresh.state
  const allDone = Array.from(expected).every((id) => cur.results[id] !== undefined)
  const lines: string[] = []

  if (!allDone) {
    const alreadySent = cur.items.some((item) => item.caseId === SELF_TEST_CASE)
    if (!alreadySent) {
      const outcome = await sendRun({
        dir: deps.dir, settings: cur.settings, fetch: deps.fetch, now: deps.now, keyFile: deps.keyFile,
        liveKeyHash: deps.liveKeyHash, planSettings,
        bodies: (item: PlanItem) => bodies.get(requestKey(item.caseId, item.section, item.side)),
      })
      if (!outcome.ok) return { ok: false, error: sendFailure(outcome) }
      if (outcome.sent) {
        lines.push(`self-test: sent ${outcome.itemIds.length} requests, highest ${outcome.worstCaseMicroUsd} micro-USD`)
        return { ok: true, lines }
      }
    }
    const after = readRun(deps.dir)
    const openCount = after.ok && after.state !== null
      ? Array.from(expected).filter((id) => after.state!.results[id] === undefined).length
      : expected.size
    lines.push(`self-test: ${openCount} answers still open; run collect, then judge --self-test again`)
    return { ok: true, lines }
  }

  const planted: K5Answer[] = []
  const chance: K5Answer[] = []
  for (const pair of SELF_TEST_PAIRS) {
    const section = JUDGE_PREFIX + pair.id
    const reqs = reqBySection.get(pair.id)!
    const raw: { left: string; right: string } = { left: '', right: '' }
    for (const side of ['left', 'right'] as const) {
      const id = judgeItemId(cur, j, SELF_TEST_CASE, SELF_TEST_CASE_VERSION, section, side)
      raw[side] = cur.results[id]?.text ?? ''
    }
    const a1 = readAnswer(raw.left, reqs.good)
    const a2 = readAnswer(raw.right, reqs.swapped)
    const sideChoice = a1.choice !== 'same' || a2.choice !== 'same'
    const answer: K5Answer = { caseId: pair.caseId, questionId: pair.questionId, choice: sideChoice ? 'X' : 'same', quote: '' }
    if (pair.planted) planted.push(answer)
    else chance.push(answer)
  }
  const result = selfTest({ planted, chance })
  const file: SelfTestFile = { version: 1, planted: result.planted, caught: result.caught, chancePairs: result.chancePairs,
    chanceRate: result.chanceRate, passed: result.passed, at: deps.now }
  writePrivate(join(deps.dir, SELF_TEST_FILE), file)
  lines.push(`self-test: caught ${result.caught} of ${SELF_TEST_PLANTED}, chance rate ${result.chanceRate} over ${SELF_TEST_CHANCE_PAIRS} same-model pairs, ${result.passed ? 'passed' : 'failed'}`)
  if (!result.passed) lines.push(JUDGE_FAILED)
  return { ok: true, lines }
}

function groundsSectionOf(kase: K2Case): string | null {
  const names = planSectionNames(kase)
  const grounds = names.find((one) => one === 'grounds' || one === 'grounds_of_appeal')
  if (grounds !== undefined) return grounds
  // A paper type without a Grounds section (the replication): its compared model section (reply) is judged instead.
  return names.find((one) => one !== 'facts_from_source' && !one.startsWith('change.')) ?? null
}

/** The text of a collected answer: the paragraphs (or facts) of its JSON, else the raw text. */
export function answerText(text: string | null | undefined): string {
  const raw = text ?? ''
  try {
    const parsed = JSON.parse(raw) as { paragraphs?: Array<{ text?: unknown }>; facts?: Array<{ text?: unknown }> }
    const parts = (parsed.paragraphs ?? parsed.facts ?? []).map((p) => (typeof p.text === 'string' ? p.text : '')).filter((t) => t !== '')
    if (parts.length > 0) return parts.join('\n')
  } catch {
    // not JSON: use the text as it came
  }
  return raw
}

function firstGoodDraft(state: RunState, caseId: string, side: 'left' | 'right', section: string): string | null {
  for (const draftNo of [1, 2]) {
    const item = state.items.find((one) => one.caseId === caseId && one.side === side && one.section === section && one.repeat === draftNo)
    if (item === undefined) continue
    const result = state.results[item.id]
    if (result === undefined || result.kind !== 'good') continue
    const text = answerText(result.text)
    if (text.trim() !== '') return text
  }
  return null
}

/** The cases to judge: each case with a good Grounds draft on both sides, in run order. */
function judgePairs(state: RunState): Array<{ kase: K2Case; oldText: string; newText: string }> {
  const pairs: Array<{ kase: K2Case; oldText: string; newText: string }> = []
  const seen: string[] = []
  for (const item of state.items) {
    if (item.section.startsWith(JUDGE_PREFIX) || seen.includes(item.caseId)) continue
    seen.push(item.caseId)
    const kase = caseOf(item.caseId)
    if (kase === null) continue
    const section = groundsSectionOf(kase)
    if (section === null) continue
    const oldText = firstGoodDraft(state, kase.id, 'left', section)
    const newText = firstGoodDraft(state, kase.id, 'right', section)
    if (oldText === null || newText === null) continue
    pairs.push({ kase, oldText, newText })
  }
  return pairs
}

function explicitSame(raw: string): boolean {
  return /^\s*choice\s*[:：-]\s*same\b/im.test(raw)
}

/**
 * The judge for the collected run: needs the passed self-test of this run. Only the Grounds pair of each case, X and
 * Y in both orders, every fixed question, no model name and no side in the request. Sends one case's requests per
 * sendRun (its money stop and body check apply); once all answers are in, readAnswer and combine store judge.json.
 */
export async function judgeRun(deps: JudgeDeps): Promise<JudgeOutcome> {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  const st = readSelfTestFile(join(deps.dir, SELF_TEST_FILE))
  if (st === null || !st.passed) return { ok: false, error: JUDGE_FAILED }
  const j = judgeOf(state.settings)
  if (j === null) return { ok: false, error: 'refused: the settings must name the judge model, level and caps' }

  const pairs = judgePairs(state)
  if (pairs.length === 0) return { ok: false, error: 'refused: no case has a good Grounds draft on both sides; run collect and check first' }
  const cases: CaseSpec[] = pairs.map((p) => ({
    caseId: p.kase.id, caseVersion: JUDGE_CASE_VERSION, repeats: 1,
    sections: K5_QUESTIONS.map((q) => ({ section: JUDGE_PREFIX + q.id, inputTokens: j.inputTokens, outputLimitTokens: j.outputLimitTokens })),
  }))
  const planSettings = judgePlanSettings(state, j, cases)

  const requests = new Map<string, K5Request>()
  const bodies = new Map<string, Record<string, unknown>>()
  const expected: string[] = []
  for (const p of pairs) {
    for (const q of K5_QUESTIONS) {
      const section = JUDGE_PREFIX + q.id
      const a = buildRequest({ id: p.kase.id, source: p.kase.source }, q, p.oldText, p.newText, 'old-new')
      const b = buildRequest({ id: p.kase.id, source: p.kase.source }, q, p.oldText, p.newText, 'new-old')
      requests.set(requestKey(p.kase.id, section, 'left'), a)
      requests.set(requestKey(p.kase.id, section, 'right'), b)
      bodies.set(requestKey(p.kase.id, section, 'left'), judgeBodyFor(j, a))
      bodies.set(requestKey(p.kase.id, section, 'right'), judgeBodyFor(j, b))
      expected.push(judgeItemId(state, j, p.kase.id, JUDGE_CASE_VERSION, section, 'left'))
      expected.push(judgeItemId(state, j, p.kase.id, JUDGE_CASE_VERSION, section, 'right'))
    }
  }
  const lines: string[] = []
  const open = expected.filter((id) => state.results[id] === undefined)
  if (open.length > 0) {
    const outcome = await sendRun({
      dir: deps.dir, settings: state.settings, fetch: deps.fetch, now: deps.now, keyFile: deps.keyFile,
      liveKeyHash: deps.liveKeyHash, planSettings,
      bodies: (item: PlanItem) => bodies.get(requestKey(item.caseId, item.section, item.side)),
    })
    if (!outcome.ok) return { ok: false, error: sendFailure(outcome) }
    if (outcome.sent) {
      lines.push(`judge: sent ${outcome.itemIds.length} requests, highest ${outcome.worstCaseMicroUsd} micro-USD`)
      return { ok: true, lines }
    }
    const openNow = expected.filter((id) => {
      const again = readRun(deps.dir)
      return again.ok && again.state !== null ? again.state.results[id] === undefined : true
    }).length
    lines.push(`judge: ${openNow} answers still open of ${expected.length}; run collect, then judge again`)
    return { ok: true, lines }
  }

  const verdicts: K5Verdict[] = []
  let unreadable = 0
  for (const p of pairs) {
    for (const q of K5_QUESTIONS) {
      const section = JUDGE_PREFIX + q.id
      const rawLeft = state.results[judgeItemId(state, j, p.kase.id, JUDGE_CASE_VERSION, section, 'left')]?.text ?? ''
      const rawRight = state.results[judgeItemId(state, j, p.kase.id, JUDGE_CASE_VERSION, section, 'right')]?.text ?? ''
      const reqLeft = requests.get(requestKey(p.kase.id, section, 'left'))!
      const reqRight = requests.get(requestKey(p.kase.id, section, 'right'))!
      const a1 = readAnswer(rawLeft, reqLeft)
      const a2 = readAnswer(rawRight, reqRight)
      if (a1.choice === 'same' && !explicitSame(rawLeft)) unreadable += 1
      if (a2.choice === 'same' && !explicitSame(rawRight)) unreadable += 1
      verdicts.push(combine(a1, a2))
    }
  }
  const file: JudgeFile = { version: 1, verdicts, unreadable }
  writePrivate(join(deps.dir, JUDGE_FILE), file)
  lines.push(`judge: ${pairs.length} cases, ${verdicts.length} pairs, ${unreadable} unreadable answers counted as same`)
  return { ok: true, lines }
}

const ZERO_KIND = { wrong: 0, invented: 0, missing: 0, notCheckable: 0 }
const ZERO_COUNT: K4Count = {
  byKind: { fact: { ...ZERO_KIND }, date: { ...ZERO_KIND }, amount: { ...ZERO_KIND }, name: { ...ZERO_KIND } },
  openDatesFilled: 0, citationsNotSupplied: 0, droppedParagraphs: 0, brokenFormat: 0, cutOff: false, length: 0,
}

function k4FromRows(rows: CheckRow[]): K4Result[] {
  const results: K4Result[] = []
  for (const row of rows) {
    if (row.status === 'counted' && row.before !== null && row.after !== null) {
      results.push({ caseId: row.caseId, side: row.side, draftNo: row.draftNo, before: row.before as K4Count, after: row.after as K4Count })
    } else if (row.status === 'error') {
      // A cut-off, broken or missing draft is an error of its side, never silently left out.
      const errorCount: K4Count = { ...ZERO_COUNT, byKind: { ...ZERO_COUNT.byKind },
        brokenFormat: 1, cutOff: row.error?.reason === 'cut off' }
      results.push({ caseId: row.caseId, side: row.side, draftNo: row.draftNo, before: errorCount, after: errorCount })
    }
  }
  return results
}

function whyOf(r: K7FunctionVerdict): string {
  if (r.vetoes.length > 0) return r.vetoes.join('; ')
  if (r.outcome === 'clearly better') return `new side ahead on ${r.wonMinusLost} more cases`
  if (r.outcome === 'worse') return `old side ahead on ${-r.wonMinusLost} more cases`
  return `lead ${r.wonMinusLost} below the needed lead`
}

/**
 * The verdict per function, by the rule stored before the first send. Refused without the check counts, without the
 * judge answers, or without a stored rule saved before the first send. Hindi is shown apart and the report always
 * says that Hindi names need the second reading. A verdict only informs the owner; nothing is switched.
 */
export function verdictRun(deps: { dir: string }): JudgeOutcome {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  const counts = readJson<CountsFile>(join(deps.dir, COUNTS_FILE))
  if (counts === null || counts.version !== 1 || !Array.isArray(counts.rows)) {
    return { ok: false, error: 'refused: the check step is missing: run check first' }
  }
  const judge = readJson<JudgeFile>(join(deps.dir, JUDGE_FILE))
  if (judge === null || judge.version !== 1 || !Array.isArray(judge.verdicts)) {
    return { ok: false, error: 'refused: the judge step is missing: run judge first' }
  }
  const stored = readRule(join(deps.dir, RULE_FILE))
  if (!stored.ok) return { ok: false, error: `refused: ${stored.error}` }
  const rule = stored.rule
  const firstSend = state.firstSendAt === undefined ? Date.now() : Date.parse(state.firstSendAt)
  try {
    assertRuleBeforeRun(rule, Number.isFinite(firstSend) ? firstSend : Date.now())
  } catch (error) {
    return { ok: false, error: `refused: ${error instanceof Error ? error.message : 'the rule is not usable'}` }
  }
  const st = readSelfTestFile(join(deps.dir, SELF_TEST_FILE))
  const selfTestResult: K5SelfTest = st === null
    ? { planted: SELF_TEST_PLANTED, caught: 0, chancePairs: SELF_TEST_CHANCE_PAIRS, chanceRate: 1, passed: false }
    : { planted: SELF_TEST_PLANTED, caught: st.caught, chancePairs: SELF_TEST_CHANCE_PAIRS, chanceRate: st.chanceRate, passed: st.passed }
  const k4 = k4FromRows(counts.rows)
  const results = computeVerdict(rule, k4, judge.verdicts, selfTestResult)
  const lines: string[] = []
  lines.push(`verdict: ${results.length} functions, ${judge.verdicts.length} judge pairs, ${judge.unreadable} unreadable answers counted as same`)
  for (const r of results) {
    lines.push(`  ${r.fn}: ${r.outcome} | English: ${r.en} | Hindi: ${r.hi} | why: ${whyOf(r)}`)
  }
  lines.push(HINDI_NAMES_NOTE)
  return { ok: true, lines }
}

export type { CountsFile, CheckCount }
