// A proforma respondent is its own side: its plural never counts as the respondent side's plural.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: 'petitioner' | 'respondent' | 'proforma_respondent', order: number, name: string) => ({
  id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town',
})
const matter = (lang: 'en' | 'hi', text: string): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'petition', draftLanguage: lang,
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
    party('p-3', 'proforma_respondent', 3, 'Qorvin Lampleaf'), party('p-4', 'proforma_respondent', 4, 'Ruvin Mosswell')],
  sections: { facts: sec('facts', text) } as MatterBodyV1['sections'],
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq 1', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'Zq Side', place: 'Zq Town', date: '1 June 2026' },
})

describe('notesBeforeDownload: the proforma side is not the respondent side', () => {
  it('does not call the respondents plural false when only the proforma respondents are plural', () => {
    const m = matter('en', 'The Proforma respondents were served with notice.')
    const found = notesBeforeDownload({ matter: m, document: 'petition', template: null, left: [] })
      .filter((note) => note.kind === 'party_count')
    expect(found).toEqual([])
  })

  it('does the same in Hindi', () => {
    const m = matter('hi', 'प्रपत्र प्रतिवादियों को नोटिस दिया गया।')
    const found = notesBeforeDownload({ matter: m, document: 'petition', template: null, left: [] })
      .filter((note) => note.kind === 'party_count')
    expect(found).toEqual([])
  })
})

describe('notesBeforeDownload: the Hindi plural of an applicant', () => {
  it('is not read as one applicant', () => {
    const base = matter('hi', '')
    const m = { ...base, docTypeId: 'misc_application', parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('p-2', 'petitioner', 2, 'Mirel Tandakar'), party('p-3', 'respondent', 3, 'Qorvin Lampleaf')],
    sections: { application: sec('application', 'यह कि आवेदकों ने आवेदन प्रस्तुत किया।') } } as MatterBodyV1
    expect(notesBeforeDownload({ matter: m, document: 'misc_application', template: null, left: [] })
      .filter((note) => note.kind === 'party_count')).toEqual([])
    const one = { ...m, sections: { application: sec('application', 'यह कि आवेदक ने आवेदन प्रस्तुत किया।') } } as MatterBodyV1
    expect(notesBeforeDownload({ matter: one, document: 'misc_application', template: null, left: [] })
      .filter((note) => note.kind === 'party_count')).toHaveLength(1)
  })
})
