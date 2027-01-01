// The grounds of a writ petition are numbered (i), (ii), (iii); the prayer stays (a), (b). A draft begun before
// this rule keeps its letters, so a reference it already holds never prints a wrong label. Invented data only.
import { describe, expect, it } from 'vitest'
import { paragraphLabels } from './paragraphLabels'
import { buildCaseDocument } from './buildDocument'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1, SectionDraft, SectionId } from './matter'
import type { DocParagraph } from './document'
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from './signatures45'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: [], basis: null })) }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  sections: {
    facts: sec('facts', [['f1', 'Invented fact one.']]),
    grounds: sec('grounds', [
      ['g1', 'Invented ground one, see paragraph {{para:g2}}.'],
      ['g2', 'Invented ground two.'],
      ['g3', 'Invented ground three.'],
    ]),
    prayer: sec('prayer', [['pr1', 'Invented prayer one.'], ['pr2', 'Invented prayer two.']]),
  },
  ...over,
})

const build = (m: MatterBodyV1, document: DocumentId = 'petition') => {
  const t = tpl()
  const labels = paragraphLabels(m, document, t.numbering)
  const refs: ResolveExportRefsFn = (text, map, authorities) => resolveExportRefs(text, map, authorities)
  const part: BuildPartFn = (id, _ctx, newId) => ({ blocks: [{ kind: 'paragraph', id: newId(), label: null,
    runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false,
    bookmark: null }], warnings: [] })
  const indexPlan: BuildIndexPlanFn = () => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' })
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented petition', labels, values: { advocateName: null, advocateEnrolment: null, place: null,
      date: null, caseNumber: null, deponent: null }, now: NOW, newId: () => `id-${++n}`,
  }, { refs, part, indexPlan })
}

const sectionTexts = (doc: ReturnType<typeof build>, id: SectionId): string[] =>
  doc.sections.filter((s) => s.sectionId === id).flatMap((s) => s.blocks)
    .filter((b): b is DocParagraph => b.kind === 'paragraph')
    .map((p) => p.runs.map((r) => r.text).join(''))

const sectionLabels = (doc: ReturnType<typeof build>, id: SectionId): string[] =>
  doc.sections.filter((s) => s.sectionId === id).flatMap((s) => s.blocks)
    .filter((b): b is DocParagraph => b.kind === 'paragraph')
    .filter((p): p is DocParagraph & { label: string } => p.label !== null).map((p) => p.label)

describe('writ petition grounds numbering', () => {
  it('numbers a new petition grounds (i), (ii), (iii) and keeps the prayer (a), (b)', () => {
    const m = matter({ groundsNumbering: 'roman' })
    const labels = paragraphLabels(m, 'petition', tpl().numbering)
    expect(['g1', 'g2', 'g3'].map((id) => labels.get(id))).toEqual(['i', 'ii', 'iii'])
    expect(['pr1', 'pr2'].map((id) => labels.get(id))).toEqual(['a', 'b'])
    const doc = build(m)
    expect(sectionLabels(doc, 'grounds')).toEqual(['(i)', '(ii)', '(iii)'])
    expect(sectionLabels(doc, 'prayer')).toEqual(['(a)', '(b)'])
    expect(sectionTexts(doc, 'grounds')[0]).toBe('Invented ground one, see paragraph ii.')
  })

  it('keeps the letters of a draft begun with letters so its references still hold', () => {
    const m = matter()
    const labels = paragraphLabels(m, 'petition', tpl().numbering)
    expect(['g1', 'g2', 'g3'].map((id) => labels.get(id))).toEqual(['A', 'B', 'C'])
    const doc = build(m)
    expect(sectionLabels(doc, 'grounds')).toEqual(['A.', 'B.', 'C.'])
    expect(sectionTexts(doc, 'grounds')[0]).toBe('Invented ground one, see paragraph B.')
  })

  it('keeps the court template numbering for the other document types', () => {
    const m = matter({
      paperLayout: 2,
      groundsNumbering: 'roman',
      sections: {
        facts: sec('facts', [['f1', 'Invented fact one.']]),
        grounds_of_appeal: sec('grounds_of_appeal', [['a1', 'Invented appeal ground one.'],
          ['a2', 'Invented appeal ground two.']]),
        prayer: sec('prayer', [['pr1', 'Invented prayer one.']]),
      },
    })
    const labels = paragraphLabels(m, 'first_appeal', tpl().numbering)
    expect(['a1', 'a2'].map((id) => labels.get(id))).toEqual(['A', 'B'])
    expect(labels.get('pr1')).toBe('a')
    const doc = build(m, 'first_appeal')
    expect(sectionLabels(doc, 'grounds_of_appeal')).toEqual(['A.', 'B.'])
  })
})
