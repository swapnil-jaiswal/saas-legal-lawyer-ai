// The bail application asks about a co-accused who has been given bail, and the table of particulars prints that answer.
import { describe, expect, it } from 'vitest'
import { BAIL_APPLICATION_DEFINITIONS, BAIL_TABLE } from './bailApplication'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocTable } from '../document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'criminal_application'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({ sectionId, status: 'approved',
  currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] })

const filled = (): MatterBodyV1 => {
  const d = BAIL_APPLICATION_DEFINITIONS[0]!
  const sections: Record<string, SectionDraft> = {}
  for (const s of d.sections) sections[s.key] = sec(s.key, [para(`${s.key}-1`, `Invented ${s.key} text.`)])
  const docAnswers: Record<string, string | boolean> = { filed_under: 'Section 483 of the Innovated Sanhita' }
  for (const q of d.questions) {
    if (q.key === 'filed_under') continue
    docAnswers[q.key] = (q.kind ?? 'text') === 'yes_no' ? false : `Invented ${q.key} answer.`
  }
  return { ...emptyMatter(), docTypeId: ID, sections, docAnswers, interview: [] }
}

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: ID, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), now: NOW, newId: () => `id-${++n}`,
    values: { advocateName: 'Invented Counsel', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2031-04-05', caseNumber: 'Invented Case 1', deponent: 'Invented Deponent' },
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const cellText = (cell: DocTable['rows'][number]['cells'][number]): string =>
  'text' in cell.value ? cell.value.text : ''

describe('the bail application prints the co-accused answer in its table', () => {
  it('has a row for the co-accused bail question', () => {
    const rows = BAIL_TABLE.rows.filter((row) => row.kind === 'answer').map((row) => row.question)
    expect(rows).toContain('co_accused_bail')
  })

  it('prints that answer beside its label in the table', () => {
    const doc = build(filled())
    const table = doc.sections.flatMap((s) => s.blocks).find((b): b is DocTable => b.kind === 'table')
    expect(table).toBeDefined()
    const rows = (table?.rows ?? []).map((row) => row.cells.map(cellText))
    const row = rows.find((cells) => cells[1] === 'Invented co_accused_bail answer.')
    expect(row?.[0]).toMatch(/co-accused/i)
  })
})
