// An order appeal prints the dates the advocate entered (the order date and the certified copy dates) under the memo
// of parties, so the memo itself carries them and the check no longer asks for them to be written into the text.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, SectionDraft } from './matter'
import type { AnnexureReport, ExportGateInput, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
  date: '1 January 2099', caseNumber: 'No. 1', deponent: 'Invented Person' }

const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, docTypeId: 'fafo',
  sections: {
    facts: sec('facts', 'Invented order dated 10 November 2026 was passed by the Invented Court.'),
    grounds_of_appeal: sec('grounds_of_appeal', 'Invented grounds one.'),
    prayer: sec('prayer', 'Invented prayer one.'),
  },
  interview: [{ key: 'filed_under', answer: 'Section 7 of the Made-up Act', notApplicable: false, answeredAt: NOW }],
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  dateValues: { order_date: '2026-11-10', copy_applied_date: '2026-11-18', copy_ready_date: '2026-11-28' },
  fieldValues: { court_fee: 'Invented court fee of Rupees 2500' },
  ...over,
})

function build(m: MatterBodyV1): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'fafo', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented appeal draft', labels: paragraphLabels(m, 'fafo', tpl().numbering), values, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const docLines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))

const gateFor = (m: MatterBodyV1, template: CourtTemplateV1): ExportGateInput => ({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true } as AnnexureReport, importPending: false, defects: [],
  documentId: 'fafo',
})

describe('an order appeal prints its entered dates under the memo of parties', () => {
  it('prints the order date and the certified copy dates', () => {
    const lines = docLines(build(matter()))
    expect(lines).toContain('Date of the order: 10 November 2026')
    expect(lines).toContain('Date the certified copy was applied for: 18 November 2026')
    expect(lines).toContain('Date the certified copy was ready: 28 November 2026')
  })

  it('clears the dates_not_printed warning because the printed file now holds the dates', () => {
    const m = matter()
    const g = exportGate(gateFor(m, tpl()))
    const item = g.items.find((one) => one.id === 'dates_not_printed')
    expect(item?.status).toBe('pass')
    expect(item?.detail).toEqual([])
  })

  it('prints the date line in Hindi in a Hindi draft', () => {
    const lines = docLines(build(matter({ draftLanguage: 'hi' })))
    expect(lines).toContain('आदेश की तिथि: 10 नवंबर 2026')
  })
})
