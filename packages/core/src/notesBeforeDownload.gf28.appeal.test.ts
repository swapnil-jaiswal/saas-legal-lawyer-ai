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

describe('gf28: an appeal names its own impugned decision once one of judgment, decree or order is dated', () => {
  it.each(APPEALS)('%s: facts date the decree, grounds say "the judgment under appeal"', (id) => {
    expect(refs(paper(id, 'en', {
      facts: sec('facts', 'The decree dated 12 April 2021 was passed.'),
      [groundsOf(id)]: sec(groundsOf(id), 'The judgment under appeal is bad.'),
    }))).toEqual([])
  })

  it.each(APPEALS)('%s: facts date the judgment, grounds say "the impugned order"', (id) => {
    expect(refs(paper(id, 'en', {
      facts: sec('facts', 'The judgment dated 12 April 2021 was passed.'),
      [groundsOf(id)]: sec(groundsOf(id), 'The impugned order is bad.'),
    }))).toEqual([])
  })

  it.each(APPEALS)('%s: the answer gives the date of the impugned order', (id) => {
    expect(refs(paper(id, 'en', {
      facts: sec('facts', 'The decree was passed by the trial court.'),
      [groundsOf(id)]: sec(groundsOf(id), 'The judgment under appeal is bad.'),
    }, { impugnedOrder: { text: 'The impugned order was passed.', date: '2021-04-12', authority: 'Invented Court', reference: '' } }))).toEqual([])
  })

  it('Hindi appeal: facts date the decree, grounds say "उक्त निर्णय"', () => {
    expect(refs(paper('first_appeal', 'hi', {
      facts: sec('facts', 'उक्त डिक्री दिनांक 12 अप्रैल 2021 को पारित हुई।'),
      [groundsOf('first_appeal')]: sec(groundsOf('first_appeal'), 'उक्त निर्णय मनमाना है।'),
    }))).toEqual([])
  })

  it('still notes an appeal whose judgment and order are nowhere dated', () => {
    expect(refs(paper('first_appeal', 'en', {
      facts: sec('facts', 'The trial court heard the parties.'),
      [groundsOf('first_appeal')]: sec(groundsOf('first_appeal'), 'The judgment under appeal is bad.'),
    }))).toEqual(['judgment'])
  })
})

