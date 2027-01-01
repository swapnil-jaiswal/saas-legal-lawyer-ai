// A notice starts with the provision it is issued under already typed in the Filed under box: section 106 of the
// Transfer of Property Act, 1882 for a section 106 notice and section 138 of the Negotiable Instruments Act, 1881
// for a cheque notice. The default is editable, a saved value is never overwritten, and an old draft's stored value
// stays as it was.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '../doctypes'
import { buildCaseDocument } from '../buildDocument'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { buildPart, BLANK_DETAIL } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import { exportGate } from '../exportGate'
import { filedUnderAnswer } from '../filedUnder'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import type { DocTypeDefinition } from '../doctype'
import type { PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const DEFAULTS = {
  notice_ni_138: 'Section 138 of the Negotiable Instruments Act, 1881',
  notice_tpa_106: 'Section 106 of the Transfer of Property Act, 1882',
} as const
// The answer each notice fills from its type on a new draft that holds no saved answer.
const DEFAULT_ANSWERS = {
  notice_ni_138: 'Section 138 of the Negotiable Instruments Act',
  notice_tpa_106: 'Section 106 of the Transfer of Property Act',
} as const
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const def = (id: keyof typeof DEFAULTS): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((one) => one.id === id)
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
  return { ...emptyMatter(), docTypeId: d.id, sections,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' }, ...over }
}
const build = (m: MatterBodyV1, document: keyof typeof DEFAULTS) => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const gateOf = (m: MatterBodyV1, id: keyof typeof DEFAULTS) => exportGate({
  matter: m, documentId: id, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
})
const texts = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((section) => section.blocks)
  .filter((block) => block.kind !== 'table' && block.kind !== 'pageBreak')
  .map((block) => block.runs.map((run) => run.text).join(''))

describe('a notice pre-fills the section it is issued under', () => {
  it.each(Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[])('%s carries a screen default for a new draft', (id) => {
    const q = def(id).questions.find((one) => one.key === 'filed_under')
    expect(q?.screenDefault).toBe(DEFAULTS[id])
    // Each notice also fills its filed under answer from its type, as release 1.56.0 had it for section 138.
    expect(q?.defaultAnswer, id).toBe(DEFAULT_ANSWERS[id])
    expect(q?.interviewKey).toBeNull()
  })

  it('gives a new section 106 draft with no saved answer its provision, prints it and is not blocked by it', () => {
    const d = def('notice_tpa_106')
    const m = filled(d, { paperLayout: 2 })
    expect(filedUnderAnswer(m, d)).toBe(DEFAULT_ANSWERS.notice_tpa_106)
    expect(texts(build(m, 'notice_tpa_106'))).toContain(`UNDER ${DEFAULT_ANSWERS.notice_tpa_106}`)
    const gate = gateOf(m, 'notice_tpa_106')
    expect(gate.items.find((one) => one.id === 'filed_under_missing')?.status).toBe('pass')
    expect(gate.blockedBy).not.toContain('filed_under_missing')
  })

  it('keeps a new section 106 draft cleared answer empty and blocked over the default', () => {
    const d = def('notice_tpa_106')
    const cleared = filled(d, { paperLayout: 2, docAnswers: { filed_under: '' } })
    expect(filedUnderAnswer(cleared, d)).toBe('')
    expect(texts(build(cleared, 'notice_tpa_106'))).toContain(`UNDER ${BLANK_DETAIL}`)
    const gate = gateOf(cleared, 'notice_tpa_106')
    expect(gate.items.find((one) => one.id === 'filed_under_missing')?.status).toBe('block')
    expect(gate.canExport).toBe(false)
  })

  it('keeps a new section 106 draft saved answer, typed or the saved default, as it is', () => {
    const d = def('notice_tpa_106')
    for (const saved of ['Section 999 of the Invented Act', DEFAULTS.notice_tpa_106]) {
      const m = filled(d, { paperLayout: 2, docAnswers: { filed_under: saved } })
      expect(filedUnderAnswer(m, d), saved).toBe(saved)
      expect(texts(build(m, 'notice_tpa_106'))).toContain(`UNDER ${saved}`)
    }
  })

  it.each(Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[])('%s prints a saved prefilled answer and passes the gate', (id) => {
    const m = filled(def(id), { docAnswers: { filed_under: DEFAULTS[id] } })
    expect(filedUnderAnswer(m, def(id))).toBe(DEFAULTS[id])
    expect(texts(build(m, id))).toContain(`UNDER ${DEFAULTS[id]}`)
    const gate = gateOf(m, id)
    expect(gate.items.find((one) => one.id === 'filed_under_missing')?.status).toBe('pass')
    expect(gate.blockedBy).not.toContain('filed_under_missing')
  })

  it.each(Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[])('%s leaves an old draft without a saved answer blank and blocked', (id) => {
    const m = filled(def(id))
    expect(filedUnderAnswer(m, def(id))).toBe('')
    const doc = build(m, id)
    expect(texts(doc)).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
    const gate = gateOf(m, id)
    expect(gate.items.find((one) => one.id === 'filed_under_missing')?.status).toBe('block')
    expect(gate.canExport).toBe(false)
  })

  it('keeps a typed value, a cleared box and an old draft stored value over the default', () => {
    for (const id of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) {
      const d = def(id)
      const typed = 'Section 999 of the Invented Act'
      const saved = filled(d, { docAnswers: { filed_under: typed } })
      expect(filedUnderAnswer(saved, d), id).toBe(typed)
      expect(texts(build(saved, id))).toContain(`UNDER ${typed}`)
      const cleared = filled(d, { docAnswers: { filed_under: '' } })
      expect(filedUnderAnswer(cleared, d), id).toBe('')
      const oldInterview = filled(d, { interview: [{ key: 'filed_under', answer: typed, notApplicable: false, answeredAt: NOW }] })
      expect(filedUnderAnswer(oldInterview, d), id).toBe(typed)
      expect(texts(build(oldInterview, id))).toContain(`UNDER ${typed}`)
      const oldCase = filled(d, { caseDetails: { filedUnder: typed } as MatterBodyV1['caseDetails'] })
      expect(filedUnderAnswer(oldCase, d), id).toBe(typed)
    }
  })
})
