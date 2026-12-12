import { describe, expect, it } from 'vitest'
import { bookmarkName, buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1, SectionId } from './matter'
import type { DocSection } from './document'

const WORD_SAFE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annex = (id: string, label: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: '2030-01-02', attached: true, scanned: false, ...over })
const matter = (annexures: Annexure[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const section = (id: string, sectionId: SectionId | null, part: string | null, bookmark: string | null, empty = false): DocSection => ({
  id, sectionId, part, startOnNewPage: false,
  blocks: empty ? [] : [{ kind: 'heading', id: `${id}-h`, label: null, runs: [{ text: `Heading ${id}`, use: 'heading', bold: false, italic: false }],
    align: 'center', keepWithNext: true, bookmark }],
})
const SECTIONS: DocSection[] = [
  section('s1', 'synopsis', null, 'bm_synopsis'),
  section('s2', 'facts', null, 'bm_facts'),
  section('s3', null, 'alternative_remedy', null, true),
  section('s4', 'grounds', null, 'bm_grounds'),
  section('s5', null, 'verification_block', 'bm_verification'),
]

describe('bookmarkName', () => {
  it('always gives a Word-safe name', () => {
    for (const seed of ['', '123', '_x', 'a b-c!', 'ééé', 'x'.repeat(100), 'Facts.Section', '{{para:f1}}']) {
      expect(bookmarkName(seed, new Set()), seed).toMatch(WORD_SAFE)
    }
  })

  it('never returns a taken name', () => {
    const first = bookmarkName('facts', new Set())
    const second = bookmarkName('facts', new Set([first]))
    expect(second).toMatch(WORD_SAFE)
    expect(second).not.toBe(first)
  })

  it('stays unique for many equal and long seeds', () => {
    const taken = new Set<string>()
    for (let i = 0; i < 60; i++) {
      const seed = i % 2 ? 'same seed' : 'y'.repeat(80)
      const n = bookmarkName(seed, taken)
      expect(n).toMatch(WORD_SAFE)
      expect(taken.has(n)).toBe(false)
      taken.add(n)
    }
    expect(taken.size).toBe(60)
  })

  it('does not mutate the taken set', () => {
    const taken = new Set(['abc'])
    bookmarkName('abc', taken)
    expect([...taken]).toEqual(['abc'])
  })
})

describe('buildIndexPlan', () => {
  it('gives one row per non-empty document section and per annexure', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1'), annex('a2', 'Zq-2')]), tpl())
    expect(plan.rows).toHaveLength(4 + 2)
  })

  it('numbers serials 1..n in document order with annexures after the sections', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1'), annex('a2', 'Zq-2')]), tpl())
    expect(plan.rows.map((r) => r.serial)).toEqual([1, 2, 3, 4, 5, 6])
    expect(plan.rows.slice(0, 4).map((r) => r.targetBookmark)).toEqual(['bm_synopsis', 'bm_facts', 'bm_grounds', 'bm_verification'])
    expect(plan.rows.slice(4).map((r) => r.annexureLabel)).toEqual(['Zq-1', 'Zq-2'])
  })

  it('makes no row for a skipped part', () => {
    const plan = buildIndexPlan(SECTIONS, matter(), tpl())
    expect(plan.rows).toHaveLength(4)
    expect(plan.rows.every((r) => r.annexureLabel === null)).toBe(true)
  })

  // An annexure has no pages in this file, so no bookmark is invented for it: the page cell stays empty.
  it('points no annexure row at any bookmark, because the file places none for an annexure', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1'), annex('a2', 'Zq-2'), annex('a3', 'Zq-3')]), tpl())
    const rows = plan.rows.filter((r) => r.annexureLabel !== null)
    expect(rows).toHaveLength(3)
    for (const r of rows) expect(r.targetBookmark).toBeNull()
  })

  it('keeps every row target it does give unique, and none of them is a name Word would refuse', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1'), annex('a2', 'Zq-1b'), annex('a3', 'Zq-1c')]), tpl())
    const marks = plan.rows.map((r) => r.targetBookmark).filter((m): m is string => m !== null)
    expect(new Set(marks).size).toBe(marks.length)
    for (const m of marks) expect(m).toMatch(WORD_SAFE)
  })

  it('describes an annexure row by its description', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1', { description: 'Invented notice copy' })]), tpl())
    const row = plan.rows.find((r) => r.annexureLabel === 'Zq-1')
    expect(row?.description).toContain('Invented notice copy')
  })

  it('takes the page source from the template: field', () => {
    const t = tpl(); t.index = { ...t.index, pageSource: 'field' }
    const plan = buildIndexPlan(SECTIONS, matter(), t)
    expect(plan.pageSource).toBe('field')
    expect(plan.noteKey).toBe('index_by_field')
  })

  it('takes the page source from the template: blank', () => {
    const t = tpl(); t.index = { ...t.index, pageSource: 'blank' }
    const plan = buildIndexPlan(SECTIONS, matter(), t)
    expect(plan.pageSource).toBe('blank')
    expect(plan.noteKey).toBe('index_blank')
  })

  it('never estimates a page number in any row text', () => {
    const plan = buildIndexPlan(SECTIONS, matter([annex('a1', 'Zq-1')]), tpl())
    for (const r of plan.rows) expect(Object.keys(r).sort()).toEqual(['annexureLabel', 'dateText', 'description', 'serial', 'targetBookmark'])
  })

  it('does not mutate its inputs', () => {
    const s = structuredClone(SECTIONS); const m = matter([annex('a1', 'Zq-1')]); const t = tpl()
    const before = JSON.stringify([s, m, t])
    buildIndexPlan(s, m, t)
    expect(JSON.stringify([s, m, t])).toBe(before)
  })
})
