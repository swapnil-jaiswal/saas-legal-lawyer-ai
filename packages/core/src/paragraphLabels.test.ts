// A paragraph holding only leftover placeholder marks shows nothing on paper once the export sweeps them, so it takes
// no paragraph number: the numbers the file prints run on without a gap, as they do past a paragraph with no text.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocParagraph } from './document'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'injunction_application'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '2031-04-05', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

const KEYS: SectionId[] = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
  'urgency_and_ex_parte_relief', 'injunction_prayer', 'application_affidavit']
const sections = (over: Record<string, SectionDraft> = {}): Record<string, SectionDraft> => {
  const out: Record<string, SectionDraft> = {}
  for (const key of KEYS) out[key] = over[key] ?? sec(key, [para(`${key}-1`, `Invented ${key} paragraph.`)])
  return out
}
const matter = (s: Record<string, SectionDraft>): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: ID, sections: s, parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ], caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' },
  docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2 of the Invented Code, 1908',
    court: 'In the Court of the Civil Judge, Lucknow', suit_number: 'Invented Suit No. 17 of 2031' },
})
const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  const t = template()
  return buildCaseDocument({
    matter: m, document: ID, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, ID, t.numbering), values, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const numbered = (doc: CaseDocument): DocParagraph[] => doc.sections.flatMap((s) => s.blocks)
  .filter((b): b is DocParagraph => b.kind === 'paragraph' && b.label !== null)
const labelsPrinted = (doc: CaseDocument): string[] => numbered(doc).map((p) => p.label ?? '')

describe('paragraph numbering around leftover placeholder marks', () => {
  it.each(['}}', '[[]]'])('a paragraph holding only %j takes no number and the printed numbers run on without a gap', (mark) => {
    const m = matter(sections({
      brief_facts: sec('brief_facts', [para('b1', 'Invented first fact.'), para('b2', mark), para('b3', 'Invented third fact.')]),
    }))
    const labels = paragraphLabels(m, ID, template().numbering)
    expect(labels.get('b1')).toBe('1')
    expect(labels.get('b2')).toBeUndefined()
    expect(labels.get('b3')).toBe('2')
    expect(labels.get('prima_facie_case-1')).toBe('3')
    const doc = build(m)
    expect(numbered(doc)[0]?.label).toBe('1.')
    expect(numbered(doc)[1]?.label).toBe('2.')
    expect(numbered(doc)[2]?.label).toBe('3.')
  })

  it.each(['}}', '[[]]'])('a paragraph with real words and %j is still numbered and printed', (mark) => {
    const m = matter(sections({
      brief_facts: sec('brief_facts', [para('b1', 'Invented first fact.'), para('b2', `Invented fact with ${mark} mark.`),
        para('b3', 'Invented third fact.')]),
    }))
    const labels = paragraphLabels(m, ID, template().numbering)
    expect(labels.get('b1')).toBe('1')
    expect(labels.get('b2')).toBe('2')
    expect(labels.get('b3')).toBe('3')
    const doc = build(m)
    expect(labelsPrinted(doc).slice(0, 3)).toEqual(['1.', '2.', '3.'])
  })
})
