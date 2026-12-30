// A verification is a clause, not a numbered paragraph: the counter affidavit, the rejoinder affidavit and the
// replication print it without a paragraph number, as the petition and the closing verifications do. The narrative
// paragraphs keep their continuous numbers, the clause text keeps the numbers it names, and an old draft still opens.
// These fixtures are new drafts (paperLayout 2): the verification prints unnumbered in the new paper alone.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocParagraph } from './document'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]): Paragraph => ({ id, text, factIds: [], basis: null })) }],
})

const matter = (sections: Record<string, SectionDraft>, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' },
  sections,
  ...over,
})

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null,
  deponent: null }

const build = (document: DocumentId, m: MatterBodyV1): CaseDocument => {
  const labels = paragraphLabels(m, document, tpl().numbering)
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels, values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const paragraphsOf = (doc: CaseDocument, sectionId: SectionId): DocParagraph[] =>
  (doc.sections.find((s) => s.sectionId === sectionId)?.blocks ?? [])
    .filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading')

const textsOf = (doc: CaseDocument, sectionId: SectionId): string[] =>
  paragraphsOf(doc, sectionId).filter((b) => b.kind === 'paragraph')
    .map((b) => b.runs.map((r) => r.text).join(''))

const labelsOf = (doc: CaseDocument, sectionId: SectionId): (string | null)[] =>
  paragraphsOf(doc, sectionId).filter((b) => b.kind === 'paragraph' && b.label !== null).map((b) => b.label)

// The narrative paragraph numbers carry the full stop the joined build prints (counter affidavit, rejoinder, replication).
describe('a verification prints without a paragraph number', () => {
  const counter = () => matter({
    preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary one.'], ['ps2', 'Invented preliminary two.']]),
    para_wise_reply: sec('para_wise_reply', [
      ['pr1', 'Invented reply one, as in paragraph {{para:ps2}}.'], ['pr2', 'Invented reply two.'],
    ]),
    verification: sec('verification', [[
      'v1', 'I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 4 are true to my knowledge.',
    ]]),
  })

  it('in the counter affidavit, while the narrative keeps its continuous numbers and references', () => {
    const m = counter()
    const doc = build('counter_affidavit', m)
    expect(labelsOf(doc, 'verification')).toEqual([])
    expect(textsOf(doc, 'verification')).toContain(
      'I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 4 are true to my knowledge.')
    expect(labelsOf(doc, 'preliminary_submissions')).toEqual(['1.', '2.'])
    expect(labelsOf(doc, 'para_wise_reply')).toEqual(['3.', '4.'])
    expect(textsOf(doc, 'para_wise_reply')[0]).toBe('Invented reply one, as in paragraph 2.')
    const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
    expect(['ps1', 'ps2', 'pr1', 'pr2'].map((id) => labels.get(id))).toEqual(['1', '2', '3', '4'])
    expect(labels.get('v1')).toBeUndefined()
  })

  it('in the counter affidavit in a Hindi draft with Devanagari numerals', () => {
    const m = matter({
      preliminary_submissions: sec('preliminary_submissions', [['ps1', 'काल्पनिक प्रारंभिक बात एक।']]),
      para_wise_reply: sec('para_wise_reply', [['pr1', 'काल्पनिक उत्तर एक।']]),
      verification: sec('verification', [['v1', 'काल्पनिक सत्यापन, अनुच्छेद 1 से 2 सही हैं।']]),
    }, { draftLanguage: 'hi', draftNumerals: 'devanagari' })
    const doc = build('counter_affidavit', m)
    expect(labelsOf(doc, 'verification')).toEqual([])
    expect(labelsOf(doc, 'preliminary_submissions')).toEqual(['१.'])
    expect(labelsOf(doc, 'para_wise_reply')).toEqual(['२.'])
    expect(textsOf(doc, 'verification')).toContain('काल्पनिक सत्यापन, अनुच्छेद 1 से 2 सही हैं।')
  })

  it('in the rejoinder affidavit, while its narrative keeps its continuous numbers', () => {
    const m = matter({
      rejoinder_preliminary: sec('rejoinder_preliminary', [['rp0', 'Invented preliminary reply.']]),
      rejoinder_para_wise: sec('rejoinder_para_wise', [['rp1', 'Invented para-wise reply.'], ['rp2', 'Invented further reply.']]),
      verification: sec('verification', [['v1', 'I, the deponent above named, verify paragraphs 1 to 3.']]),
    })
    const doc = build('writ_rejoinder_affidavit', m)
    expect(labelsOf(doc, 'verification')).toEqual([])
    expect(labelsOf(doc, 'rejoinder_preliminary')).toEqual(['1'])
    expect(labelsOf(doc, 'rejoinder_para_wise')).toEqual(['2', '3'])
    expect(textsOf(doc, 'verification')).toContain('I, the deponent above named, verify paragraphs 1 to 3.')
  })

  it('in the replication, while its reply keeps its numbers', () => {
    const m = matter({
      reply: sec('reply', [['r1', 'Invented reply one.'], ['r2', 'Invented reply two.']]),
      verification: sec('verification', [['v1', 'I, the deponent above named, verify paragraphs 1 and 2.']]),
    })
    const doc = build('replication', m)
    expect(labelsOf(doc, 'verification')).toEqual([])
    expect(labelsOf(doc, 'reply')).toEqual(['1.', '2.'])
    expect(textsOf(doc, 'verification')).toContain('I, the deponent above named, verify paragraphs 1 and 2.')
  })

  it('in every document type whose verification is a model section placed through its part', () => {
    const numbered = ALL_DEFINITIONS.filter((d) => d.numbering.verification !== undefined).map((d) => d.id)
    expect(numbered).toEqual([])
  })
})
