// The stay vacation's cause title opens with the court, the bench and the case number. The first visit left all
// three empty and the paper headed itself with ruled blanks while the download stayed open. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { AnnexureReport, ExportGateInput } from '../export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

// The walk's own draft: the two parties on the register, the two dates, the required answers, the three sections
// written, and the court, bench and case number left empty.
const walkMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'interim_order_application',
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  sections: {
    application: sec('application', [para('application-p1', 'Invented application text.')]),
    application_prayer: sec('application_prayer', [para('application_prayer-p1', 'Invented prayer text.')]),
    application_affidavit: sec('application_affidavit', [para('application_affidavit-p1', 'Invented affidavit text.')]),
  },
  docAnswers: { main_case: 'Invented Writ 1 of 2026', interim_order: 'Invented order text.' },
  dateValues: { interim_order_date: '2026-11-02', copy_given_date: '2026-11-10' },
  interview: [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }],
  ...over,
})

const gate = (m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: NO_ANNEXURES,
  importPending: false, defects: [], documentId: 'interim_order_application',
} as ExportGateInput)

const detailsItem = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'details_missing')

describe('the blank cause title of the stay vacation application', () => {
  it('stops the download and names the court, the bench and the case number when they are empty', () => {
    const g = gate(walkMatter())
    expect(detailsItem(g)).toMatchObject({ id: 'details_missing', status: 'block' })
    expect(detailsItem(g)?.detail).toEqual(expect.arrayContaining(['court', 'bench', 'case number']))
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('details_missing')
  })

  it('lets the download through once the court, the bench and the case number are typed', () => {
    const g = gate(walkMatter({ caseDetails: {
      court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1 of 2026',
    } }))
    expect(detailsItem(g)?.status).not.toBe('block')
    expect(g.blockedBy).not.toContain('details_missing')
  })

  // A bench left empty still leaves a ruled blank in the heading even when the court is named.
  it('still blocks when only the bench is left empty', () => {
    const g = gate(walkMatter({ caseDetails: {
      court: 'Invented High Court', caseNumber: 'Invented No. 1 of 2026',
    } }))
    expect(detailsItem(g)?.status).toBe('block')
    expect(detailsItem(g)?.detail).toContain('bench')
    expect(g.canExport).toBe(false)
  })
})
