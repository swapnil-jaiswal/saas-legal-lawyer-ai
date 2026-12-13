// XF1: what the index calls a section. A section is listed under the name the file prints for it, never under its
// first paragraph, and a section the file prints no name for is not listed at all. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocParagraph, DocRun, DocSection } from './document'
import type { MatterBodyV1, SectionId } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const run = (text: string): DocRun => ({ text, use: null, bold: false, italic: false })
const para = (id: string, text: string, bookmark: string | null): DocParagraph =>
  ({ kind: 'paragraph', id, label: null, runs: [run(text)], align: 'justify', keepWithNext: false, bookmark })
const head = (id: string, text: string, bookmark: string | null): DocParagraph =>
  ({ kind: 'heading', id, label: null, runs: [run(text)], align: 'center', keepWithNext: true, bookmark })
const section = (sectionId: SectionId | null, part: string | null, blocks: DocParagraph[]): DocSection =>
  ({ id: `${sectionId ?? part ?? 's'}_1`, sectionId, part, startOnNewPage: false, blocks })

describe('the name the index gives a section', () => {
  it('is the template title, never the first paragraph under it', () => {
    const t = tpl()
    t.sectionTitles = { ...t.sectionTitles, facts: 'FACTS' }
    const plan = buildIndexPlan([section('facts', null, [para('f1', 'Invented fact one about the notice.', 'facts_f1')])],
      matter(), t)
    expect(plan.rows.map((r) => r.description)).toEqual(['FACTS'])
  })

  it('is the heading the file prints, where the template names no title of its own', () => {
    const t = tpl()
    const titles = { ...t.sectionTitles } as Record<string, string>
    delete titles.grounds
    t.sectionTitles = titles
    const plan = buildIndexPlan([section('grounds', null, [
      head('g0', 'Invented GROUNDS heading', 'grounds_heading'),
      para('g1', 'Invented ground one.', 'grounds_g1'),
    ])], matter(), t)
    expect(plan.rows.map((r) => r.description)).toEqual(['Invented GROUNDS heading'])
    expect(plan.rows[0]?.targetBookmark).toBe('grounds_heading')
  })

  it('is nothing at all when the template turns the heading off, and then there is no row', () => {
    const t = tpl()
    t.sectionTitles = { ...t.sectionTitles, facts: '   ' }
    const plan = buildIndexPlan([section('facts', null, [
      para('f1', 'Invented fact one about the notice.', 'facts_f1'),
      para('f2', 'Invented fact two.', 'facts_f2'),
    ])], matter(), t)
    expect(plan.rows).toEqual([])
  })

  it('never lists a section under an empty heading either', () => {
    const t = tpl()
    t.sectionTitles = { ...t.sectionTitles, grounds: '' }
    const plan = buildIndexPlan([section('grounds', null, [
      head('g0', '', 'grounds_heading'),
      para('g1', 'Invented ground one.', 'grounds_g1'),
    ])], matter(), t)
    expect(plan.rows).toEqual([])
  })
})
