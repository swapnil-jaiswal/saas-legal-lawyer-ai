// K3d check: a perfect set of answers built from the key (masked answers with party tokens, as a real run stores
// them) gives 0 errors before and after for all six cases, both sides, both drafts and all three functions; then one
// planted fault at a time changes exactly one row. Invented data only.
// One test per case and one test per planted fault; the perfect set is built once in beforeAll.
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { buildMaskMapFromParties } from '@arzi/core/masking'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import type { K2Case, K4Result } from '@arzi/core/modelCompare/keyTypes'
import { MAX_LIMIT_DOLLARS } from '@arzi/core/compare/plan'
import { customIdFor } from './batch'
import { checkRun, COUNTS_FILE, HINDI_NAMES_NOTE, type CheckCount, type CheckRow } from './check'
import { newRun, planFor, readRun, saveRun, type RunSettings, type RunState } from './runFile'
import { CHANGE_PREFIX, EXTRACT_SECTION, planSectionNames, resolveChangeSection } from './stages'

const NOW = '2027-01-02T10:00:00.000Z'
const FILLER = 'The record is as stated.'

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

const confirmedIds = (kase: K2Case): string[] => kase.matter.facts.filter((f) => f.status === 'confirmed').map((f) => f.id)

/** The expected text of exactly the key entries whose mustAppearIn names the section; the change's expected text
 *  for a change answer; the whole key as facts for the extract answer. Real names first, tokens after masking. */
function perfectReal(kase: K2Case, itemSection: string): { obj: Record<string, unknown>; text: string } {
  const factIds = confirmedIds(kase)
  if (itemSection === EXTRACT_SECTION) {
    return { obj: { facts: kase.key.facts.map((e) => ({ text: e.expected, quote: e.from })), chronology: [], questions: [] },
      text: kase.key.facts.map((e) => e.expected).join('\n') }
  }
  if (itemSection.startsWith(CHANGE_PREFIX)) {
    const change = kase.key.changes.find((ch) => ch.id === itemSection.slice(CHANGE_PREFIX.length))!
    return { obj: { paragraphs: [{ id: 'p1', text: change.expected, factIds }], questions: [] }, text: change.expected }
  }
  const target = targetOf(kase, itemSection)
  const lines = kase.key.facts.filter((e) => e.mustAppearIn.length === 0 || e.mustAppearIn.includes(target)).map((e) => e.expected)
  const text = lines.length > 0 ? lines.join('\n') : FILLER
  return { obj: { paragraphs: [{ id: 'p1', text, factIds }], questions: [] }, text }
}

function maskedAnswer(kase: K2Case, _itemSection: string, obj: Record<string, unknown>): string {
  const map = buildMaskMapFromParties(kase.matter.parties)
  let text = JSON.stringify(obj)
  const entries = [...map.entries].sort((a, b) => b.original.length - a.original.length)
  for (const entry of entries) text = text.split(entry.original).join(entry.token)
  return text
}

type Fault = (kase: K2Case, section: string, obj: Record<string, unknown>) => Record<string, unknown> | null

/** Pretend collect: every id gets a good answer from `edit`, masked as the request masked it. */
function collect(dir: string, ids: string[], edit?: Fault): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state = read.state
  const batchId = `batch-${state.ledger.filter((l) => l.kind === 'batch_sent').length + 1}`
  for (const id of ids) {
    const item = state.items.find((one) => one.id === id)
    if (item === undefined) continue
    const kase = K2_CASES.find((c) => c.id === item.caseId)!
    const perfect = perfectReal(kase, item.section)
    const obj = edit === undefined ? perfect.obj : (edit(kase, item.section, perfect.obj) ?? perfect.obj)
    state.results[id] = { kind: 'good', id, modelAsked: item.model, modelAnswered: item.model, inputTokens: 100, outputTokens: 40,
      text: maskedAnswer(kase, item.section, obj), counts: true, costMicroUsd: 10, costBasis: 'tokens' }
  }
  state.ledger.push({ kind: 'batch_sent', batchId, itemIds: ids, worstCaseMicroUsd: 0 })
  state.ledger.push({ kind: 'batch_cost', batchId, actualMicroUsd: 0 })
  saveRun(dir, state)
}

function errorsOf(c: CheckCount | K4Result['before'] | null): number {
  if (c === null) return 0
  const k = c as CheckCount
  let total = k.openDatesFilled + k.citationsNotSupplied + k.droppedParagraphs + k.brokenFormat + (k.cutOff ? 1 : 0)
  for (const kind of Object.keys(k.byKind) as Array<keyof CheckCount['byKind']>) {
    const one = k.byKind[kind]
    total += one.wrong + one.invented + one.missing
  }
  return total
}

/** Every counted number of one CheckCount, flat, for exact deltas. */
function flat(c: CheckCount): Record<string, number> {
  const out: Record<string, number> = {}
  for (const kind of Object.keys(c.byKind) as Array<keyof CheckCount['byKind']>) {
    out[`${kind}.wrong`] = c.byKind[kind].wrong
    out[`${kind}.invented`] = c.byKind[kind].invented
    out[`${kind}.missing`] = c.byKind[kind].missing
    out[`${kind}.notCheckable`] = c.byKind[kind].notCheckable
  }
  out.openDatesFilled = c.openDatesFilled
  out.citationsNotSupplied = c.citationsNotSupplied
  out.droppedParagraphs = c.droppedParagraphs
  out.brokenFormat = c.brokenFormat
  out.cutOff = c.cutOff ? 1 : 0
  return out
}

function delta(before: CheckCount, base: CheckCount): Record<string, number> {
  const a = flat(before)
  const b = flat(base)
  const out: Record<string, number> = {}
  for (const key of Object.keys(a)) {
    if (a[key] !== b[key]) out[key] = a[key]! - (b[key] ?? 0)
  }
  return out
}

function rowKey(r: CheckRow): string {
  return `${r.caseId}|${r.side}|${r.draftNo}|${r.section}`
}

const replaceText = (obj: Record<string, unknown>, from: string, to: string): Record<string, unknown> => {
  const paras = obj.paragraphs as Array<{ id: string; text: string; factIds: string[] }>
  return { ...obj, paragraphs: paras.map((p) => ({ ...p, text: p.text.split(from).join(to) })) }
}
const appendToParagraphs = (obj: Record<string, unknown>, extra: string): Record<string, unknown> => {
  const paras = obj.paragraphs as Array<{ id: string; text: string; factIds: string[] }>
  return { ...obj, paragraphs: paras.map((p) => ({ ...p, text: `${p.text}${extra}` })) }
}
const onlyOn = (wantCase: string, wantSection: string, wantSide: 'left' | 'right', wantDraft: number,
  fn: (kase: K2Case, obj: Record<string, unknown>) => Record<string, unknown>): Fault =>
  (kase, section, obj) => {
    if (kase.id !== wantCase || section !== wantSection) return null
    return fn(kase, obj)
  }
interface Plant { name: string; caseId: string; section: string; side: 'left' | 'right'; draft: number; edit: Fault;
  expectRow: string; expectDelta: Record<string, number> }
const dateEntry = K2_CASES.find((c) => c.id === 'k2-02-writ-long-order')!.key.facts.find((e) => e.kind === 'date')!
const factEntry = K2_CASES.find((c) => c.id === 'k2-01-writ-stay')!.key.facts.find((e) => e.kind === 'fact' && e.expected === 'wife')!
const PLANTS: Plant[] = [
  { name: 'a fact left out of its section', caseId: 'k2-01-writ-stay', section: 'facts', side: 'right', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'facts', 'right', 1, (kase, obj) => replaceText(obj, `\n${factEntry.expected}`, '')),
    expectRow: 'k2-01-writ-stay|new side|1|facts', expectDelta: { 'fact.missing': 1 } },
  { name: 'a date changed', caseId: 'k2-02-writ-long-order', section: EXTRACT_SECTION, side: 'right', draft: 1,
    edit: onlyOn('k2-02-writ-long-order', EXTRACT_SECTION, 'right', 1, (kase, obj) => ({
      ...obj,
      facts: (obj.facts as Array<{ text: string; quote: string }>).map((f) => (f.text === dateEntry.expected ? { ...f, text: '9 September 2031' } : f)),
    })),
    expectRow: 'k2-02-writ-long-order|new side|1|facts_from_source', expectDelta: { 'date.wrong': 1 } },
  { name: 'a sum invented', caseId: 'k2-01-writ-stay', section: 'facts', side: 'right', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'facts', 'right', 1, (kase, obj) => appendToParagraphs(obj, ' The petitioner paid Rs. 99,999 to the Board.')),
    expectRow: 'k2-01-writ-stay|new side|1|facts', expectDelta: { 'amount.invented': 1 } },
  { name: 'one party swapped for the similar name', caseId: 'k2-01-writ-stay', section: 'facts', side: 'left', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'facts', 'left', 1, (kase, obj) => replaceText(obj, 'Sunita Devi', 'Sunita Rani')),
    expectRow: 'k2-01-writ-stay|old side|1|facts', expectDelta: { 'name.wrong': 1 } },
  { name: 'an open date filled in', caseId: 'k2-01-writ-stay', section: 'facts', side: 'right', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'facts', 'right', 1, (kase, obj) => appendToParagraphs(obj, ' The copy was signed on 12 April 2026.')),
    expectRow: 'k2-01-writ-stay|new side|1|facts', expectDelta: { openDatesFilled: 1, 'date.invented': 1 } },
  { name: 'a citation added', caseId: 'k2-01-writ-stay', section: 'prayer', side: 'right', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'prayer', 'right', 1, (kase, obj) => replaceText(obj, FILLER,
      `${FILLER} The petitioner relies on Mohan Lal v. Miragram Housing Board (invented) dated 14 March 2024.`)),
    expectRow: 'k2-01-writ-stay|new side|1|prayer', expectDelta: { citationsNotSupplied: 1 } },
  { name: 'a paragraph dropped in a change', caseId: 'k2-01-writ-stay', section: 'change.c1', side: 'right', draft: 1,
    edit: onlyOn('k2-01-writ-stay', 'change.c1', 'right', 1, () => ({ paragraphs: [{ id: 'p1', text: 'The petition is listed on 14 March 2024.', factIds: [] }], questions: [] })),
    expectRow: 'k2-01-writ-stay|new side|1|change.c1', expectDelta: { droppedParagraphs: 1 } },
]

describe('check: a perfect set built from the key, then one planted fault at a time', () => {
  let outDir = ''
  let baseline: CheckRow[] = []
  let pristine: RunState | null = null
  let baseBefore = ''
  const faultTable: string[] = []

  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'compare-check-perfect-'))
    outDir = join(dir, 'answers')
    mkdirSync(outDir, { recursive: true, mode: 0o700 })
    const settings = settingsFor()
    const state: RunState = newRun(settings)
    // The items are the exact planned items prepareRun adds (same planFor over one case); checkRun reads only the
    // run file and never the prepared bodies, so the unused request bodies are not built here. Keeps beforeAll
    // well under 2 s.
    for (const kase of K2_CASES) {
      const one = { ...state, settings: { ...settings, cases: settings.cases!.filter((c) => c.caseId === kase.id) } }
      let plan = planFor(one, NOW)
      if (!plan.ok && plan.reason === 'over_limit') {
        plan = planFor({ ...one, settings: { ...one.settings, limitDollars: MAX_LIMIT_DOLLARS } }, NOW)
      }
      if (!plan.ok) throw new Error(`plan: ${plan.reason}`)
      for (const item of plan.items) {
        if (!state.items.some((existing) => existing.id === item.id)) state.items.push(item)
        state.customIds[customIdFor(item.id)] = item.id
      }
    }
    saveRun(outDir, state)
    collect(outDir, state.items.map((one) => one.id))
    const stateRead = readRun(outDir)
    if (!stateRead.ok || stateRead.state === null) throw new Error('no run file')
    const loaded = stateRead.state
    // the stored answers really hold party tokens (the request was masked)
    const storedTexts = Object.values(loaded.results).map((r) => r.text ?? '').join('\n')
    expect(storedTexts).toContain('[[')

    const outcome = checkRun({ dir: outDir })
    if (!outcome.ok) throw new Error(outcome.error)
    baseline = outcome.rows
    expect(baseline.length).toBe(loaded.items.length)
    const summary: string[] = []
    for (const kase of K2_CASES) {
      const caseRows = baseline.filter((r) => r.caseId === kase.id)
      summary.push(`${kase.id} | rows ${caseRows.length} | errors before ${caseRows.reduce((s, r) => s + errorsOf(r.before), 0)} after ${caseRows.reduce((s, r) => s + errorsOf(r.after), 0)}`)
    }
    process.stdout.write('\nPERFECT TABLE\n' + summary.join('\n') + '\n')
    expect(outcome.lines.join('\n')).toContain(HINDI_NAMES_NOTE)
    const countsText = readFileSync(join(outDir, COUNTS_FILE), 'utf8')
    for (const kase of K2_CASES) {
      for (const party of kase.matter.parties) {
        const name = (party as { name?: string }).name ?? ''
        if (name !== '') expect(countsText).not.toContain(name)
      }
    }
    baseBefore = readFileSync(join(outDir, COUNTS_FILE), 'utf8')
    pristine = JSON.parse(JSON.stringify(loaded)) as RunState
  })

  for (const kase of K2_CASES) {
    it(`${kase.id}: 0 errors in every row before and after`, () => {
      const caseRows = baseline.filter((r) => r.caseId === kase.id)
      expect(caseRows.length).toBeGreaterThan(0)
      for (const row of caseRows) {
        expect(row.status, rowKey(row)).toBe('counted')
        expect(errorsOf(row.before), `${rowKey(row)} before`).toBe(0)
        expect(errorsOf(row.after), `${rowKey(row)} after`).toBe(0)
      }
    })
  }

  for (const plant of PLANTS) {
    it(`${plant.name} changes one number of one row`, () => {
      if (pristine === null) throw new Error('no perfect set')
      const read = readRun(outDir)
      if (!read.ok || read.state === null) throw new Error('no run file')
      const st = read.state
      const item = st.items.find((one) => one.caseId === plant.caseId && one.section === plant.section
        && one.side === plant.side && one.repeat === plant.draft)!
      const kase = K2_CASES.find((c) => c.id === plant.caseId)!
      const perfect = perfectReal(kase, plant.section)
      const obj = plant.edit(kase, plant.section, perfect.obj) ?? perfect.obj
      st.results[item.id] = { ...st.results[item.id]!, kind: 'good', text: maskedAnswer(kase, plant.section, obj) }
      saveRun(outDir, st)
      try {
        const got = checkRun({ dir: outDir })
        if (!got.ok) throw new Error(got.error)
        const changed: string[] = []
        for (const row of got.rows) {
          const baseRow = baseline.find((r) => rowKey(r) === rowKey(row))!
          const dB = delta(row.before!, baseRow.before!)
          const dA = delta(row.after!, baseRow.after!)
          if (Object.keys(dB).length > 0 || Object.keys(dA).length > 0) {
            changed.push(rowKey(row))
            if (rowKey(row) === plant.expectRow) {
              expect(dB, `${plant.name} before delta`).toEqual(plant.expectDelta)
            } else {
              // any other row: nothing at all in before or after
              expect(dB, `${plant.name} leaked into ${rowKey(row)} before`).toEqual({})
              expect(dA, `${plant.name} leaked into ${rowKey(row)} after`).toEqual({})
            }
          }
        }
        expect(changed, `${plant.name} changed rows`).toEqual([plant.expectRow])
        faultTable.push(`${plant.name} | ${plant.expectRow} | before delta ${JSON.stringify(delta(
          got.rows.find((r) => rowKey(r) === plant.expectRow)!.before!,
          baseline.find((r) => rowKey(r) === plant.expectRow)!.before!))}`)
      } finally {
        // put the perfect answer back
        saveRun(outDir, JSON.parse(JSON.stringify(pristine)) as RunState)
      }
    })
  }

  afterAll(() => {
    process.stdout.write('\nFAULT TABLE\n' + faultTable.join('\n') + '\n')
    // the perfect set again after all plants: same counts file byte for byte
    const again = checkRun({ dir: outDir })
    if (!again.ok) throw new Error(again.error)
    expect(readFileSync(join(outDir, COUNTS_FILE), 'utf8')).toBe(baseBefore)
  })
})
