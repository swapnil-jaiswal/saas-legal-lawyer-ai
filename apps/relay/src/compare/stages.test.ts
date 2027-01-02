// K3c: one test per row of the prepare table. Invented cases of K2, invented prompt texts, invented answers, no
// network. The prompts folder is a private temp folder: one JSON per record, named <record key>.json.
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionFor } from '@arzi/core/buildDocument'
import { planRun, type CaseSpec } from '@arzi/core/compare/plan'
import { K2_CASES } from '@arzi/core/modelCompare/cases'
import { main } from './cli'
import { readRun, saveRun, type RunSettings, type RunState, type StoredResult } from './runFile'
import {
  COLLECT_STAGE_1, EXTRACT_SECTION, PROMPTS_CHANGED, caseOf, planSectionNames, prepareRun, readPromptsFolder, stageRequests,
} from './stages'
import type { PromptRecord } from '../signatures'

const NOW = '2027-01-02T10:00:00.000Z'
const LATER = '2027-03-04T11:22:33.000Z'
const PRICE = { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 }
const PROMPT_NAMES = ['system.common', 'system.language.hi', 'extract', 'revise', 'section.facts', 'section.grounds',
  'section.prayer', 'section.affidavit', 'section.verification', 'section.synopsis',
  'doc.first_appeal.facts', 'doc.first_appeal.grounds_of_appeal', 'doc.first_appeal.prayer',
  'doc.replication.reply', 'doc.replication.verification']
const record = (name: string): PromptRecord =>
  ({ version: 'pv-' + name, text: 'SECRET-PROMPT-TEXT-' + name, tier: 'drafting', maxOutputTokens: 700, toolDescription: 'TD' })

function promptsFolder(names: string[] = PROMPT_NAMES): string {
  const dir = mkdtempSync(join(tmpdir(), 'compare-prompts-'))
  for (const name of names) writeFileSync(join(dir, name + '.json'), JSON.stringify(record(name)))
  return dir
}

function settingsFor(caseId: string, over: Partial<RunSettings> = {}): RunSettings {
  const kase = caseOf(caseId)
  if (kase === null) throw new Error('no case ' + caseId)
  const sections = planSectionNames(kase).map((section) => ({ section, inputTokens: 1000, outputLimitTokens: 500 }))
  const cases: CaseSpec[] = [{ caseId, caseVersion: 'cv-1', sections, repeats: 2 }]
  return {
    host: 'provider.example.test', limitDollars: 5,
    sides: { left: { model: 'm-alpha', level: 'low', promptVersion: 'p1' }, right: { model: 'm-beta', level: 'low', promptVersion: 'p1' } },
    prices: { 'm-alpha': PRICE, 'm-beta': PRICE }, batchFactor: { num: 1, den: 2 }, cases, language: 'en',
    ...over,
  }
}
const folder = () => mkdtempSync(join(tmpdir(), 'compare-stages-'))
const prompts = () => readPromptsFolder(promptsFolder())

function planItems(settings: RunSettings) {
  const plan = planRun({ ...settings, now: NOW })
  if (!plan.ok) throw new Error('plan refused: ' + plan.reason)
  return plan.items
}

/** Stores a collected answer for every stage 1 request of the case (or the given ones) with the given text. */
function collectStage1(dir: string, settings: RunSettings, promptsDir: string, answers: { text: string; kind?: StoredResult['kind'] }[] = []): void {
  const read = readRun(dir)
  if (!read.ok || read.state === null) throw new Error('no run file')
  const state: RunState = read.state
  const kase = caseOf(settings.cases![0]!.caseId)!
  const def = definitionFor(kase.docTypeId)!
  const first = stageRequests(kase, def, state.items, 1)
  if (!first.ok) throw new Error(first.error)
  for (const req of first.requests) {
    const item = state.items.find((one) => one.id === req.id)!
    const text = answers.length > 0 ? answers[(req.id.length + item.repeat) % answers.length]! : { text: 'In-vented collected answer ' + item.section, kind: 'good' as const }
    state.results[req.id] = { kind: text.kind ?? 'good', id: req.id, modelAsked: item.model, modelAnswered: item.model,
      inputTokens: 10, outputTokens: 10, text: text.text, counts: true, costMicroUsd: 0, costBasis: 'zero' }
  }
  saveRun(dir, state)
}
const bodiesOf = (dir: string, stage: 1 | 2, caseId = 'k2-01-writ-stay'): Record<string, Record<string, unknown>> =>
  JSON.parse(readFileSync(join(dir, `prepared-stage${stage}-${caseId}.json`), 'utf8')) as Record<string, Record<string, unknown>>

describe('prepare, one row at a time', () => {
  it('a body larger than the settings allow is still written, with one line per section naming both sizes', () => {
    const dir = folder()
    const kase = caseOf('k2-01-writ-stay')!
    const sections = planSectionNames(kase).map((section) => ({ section, inputTokens: 10, outputLimitTokens: 5 }))
    const settings = settingsFor('k2-01-writ-stay', { cases: [{ caseId: 'k2-01-writ-stay', caseVersion: 'cv-1', repeats: 2, sections }] })
    const out = prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: prompts(), now: NOW })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    const bodies = bodiesOf(dir, 1)
    expect(Object.keys(bodies).length).toBeGreaterThan(0)
    const items = planItems(settings)
    const bySection = new Map<string, { bytes: number; max: number }>()
    for (const [id, body] of Object.entries(bodies)) {
      const section = items.find((one) => one.id === id)!.section
      const bytes = Buffer.byteLength(JSON.stringify(body), 'utf8')
      const max = Number(body.max_tokens)
      const prev = bySection.get(section)
      bySection.set(section, { bytes: Math.max(prev?.bytes ?? 0, bytes), max: Math.max(prev?.max ?? 0, max) })
    }
    expect(out.warnings).toHaveLength(bySection.size)
    for (const [section, sizes] of bySection) {
      expect(out.warnings).toContain(`k2-01-writ-stay ${section}: the settings allow 10 input and 5 output tokens, this request needs ${sizes.bytes} and ${sizes.max}`)
    }
    const roomy = planSectionNames(kase).map((section) => ({ section, inputTokens: 100_000, outputLimitTokens: 10_000 }))
    const wide = settingsFor('k2-01-writ-stay', { limitDollars: 5, cases: [{ caseId: 'k2-01-writ-stay', caseVersion: 'cv-1', repeats: 2, sections: roomy }] })
    const none = prepareRun({ dir: folder(), stage: 1, caseId: 'k2-01-writ-stay', settings: wide, prompts: prompts(), now: NOW })
    expect(none.ok && none.warnings).toEqual([])
  })

  it('stage 1 for one case: leaf sections, the facts task and the leaf changes, for both sides and drafts 1 and 2', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const out = prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: prompts(), now: NOW })
    expect(out.ok).toBe(true)
    const file = join(dir, 'prepared-stage1-k2-01-writ-stay.json')
    expect(statSync(file).mode & 0o777).toBe(0o600)
    const bodies = bodiesOf(dir, 1)
    const items = planItems(settings)
    const kase = caseOf('k2-01-writ-stay')!
    const def = definitionFor(kase.docTypeId)!
    const reqs = stageRequests(kase, def, items, 1)
    expect(reqs.ok).toBe(true)
    if (!reqs.ok) return
    // facts (leaf section), the extract task, and the change on the leaf section facts
    expect(new Set(reqs.requests.map((r) => `${r.task}:${r.section}`))).toEqual(new Set(['section:facts', `facts:${EXTRACT_SECTION}`, 'change:facts']))
    expect(reqs.requests.every((r) => r.id !== '' && items.some((i) => i.id === r.id))).toBe(true)
    expect(reqs.requests.filter((r) => r.side === 'old side' && r.draftNo === 1).length).toBe(3)
    expect(reqs.requests.filter((r) => r.side === 'new side' && r.draftNo === 2).length).toBe(3)
    expect(Object.keys(bodies).sort()).toEqual(reqs.requests.map((r) => r.id).sort())
    for (const req of reqs.requests) expect((bodies[req.id] as { messages?: unknown[] }).messages).toBeDefined()
    // the planned code sections (none here) and the stage 2 sections stay out
    expect(Object.keys(bodies).some((id) => id.includes('|grounds|') || id.includes('|synopsis|'))).toBe(false)
  })

  it('stage 2 before stage 1 is collected is refused with "Collect stage 1 first."', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const out = prepareRun({ dir, stage: 2, caseId: 'k2-01-writ-stay', settings, prompts: prompts(), now: NOW })
    expect(out).toEqual({ ok: false, error: COLLECT_STAGE_1 })
    expect(existsSync(join(dir, 'prepared-stage2-k2-01-writ-stay.json'))).toBe(false)
  })

  it('stage 2 gives both sides the old side first good draft of each earlier section (draft 1, else draft 2)', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const promptsDir = promptsFolder()
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: readPromptsFolder(promptsDir), now: NOW }).ok).toBe(true)
    // old side draft 1 of facts is cut off, draft 2 is good; new side drafts differ and must not be used
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('no run')
    for (const item of read.state.items) {
      if (item.section !== 'facts' || item.side !== 'left') continue
      read.state.results[item.id] = { kind: item.repeat === 1 ? 'cut_off' : 'good', id: item.id, modelAsked: item.model,
        modelAnswered: item.model, inputTokens: 10, outputTokens: 10, text: item.repeat === 1 ? 'CUT-OFF-DRAFT' : 'OLD-SIDE-DRAFT-TWO',
        counts: true, costMicroUsd: 0, costBasis: 'zero' }
    }
    for (const item of read.state.items) {
      if (item.section === 'facts' && item.side === 'right') {
        read.state.results[item.id] = { ...read.state.results[item.id]!, kind: 'good', text: 'NEW-SIDE-OWN-DRAFT' }
      }
    }
    collectStage1(dir, settings, promptsDir)
    // collectStage1 overwrote results; restore the specific old/new side texts
    const again = readRun(dir)
    if (!again.ok || again.state === null) throw new Error('no run')
    for (const item of again.state.items) {
      if (item.section !== 'facts') continue
      if (item.side === 'left') again.state.results[item.id] = { ...again.state.results[item.id]!, kind: item.repeat === 1 ? 'cut_off' : 'good', text: item.repeat === 1 ? 'CUT-OFF-DRAFT' : 'OLD-SIDE-DRAFT-TWO' }
      else again.state.results[item.id] = { ...again.state.results[item.id]!, text: 'NEW-SIDE-OWN-DRAFT' }
    }
    // other stage 1 answers must stay good
    for (const item of again.state.items) {
      if (item.section === 'facts') continue
      const stored = again.state.results[item.id]
      if (stored !== undefined) again.state.results[item.id] = { ...stored, kind: 'good', text: 'In-vented collected answer ' + item.section }
    }
    saveRun(dir, again.state)

    const out = prepareRun({ dir, stage: 2, caseId: 'k2-01-writ-stay', settings, prompts: readPromptsFolder(promptsDir), now: NOW })
    expect(out.ok).toBe(true)
    const bodies = bodiesOf(dir, 2)
    const texts = Object.values(bodies).map((b) => JSON.stringify(b))
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) {
      expect(text).toContain('OLD-SIDE-DRAFT-TWO')
      expect(text).not.toContain('CUT-OFF-DRAFT')
      expect(text).not.toContain('NEW-SIDE-OWN-DRAFT')
    }
    expect(texts.some((t) => t.includes('"old side"') || t.includes('new side'))).toBe(false)
    // a new side request has its own model id
    const newSide = Object.entries(bodies).filter(([id]) => id.includes('|right|'))
    expect(newSide.length).toBeGreaterThan(0)
  })

  it('no good old draft of an earlier section: refused, names case and section, nothing prepared', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const promptsDir = promptsFolder()
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: readPromptsFolder(promptsDir), now: NOW }).ok).toBe(true)
    collectStage1(dir, settings, promptsDir)
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('no run')
    for (const item of read.state.items) {
      if (item.section === 'facts' && item.side === 'left') read.state.results[item.id] = { ...read.state.results[item.id]!, kind: 'cut_off' }
    }
    saveRun(dir, read.state)
    const before = readFileSync(join(dir, 'run.json'), 'utf8')
    const out = prepareRun({ dir, stage: 2, caseId: 'k2-01-writ-stay', settings, prompts: readPromptsFolder(promptsDir), now: NOW })
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(out.error).toContain('k2-01-writ-stay')
    expect(out.error).toContain('facts')
    expect(existsSync(join(dir, 'prepared-stage2-k2-01-writ-stay.json'))).toBe(false)
    expect(readFileSync(join(dir, 'run.json'), 'utf8')).toBe(before)
  })

  it('a prompts folder lacking a needed record is refused, naming the record key and never its text', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const dir2 = promptsFolder(PROMPT_NAMES.filter((n) => n !== 'section.facts'))
    const out = prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: readPromptsFolder(dir2), now: NOW })
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(out.error).toContain('section.facts')
    expect(out.error).not.toContain('SECRET-PROMPT-TEXT')
    expect(existsSync(join(dir, 'prepared-stage1-k2-01-writ-stay.json'))).toBe(false)
  })

  it('the same stage prepared twice gives the same bodies byte for byte (fixed ids and day)', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const p = prompts()
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: p, now: NOW }).ok).toBe(true)
    const one = readFileSync(join(dir, 'prepared-stage1-k2-01-writ-stay.json'), 'utf8')
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: p, now: LATER }).ok).toBe(true)
    const two = readFileSync(join(dir, 'prepared-stage1-k2-01-writ-stay.json'), 'utf8')
    expect(two).toBe(one)
  })

  it('the screen lines and the report never hold prompt text, draft text, a party name or a key', async () => {
    const dir = folder()
    const settingsPath = join(dir, 'settings.json')
    const settings = settingsFor('k2-01-writ-stay')
    writeFileSync(settingsPath, JSON.stringify(settings))
    const out = join(dir, 'answers')
    const lines: string[] = []
    const io = { print: (line: string) => lines.push(line), now: () => NOW, fetch: async () => { throw new Error('no network') }, repoRoot: join(dir, 'repo') }
    expect(await main(['plan', '--settings', settingsPath, '--out', out], io)).toBe(0)
    expect(await main(['prepare', '--stage', '1', '--case', 'k2-01-writ-stay', '--settings', settingsPath, '--prompts', promptsFolder(), '--out', out], io)).toBe(0)
    collectStage1(out, settings, '', [])
    expect(await main(['prepare', '--stage', '2', '--case', 'k2-01-writ-stay', '--settings', settingsPath, '--prompts', promptsFolder(), '--out', out], io)).toBe(0)
    expect(await main(['report', '--out', out], io)).toBe(0)
    const all = lines.join('\n')
    const kase = caseOf('k2-01-writ-stay')!
    const party = kase.matter.parties[0]?.name ?? ''
    expect(all).toContain('prepared stage 1')
    expect(all).toContain('prepared stage 2')
    expect(all).not.toContain('SECRET-PROMPT-TEXT')
    expect(all).not.toContain('In-vented collected answer')
    expect(all).not.toMatch(/sk-|api[_-]?key/i)
    if (party !== '') expect(all).not.toContain(party)
  })

  it('a prompt or case version change after a stage was sent is refused: "This run was made with other prompts. Start a new run."', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const p = prompts()
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: p, now: NOW }).ok).toBe(true)
    // mark a stage as sent
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('no run')
    const sentId = read.state.items[0]!.id
    read.state.ledger.push({ kind: 'batch_sent', batchId: 'b-1', itemIds: [sentId], worstCaseMicroUsd: 1 })
    read.state.ledger.push({ kind: 'batch_cost', batchId: 'b-1', actualMicroUsd: 1 })
    saveRun(dir, read.state)
    const otherPrompts = { ...p, 'section.facts': { ...p['section.facts']!, version: 'pv-changed' } }
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: otherPrompts, now: LATER }))
      .toEqual({ ok: false, error: PROMPTS_CHANGED })
    const otherCase = settingsFor('k2-01-writ-stay', { cases: [{ ...settings.cases![0]!, caseVersion: 'cv-2' }] })
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings: otherCase, prompts: p, now: LATER }))
      .toEqual({ ok: false, error: PROMPTS_CHANGED })
    // the same version name with other prompt text is refused too
    const otherText = { ...p, 'section.facts': { ...p['section.facts']!, text: 'SECRET-PROMPT-TEXT-changed' } }
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: otherText, now: LATER }))
      .toEqual({ ok: false, error: PROMPTS_CHANGED })
  })

  it('planSectionNames: only the compared sections, the extract task and the changes of the key', () => {
    expect(planSectionNames(caseOf('k2-01-writ-stay')!)).toEqual(['facts', 'grounds', 'prayer', EXTRACT_SECTION, 'change.c1', 'change.c2'])
    expect(planSectionNames(caseOf('k2-03-appeal')!)).toEqual(['facts', 'grounds_of_appeal', 'prayer', EXTRACT_SECTION, 'change.c1', 'change.c2'])
    expect(planSectionNames(caseOf('k2-04-notice-reply')!)).toEqual(['reply', EXTRACT_SECTION, 'change.c1', 'change.c2'])
  })

  it('prepare stage 1 for case 1, then case 2, before anything is sent: both stay and neither overwrites the other', () => {
    const dir = folder()
    const one = caseOf('k2-01-writ-stay')!
    const two = caseOf('k2-03-appeal')!
    const spec = (kase: typeof one): CaseSpec => ({ caseId: kase.id, caseVersion: 'cv-1', repeats: 1,
      sections: planSectionNames(kase).map((section) => ({ section, inputTokens: 1000, outputLimitTokens: 500 })) })
    const settings = settingsFor(one.id, { cases: [spec(one), spec(two)] })
    const p = prompts()
    expect(prepareRun({ dir, stage: 1, caseId: one.id, settings, prompts: p, now: NOW }).ok).toBe(true)
    const first = readFileSync(join(dir, `prepared-stage1-${one.id}.json`), 'utf8')
    expect(prepareRun({ dir, stage: 1, caseId: two.id, settings, prompts: p, now: NOW }).ok).toBe(true)
    expect(readFileSync(join(dir, `prepared-stage1-${one.id}.json`), 'utf8')).toBe(first)
    const idsOne = Object.keys(JSON.parse(first) as Record<string, unknown>)
    const idsTwo = Object.keys(bodiesOf(dir, 1, two.id))
    expect(idsOne.length).toBeGreaterThan(0)
    expect(idsTwo.length).toBeGreaterThan(0)
    expect(idsOne.some((id) => idsTwo.includes(id))).toBe(false)
  })

  it('prepare stage 2 where a section needs another section of stage 2 tells how many wait and to collect and prepare again', () => {
    const dir = folder()
    const settings = settingsFor('k2-01-writ-stay')
    const p = prompts()
    expect(prepareRun({ dir, stage: 1, caseId: 'k2-01-writ-stay', settings, prompts: p, now: NOW }).ok).toBe(true)
    collectStage1(dir, settings, '')
    const out = prepareRun({ dir, stage: 2, caseId: 'k2-01-writ-stay', settings, prompts: p, now: NOW })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.count).toBe(4)
    expect(out.waiting).toBe(8)
    expect(out.line).toContain('8 wait')
    expect(out.line).toContain('collect')
    expect(out.line).toContain('prepare stage 2')
    // nothing is lost: the waiting items stay planned in the run file
    const read = readRun(dir)
    if (!read.ok || read.state === null) throw new Error('no run file')
    const plannedIds = read.state.items.filter((item) => item.caseId === 'k2-01-writ-stay' && (item.section === 'prayer' || item.section === 'change.c2')).map((item) => item.id)
    expect(plannedIds).toHaveLength(8)
  })

  it('every case of K2_CASES: stage 1, stage 2 with invented answers, refusals named', () => {
    const table: string[] = []
    for (const kase of K2_CASES) {
      const dir = folder()
      const settings = settingsFor(kase.id)
      const p = prompts()
      const one = prepareRun({ dir, stage: 1, caseId: kase.id, settings, prompts: p, now: NOW })
      let stage2 = 'not tried'
      if (one.ok) {
        const fill = (file: string): void => {
          const ids = Object.keys(JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, unknown>)
          const read = readRun(dir)
          if (!read.ok || read.state === null) return
          for (const item of read.state.items) {
            if (item.caseId !== kase.id || !ids.includes(item.id) || read.state.results[item.id] !== undefined) continue
            read.state.results[item.id] = { kind: 'good', id: item.id, modelAsked: item.model, modelAnswered: item.model,
              inputTokens: 10, outputTokens: 10, text: 'In-vented answer for ' + item.section, counts: true, costMicroUsd: 0, costBasis: 'zero' }
          }
          saveRun(dir, read.state)
        }
        fill(`prepared-stage1-${kase.id}.json`)
        let total = 0
        let rounds = 0
        let refused = ''
        for (let round = 0; round < 8; round++) {
          const two = prepareRun({ dir, stage: 2, caseId: kase.id, settings, prompts: p, now: NOW })
          if (!two.ok) { refused = two.error; break }
          if (two.count === 0) break
          total += two.count
          rounds += 1
          fill(`prepared-stage2-${kase.id}.json`)
        }
        stage2 = refused !== '' ? `refused: ${refused}` : `${total} in ${rounds} rounds`
      }
      const r1 = one.ok ? String(one.count) : `refused: ${one.error}`
      table.push(`${kase.id} | ${kase.language} | stage1 ${r1} | stage2 ${stage2}`)
    }
    if (process.env.PREPARE_TABLE !== undefined) writeFileSync(process.env.PREPARE_TABLE, table.join('\n') + '\n')
    expect(table.length).toBe(K2_CASES.length)
  })
})
