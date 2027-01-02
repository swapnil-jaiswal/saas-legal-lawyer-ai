// K3d part 2: judge --self-test, judge and verdict. Walk test of the whole chain for all six cases with pretend
// answers (no network): real prepare steps, real sendRun money stop and body check, pretend collect. Three verdict
// outcomes, self-test with 6 and with 7 faults caught, the money stop reached by the judge. Invented data only.
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import { K5_QUESTIONS, buildRequest, combine } from '@arzi/core/modelCompare/judge'
import type { K2Case, K7Rule } from '@arzi/core/modelCompare/keyTypes'
import type { FetchLike } from './batch'
import { COUNTS_FILE, HINDI_NAMES_NOTE, JUDGE_PREFIX } from './check'
import { main, type CliIo } from './cli'
import { JUDGE_FAILED, JUDGE_FILE, RULE_FILE, SELF_TEST_CASE, SELF_TEST_FILE, SELF_TEST_PAIRS, answerText } from './judgeRun'
import { readRun, saveRun, type RunSettings } from './runFile'
import { CHANGE_PREFIX, EXTRACT_SECTION, planSectionNames, resolveChangeSection } from './stages'
import type { PromptRecord } from '../signatures'

const NOW = '2027-01-02T10:00:00.000Z'
const KEY = 'compare-fake-key-0001'
const PROMPT_TEXT = 'SECRET-PROMPT-TEXT-'
const JUDGE_MODEL = 'm-judge'
const PROMPT_NAMES = ['system.common', 'system.language.hi', 'extract', 'revise', 'revise.changes', 'section.facts',
  'section.grounds', 'section.prayer', 'doc.first_appeal.facts', 'doc.first_appeal.grounds_of_appeal',
  'doc.first_appeal.prayer', 'doc.replication.reply']

function promptsFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'compare-judge-prompts-'))
  for (const name of PROMPT_NAMES) {
    const record: PromptRecord = { version: 'pv-' + name, text: PROMPT_TEXT + name, tier: 'drafting', maxOutputTokens: 700, toolDescription: 'TD' }
    writeFileSync(join(dir, name + '.json'), JSON.stringify(record))
  }
  return dir
}

function settingsFor(limitDollars = 17, liveKeyFile?: string): RunSettings {
  return {
    host: 'provider.example.test', limitDollars, liveKeyFile,
    sides: { left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' }, right: { model: 'm-beta', level: 'low', promptVersion: 'p1' } },
    prices: { 'm-alpha': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
      'm-beta': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
      [JUDGE_MODEL]: { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 } },
    batchFactor: { num: 1, den: 2 },
    cases: K2_CASES.map((kase) => ({ caseId: kase.id, caseVersion: 'cv-1', repeats: 2,
      sections: planSectionNames(kase).map((section) => ({ section, inputTokens: 100_000, outputLimitTokens: 5_000 })) })),
    language: 'en',
    judge: { model: JUDGE_MODEL, level: 'low', inputTokens: 200_000, outputLimitTokens: 5_000 },
  }
}

const RULE: K7Rule = { savedAt: '2027-01-01T09:00:00.000Z', minWonMinusLost: 4, decidingQuestion: { Grounds: 'q6-clarity' } }

function targetOf(kase: K2Case, section: string): string {
  if (section === EXTRACT_SECTION || !section.startsWith(CHANGE_PREFIX)) return section
  const def = definitionFor(kase.docTypeId)
  const change = kase.key.changes.find((ch) => ch.id === section.slice(CHANGE_PREFIX.length))
  if (def === null || change === undefined) return 'facts'
  return resolveChangeSection(def, change.section) ?? 'facts'
}

function answerFor(kase: K2Case, itemSection: string): string {
  const target = targetOf(kase, itemSection)
  const facts = kase.matter.facts.filter((f) => f.status === 'confirmed')
  const factIds = facts.map((f) => f.id)
  const lines = kase.key.facts.filter((e) => e.mustAppearIn.includes(target)).map((e) => e.expected)
  const same = kase.key.changes.filter((ch) => targetOf(kase, CHANGE_PREFIX + ch.id) === target).map((ch) => ch.expected)
  if (itemSection === EXTRACT_SECTION) {
    const texts = kase.key.facts.map((e) => e.expected).filter((t) => t.trim() !== '')
    return JSON.stringify({ facts: texts.map((t) => ({ text: t, quote: t })), chronology: [], questions: [] })
  }
  const text = [...lines, ...same].join(' ') || 'The record is as stated.'
  return JSON.stringify({ paragraphs: [{ id: 'p1', text, factIds }], questions: [] })
}

const PLANTED: Record<string, 'cutoff' | 'broken'> = {
  'k2-03-appeal|left|2|grounds_of_appeal': 'cutoff',
  'k2-04-notice-reply|left|1|reply': 'broken',
}

function keyOf(item: { caseId: string; side: string; repeat: number; section: string }): string {
  return `${item.caseId}|${item.side}|${item.repeat}|${item.section}`
}

/** Pretend collect: every id given gets a stored result through the real run file; marks the batch costed. */
function pretendCollect(dir: string, ids: string[], textFor?: (id: string) => string): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state = read.state
  const batchId = `batch-${state.ledger.filter((l) => l.kind === 'batch_sent').length + 1}`
  for (const id of ids) {
    const item = state.items.find((one) => one.id === id)
    if (item === undefined) continue
    if (textFor !== undefined) {
      state.results[id] = { kind: 'good', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40,
        text: textFor(id), counts: true, costMicroUsd: 10, costBasis: 'tokens' }
      continue
    }
    const kase = K2_CASES.find((c) => c.id === item.caseId)!
    const planted = PLANTED[keyOf(item)] ?? null
    if (planted === 'cutoff') {
      state.results[id] = { kind: 'cut_off', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40, text: null, counts: false, costMicroUsd: 0, costBasis: 'zero' }
    } else if (planted === 'broken') {
      state.results[id] = { kind: 'format_broken', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40, text: null, counts: false, costMicroUsd: 0, costBasis: 'zero' }
    } else {
      state.results[id] = { kind: 'good', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40,
        text: answerFor(kase, item.section), counts: true, costMicroUsd: 10, costBasis: 'tokens' }
    }
  }
  state.ledger.push({ kind: 'batch_sent', batchId, itemIds: ids, worstCaseMicroUsd: 0 })
  state.ledger.push({ kind: 'batch_cost', batchId, actualMicroUsd: 0 })
  saveRun(dir, state)
}

function idsIn(file: string): string[] {
  return Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)
}

interface Scene {
  dir: string
  outDir: string
  settingsPath: string
  keyPath: string
  rulePath: string
  promptsDir: string
  io: CliIo
  calls: Array<{ url: string; body: string }>
}

let batchCounter = 0
function fakeFetch(calls: Array<{ url: string; body: string }>): FetchLike {
  return (async (url: string, init?: { body?: string }) => {
    calls.push({ url, body: init?.body ?? '' })
    batchCounter += 1
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ id: `sent-${batchCounter}` }) }
  }) as FetchLike
}

function lineIo(sink: string[], calls: Array<{ url: string; body: string }>): CliIo {
  return { print: (line) => sink.push(line), now: () => NOW, fetch: fakeFetch(calls), pid: 6001, isAlive: () => false }
}

/** Prepares, pretends collection and checks all six cases through the real CLI and message files. */
async function preparedRun(limitDollars = 17): Promise<{ scene: Scene; sink: string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'compare-judge-walk-'))
  const promptsDir = promptsFolder()
  const keyPath = join(dir, 'live-key.txt')
  writeFileSync(keyPath, KEY + '\n')
  chmodSync(keyPath, 0o600)
  const livePath = join(dir, 'live-key-other.txt')
  writeFileSync(livePath, 'compare-live-other-0002\n')
  chmodSync(livePath, 0o600)
  const settingsPath = join(dir, 'settings.json')
  writeFileSync(settingsPath, JSON.stringify(settingsFor(limitDollars, livePath)))
  const rulePath = join(dir, 'rule-input.json')
  writeFileSync(rulePath, JSON.stringify(RULE))
  const outDir = join(dir, 'answers')
  const calls: Array<{ url: string; body: string }> = []
  const sink: string[] = []
  const io = lineIo(sink, calls)
  io.repoRoot = join(dir, 'repo')
  const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]
  for (const kase of K2_CASES) {
    expect(await main(['prepare', '--stage', '1', '--case', kase.id, ...base], io)).toBe(0)
    pretendCollect(outDir, idsIn(join(outDir, `prepared-stage1-${kase.id}.json`)))
    for (let round = 0; round < 8; round++) {
      const code2 = await main(['prepare', '--stage', '2', '--case', kase.id, ...base], io)
      if (code2 !== 0) throw new Error('prepare stage 2 refused: ' + sink.join('\n'))
      const file2 = join(outDir, `prepared-stage2-${kase.id}.json`)
      if (!existsSync(file2)) break
      const ids2 = idsIn(file2)
      if (ids2.length === 0) break
      pretendCollect(outDir, ids2)
    }
  }
  expect(await main(['check', '--out', outDir], io)).toBe(0)
  return { scene: { dir, outDir, settingsPath, keyPath, rulePath, promptsDir, io, calls }, sink }
}

function judgeArgs(s: Scene, extra: string[] = []): string[] {
  return ['--settings', s.settingsPath, '--key-file', s.keyPath, '--out', s.outDir, ...extra]
}

/** Runs the self-test send with real sendRun (fake fetch answers a batch id), then pretends collection. */
async function runSelfTest(s: Scene, sink: string[], caught: number): Promise<number> {
  s.io.print = (line) => sink.push(line)
  const sentCode = await main(['judge', '--self-test', '--rule', s.rulePath, ...judgeArgs(s)], s.io)
  if (sentCode !== 0) throw new Error('self-test send refused: ' + sink.join('\n'))
  const read = readRun(s.outDir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const last = [...read.state.ledger].reverse().find((l) => l.kind === 'batch_sent')
  if (last === undefined || last.kind !== 'batch_sent') throw new Error('no self-test batch')
  const state = readRun(s.outDir)
  if (!state.ok || state.state === null) throw new Error('no run file')
  const ids = last.itemIds.filter((id) => state.state!.results[id] === undefined)
  // the batch sendRun posted gets its cost line (as collect would write it), then the answers are filled in
  const paid = readRun(s.outDir)
  if (paid.ok && paid.state !== null) {
    const costed = paid.state.ledger.some((l) => l.kind === 'batch_cost' && l.batchId === last.batchId)
    if (!costed) paid.state.ledger.push({ kind: 'batch_cost', batchId: last.batchId, actualMicroUsd: 0 })
    saveRun(s.outDir, paid.state)
  }
  const textFor = (id: string): string => {
    const item = state.state!.items.find((one) => one.id === id)!
    const section = item.section.slice(JUDGE_PREFIX.length)
    const pairIndex = SELF_TEST_PAIRS.findIndex((p) => p.id === section)
    const pair = SELF_TEST_PAIRS[pairIndex]!
    const order = item.side === 'left' ? 'old-new' : 'new-old'
    if (!pair.planted) return 'CHOICE: same\nQUOTE: none'
    const plantedAt = SELF_TEST_PAIRS.filter((p) => p.planted).findIndex((p) => p.id === pair.id)
    if (plantedAt >= caught) return 'CHOICE: same\nQUOTE: none'
    const reqForPair = buildRequest({ id: pair.caseId, source: pair.source }, K5_QUESTIONS.find((q) => q.id === pair.questionId)!,
      pair.first, pair.second, order)
    return `CHOICE: X\nQUOTE: ${reqForPair.x.trim()}`
  }
  pretendCollect(s.outDir, ids, textFor)
  return await main(['judge', '--self-test', '--rule', s.rulePath, ...judgeArgs(s)], s.io)
}

/** Writes judge answers for every judged item; votes on q6-clarity per case ('new' | 'old' | 'same' | 'unreadable'). */
function writeJudgeAnswers(dir: string, votes: Record<string, string>): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state = read.state
  const draftText = (caseId: string, side: 'left' | 'right'): string => {
    const item = state.items.find((one) => one.caseId === caseId && one.side === side
      && ['grounds', 'grounds_of_appeal', 'reply'].includes(one.section) && one.repeat === 1)
    return item === undefined ? '' : answerText(state.results[item.id]?.text)
  }
  void draftText
  for (const item of state.items) {
    if (!item.section.startsWith(JUDGE_PREFIX) || item.caseId === SELF_TEST_CASE) continue
    const qid = item.section.slice(JUDGE_PREFIX.length)
    const oldText = draftText(item.caseId, 'left')
    const newText = draftText(item.caseId, 'right')
    let text: string
    if (qid !== 'q6-clarity') {
      text = 'CHOICE: same\nQUOTE: none'
    } else {
      const vote = votes[item.caseId] ?? 'same'
      const order = item.side === 'left' ? 'old-new' : 'new-old'
      const kase = K2_CASES.find((c) => c.id === item.caseId)!
      const req = buildRequest({ id: kase.id, source: kase.source }, K5_QUESTIONS.find((q) => q.id === qid)!, oldText, newText, order)
      if (vote === 'unreadable') text = 'the answer did not follow the form'
      else if (vote === 'same') text = 'CHOICE: same\nQUOTE: none'
      else {
        const wantsNew = vote === 'new'
        const choice = order === 'old-new' ? (wantsNew ? 'Y' : 'X') : (wantsNew ? 'X' : 'Y')
        const chosen = choice === 'X' ? req.x : req.y
        text = `CHOICE: ${choice}\nQUOTE: ${chosen.split('\n')[0]!.trim()}`
      }
    }
    state.results[item.id] = { ...(state.results[item.id] ?? { kind: 'good', id: item.id, modelAsked: item.model, modelAnswered: item.model,
      inputTokens: 1, outputTokens: 1, counts: true, costMicroUsd: 0, costBasis: 'zero' }), kind: 'good', text }
  }
  saveRun(dir, state)
}

async function sendAllJudge(s: Scene, sink: string[]): Promise<void> {
  s.io.print = (line) => sink.push(line)
  const { unlinkSync } = await import('node:fs')
  const judgeFile = join(s.outDir, JUDGE_FILE)
  if (existsSync(judgeFile)) unlinkSync(judgeFile)
  for (let round = 0; round < 14; round++) {
    const judgeCode = await main(['judge', ...judgeArgs(s)], s.io)
    if (judgeCode !== 0) throw new Error('judge refused: ' + sink.join('\n'))
    if (existsSync(judgeFile)) return
    const again = readRun(s.outDir)
    if (!again.ok || again.state === null) throw new Error('no run file')
    const sent = [...again.state.ledger].reverse().find((l) => l.kind === 'batch_sent')
    if (sent === undefined || sent.kind !== 'batch_sent') continue
    const ids = sent.itemIds.filter((id) => {
      const item = again.state!.items.find((one) => one.id === id)
      return item !== undefined && item.section.startsWith(JUDGE_PREFIX) && item.caseId !== SELF_TEST_CASE
        && again.state!.results[id] === undefined
    })
    if (ids.length > 0) stateMarkCostAndCollect(s.outDir, ids)
  }
  throw new Error('judge loop did not finish')
}

function stateMarkCostAndCollect(dir: string, ids: string[]): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state = read.state
  const last = [...state.ledger].reverse().find((l) => l.kind === 'batch_sent')
  if (last === undefined || last.kind !== 'batch_sent') throw new Error('no batch')
  const already = state.ledger.some((l) => l.kind === 'batch_cost' && l.batchId === last.batchId)
  if (!already) state.ledger.push({ kind: 'batch_cost', batchId: last.batchId, actualMicroUsd: 0 })
  for (const id of ids) {
    const item = state.items.find((one) => one.id === id)
    if (item === undefined) continue
    state.results[id] = { kind: 'good', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 1, outputTokens: 1,
      text: 'CHOICE: same\nQUOTE: none', counts: true, costMicroUsd: 0, costBasis: 'zero' }
  }
  saveRun(dir, state)
}

/** Makes the old side's counted rows carry one more format error, so the new side has fewer errors after check. */
function worseOldSide(dir: string): void {
  const path = join(dir, COUNTS_FILE)
  const counts = JSON.parse(readFileSync(path, 'utf8')) as { rows: Array<{ side: string; status: string; after: { brokenFormat: number } | null }> }
  for (const row of counts.rows) {
    if (row.side === 'old side' && row.status === 'counted' && row.after !== null) row.after.brokenFormat += 1
  }
  writeFileSync(path, JSON.stringify(counts))
}

describe('judge and verdict: the whole chain for six cases', () => {
  it('sends self-test and judge pairs through sendRun, shows three outcomes and the judge cost', async () => {
    const { scene, sink } = await preparedRun()
    const callsBefore = scene.calls.length
    // judge before a passed self-test of this run is refused with the sentence; nothing sent
    sink.length = 0
    expect(await main(['judge', ...judgeArgs(scene)], scene.io)).toBe(1)
    expect(sink.join('\n')).toContain(JUDGE_FAILED)
    expect(scene.calls.length).toBe(callsBefore)

    // self-test with 7 planted faults caught: passes; 24 requests through sendRun (bodies checked, money counted)
    sink.length = 0
    expect(await runSelfTest(scene, sink, 7)).toBe(0)
    const st = JSON.parse(readFileSync(join(scene.outDir, SELF_TEST_FILE), 'utf8')) as { caught: number; passed: boolean }
    expect(st).toMatchObject({ caught: 7, passed: true })
    const selfTestBodies = scene.calls.filter((c) => c.body.includes('judging two drafts'))
    expect(selfTestBodies.length).toBe(1)
    const posted = JSON.parse(selfTestBodies[0]!.body) as { requests: Array<{ params: { model: string; messages: Array<{ content: string }> } }> }
    expect(posted.requests.length).toBe(24)
    for (const r of posted.requests) {
      expect(r.params.model).toBe(JUDGE_MODEL)
      const text = r.params.messages[0]!.content
      expect(text).not.toContain('old side')
      expect(text).not.toContain('new side')
      expect(text).not.toContain('m-alpha')
      expect(text).not.toContain('m-beta')
    }
    // rule stored before the first judge send
    expect(JSON.parse(readFileSync(join(scene.outDir, RULE_FILE), 'utf8'))).toEqual(RULE)

    // judge: 6 cases x 6 questions x 2 orders = 72 requests; one case (12 requests) per sendRun call
    const judgeBefore = scene.calls.length
    sink.length = 0
    await sendAllJudge(scene, sink)
    const judgeCalls = scene.calls.slice(judgeBefore)
    expect(judgeCalls.length).toBe(6)
    const asked = judgeCalls.flatMap((c) => (JSON.parse(c.body) as { requests: unknown[] }).requests)
    expect(asked.length).toBe(72)
    for (const c of judgeCalls) {
      expect(c.body).not.toContain('m-alpha')
      expect(c.body).not.toContain('m-beta')
      expect(c.body).not.toContain('old side')
      expect(c.body).not.toContain('new side')
    }
    for (const line of sink) expect(line).not.toContain(JUDGE_MODEL)
  })

  it('shows clearly better, no clear difference and worse; unreadable answers count as same', async () => {
    const { scene, sink } = await preparedRun()
    expect(await runSelfTest(scene, sink, 7)).toBe(0)
    worseOldSide(scene.outDir)
    // first send and collect all judge pairs through sendRun with placeholder same answers
    await sendAllJudge(scene, sink)
    const votesNew: Record<string, string> = {}
    for (const kase of K2_CASES) votesNew[kase.id] = 'same'
    votesNew['k2-01-writ-stay'] = 'new'
    votesNew['k2-02-writ-long-order'] = 'new'
    votesNew['k2-03-appeal'] = 'new'
    votesNew['k2-04-notice-reply'] = 'new'
    writeJudgeAnswers(scene.outDir, votesNew)
    await sendAllJudge(scene, sink)

    sink.length = 0
    const vc = await main(['verdict', '--out', scene.outDir], scene.io)
    if (vc !== 0) throw new Error('verdict refused: ' + sink.join('\n'))
    const better = sink.join('\n')
    expect(better).toContain('Grounds: clearly better')
    expect(better).toContain(HINDI_NAMES_NOTE)
    expect(better).not.toMatch(/switch/i)

    const votesSame: Record<string, string> = {}
    for (const kase of K2_CASES) votesSame[kase.id] = 'same'
    votesSame['k2-01-writ-stay'] = 'new'
    votesSame['k2-02-writ-long-order'] = 'new'
    votesSame['k2-03-appeal'] = 'new'
    votesSame['k2-04-notice-reply'] = 'unreadable'
    writeJudgeAnswers(scene.outDir, votesSame)
    await sendAllJudge(scene, sink)
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(0)
    const none = sink.join('\n')
    expect(none).toContain('Grounds: no clear difference')
    expect(none).toContain('2 unreadable answers counted as same')
    expect(none).toContain(HINDI_NAMES_NOTE)

    const votesOld: Record<string, string> = {}
    for (const kase of K2_CASES) votesOld[kase.id] = 'same'
    votesOld['k2-01-writ-stay'] = 'old'
    votesOld['k2-02-writ-long-order'] = 'old'
    votesOld['k2-03-appeal'] = 'old'
    votesOld['k2-05-writ-stay-hi'] = 'old'
    writeJudgeAnswers(scene.outDir, votesOld)
    await sendAllJudge(scene, sink)
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(0)
    const worse = sink.join('\n')
    expect(worse).toContain('Grounds: worse')
    expect(worse).toContain(HINDI_NAMES_NOTE)

    // verdict refuses without the stored rule, and names the missing step
    const ruleText = readFileSync(join(scene.outDir, RULE_FILE), 'utf8')
    const { unlinkSync } = await import('node:fs')
    unlinkSync(join(scene.outDir, RULE_FILE))
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(1)
    expect(sink.join('\n')).toContain('rule')
    writeFileSync(join(scene.outDir, RULE_FILE), ruleText)
    // a rule saved after the first send is refused
    writeFileSync(join(scene.outDir, RULE_FILE), JSON.stringify({ ...RULE, savedAt: '2027-01-02T11:00:00.000Z' }))
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(1)
    writeFileSync(join(scene.outDir, RULE_FILE), ruleText)
    unlinkSync(join(scene.outDir, JUDGE_FILE))
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(1)
    expect(sink.join('\n')).toContain('judge')
    unlinkSync(join(scene.outDir, COUNTS_FILE))
    sink.length = 0
    expect(await main(['verdict', '--out', scene.outDir], scene.io)).toBe(1)
    expect(sink.join('\n')).toContain('check')
  })

  it('self-test with 6 faults caught stores the failure sentence and judge refuses', async () => {
    const { scene, sink } = await preparedRun()
    sink.length = 0
    expect(await runSelfTest(scene, sink, 6)).toBe(0)
    const st = JSON.parse(readFileSync(join(scene.outDir, SELF_TEST_FILE), 'utf8')) as { caught: number; passed: boolean }
    expect(st).toMatchObject({ caught: 6, passed: false })
    expect(sink.join('\n')).toContain(JUDGE_FAILED)
    sink.length = 0
    const before = scene.calls.length
    expect(await main(['judge', ...judgeArgs(scene)], scene.io)).toBe(1)
    expect(sink.join('\n')).toContain(JUDGE_FAILED)
    expect(scene.calls.length).toBe(before)
  })

  it('the judge money stop: a planned cost above the limit is refused before the first judge request', async () => {
    const { scene, sink } = await preparedRun()
    // the run's own limit is lowered to 1 dollar: the drafts were free in this pretend run, the judge is not
    const lowered = readRun(scene.outDir)
    if (!lowered.ok || lowered.state === null) throw new Error('no run file')
    lowered.state.settings.limitDollars = 1
    saveRun(scene.outDir, lowered.state)
    const before = scene.calls.length
    sink.length = 0
    expect(await main(['judge', '--self-test', '--rule', scene.rulePath, ...judgeArgs(scene)], scene.io)).toBe(1)
    const shown = sink.join('\n')
    // 24 self-test requests at 105000 micro-USD each = 2520000, above 1 dollar = 1000000
    expect(shown).toContain('over_limit')
    expect(shown).toContain('estimate 2520000')
    expect(scene.calls.length).toBe(before)
    expect(existsSync(join(scene.outDir, SELF_TEST_FILE))).toBe(false)
    // rule was stored before the refused send
    expect(existsSync(join(scene.outDir, RULE_FILE))).toBe(true)
  })
})

describe('judge: one order prefers X and the other the same position reads as same', () => {
  it('the existing rule of judge.ts is used unchanged: X in both orders is same', () => {
    const first = { caseId: 'c', questionId: 'q', choice: 'X' as const, quote: 'x' }
    const second = { caseId: 'c', questionId: 'q', choice: 'X' as const, quote: 'x' }
    expect(combine(first, second).winner).toBe('same')
    const pick = { caseId: 'c', questionId: 'q', choice: 'Y' as const, quote: 'y' }
    expect(combine(first, pick).winner).toBe('old side')
  })
})
