// The place a printed paragraph is named by is the number the paragraph prints as, not its stored position.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { printedTexts } from './printedTexts'
import { annexureReferences } from './annexures'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocParagraph } from './document'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '2031-04-05', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const matter = (s: Record<string, SectionDraft>): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'stay', sections: s, parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ], caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' },
})
const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  const t = template()
  return buildCaseDocument({
    matter: m, document: 'stay', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, 'stay', t.numbering), values, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const numbered = (doc: CaseDocument): DocParagraph[] => doc.sections.flatMap((s) => s.blocks)
  .filter((b): b is DocParagraph => b.kind === 'paragraph' && b.label !== null)

describe('printed paragraph places carry the printed number', () => {
  it('names the paragraph after a mark-only paragraph by the number it prints as', () => {
    const m = matter({ stay_affidavit: sec('stay_affidavit', [
      para('a1', 'The deponent states the facts.'),
      para('a2', '}}'),
      para('a3', 'The deponent states more facts.'),
    ]) })
    const labels = paragraphLabels(m, 'stay', template().numbering)
    expect(labels.get('a1')).toBe('1')
    expect(labels.get('a2')).toBeUndefined()
    expect(labels.get('a3')).toBe('2')
    expect(numbered(build(m)).map((p) => p.label)).toEqual(['1.', '2.'])
    const texts = printedTexts(m, 'stay', template())
    expect(texts.find((one) => one.itemId === 'a3')?.place)
      .toBe('Affidavit in support of the stay application, paragraph 2')
  })

  it('names a petition place by its printed position when no template is given', () => {
    const m: MatterBodyV1 = { ...matter({
      facts: sec('facts', [para('f1', 'First fact.'), para('f2', 'The order marked Annexure A is challenged.')]),
      grounds: sec('grounds', [para('g1', 'Ground one.')]),
    }), docTypeId: 'petition', annexures: [
      { id: 'a', label: 'A', description: 'Invented document', date: null, attached: true, scanned: false },
    ] }
    const texts = printedTexts(m, 'petition', null)
    expect(texts.find((one) => one.itemId === 'f1')?.place).toBe('Facts, paragraph 1')
    expect(texts.find((one) => one.itemId === 'f2')?.place).toBe('Facts, paragraph 2')
    expect(texts.find((one) => one.itemId === 'g1')?.place).toBe('Grounds, paragraph 1')
    expect(annexureReferences(m, (n) => `Annexure ${String.fromCharCode(64 + n)}`))
      .toEqual([{ label: 'Annexure A', place: 'Facts, paragraph 2', sectionId: 'facts', paragraphId: 'f2' }])
  })

  it('names a place by its printed position when the template has no numbering rule for the section', () => {
    const m = matter({ stay_application: sec('stay_application', [para('s1', 'The applicant states the facts.')]) })
    expect(paragraphLabels(m, 'stay', template().numbering).get('s1')).toBeUndefined()
    const texts = printedTexts(m, 'stay', template())
    expect(texts.find((one) => one.itemId === 's1')?.place).toBe('Application for stay, paragraph 1')
  })
})
