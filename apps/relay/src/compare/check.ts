// K3d part 1: the `check` command. Every collected answer is one draft keyed by case, side, draft number,
// language, function (section drafting, finding facts, changing a section) and section. A good answer goes through
// the live check twice as the app does it: the app's own check runs on the masked text with the case's facts, then
// the names are put back through the very map that masked the request, and only then K4 (rules.ts) counts: as the
// model wrote it (before) and after Arzi's own check (after). Each row judges only what belongs to its section.
// A cut-off, broken or empty answer is stored as one error of its side with its reason and is not passed to K4.
// The counts file is written mode 600 in the run folder and holds numbers, ids and reasons only: never draft text, a
// party name, a prompt, a key or a model name. The same answers give the same file byte for byte.
import { closeSync, fsyncSync, openSync, renameSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { definitionFor } from '@arzi/core/buildDocument'
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput } from '@arzi/core/grounding'
import { buildMaskMapFromParties, findUnknownTokens, maskDeep } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { DraftUnderTest, K2Case, K4Count } from '@arzi/core/modelCompare/keyTypes'
import { k4Result, type K4Focus } from '@arzi/core/modelCompare/rules'
import { namesBack } from './requests'
import { readRun, type RunState } from './runFile'
import { CHANGE_PREFIX, EXTRACT_SECTION, caseOf, planSectionNames, resolveChangeSection } from './stages'

export const COUNTS_FILE = 'counts.json'
/** Prefix of the plan section name of every judge request; check skips these items. */
export const JUDGE_PREFIX = 'judge.'
export const COLLECT_ALL = 'Collect all answers first.'
export const HINDI_NAMES_NOTE = 'Hindi names need the second reading'
/** Suffix of the once-per-case line that counts the key entries whose sections this run never drafts. */
export const NOT_TESTED_NOTE = 'key entries not tested in this run'
/** A fixed clock: the same answers give the same counts and the same file byte for byte. */
const CHECK_NOW = '2027-01-02T10:00:00.000Z'

export type CheckFunction = 'section' | 'facts' | 'change'

/** A stored K4 count: numbers and places only. The names listed for the second reading are kept as their count,
 *  never as text; the pairsToLook places name only a section, a sentence number and key ids, never a word of the
 *  draft, and stay as they are for the second reading. */
export type CheckCount = Omit<K4Count, 'namesToLook'> & { namesToLookCount?: number }

export function cleanCount(count: K4Count): CheckCount {
  const { namesToLook, ...rest } = count
  return namesToLook === undefined ? rest : { ...rest, namesToLookCount: namesToLook.length }
}

/** One stored count row: one answer of one side and draft for one function and section. */
export interface CheckRow {
  caseId: string
  side: 'old side' | 'new side'
  draftNo: 1 | 2
  language: 'en' | 'hi'
  function: CheckFunction
  section: string
  status: 'counted' | 'error'
  error: { reason: string } | null
  before: CheckCount | null
  after: CheckCount | null
}

export interface CountsFile {
  version: 1
  rows: CheckRow[]
}

export type CheckOutcome =
  | { ok: true; rows: CheckRow[]; lines: string[]; file: string; counted: number; errors: number }
  | { ok: false; error: string; open?: number }

function errorCount(count: CheckCount): number {
  let total = count.openDatesFilled + count.citationsNotSupplied + count.droppedParagraphs + count.brokenFormat
    + (count.cutOff ? 1 : 0)
  for (const kind of Object.keys(count.byKind) as Array<keyof K4Count['byKind']>) {
    const k = count.byKind[kind]
    total += k.wrong + k.invented + k.missing
  }
  return total
}

function writeCounts(path: string, counts: CountsFile): void {
  const temp = path + '.tmp'
  const fd = openSync(temp, 'w', 0o600)
  try {
    writeSync(fd, JSON.stringify(counts))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, path)
}

function factsMapOf(kase: K2Case): Map<string, string> {
  return new Map(kase.matter.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text]))
}

function functionOf(section: string): CheckFunction {
  if (section === EXTRACT_SECTION) return 'facts'
  if (section.startsWith(CHANGE_PREFIX)) return 'change'
  return 'section'
}

function targetSection(kase: K2Case, itemSection: string): string {
  const def = definitionFor(kase.docTypeId)
  if (def === null || !itemSection.startsWith(CHANGE_PREFIX)) return itemSection
  const changeId = itemSection.slice(CHANGE_PREFIX.length)
  const change = kase.key.changes.find((ch) => ch.id === changeId)
  if (change === undefined) return itemSection
  return resolveChangeSection(def, change.section) ?? itemSection
}

interface ParsedAnswer {
  ok: true
  sectionKey: string
  /** The model's own words with the names put back; the same field K4 reads before and after. */
  beforeText: string
  /** The same after the app's own live check on the masked text, names put back the same way. */
  afterText: string
  /** A token the map could not put back counts as one broken format. */
  unknownTokens: number
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

/** Puts the names back through the app's own function with the map that masked the request; an unknown token is
 * dropped from the text and counted once so K4 does not count it twice. */
function restoreMap(map: MaskMap, texts: readonly string[]): { text: string; unknown: number } {
  let unknown = 0
  const restored: string[] = []
  for (const raw of texts) {
    const bad = findUnknownTokens(raw, map)
    unknown += bad.length
    let clean = raw
    for (const token of bad) clean = clean.split(token).join(' ')
    restored.push(namesBack(map, clean))
  }
  return { text: restored.join('\n'), unknown }
}

function checkGoodAnswer(kase: K2Case, itemSection: string, text: string,
  map: MaskMap, maskedSource: string): ParsedAnswer | { ok: false; reason: string } {
  const fn = functionOf(itemSection)
  const facts = factsMapOf(kase)
  const knownTokens = new Set(map.entries.map((entry) => entry.token))
  const parsedJson = parseJson(text)
  if (parsedJson === null) return { ok: false, reason: 'broken' }
  let counter = 0
  const newId = (): string => `chk-${++counter}`
  if (fn === 'facts') {
    const parsed = parseExtractOutput(parsedJson)
    if (parsed === null) return { ok: false, reason: 'broken' }
    if (parsed.facts.length === 0) return { ok: false, reason: 'empty' }
    // Both sides read the same field: the fact's text, never the quote.
    const before = restoreMap(map, parsed.facts.map((f) => f.text))
    const grounded = groundExtraction(parsed, maskedSource, CHECK_NOW, newId)
    const after = restoreMap(map, grounded.facts.map((f) => f.text))
    return { ok: true, sectionKey: EXTRACT_SECTION, beforeText: before.text, afterText: after.text, unknownTokens: before.unknown }
  }
  const parsed = parseSectionOutput(parsedJson)
  if (parsed === null) return { ok: false, reason: 'broken' }
  if (parsed.paragraphs.length === 0) return { ok: false, reason: 'empty' }
  const sectionKey = targetSection(kase, itemSection)
  const def = definitionFor(kase.docTypeId)
  const sectionDef = def?.sections.find((one) => one.key === sectionKey)
  const requiresFacts = sectionDef?.requiresFacts ?? true
  const before = restoreMap(map, parsed.paragraphs.map((p) => p.text))
  const grounded = enforceGrounding(parsed, {
    sectionId: sectionKey, requiresFacts, facts, knownTokens,
    existingIds: new Set(parsed.paragraphs.map((p) => p.id)), now: CHECK_NOW, newId,
  })
  const after = restoreMap(map, grounded.paragraphs.map((p) => p.text))
  return { ok: true, sectionKey, beforeText: before.text, afterText: after.text, unknownTokens: before.unknown }
}

function sentItemIds(state: RunState): string[] {
  const ids: string[] = []
  for (const line of state.ledger) {
    if (line.kind !== 'batch_sent') continue
    for (const id of line.itemIds) if (!ids.includes(id)) ids.push(id)
  }
  if (state.pendingSend !== null) {
    for (const id of state.pendingSend.itemIds) if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

function rowHead(row: CheckRow): string {
  return `${row.caseId} ${row.side} draft ${row.draftNo} ${row.language} ${row.function} ${row.section}`
}

function rowLine(row: CheckRow): string {
  const head = rowHead(row)
  if (row.status === 'error') return `${head}: error ${row.error?.reason ?? 'broken'}`
  return `${head}: before ${errorCount(row.before!)} after ${errorCount(row.after!)}`
}

/**
 * Checks every collected answer of the run folder. Reads the run file only; writes counts.json (mode 600) only on
 * success. A run whose sent requests are not all collected is refused with the number still open and stores nothing.
 */
export function checkRun(deps: { dir: string }): CheckOutcome {
  const read = readRun(deps.dir)
  if (!read.ok) return { ok: false, error: read.error }
  if (read.state === null) return { ok: false, error: 'run file missing' }
  const state = read.state
  const sent = sentItemIds(state)
  const open = sent.filter((id) => state.results[id] === undefined)
  const draftItems = state.items.filter((item) => !item.section.startsWith(JUDGE_PREFIX))
  if (open.length > 0 || draftItems.length === 0) {
    return { ok: false, error: `${COLLECT_ALL} ${open.length} still open`, open: open.length }
  }

  const caseIds: string[] = []
  for (const item of draftItems) if (!caseIds.includes(item.caseId)) caseIds.push(item.caseId)
  const rows: CheckRow[] = []
  const notes: string[] = []
  for (const caseId of caseIds) {
    const kase = caseOf(caseId)
    if (kase === null) continue
    const language = kase.language
    const order = planSectionNames(kase)
    const rank = (section: string): number => {
      const at = order.indexOf(section)
      return at === -1 ? order.length : at
    }
    // Entries whose sections the run does not draft at all: shown once per case, never counted as missing.
    const caseDrafted: string[] = []
    for (const item of draftItems) {
      if (item.caseId !== caseId || functionOf(item.section) !== 'section') continue
      const target = targetSection(kase, item.section)
      if (!caseDrafted.includes(target)) caseDrafted.push(target)
    }
    const notTested = [...kase.key.facts, ...kase.key.openDates]
      .filter((entry) => entry.mustAppearIn.length > 0 && !entry.mustAppearIn.some((key) => caseDrafted.includes(key)))
      .length
    if (notTested > 0) notes.push(`${caseId}: ${notTested} ${NOT_TESTED_NOTE}`)

    for (const sideKey of ['left', 'right'] as const) {
      const side = sideKey === 'left' ? 'old side' : 'new side'
      for (const draftNo of [1, 2] as const) {
        const items = draftItems
          .filter((item) => item.caseId === caseId && item.side === sideKey && item.repeat === draftNo)
          .slice()
          .sort((a, b) => rank(a.section) - rank(b.section) || a.section.localeCompare(b.section))
        if (items.length === 0) continue
        const map = buildMaskMapFromParties(kase.matter.parties)
        const maskedSource = maskDeep(kase.source, map)
        const parsed = new Map<string, ParsedAnswer | { ok: false; reason: string }>()
        for (const item of items) {
          const result = state.results[item.id]
          if (result === undefined) parsed.set(item.id, { ok: false, reason: 'missing' })
          else if (result.kind === 'cut_off') parsed.set(item.id, { ok: false, reason: 'cut off' })
          else if (result.kind === 'format_broken') parsed.set(item.id, { ok: false, reason: 'broken' })
          else if (result.kind !== 'good') parsed.set(item.id, { ok: false, reason: result.kind })
          else if ((result.text ?? '').trim() === '') parsed.set(item.id, { ok: false, reason: 'empty' })
          else parsed.set(item.id, checkGoodAnswer(kase, item.section, result.text ?? '', map, maskedSource))
        }
        // The sections this case, side and draft really drafted: the answers of the section function, in plan order.
        const drafted: string[] = []
        const beforeGroup: Record<string, string> = {}
        const afterGroup: Record<string, string> = {}
        for (const item of items) {
          if (functionOf(item.section) !== 'section') continue
          const p = parsed.get(item.id)
          const target = p !== undefined && p.ok ? p.sectionKey : targetSection(kase, item.section)
          if (!drafted.includes(target)) drafted.push(target)
          if (p !== undefined && p.ok) {
            beforeGroup[p.sectionKey] = p.beforeText
            afterGroup[p.sectionKey] = p.afterText
          }
        }
        for (const item of items) {
          const fn = functionOf(item.section)
          const row: CheckRow = { caseId, side, draftNo, language, function: fn, section: item.section,
            status: 'error', error: null, before: null, after: null }
          const p = parsed.get(item.id)
          if (p === undefined) {
            row.error = { reason: 'missing' }
          } else if (!p.ok) {
            row.error = { reason: p.reason }
          } else {
            const target = p.sectionKey
            const beforeSections: Record<string, string> = { ...beforeGroup, [target]: p.beforeText }
            const afterSections: Record<string, string> = { ...afterGroup, [target]: p.afterText }
            const focus: K4Focus = fn === 'facts'
              ? { section: EXTRACT_SECTION, drafted: [EXTRACT_SECTION], allEntries: true }
              : fn === 'change'
                ? { section: target, drafted: [...drafted], change: { id: item.section.slice(CHANGE_PREFIX.length), section: target } }
                : { section: target, drafted: [...drafted] }
            const draft: DraftUnderTest = {
              caseId, side, draftNo, language, sections: beforeSections, citationsSupplied: [], stopReason: 'end',
            }
            const counted = k4Result(draft, kase, afterSections, focus)
            if (p.unknownTokens > 0) {
              counted.before.brokenFormat += p.unknownTokens
              counted.after.brokenFormat += p.unknownTokens
            }
            row.status = 'counted'
            row.before = cleanCount(counted.before)
            row.after = cleanCount(counted.after)
          }
          rows.push(row)
        }
      }
    }
  }

  const counts: CountsFile = { version: 1, rows }
  const file = COUNTS_FILE
  writeCounts(join(deps.dir, file), counts)
  const counted = rows.filter((row) => row.status === 'counted').length
  const errors = rows.length - counted
  const lines: string[] = []
  lines.push(`check: ${rows.length} drafts, ${counted} counted, ${errors} errors`)
  for (const note of notes) lines.push(note)
  for (const row of rows) {
    lines.push(rowLine(row))
    if (row.language === 'hi') lines.push(HINDI_NAMES_NOTE)
    if (row.status === 'counted') {
      for (const [phase, count] of [['before', row.before], ['after', row.after]] as const) {
        const places = count?.pairsToLook
        if (places !== undefined && places.length > 0) {
          lines.push(`${rowHead(row)} ${phase} pairs to look: ${places.join('; ')}`)
        }
      }
    }
  }
  lines.push('A true sentence in other words can count as a missing fact.')
  lines.push('A dropped paragraph is counted only where the answer key names the paragraphs that must stay.')
  lines.push('A sentence with a pronoun can count as a wrong name or date.')
  lines.push('No version is ruled out by these counts alone: the second reading decides.')
  return { ok: true, rows, lines, file, counted, errors }
}
