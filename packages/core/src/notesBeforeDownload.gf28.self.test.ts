// A paper that speaks of itself needs no reference note; an appeal's own impugned decision is named once dated; every
// kind of paper stays quiet on ordinary sentences and notes a reference that truly stands undefined. Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import { definitionFor } from './buildDocument'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string) => ({
  id, role, order, name, aliases: [], description: 'Invented description', address: '1 Invented Lane, Invented Town',
})
const paper = (document: DocumentId, lang: 'en' | 'hi', sections: Record<string, SectionDraft>,
  extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: lang,
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  sections: sections as MatterBodyV1['sections'],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '1 June 2030' },
  ...extra,
})
const notes = (m: MatterBodyV1) =>
  notesBeforeDownload({ matter: m, document: m.docTypeId ?? 'petition', template: null, left: [] })
const refs = (m: MatterBodyV1) => notes(m).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail)

const ALL_DOCS: DocumentId[] = [
  'misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
  'substitution_application', 'interim_relief_application', 'injunction_application', 'criminal_application',
  'other_party_application', 'interim_order_application', 'counter_affidavit', 'notice_tpa_106', 'notice_ni_138',
  'replication', 'rejoinder', 'evidence_affidavit', 'petition', 'stay', 'writ_rejoinder_affidavit',
  'first_appeal', 'second_appeal', 'fafo', 'special_appeal',
]
const APPLICATIONS = ALL_DOCS.filter((id) => definitionFor(id)?.family === 'application')
const APPEALS = ALL_DOCS.filter((id) => definitionFor(id)?.family === 'appeal')
const sectionOf = (document: DocumentId): SectionId => {
  const model = definitionFor(document)?.sections.find((one) => one.source === 'model' && one.key !== 'list_of_dates')
  return (model?.key ?? 'facts') as SectionId
}
const groundsOf = (document: DocumentId): SectionId => {
  const grounds = definitionFor(document)?.sections.find((one) => /grounds?/.test(one.key))
  return (grounds?.key ?? 'grounds') as SectionId
}

describe('gf28: a paper speaks of itself', () => {
  it('has all 23 document types in the count', () => {
    expect(ALL_DOCS).toHaveLength(23)
    expect(APPLICATIONS).toHaveLength(11)
    expect(APPEALS).toHaveLength(4)
  })

  it.each(APPLICATIONS)('an application paper (%s) says "the application may kindly be allowed" with no note', (id) => {
    expect(refs(paper(id, 'en', { [sectionOf(id)]: sec(sectionOf(id), 'The application may kindly be allowed.') }))).toEqual([])
  })

  it.each(APPLICATIONS)('an application paper (%s) says "उक्त आवेदन" in Hindi with no note', (id) => {
    expect(refs(paper(id, 'hi', { [sectionOf(id)]: sec(sectionOf(id), 'उक्त आवेदन कृपया स्वीकार किया जाए।') }))).toEqual([])
  })

  it('still notes "the said application" on a petition, where the paper is not that application', () => {
    expect(refs(paper('petition', 'en', { facts: sec('facts', 'The said application is pending.') }))).toEqual(['application'])
  })

  it.each([
    ['evidence_affidavit', 'The affidavit is true to my knowledge.'],
    ['petition', 'The petition may kindly be allowed.'],
    ['first_appeal', 'The appeal may kindly be allowed.'],
    ['replication', 'The reply is filed with the leave of the Court.'],
    ['evidence_affidavit', 'उक्त शपथपत्र सत्य है।'],
    ['petition', 'उक्त याचिका कृपया स्वीकार की जाए।'],
    ['first_appeal', 'उक्त अपील कृपया स्वीकार की जाए।'],
    ['replication', 'उक्त उत्तर अभिलेख पर रखा गया है।'],
  ])('a paper of that kind (%s) speaking of itself gives no note: %s', (id, text) => {
    const document = id as DocumentId
    const lang = /[\u0900-\u097F]/u.test(text) ? 'hi' : 'en'
    expect(refs(paper(document, lang, { [sectionOf(document)]: sec(sectionOf(document), text) }))).toEqual([])
  })
})

