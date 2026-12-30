// gf40 points 2, 5 and 6: a district court (or an appellate court below the High Court) has no bench, so its papers
// print no bench line and no blank for it, and name no bench as a missing detail; High Court papers stay as they
// were. The evidence affidavit, a suit paper, prints court and suit number from its own questions like the
// injunction application, and prints its title EVIDENCE AFFIDAVIT (English in Hindi too until a translator
// confirms it). Invented words only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import { neededCaseDetailsFor } from './neededCaseDetails'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition } from './doctype'
import type { AnnexureReport, ExportGateItemId, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), paperLayout: 2, docTypeId: d.id as MatterBodyV1['docTypeId'], sections,
    caseDetails: { court: 'Invented Court', caseNumber: 'Invented Case 1', advocateName: 'Invented Advocate',
      advocateEnrolment: 'ENR-1', place: 'Invented Town', date: '1 June 2030' }, ...over }
}
function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const parasOf = (doc: CaseDocument) => blocksOf(doc).filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
const causeTitle = (doc: CaseDocument): readonly string[] => {
  const section = doc.sections.find((s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
  return section === undefined ? [] : section.blocks.filter((b) => b.kind !== 'pageBreak' && b.kind !== 'table')
    .map(textOf)
}
const completeAnnexures: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1, id: string) => exportGate({
  matter: m, documentId: id, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeAnnexures,
  importPending: false, defects: [],
})
const gateItem = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((item) => item.id === id)
const details = (m: MatterBodyV1, id: string): readonly string[] => {
  const item = gateItem(gateOf(m, id), 'details_missing')
  return item === undefined ? [] : item.detail
}

describe('gf40 point 2: a paper in a district court prints no bench line', () => {
  it.each(['first_appeal', 'fafo', 'replication', 'evidence_affidavit'])(
    '%s: no blank bench line under the court name when no bench is answered', (id) => {
      const m = filled(def(id), id === 'evidence_affidavit'
        ? { docAnswers: { court: 'Invented Court', suit_number: 'Invented Suit 1' } }
        : { docAnswers: { filed_under: 'Section 1 of the Invented Act' } })
      const doc = build(m, id)
      expect(causeTitle(doc), id).not.toContain(BLANK_DETAIL)
      expect(parasOf(doc).slice(0, 3).map(textOf), id).not.toContain(BLANK_DETAIL)
      expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === '{{bench}}'), id).toBe(false)
      expect(neededCaseDetailsFor(id).map(({ field }) => field), id).not.toContain('bench')
      expect(details(m, id), id).not.toContain('bench')
    })

  it('prints no bench line for an evidence affidavit draft without answers', () => {
    const m = filled(def('evidence_affidavit'), { caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
      caseNumber: 'Invented Case 1', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
      place: 'Invented Town', date: '1 June 2030' } })
    const cause = causeTitle(build(m, 'evidence_affidavit'))
    expect(cause).not.toContain('Invented Bench')
  })

  it('prints the High Court bench line only when the bench is filled in', () => {
    const withBench = filled(def('petition'), { caseDetails: { court: 'Invented High Court', bench: 'Invented Bench',
      caseNumber: 'Invented Case 1' } })
    expect(causeTitle(build(withBench, 'petition')).slice(0, 2)).toEqual(['Invented High Court', 'Invented Bench'])
    const noBench = filled(def('petition'), { caseDetails: { court: 'Invented High Court', caseNumber: 'Invented Case 1' } })
    expect(causeTitle(build(noBench, 'petition')).slice(0, 2)).toEqual(['Invented High Court', 'Invented Case 1'])
    expect(neededCaseDetailsFor('petition').map(({ field }) => field)).toContain('bench')
    expect(details(filled(def('petition'), { caseDetails: { court: 'Invented High Court',
      caseNumber: 'Invented Case 1' } }), 'petition')).toContain('bench')
    const appeal = filled(def('second_appeal'), { docAnswers: { filed_under: 'Section 1 of the Invented Act' },
      caseDetails: { court: 'Invented High Court', caseNumber: 'Invented Case 2' } })
    expect(causeTitle(build(appeal, 'second_appeal')).slice(0, 2)).toEqual(['Invented High Court', 'Invented Case 2'])
  })

  // Decided: the evidence affidavit always prints its heading in a new draft (paperLayout 2, 587ccdcc), and a bench
  // line prints in every paper only when the bench is filled in and the court is a High Court or a tribunal with
  // benches. An old draft (no paperLayout 2) keeps 50aecd18's printing.
  it('follows the decided rule for a new draft, the heading and the filled bench', () => {
    const old = filled(def('evidence_affidavit'), { caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
      caseNumber: 'Invented Case 1', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
      place: 'Invented Town', date: '1 June 2030' } })
    expect(old.docAnswers).toBeUndefined()
    const doc = build(old, 'evidence_affidavit')
    expect(parasOf(doc).map(textOf)).toContain('EVIDENCE AFFIDAVIT')
    expect(causeTitle(doc)).not.toContain('Invented Bench')
    const highCourtBlank = filled(def('petition'), { caseDetails: { court: 'Invented High Court',
      caseNumber: 'Invented Case 1' } })
    expect(causeTitle(build(highCourtBlank, 'petition'))).not.toContain(BLANK_DETAIL)
  })

  it('names no bench for any document type the app knows but a High Court one', () => {
    for (const d of ALL_DEFINITIONS) {
      if (d.forum === 'high_court') continue
      const m = filled(d, { docAnswers: { filed_under: 'Section 1 of the Invented Act' } })
      expect(parasOf(build(m, d.id)).some((p) => textOf(p) === BLANK_DETAIL && p.kind === 'heading'), d.id).toBe(false)
    }
  })
})
