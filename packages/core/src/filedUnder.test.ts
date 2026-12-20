// Piece p2-filed-under: every application, appeal and notice asks the provision it is filed under, and the built
// document prints it as a centred UNDER line under the case-number line (or the opening heading of a notice).
// Decisions: the question key and label are the reviewing advocate's; an empty answer prints the app's blank and
// warns placeholder_missing, never an invented provision; the writ petition and stay files do not change.
import { describe, expect, it } from 'vitest'
import { APPLICATION_DEFINITIONS } from './doctypes/applications'
import { APPEAL_DEFINITIONS } from './doctypes/appeals'
import { NOTICE_DEFINITIONS } from './doctypes/notices'
import { V1_DEFINITIONS } from './doctypes/v1'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition } from './doctype'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const LABEL = 'Filed under (section, order or rule, and the Act)'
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
  return { ...emptyMatter(), sections, caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Invented Case 1' }, ...over }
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

describe('the filed_under question and its UNDER line', () => {
  it('is asked with the same key and label on every application, appeal and notice', () => {
    for (const d of [...APPLICATION_DEFINITIONS, ...APPEAL_DEFINITIONS, ...NOTICE_DEFINITIONS]) {
      const question = d.questions.find((q) => q.key === 'filed_under')
      expect(question, d.id).toEqual({ key: 'filed_under', label: LABEL, interviewKey: null })
    }
  })

  it('is not asked by the writ petition or its stay application', () => {
    for (const d of V1_DEFINITIONS) expect(d.questions.some((q) => q.key === 'filed_under'), d.id).toBe(false)
  })

  it.each([
    ['condonation_application', 'Section 5 of the Invented Limitation Act'],
    ['first_appeal', 'Section 96 of the Invented Code of Civil Procedure'],
  ] as const)('prints UNDER <answer>, centred, directly below the case-number line in %s', (id, answer) => {
    const m = filled(def(id), { interview: [{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }] })
    const doc = build(m, id)
    const paras = parasOf(doc)
    const at = paras.findIndex((p) => textOf(p) === `UNDER ${answer}`)
    expect(at).toBeGreaterThan(0)
    const found = paras[at]!
    expect(found.kind).toBe('paragraph')
    expect((found as { align: string }).align).toBe('center')
    // Directly below the case-number line.
    expect(textOf(paras[at - 1]!)).toBe('Invented Case 1')
  })

  it('prints UNDER <answer> in a notice under its opening heading', () => {
    const answer = 'Section 106 of the Transfer of Property Act'
    const m = filled(def('notice_tpa_106'), { interview: [{ key: 'filed_under', answer, notApplicable: false,
      answeredAt: NOW }] })
    const doc = build(m, 'notice_tpa_106')
    const paras = parasOf(doc)
    const at = paras.findIndex((p) => textOf(p) === `UNDER ${answer}`)
    expect(at).toBeGreaterThan(0)
    expect((paras[at] as { align: string }).align).toBe('center')
    expect(paras[at - 1]!.kind).toBe('heading')
  })

  it('prints the missing-answer blank and warns instead of inventing a provision', () => {
    for (const id of ['condonation_application', 'first_appeal', 'notice_tpa_106']) {
      const doc = build(filled(def(id)), id)
      const texts = parasOf(doc).map(textOf)
      expect(texts, id).toContain(`UNDER ${BLANK_DETAIL}`)
      expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'), id).toBe(true)
    }
  })

  it('leaves the writ petition file without any UNDER line', () => {
    const petition = def('petition')
    const sections: Record<string, SectionDraft> = {}
    for (const section of petition.sections) {
      sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
    }
    const m: MatterBodyV1 = { ...emptyMatter(), sections, docTypeId: 'petition',
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' } }
    const doc = build(m, 'petition')
    expect(parasOf(doc).some((p) => textOf(p).startsWith('UNDER '))).toBe(false)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
  })
})
