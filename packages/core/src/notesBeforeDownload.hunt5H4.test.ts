// Party count reads the side words the document prints (appellant, applicant, opposite party) and a Hindi draft
// reads its printed headings, not the English headings the builder replaced.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import { printedTexts } from './printedTexts'
import { hindiHeading } from './hindiPrint'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string) => ({
  id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town',
})
const withSides = (document: DocumentId, lang: 'en' | 'hi', sections: MatterBodyV1['sections'],
  parties: MatterBodyV1['parties']): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: lang, parties, sections,
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq 1', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'Zq Side', place: 'Zq Town', date: '1 June 2026' },
})
const notes = (m: MatterBodyV1, document: DocumentId) =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })

describe('notesBeforeDownload hunt5: party count reads all printed sides', () => {
  it('notes "appellants" in an appeal with one appellant', () => {
    const m = withSides('first_appeal', 'en', { facts: sec('facts', 'The appellants have no other remedy.') } as MatterBodyV1['sections'], [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(notes(m, 'first_appeal').some((one) => one.kind === 'party_count' && one.place === 'Facts, paragraph 1')).toBe(true)
  })

  it('notes "applicants" in an application with one applicant', () => {
    const m = withSides('misc_application', 'en', { application: sec('application', 'The applicants seek relief.') } as MatterBodyV1['sections'], [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(notes(m, 'misc_application').some((one) => one.kind === 'party_count' && one.place === 'Application, paragraph 1')).toBe(true)
  })

  it('notes "opposite parties" in an application with one opposite party', () => {
    const m = withSides('misc_application', 'en', { application: sec('application', 'The opposite parties were not served.') } as MatterBodyV1['sections'], [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(notes(m, 'misc_application').some((one) => one.kind === 'party_count' && one.place === 'Application, paragraph 1')).toBe(true)
  })

  it('notes the Hindi plural of the appellant side in a Hindi appeal', () => {
    const m = withSides('first_appeal', 'hi', { facts: sec('facts', 'अपीलार्थीगण के पास कोई अन्य उपाय नहीं है।') } as MatterBodyV1['sections'], [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(notes(m, 'first_appeal').some((one) => one.kind === 'party_count')).toBe(true)
  })
})

describe('notesBeforeDownload hunt5: headings print in the draft language', () => {
  it('reads the Hindi heading text a Hindi draft prints, not the English heading', () => {
    const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const base = withSides('petition', 'hi', { facts: sec('facts', 'Zorvan Quillfeather has no remedy.') } as MatterBodyV1['sections'], [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    ])
    const heading = printedTexts(base, 'petition', template).find((one) => one.place === 'Section heading, facts')
    expect(heading?.text).toBe(hindiHeading('Facts', 'facts') ?? 'Facts')
  })
})
