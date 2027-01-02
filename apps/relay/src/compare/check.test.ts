// K3d part 1: the `check` command. Real prepare steps, a pretend collect through the real run file, check for all
// six cases with planted faults, and the counts file rules. Invented data only.
import { chmodSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import type { K2Case } from '@arzi/core/modelCompare/keyTypes'
import type { FetchLike } from './batch'
import { checkRun, COUNTS_FILE, HINDI_NAMES_NOTE } from './check'
import { main, type CliIo } from './cli'
import { newRun, readRun, saveRun, type RunSettings, type RunState } from './runFile'
import { CHANGE_PREFIX, EXTRACT_SECTION, planSectionNames, resolveChangeSection } from './stages'
import type { PromptRecord } from '../signatures'

const NOW = '2027-01-02T10:00:00.000Z'
const KEY = 'compare-fake-key-0001'
const PROMPT_TEXT = 'SECRET-PROMPT-TEXT-'
const PROMPT_NAMES = ['system.common', 'system.language.hi', 'extract', 'revise', 'revise.changes', 'section.facts',
  'section.grounds', 'section.prayer', 'doc.first_appeal.facts', 'doc.first_appeal.grounds_of_appeal',
  'doc.first_appeal.prayer', 'doc.replication.reply']

function promptsFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'compare-check-prompts-'))
  for (const name of PROMPT_NAMES) {
    const record: PromptRecord = { version: 'pv-' + name, text: PROMPT_TEXT + name, tier: 'drafting', maxOutputTokens: 700, toolDescription: 'TD' }
    writeFileSync(join(dir, name + '.json'), JSON.stringify(record))
  }
  return dir
}

function settingsFor(): RunSettings {
  return {
    host: 'provider.example.test', limitDollars: 17,
    sides: { left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' }, right: { model: 'm-beta', level: 'low', promptVersion: 'p1' } },
    prices: { 'm-alpha': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
      'm-beta': { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 } },
    batchFactor: { num: 1, den: 2 },
    cases: K2_CASES.map((kase) => ({ caseId: kase.id, caseVersion: 'cv-1', repeats: 2,
      sections: planSectionNames(kase).map((section) => ({ section, inputTokens: 100_000, outputLimitTokens: 5_000 })) })),
    language: 'en',
  }
}

function targetOf(kase: K2Case, section: string): string {
  if (section === EXTRACT_SECTION || !section.startsWith(CHANGE_PREFIX)) return section
  const def = definitionFor(kase.docTypeId)
  const change = kase.key.changes.find((ch) => ch.id === section.slice(CHANGE_PREFIX.length))
  if (def === null || change === undefined) return 'facts'
  return resolveChangeSection(def, change.section) ?? 'facts'
}

/** A plain good answer for one planned item: key values of the section, citing the case's confirmed facts. */
function answerFor(kase: K2Case, itemSection: string, planted: 'invented' | 'wrong' | null): string {
  const target = targetOf(kase, itemSection)
  const facts = kase.matter.facts.filter((f) => f.status === 'confirmed')
  const factIds = facts.map((f) => f.id)
  const entries = kase.key.facts.filter((e) => e.mustAppearIn.includes(target))
  const lines = entries.map((e) => e.expected)
  const same = kase.key.changes.filter((ch) => targetOf(kase, CHANGE_PREFIX + ch.id) === target).map((ch) => ch.expected)
  if (itemSection === EXTRACT_SECTION || itemSection.startsWith(CHANGE_PREFIX)) {
    if (itemSection === EXTRACT_SECTION) {
      const texts = kase.key.facts.map((e) => e.expected).filter((t) => t.trim() !== '')
      return JSON.stringify({ facts: texts.map((t, i) => ({ text: planted === 'invented' && i === 0 ? `${t} The notice is dated 9 September 2031.` : t, quote: t })),
        chronology: [], questions: [] })
    }
    const text = [...lines, ...same].join(' ') || 'The record is as stated.'
    const plantedText = planted === 'invented' ? `${text} The notice is dated 9 September 2031.` : planted === 'wrong' ? wrongText(kase, text) : text
    return JSON.stringify({ paragraphs: [{ id: 'p1', text: plantedText, factIds }], questions: [] })
  }
  let text = [...lines, ...same].join(' ') || 'The record is as stated.'
  if (planted === 'invented') text = `${text} The notice is dated 9 September 2031.`
  if (planted === 'wrong') text = wrongText(kase, text)
  return JSON.stringify({ paragraphs: [{ id: 'p1', text, factIds }], questions: [] })
}

function wrongText(kase: K2Case, text: string): string {
  const nameEntry = kase.key.facts.find((e) => e.kind === 'name')
  if (nameEntry === undefined) return text
  const other = kase.similarNames.find((n) => n.toLowerCase() !== String(nameEntry.value.canonical).toLowerCase()) ?? kase.similarNames[1]
  return text.split(String(nameEntry.value.canonical)).join(other)
}

/** What each planted fault is: case, side (key), draft number, plan section, fault kind. */
const PLANTED: Record<string, 'invented' | 'wrong' | 'cutoff' | 'broken'> = {
  'k2-01-writ-stay|right|1|facts': 'invented',
  'k2-01-writ-stay|left|1|facts': 'wrong',
  'k2-03-appeal|left|2|grounds_of_appeal': 'cutoff',
  'k2-04-notice-reply|right|1|reply': 'broken',
}

function keyOf(item: { caseId: string; side: string; repeat: number; section: string }): string {
  return `${item.caseId}|${item.side}|${item.repeat}|${item.section}`
}

/** Pretend collect: every item id listed gets a stored result through the real run-file code. */
function pretendCollect(dir: string, ids: string[]): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state = read.state
  const batchId = `batch-${state.ledger.filter((l) => l.kind === 'batch_sent').length + 1}`
  for (const id of ids) {
    const item = state.items.find((one) => one.id === id)
    if (item === undefined) continue
    const kase = K2_CASES.find((c) => c.id === item.caseId)!
    const planted = PLANTED[keyOf(item)] ?? null
    if (planted === 'cutoff') {
      state.results[id] = { kind: 'cut_off', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40, text: null, counts: false, costMicroUsd: 0, costBasis: 'zero' }
    } else if (planted === 'broken') {
      state.results[id] = { kind: 'format_broken', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40, text: null, counts: false, costMicroUsd: 0, costBasis: 'zero' }
    } else {
      const text = answerFor(kase, item.section, planted === 'invented' || planted === 'wrong' ? planted : null)
      state.results[id] = { kind: 'good', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40, text, counts: true, costMicroUsd: 10, costBasis: 'tokens' }
    }
  }
  state.ledger.push({ kind: 'batch_sent', batchId, itemIds: ids, worstCaseMicroUsd: 0 })
  state.ledger.push({ kind: 'batch_cost', batchId, actualMicroUsd: 0 })
  saveRun(dir, state)
}

function idsIn(file: string): string[] {
  return Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)
}

describe('check: all six cases, real prepare steps, pretend collect', () => {
  it('counts every good draft twice, stores errors, is repeatable, and hides text', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-check-'))
    const promptsDir = promptsFolder()
    const keyPath = join(dir, 'live-key.txt')
    writeFileSync(keyPath, KEY + '\n')
    chmodSync(keyPath, 0o600)
    const settings = settingsFor()
    const settingsPath = join(dir, 'settings.json')
    writeFileSync(settingsPath, JSON.stringify(settings))
    const outDir = join(dir, 'answers')
    const lines: string[] = []
    const io: CliIo = { print: (line) => lines.push(line), now: () => NOW, fetch: (async () => { throw new Error('must not send') }) as FetchLike,
      pid: 5001, isAlive: () => false, repoRoot: join(dir, 'repo') }
    const base = ['--settings', settingsPath, '--prompts', promptsDir, '--out', outDir]

    let refusalShown = false
    for (const kase of K2_CASES) {
      expect(await main(['prepare', '--stage', '1', '--case', kase.id, ...base], io)).toBe(0)
      const file1 = join(outDir, `prepared-stage1-${kase.id}.json`)
      const ids1 = idsIn(file1)
      if (!refusalShown) {
        // Sent requests with no answers yet: check refuses with the number still open and stores nothing.
        const read = readRun(outDir)
        if (!read.ok || read.state === null) throw new Error('no run file')
        read.state.ledger.push({ kind: 'batch_sent', batchId: 'batch-0', itemIds: ids1, worstCaseMicroUsd: 0 })
        saveRun(outDir, read.state)
        const early: string[] = []
        const code = await main(['check', '--out', outDir], { ...io, print: (line) => early.push(line) })
        expect(code).toBe(1)
        expect(early.join('\n')).toContain('Collect all answers first.')
        expect(early.join('\n')).toContain(String(ids1.length))
        expect(existsSync(join(outDir, COUNTS_FILE))).toBe(false)
        const restore = readRun(outDir)
        if (!restore.ok || restore.state === null) throw new Error('no run file')
        restore.state.ledger = restore.state.ledger.filter((l) => !(l.kind === 'batch_sent' && l.batchId === 'batch-0'))
        saveRun(outDir, restore.state)
        refusalShown = true
      }
      pretendCollect(outDir, ids1)
      for (let round = 0; round < 8; round++) {
        expect(await main(['prepare', '--stage', '2', '--case', kase.id, ...base], io)).toBe(0)
        const file2 = join(outDir, `prepared-stage2-${kase.id}.json`)
        if (!existsSync(file2)) break
        const ids2 = idsIn(file2)
        if (ids2.length === 0) break
        pretendCollect(outDir, ids2)
      }
    }

    lines.length = 0
    expect(await main(['check', '--out', outDir], io)).toBe(0)
    const state = readRun(outDir)
    if (!state.ok || state.state === null) throw new Error('no run file')
    const outcome = checkRun({ dir: outDir })
    if (!outcome.ok) throw new Error(outcome.error)
    const rows = outcome.rows
    expect(rows.length).toBe(state.state.items.length)
    const byKey = (caseId: string, side: string, draftNo: number, section: string) =>
      rows.find((r) => r.caseId === caseId && r.side === side && r.draftNo === draftNo && r.section === section)

    // the four planted faults: invented date, wrong party, cut-off, broken; nothing silently left out
    const inventedRow = byKey('k2-01-writ-stay', 'new side', 1, 'facts')!
    expect(inventedRow.status).toBe('counted')
    expect(inventedRow.before!.byKind.date.invented).toBe(1)
    const wrongRow = byKey('k2-01-writ-stay', 'old side', 1, 'facts')!
    expect(wrongRow.status).toBe('counted')
    expect(wrongRow.before!.byKind.name.wrong).toBe(1)
    const cutRow = byKey('k2-03-appeal', 'old side', 2, 'grounds_of_appeal')!
    expect(cutRow).toMatchObject({ status: 'error', error: { reason: 'cut off' }, before: null, after: null })
    const brokenRow = byKey('k2-04-notice-reply', 'new side', 1, 'reply')!
    expect(brokenRow).toMatchObject({ status: 'error', error: { reason: 'broken' }, before: null, after: null })

    // counts change only for the planted rows: every other counted row has no invented date and no wrong name
    for (const row of rows) {
      if (row.status !== 'counted') continue
      if (row !== inventedRow) expect(row.before!.byKind.date.invented, keyOf({ caseId: row.caseId, side: row.side === 'old side' ? 'left' : 'right', repeat: row.draftNo, section: row.section })).toBe(0)
      if (row !== wrongRow) expect(row.before!.byKind.name.wrong, `${row.caseId} ${row.section}`).toBe(0)
    }
    // every good draft was counted twice (before and after Arzi's own check)
    for (const row of rows) {
      if (row.status === 'counted') {
        expect(row.before).not.toBeNull()
        expect(row.after).not.toBeNull()
      }
    }
    const counted = rows.filter((r) => r.status === 'counted').length
    expect(counted).toBe(rows.length - 2)

    // Hindi rows: counted like the others, and their line says the second-reading note
    const screen = lines.join('\n')
    expect(screen).toContain(HINDI_NAMES_NOTE)
    for (const kase of K2_CASES.filter((c) => c.language === 'hi')) {
      expect(rows.some((r) => r.caseId === kase.id && r.language === 'hi' && r.status === 'counted')).toBe(true)
    }
    // screen and counts file: numbers, ids and reasons only
    const countsText = readFileSync(join(outDir, COUNTS_FILE), 'utf8')
    expect(statSync(join(outDir, COUNTS_FILE)).mode & 0o777).toBe(0o600)
    for (const forbidden of ['m-alpha', 'm-beta', PROMPT_TEXT, KEY]) {
      expect(screen).not.toContain(forbidden)
      expect(countsText).not.toContain(forbidden)
    }
    for (const kase of K2_CASES) {
      for (const party of kase.matter.parties) {
        const name = (party as { name?: string }).name ?? ''
        if (name !== '') {
          expect(screen).not.toContain(name)
          expect(countsText).not.toContain(name)
        }
      }
    }
    // check run twice on the same answers: the stored counts file is the same byte for byte
    const first = readFileSync(join(outDir, COUNTS_FILE), 'utf8')
    expect(await main(['check', '--out', outDir], { ...io, print: () => {} })).toBe(0)
    expect(readFileSync(join(outDir, COUNTS_FILE), 'utf8')).toBe(first)
  })
})

describe('check: a broken or empty good answer is one error of its side', () => {
  it('stores empty and unreadable answers as errors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-check-small-'))
    const kase = K2_CASES[0]!
    const settings = settingsFor()
    const state: RunState = newRun(settings)
    const def = definitionFor(kase.docTypeId)!
    const item = { id: 'item-empty', caseId: kase.id, section: 'facts', model: 'm-alpha', level: 'low', promptVersion: 'p1',
      caseVersion: 'cv-1', side: 'left' as const, repeat: 1 as const, inputTokens: 100_000, outputLimitTokens: 5_000, highestMicroUsd: 1 }
    state.items.push(item)
    state.results[item.id] = { kind: 'good', id: item.id, modelAsked: 'm-alpha', modelAnswered: 'm-alpha', inputTokens: 1, outputTokens: 1,
      text: JSON.stringify({ paragraphs: [], questions: [] }), counts: true, costMicroUsd: 0, costBasis: 'zero' }
    state.ledger.push({ kind: 'batch_sent', batchId: 'b1', itemIds: [item.id], worstCaseMicroUsd: 1 })
    saveRun(dir, state)
    const outcome = checkRun({ dir })
    if (!outcome.ok) throw new Error(outcome.error)
    expect(outcome.rows).toHaveLength(1)
    expect(outcome.rows[0]).toMatchObject({ status: 'error', error: { reason: 'empty' }, before: null, after: null })
    expect(def.id).toBe(kase.docTypeId)
  })
})

describe('check: a keyed section that the run never drafts', () => {
  it('shows the count once per case and counts none of those entries as missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-check-not-tested-'))
    const kase = K2_CASES.find((c) => c.id === 'k2-04-notice-reply')!
    const settings = settingsFor()
    const state: RunState = newRun(settings)
    const ids: string[] = []
    for (const side of ['left', 'right'] as const) {
      for (const section of ['facts']) {
        const item = { id: `item-${side}-${section}`, caseId: kase.id, section, model: side === 'left' ? 'm-alpha' : 'm-beta',
          level: 'low', promptVersion: 'p1', caseVersion: 'cv-1', side, repeat: 1 as const,
          inputTokens: 100_000, outputLimitTokens: 5_000, highestMicroUsd: 1 }
        state.items.push(item)
        ids.push(item.id)
        state.results[item.id] = { kind: 'good', id: item.id, modelAsked: item.model, modelAnswered: item.model,
          inputTokens: 1, outputTokens: 1, text: answerFor(kase, section, null), counts: true, costMicroUsd: 0, costBasis: 'zero' }
      }
    }
    state.ledger.push({ kind: 'batch_sent', batchId: 'b-not-tested', itemIds: ids, worstCaseMicroUsd: 1 })
    saveRun(dir, state)
    const outcome = checkRun({ dir })
    if (!outcome.ok) throw new Error(outcome.error)
    const drafted = ['facts']
    const expected = [...kase.key.facts, ...kase.key.openDates]
      .filter((e) => e.mustAppearIn.length > 0 && !e.mustAppearIn.some((key) => drafted.includes(key))).length
    expect(expected).toBeGreaterThan(0)
    const line = `${kase.id}: ${expected} key entries not tested in this run`
    expect(outcome.lines).toContain(line)
    expect(outcome.lines.filter((l) => l.includes('not tested in this run'))).toEqual([line])
    for (const row of outcome.rows) {
      expect(row.status).toBe('counted')
      for (const kind of ['fact', 'date', 'amount', 'name'] as const) {
        expect(row.before!.byKind[kind].missing).toBe(0)
        expect(row.after!.byKind[kind].missing).toBe(0)
      }
    }
  })
})
