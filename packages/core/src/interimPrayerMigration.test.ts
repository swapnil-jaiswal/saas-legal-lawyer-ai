// An interim relief draft saved before the prayer key rename stores its prayer under sections.prayer. Opening,
// displaying, building and exporting it must keep that text, numbered 1, 2, 3, with nothing dropped.
import { describe, expect, it } from 'vitest'
import { answerQuestion, emptyMatter, parseMatterBody } from './matterOps'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { AnnexureReport, ExportGateInput, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

const OLD_PRAYER = [
  para('pr1', 'Invented first interim prayer.'),
  para('pr2', 'Invented second interim prayer.'),
  para('pr3', 'Invented third interim prayer.'),
]

// The pre-rename body: the prayer sits under the old key and there is no interim_prayer.
const oldInterimBody = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...emptyMatter(),
  docTypeId: 'interim_relief_application',
  interview: [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }],
  sections: {
    application: sec('application', [para('ap1', 'Invented application text.')]),
    prayer: sec('prayer', OLD_PRAYER),
    application_affidavit: sec('application_affidavit', [para('af1', 'Invented affidavit text.')]),
  },
  ...extra,
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }

const build = (m: MatterBodyV1, labels: ReadonlyMap<string, string>) => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'interim_relief_application', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels, values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: NO_ANNEXURES,
  importPending: false, defects: [], documentId: 'interim_relief_application',
} as ExportGateInput)

const textsOf = (doc: ReturnType<typeof build>, sectionId: string): string[] => {
  const section = doc.sections.find((s) => s.sectionId === sectionId)
  return (section?.blocks ?? []).flatMap((b) => (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')] : []))
}
const paragraphBlocks = (doc: ReturnType<typeof build>, sectionId: string) => {
  const section = doc.sections.find((s) => s.sectionId === sectionId)
  return (section?.blocks ?? []).flatMap((b) => (b.kind === 'paragraph' ? [b] : []))
}

describe('an interim relief draft saved with sections.prayer', () => {
  it('opens with the old prayer moved to interim_prayer and keeps every paragraph', () => {
    const parsed = parseMatterBody(oldInterimBody())
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const moved = parsed.matter.sections.interim_prayer
    expect(moved).toBeDefined()
    expect(moved?.sectionId).toBe('interim_prayer')
    expect(moved?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(OLD_PRAYER.map((p) => p.text))
    expect(parsed.matter.sections.prayer).toBeUndefined()
  })

  it('numbers the old prayer 1, 2, 3 even though the template has a prayer rule', () => {
    const parsed = parseMatterBody(oldInterimBody())
    if (!parsed.ok) throw new Error('the stored body did not open')
    const labels = paragraphLabels(parsed.matter, 'interim_relief_application', template().numbering)
    expect(OLD_PRAYER.map((p) => labels.get(p.id))).toEqual(['1', '2', '3'])
  })

  it('builds the prayer into the document with no section_missing warning', () => {
    const parsed = parseMatterBody(oldInterimBody())
    if (!parsed.ok) throw new Error('the stored body did not open')
    const labels = paragraphLabels(parsed.matter, 'interim_relief_application', template().numbering)
    const doc = build(parsed.matter, labels)
    expect(textsOf(doc, 'interim_prayer')).toEqual(OLD_PRAYER.map((p) => p.text))
    expect(paragraphBlocks(doc, 'interim_prayer').map((p) => p.label)).toEqual(['1', '2', '3'])
    expect(doc.warnings.filter((w) => w.code === 'section_missing')).toEqual([])
  })

  it('passes the export gate with no required section missing', () => {
    const parsed = parseMatterBody(oldInterimBody())
    if (!parsed.ok) throw new Error('the stored body did not open')
    const g = gate(parsed.matter)
    expect(g.canExport).toBe(true)
    expect(g.items.find((i) => i.id === 'sections_missing')).toEqual({ id: 'sections_missing', status: 'pass', detail: [] })
  })

  it('keeps both prayers stored when both keys exist, and prints interim_prayer', () => {
    const body = oldInterimBody()
    const sections = body.sections as Record<string, SectionDraft>
    sections.interim_prayer = sec('interim_prayer', [para('ip1', 'Invented new interim prayer.')])
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.sections.interim_prayer?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(['Invented new interim prayer.'])
    // The old text is still in the stored body, never dropped.
    expect(parsed.matter.sections.prayer?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(OLD_PRAYER.map((p) => p.text))
  })

  it('moves a question asked of the old prayer with it, so an answer marks interim_prayer', () => {
    const asked = { id: 'q1', origin: 'model', sectionId: 'prayer', text: 'Invented question.', factKey: null,
      status: 'open', answer: null, createdAt: NOW, answeredAt: null }
    const other = { ...asked, id: 'q2', sectionId: 'application' }
    const parsed = parseMatterBody(oldInterimBody({ questions: [asked, other] }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.questions.map((q) => q.sectionId)).toEqual(['interim_prayer', 'application'])
    let n = 0
    const answered = answerQuestion(parsed.matter, 'q1', 'Invented answer.', NOW, () => `id-${++n}`)
    expect(answered.sections.interim_prayer?.status).toBe('stale')
    expect(answered.sections.application?.status).toBe('approved')
  })

  it('leaves a question of another section alone when the prayer under the old key is not moved', () => {
    const asked = { id: 'q1', origin: 'model', sectionId: 'prayer', text: 'Invented question.', factKey: null,
      status: 'open', answer: null, createdAt: NOW, answeredAt: null }
    const body = {
      ...emptyMatter(), docTypeId: 'interim_relief_application',
      questions: [asked],
    } as Record<string, unknown>
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.questions[0]?.sectionId).toBe('prayer')
  })

  it('leaves the prayer key of other document types alone', () => {
    const body = {
      ...emptyMatter(),
      sections: { prayer: sec('prayer', [para('p1', 'Invented petition prayer.')]) },
    } as Record<string, unknown>
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.sections.prayer?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(['Invented petition prayer.'])
    expect(parsed.matter.sections.interim_prayer).toBeUndefined()
  })
})
