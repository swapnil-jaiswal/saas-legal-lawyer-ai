// A section whose only paragraph is a paragraph reference prints what the file prints (a number, or the blank of a
// missing reference), so the gate, the labels, the printed text and the built file agree it is not empty.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { paragraphLabels } from './paragraphLabels'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { ExportGateInput } from './export'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const baseMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  ...over,
})
const gateOf = (m: MatterBodyV1, document: DocumentId) => exportGate({
  matter: m, documentId: document, template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as ExportGateInput)
const gateItem = (g: ReturnType<typeof exportGate>, id: string) => g.items.find((one) => one.id === id)
const build = (m: MatterBodyV1, document: DocumentId): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, tpl().numbering), values: {
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented No. 1', deponent: 'Zorvan Quillfeather',
    }, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string =>
  b.kind === 'table' || b.kind === 'pageBreak' ? '' : b.runs.map((run) => run.text).join('')
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((s) => s.blocks)

const FORMS = ['[[{{para:ps1}}]]', '{{para:ps1}}}}', '[[ {{para:ps1}} ]]']

describe('a section holding only a paragraph reference', () => {
  it.each(FORMS)('prints the label the file prints, so the gate does not call it missing (%j)', (form) => {
    const m = baseMatter({ docTypeId: 'counter_affidavit', sections: {
      preliminary_submissions: sec('preliminary_submissions', [para('ps1', 'Invented first paragraph.')]),
      para_wise_reply: sec('para_wise_reply', [para('pr1', form)]),
    } })
    const g = gateOf(m, 'counter_affidavit')
    expect(gateItem(g, 'sections_missing')?.detail ?? []).not.toContain('para_wise_reply')
    expect(paragraphLabels(m, 'counter_affidavit', tpl().numbering).get('pr1')).toBe('2')
    expect(printedTexts(m, 'counter_affidavit', tpl()).some((one) => one.itemId === 'pr1')).toBe(true)
    const printed = blocksOf(build(m, 'counter_affidavit')).flatMap((b) => (b.kind === 'paragraph' && b.label !== null
      ? [`${b.label}:${textOf(b).replace(/\s+/g, '')}`] : []))
    // An old draft prints the bare number, as 1.57.0 did; a new draft prints the definition's dotted number.
    expect(printed).toContain('2:1')
    const freshPrinted = blocksOf(build({ ...m, paperLayout: 2 }, 'counter_affidavit'))
      .flatMap((b) => (b.kind === 'paragraph' && b.label !== null
        ? [`${b.label}:${textOf(b).replace(/\s+/g, '')}`] : []))
    expect(freshPrinted).toContain('2.:1')
  })

  it('a reference to a paragraph that is not there prints the blank of the file, not an empty section', () => {
    const m = baseMatter({ docTypeId: 'counter_affidavit', sections: {
      preliminary_submissions: sec('preliminary_submissions', [para('ps1', 'Invented first paragraph.')]),
      para_wise_reply: sec('para_wise_reply', [para('pr1', '[[{{para:gone}}]]')]),
    } })
    const g = gateOf(m, 'counter_affidavit')
    expect(gateItem(g, 'sections_missing')?.detail ?? []).not.toContain('para_wise_reply')
    expect(gateItem(g, 'refs_missing')?.status).toBe('block')
    const printed = blocksOf(build(m, 'counter_affidavit')).flatMap((b) => (b.kind === 'paragraph' && b.label !== null
      ? [`${b.label}:${textOf(b)}`] : []))
    expect(printed).toContain(`2:${BLANK_DETAIL}`)
    const freshPrinted = blocksOf(build({ ...m, paperLayout: 2 }, 'counter_affidavit'))
      .flatMap((b) => (b.kind === 'paragraph' && b.label !== null ? [`${b.label}:${textOf(b)}`] : []))
    expect(freshPrinted).toContain(`2.:${BLANK_DETAIL}`)
  })

  it('agrees for every document type, in English and in Hindi', () => {
    for (const definition of ALL_DEFINITIONS) {
      const model = definition.sections.filter((section) => section.source === 'model')
      if (model.length === 0) continue
      for (const draftLanguage of ['en', 'hi'] as const) {
        const sections: Record<string, SectionDraft> = {}
        const ids: string[] = []
        model.forEach((section, at) => {
          const text = at === 0 ? 'Invented opening paragraph.' : FORMS[at % FORMS.length]!.replace('ps1', 'anchor')
          const id = at === 0 ? 'anchor' : `p${String(at)}`
          ids.push(id)
          sections[section.key] = sec(section.key, [para(id, text)])
        })
        const m = baseMatter({ docTypeId: definition.id, draftLanguage, sections: sections as MatterBodyV1['sections'] })
        const labels = paragraphLabels(m, definition.id, tpl().numbering)
        const g = gateOf(m, definition.id)
        const detail = gateItem(g, 'sections_missing')?.detail ?? []
        const printed = printedTexts(m, definition.id, tpl())
        const fileText = blocksOf(build(m, definition.id)).map(textOf).join('\n')
        for (const section of model) {
          const title = section.title
          expect(definitionFor(definition.id), definition.id).not.toBeNull()
          expect(detail, `${definition.id}/${section.key}/${draftLanguage}`).not.toContain(section.key)
          expect(detail, `${definition.id}/${section.key}/${draftLanguage}`).not.toContain(title)
        }
        // Every model paragraph with a reference is a printed place and prints in the file (label or blank); a
        // section the definition numbers carries its label.
        model.forEach((section, at) => {
          const id = ids[at]!
          if (definition.numbering[section.key] !== undefined && definition.id !== 'petition' && definition.id !== 'stay') {
            expect(labels.has(id), `${definition.id}/${section.key}/${draftLanguage}`).toBe(true)
          }
          expect(printed.some((one) => one.itemId === id), `${definition.id}/${section.key}/${draftLanguage}`).toBe(true)
        })
        expect(fileText, `${definition.id}/${draftLanguage}`).toContain('Invented opening paragraph.')
      }
    }
  })
})
