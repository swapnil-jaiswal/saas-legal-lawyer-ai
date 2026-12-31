// The only applicant of a condonation application is the deponent the affidavit opening and the download gate name
// when no Deponent case detail is typed. Invented words only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { AnnexureReport, ExportGateItemId, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const def = ALL_DEFINITIONS.find((d) => d.id === 'condonation_application')!
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const matter = (parties: MatterBodyV1['parties']): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const s of def.sections) sections[s.key] = sec(s.key, [para(`${s.key}-p1`, `Invented ${s.key} text.`)])
  return { ...emptyMatter(), docTypeId: 'condonation_application', sections, parties, paperLayout: 2,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
      advocateName: 'Adv. Invented Mira', advocateEnrolment: 'UP 0000/2020', counselFor: 'Counsel for Invented Applicant',
      place: 'Invented Town', date: '2026-12-20' },
    dateValues: { order_date: '2026-03-10' },
    docAnswers: { filed_under: 'Invented section 5 of the Invented Limitation Act', delay: 'Invented delay words.' } }
}
const values: PartValues = { advocateName: 'Adv. Invented Mira', advocateEnrolment: 'UP 0000/2020', place: 'Invented Town',
  date: '2026-12-20', caseNumber: 'Invented Case 1', deponent: null }
const lines = (m: MatterBodyV1): string[] => {
  let n = 0
  const doc: CaseDocument = buildCaseDocument({ matter: m, document: 'condonation_application', template: template(),
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing', labels: new Map(),
    values, now: NOW, newId: () => `id-${++n}` },
    { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks).flatMap((b: DocBlock) =>
    b.kind === 'pageBreak' ? [] : b.kind === 'table' ? [] : [b.runs.map((r) => r.text).join('')])
}
const complete: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, documentId: 'condonation_application', template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: complete, importPending: false, defects: [],
})
const item = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((one) => one.id === id)
const APPLICANT = { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }
const SECOND = { id: 'p2', role: 'petitioner' as const, order: 2, name: 'Kavren Solwick', aliases: [], description: '' }
const RESPONDENT = { id: 'r1', role: 'respondent' as const, order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }

describe('the deponent of a condonation application taken from the party register', () => {
  it('names the only applicant in the affidavit opening and does not report the deponent detail empty', () => {
    const m = matter([APPLICANT, RESPONDENT])
    expect(lines(m).some((line) => line.startsWith('I, Zorvan Quillfeather, aged about '))).toBe(true)
    expect(item(gateOf(m), 'details_missing')?.detail).not.toContain('deponent')
  })

  // An old draft (no paperLayout mark) keeps the live rule: a blank deponent, and the detail says it is missing.
  it('keeps an old draft blank and names the missing deponent', () => {
    const m = { ...matter([APPLICANT, RESPONDENT]) }
    delete (m as { paperLayout?: unknown }).paperLayout
    expect(lines(m).some((line) => line.startsWith('I, Zorvan Quillfeather, aged about '))).toBe(false)
    expect(item(gateOf(m), 'details_missing')?.detail).toContain('deponent')
  })

  it('keeps the blank when the register names two applicants', () => {
    const m = matter([APPLICANT, SECOND, RESPONDENT])
    expect(lines(m).some((line) => line.startsWith('I, Zorvan Quillfeather, aged about '))).toBe(false)
    expect(item(gateOf(m), 'details_missing')?.detail).toContain('deponent')
  })
})
