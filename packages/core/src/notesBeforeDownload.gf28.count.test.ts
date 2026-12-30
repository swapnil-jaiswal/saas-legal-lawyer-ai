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
const sectionOf = (document: DocumentId): SectionId => {
  const model = definitionFor(document)?.sections.find((one) => one.source === 'model' && one.key !== 'list_of_dates')
  return (model?.key ?? 'facts') as SectionId
}

describe('gf28: 23 document types, English and Hindi', () => {
  const ordinary = (id: DocumentId, lang: 'en' | 'hi'): string => {
    const family = definitionFor(id)?.family
    if (lang === 'hi') {
      if (family === 'application') return 'उक्त आवेदन कृपया स्वीकार किया जाए।'
      if (family === 'notice') return 'यह नोटिस मिरेल तंडाकर को जारी किया गया है।'
      return 'ज़ोरवन क्विलफेदर कहते हैं कि तथ्य सत्य हैं।'
    }
    if (family === 'application') return 'The application may kindly be allowed.'
    if (family === 'notice') return 'This notice is issued to Mirel Tandakar.'
    return 'Zorvan Quillfeather states that the facts are true.'
  }

  it.each(ALL_DOCS)('%s: a sound paper in both languages gives no reference note, "the said agreement" gives one', (id) => {
    for (const lang of ['en', 'hi'] as const) {
      const sectionId = sectionOf(id)
      const sound = paper(id, lang, { [sectionId]: sec(sectionId, ordinary(id, lang)) })
      expect(refs(sound), `${id} ${lang} sound`).toEqual([])
      const undefinedOne = paper(id, lang, {
        [sectionId]: sec(sectionId, `${ordinary(id, lang)} ${lang === 'hi' ? 'उक्त करार प्रस्तुत नहीं है।' : 'The said agreement is not produced.'}`),
      })
      expect(refs(undefinedOne), `${id} ${lang} undefined`).toEqual(['agreement'])
    }
  })
})
