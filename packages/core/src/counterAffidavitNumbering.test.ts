// Piece counter-numbering: the two narrative sections of a counter affidavit run in one continuous paragraph
// sequence (preliminary submissions 1 to N, para-wise reply N+1 onwards), as the evidence affidavit does for its
// sworn sections. The verification is a clause and prints without a number, and a verification the advocate already
// typed is never rewritten.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { parseMatterBody } from './matterOps'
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
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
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

const sectionBlocks = (doc: CaseDocument, sectionId: SectionId): DocParagraph[] =>
  (doc.sections.find((s) => s.sectionId === sectionId)?.blocks ?? [])
    .filter((b): b is DocParagraph => b.kind !== 'table' && b.kind !== 'pageBreak')

const paragraphLabelsIn = (doc: CaseDocument, sectionId: SectionId): string[] =>
  sectionBlocks(doc, sectionId).filter((b) => b.kind === 'paragraph' && b.label !== null)
    .map((b) => b.label as string)

const paragraphTextsIn = (doc: CaseDocument, sectionId: SectionId): string[] =>
  sectionBlocks(doc, sectionId).filter((b) => b.kind === 'paragraph' && b.label !== null)
    .map((b) => b.runs.map((r) => r.text).join(''))

// The paragraph texts of a section as printed, whether numbered or not (the verification prints unnumbered).
// Only the drafted paragraphs: the template lines (Place, Date, DEPONENT) carry no bookmark of their own.
const allParagraphTextsIn = (doc: CaseDocument, sectionId: SectionId): string[] =>
  sectionBlocks(doc, sectionId).filter((b) => b.kind === 'paragraph'
    && (b.bookmark ?? '').startsWith(`${sectionId}_`) && b.bookmark !== `${sectionId}_heading`)
    .map((b) => b.runs.map((r) => r.text).join(''))

describe('counter affidavit numbering: one continuous run through both narrative sections', () => {
  it('numbers preliminary submissions 1 to N and the para-wise reply N+1 onwards in English', () => {
    const m = matter({
      preliminary_submissions: sec('preliminary_submissions', [
        ['ps1', 'Invented preliminary one.'], ['ps2', 'Invented preliminary two.'],
      ]),
      para_wise_reply: sec('para_wise_reply', [
        ['pr1', 'Invented reply one.'], ['pr2', 'Invented reply two.'], ['pr3', 'Invented reply three.'],
      ]),
      verification: sec('verification', [['v1', 'Invented verification one.'], ['v2', 'Invented verification two.']]),
    }, { paperLayout: 2 })
    const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
    expect(['ps1', 'ps2', 'pr1', 'pr2', 'pr3', 'v1', 'v2'].map((id) => labels.get(id)))
      .toEqual(['1', '2', '3', '4', '5', undefined, undefined])
    const doc = build('counter_affidavit', m)
    expect(paragraphLabelsIn(doc, 'preliminary_submissions')).toEqual(['1.', '2.'])
    expect(paragraphLabelsIn(doc, 'para_wise_reply')).toEqual(['3.', '4.', '5.'])
    // The verification is a clause, not a numbered paragraph: it prints without a number.
    expect(paragraphLabelsIn(doc, 'verification')).toEqual([])
    expect(allParagraphTextsIn(doc, 'verification')).toEqual(['Invented verification one.', 'Invented verification two.'])
  })

  it('carries the same continuous run in a Hindi draft', () => {
    const m = matter({
      preliminary_submissions: sec('preliminary_submissions', [
        ['ps1', 'काल्पनिक प्रारंभिक बात एक।'], ['ps2', 'काल्पनिक प्रारंभिक बात दो।'],
      ]),
      para_wise_reply: sec('para_wise_reply', [
        ['pr1', 'काल्पनिक उत्तर एक।'], ['pr2', 'काल्पनिक उत्तर दो।'],
      ]),
      verification: sec('verification', [['v1', 'काल्पनिक सत्यापन।']]),
    }, { draftLanguage: 'hi', draftNumerals: 'latin', paperLayout: 2 })
    const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
    expect(['ps1', 'ps2', 'pr1', 'pr2', 'v1'].map((id) => labels.get(id)))
      .toEqual(['1', '2', '3', '4', undefined])
    const doc = build('counter_affidavit', m)
    expect(paragraphLabelsIn(doc, 'preliminary_submissions')).toEqual(['1.', '2.'])
    expect(paragraphLabelsIn(doc, 'para_wise_reply')).toEqual(['3.', '4.'])
    expect(paragraphTextsIn(doc, 'para_wise_reply')).toEqual(['काल्पनिक उत्तर एक।', 'काल्पनिक उत्तर दो।'])
  })

  it('writes the continuous numbers in Devanagari when a Hindi draft asks for them', () => {
    const m = matter({
      preliminary_submissions: sec('preliminary_submissions', [
        ['ps1', 'काल्पनिक प्रारंभिक बात एक।'], ['ps2', 'काल्पनिक प्रारंभिक बात दो।'],
      ]),
      para_wise_reply: sec('para_wise_reply', [
        ['pr1', 'काल्पनिक उत्तर एक, जैसा {{para:ps2}} में कहा गया।'],
      ]),
      verification: sec('verification', [['v1', 'काल्पनिक सत्यापन, पैरा {{para:pr1}} देखें।']]),
    }, { draftLanguage: 'hi', draftNumerals: 'devanagari', paperLayout: 2 })
    const doc = build('counter_affidavit', m)
    expect(paragraphLabelsIn(doc, 'preliminary_submissions')).toEqual(['१.', '२.'])
    expect(paragraphLabelsIn(doc, 'para_wise_reply')).toEqual(['३.'])
    expect(paragraphLabelsIn(doc, 'verification')).toEqual([])
    expect(paragraphTextsIn(doc, 'para_wise_reply')).toEqual(['काल्पनिक उत्तर एक, जैसा २ में कहा गया।'])
    expect(allParagraphTextsIn(doc, 'verification')).toEqual(['काल्पनिक सत्यापन, पैरा ३ देखें।'])
  })

  it('starts at 1 when the first section is empty and keeps the run when the second is empty', () => {
    const noPreliminary = matter({
      preliminary_submissions: sec('preliminary_submissions', []),
      para_wise_reply: sec('para_wise_reply', [['pr1', 'Invented reply one.'], ['pr2', 'Invented reply two.']]),
    })
    expect(['pr1', 'pr2'].map((id) => paragraphLabels(noPreliminary, 'counter_affidavit', tpl().numbering).get(id)))
      .toEqual(['1', '2'])

    const noReply = matter({
      preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary one.'], ['ps2', 'Invented preliminary two.']]),
      para_wise_reply: sec('para_wise_reply', []),
    })
    expect(['ps1', 'ps2'].map((id) => paragraphLabels(noReply, 'counter_affidavit', tpl().numbering).get(id)))
      .toEqual(['1', '2'])
  })

  it('resolves paragraph cross references to the new continuous numbers', () => {
    const m = matter({
      preliminary_submissions: sec('preliminary_submissions', [
        ['ps1', 'Invented preliminary one.'], ['ps2', 'Invented preliminary two.'],
      ]),
      para_wise_reply: sec('para_wise_reply', [
        ['pr1', 'As stated in paragraph {{para:ps2}}.'], ['pr2', 'Further to paragraph {{para:pr1}}.'],
      ]),
      verification: sec('verification', [['v1', 'I verify paragraph {{para:pr1}} of the reply.']]),
    })
    const doc = build('counter_affidavit', m)
    expect(paragraphTextsIn(doc, 'para_wise_reply')).toEqual([
      'As stated in paragraph 2.', 'Further to paragraph 3.',
    ])
    expect(allParagraphTextsIn(doc, 'verification')).toEqual(['I verify paragraph 3 of the reply.'])
  })

  it('opens an old saved draft and never rewrites a verification the advocate already typed', () => {
    const typed = 'I verify that the contents of paragraphs 1 to 2 are true to my personal knowledge.';
    const oldDraft = matter({
      preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Zorvan Quillfeather signed the order.']]),
      para_wise_reply: sec('para_wise_reply', [['pr1', 'Mirel Tandakar served the notice.']]),
      verification: sec('verification', [['v1', typed]]),
    }, { docTypeId: 'counter_affidavit' })
    const read = parseMatterBody(JSON.parse(JSON.stringify(oldDraft)) as Record<string, unknown>)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const doc = build('counter_affidavit', read.matter)
    // An old saved draft keeps the bare numbers, as 1.57.0 did; a new draft prints the dotted numbers.
    expect(paragraphLabelsIn(doc, 'preliminary_submissions')).toEqual(['1'])
    expect(paragraphLabelsIn(doc, 'para_wise_reply')).toEqual(['2'])
    const fresh = build('counter_affidavit', { ...read.matter, paperLayout: 2 })
    expect(paragraphLabelsIn(fresh, 'preliminary_submissions')).toEqual(['1.'])
    expect(paragraphLabelsIn(fresh, 'para_wise_reply')).toEqual(['2.'])
    // The typed words stay exactly as saved; the app does not rewrite an old range.
    expect(allParagraphTextsIn(doc, 'verification')).toEqual([typed])
  })
})

describe('counter affidavit numbering does not change any other document type', () => {
  it('keeps every other definition numbering rule exactly as it was', () => {
    const other = ALL_DEFINITIONS.filter((d) => d.id !== 'counter_affidavit').map((d) => [d.id, d.numbering])
    expect(other).toEqual([
      ['petition', { facts: { group: 'facts', style: 'arabic' }, grounds: { group: 'grounds', style: 'upper_alpha' },
        prayer: { group: 'prayer', style: 'lower_alpha' }, affidavit: { group: 'affidavit', style: 'arabic' } }],
      ['stay', { stay_application: { group: 'stay', style: 'arabic' },
        stay_affidavit: { group: 'stay_affidavit', style: 'arabic' } }],
      ['misc_application', { application: { group: 'application', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['condonation_application', { application: { group: 'application', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['early_hearing_application', { application: { group: 'application', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['amendment_application', { application: { group: 'application', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['substitution_application', { application: { group: 'application', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['interim_relief_application', { application: { group: 'application', style: 'arabic' },
        interim_prayer: { group: 'interim_prayer', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['injunction_application', { brief_facts: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
        prima_facie_case: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
        balance_of_convenience: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
        irreparable_injury: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
        urgency_and_ex_parte_relief: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
        injunction_prayer: { group: 'injunction_prayer', style: 'arabic', prefix: '', suffix: '.' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic', prefix: '', suffix: '.' } }],
      ['notice_tpa_106', { notice_subject: { group: 'notice_subject', style: 'arabic' },
        notice_body: { group: 'notice_body', style: 'arabic' } }],
      ['notice_ni_138', { notice_subject: { group: 'notice_subject', style: 'arabic' },
        notice_body: { group: 'notice_body', style: 'arabic' } }],
      ['replication', { reply: { group: 'reply', style: 'arabic', prefix: '', suffix: '.' } }],
      ['rejoinder', { reply: { group: 'reply', style: 'arabic' },
        rejoinder_affidavit: { group: 'rejoinder_affidavit', style: 'arabic' } }],
      ['evidence_affidavit', { deponent_particulars: { group: 'affidavit', style: 'arabic' },
        statement_of_facts: { group: 'affidavit', style: 'arabic' },
        documents_relied_on: { group: 'affidavit', style: 'arabic' },
        affidavit_closing: { group: 'affidavit', style: 'arabic' } }],
      ['first_appeal', { facts: { group: 'facts', style: 'arabic' },
        grounds_of_appeal: { group: 'grounds_of_appeal', style: 'arabic' },
        prayer: { group: 'prayer', style: 'arabic' } }],
      ['second_appeal', { facts: { group: 'facts', style: 'arabic' },
        questions_of_law: { group: 'questions_of_law', style: 'arabic' },
        grounds_of_appeal: { group: 'grounds_of_appeal', style: 'arabic' },
        prayer: { group: 'prayer', style: 'arabic' } }],
      ['fafo', { facts: { group: 'facts', style: 'arabic' },
        grounds_of_appeal: { group: 'grounds_of_appeal', style: 'arabic' },
        prayer: { group: 'prayer', style: 'arabic' } }],
      ['special_appeal', { facts: { group: 'facts', style: 'arabic' },
        grounds_of_appeal: { group: 'grounds_of_appeal', style: 'arabic' },
        prayer: { group: 'prayer', style: 'arabic' } }],
      ['other_party_application', { application: { group: 'application', style: 'arabic' },
        application_prayer: { group: 'application_prayer', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['interim_order_application', { application: { group: 'application', style: 'arabic' },
        application_prayer: { group: 'application_prayer', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['criminal_application', { application: { group: 'application', style: 'arabic' },
        application_prayer: { group: 'application_prayer', style: 'arabic' },
        application_affidavit: { group: 'application_affidavit', style: 'arabic' } }],
      ['writ_rejoinder_affidavit', { rejoinder_preliminary: { group: 'writ_rejoinder', style: 'arabic' },
        rejoinder_para_wise: { group: 'writ_rejoinder', style: 'arabic' } }],
    ])
  })
})
