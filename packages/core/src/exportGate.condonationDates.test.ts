// A condonation application prints no place for the dates the advocate typed, so a typed order or knowledge date the
// printed text does not hold must hold the download instead of leaving "Ready to download." Invented words only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { AnnexureReport, ExportGateItemId } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const def = ALL_DEFINITIONS.find((d) => d.id === 'condonation_application')!
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const matter = (text = 'Invented application text.'): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const s of def.sections) sections[s.key] = sec(s.key, [para(`${s.key}-p1`, text)])
  return { ...emptyMatter(), paperLayout: 2, docTypeId: 'condonation_application', sections,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
      advocateName: 'Adv. Invented Mira', advocateEnrolment: 'UP 0000/2020', counselFor: 'Counsel for Invented Applicant',
      place: 'Invented Town', date: '2026-12-20' },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    dateValues: { order_date: '2026-03-10', knowledge_date: '2026-04-02' },
    docAnswers: { filed_under: 'Invented section 5 of the Invented Limitation Act' } }
}
const complete: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, documentId: 'condonation_application', template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: complete, importPending: false, defects: [],
})
const item = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((one) => one.id === id)

describe('the typed order and knowledge dates of a condonation application', () => {
  // Decision: a condonation application warns on dates its printed text does not hold, never blocks, as live.
  it('warns, never blocks, while the printed text does not hold the typed dates', () => {
    const g = gateOf(matter())
    expect(item(g, 'dates_not_printed')).toEqual({ id: 'dates_not_printed', status: 'warn',
      detail: ['Date of the order', 'Date of knowledge'] })
    expect(g.blockedBy).not.toContain('dates_not_printed')
  })

  // Reviewer input: dates in the printed text in these forms are read, and the item never blocks.
  it('never blocks on a condonation application for a written order date', () => {
    for (const text of ['The order dated 03.03.26 was passed.',
      'On 3 March and 9 March 2026 orders were passed.',
      'The order was passed on third March 2026.',
      'आदेश दिनांक ०३.०३.२६ को पारित हुआ']) {
      const g = gateOf(matter(text))
      expect(item(g, 'dates_not_printed')?.status, text).not.toBe('block')
      expect(g.blockedBy, text).not.toContain('dates_not_printed')
    }
  })

  it('pass when the printed text holds both dates in words', () => {
    const g = gateOf(matter('The order was passed on 10 March 2026 and the applicant knew on 2 April 2026.'))
    expect(item(g, 'dates_not_printed')).toEqual({ id: 'dates_not_printed', status: 'pass', detail: [] })
    expect(g.blockedBy).not.toContain('dates_not_printed')
  })

  it('reports an optional typed date that is not in ISO form and is not printed', () => {
    const m = matter('The order was passed on 10 March 2026.')
    m.dateValues = { order_date: '2026-03-10', knowledge_date: '02/04/2026' }
    const g = gateOf(m)
    expect(item(g, 'dates_not_printed')?.detail).toContain('Date of knowledge')
  })
})
