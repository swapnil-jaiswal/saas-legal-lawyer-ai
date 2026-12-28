// One petitioner named out of several is no fault of number. Invented data.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'

const template = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '', address: '1 Invented Road' })
const noted = (text: string): string[] => {
  const m: MatterBodyV1 = { ...emptyMatter(),
    parties: [party('p', 'petitioner', 0, 'Zorvan Quill'), party('q', 'petitioner', 1, 'Tavi Orun'),
      party('r', 'respondent', 2, 'Mirel Tandak')],
    caseDetails: { date: '2031-03-01' },
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
      createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'x', text, factIds: [], basis: 'records' }] }] } } }
  return notesBeforeDownload({ matter: m, document: 'petition', template })
    .filter((note) => note.itemId === 'x').map((note) => note.detail)
}

describe('one petitioner named out of several', () => {
  it.each([
    'The first petitioner is a tenant.', 'The second petitioner is his brother.', 'The 2nd petitioner is his brother.',
    'Each petitioner holds a licence.', 'Every petitioner was served.', 'Neither petitioner was heard.',
    'The other petitioner is her son.', 'Petitioner-1 applied.',
    'प्रथम याचिकाकर्ता किरायेदार है।', 'प्रत्येक याचिकाकर्ता ने आवेदन दिया।', 'दूसरे याचिकाकर्ता को सूचना नहीं मिली।',
  ])('raises no count note: %s', (text) => {
    expect(noted(text)).toEqual([])
  })

  it.each(['The petitioner is a tenant.', 'At first the petitioner was not heard.', 'At first petitioner was not heard.',
    'On day one petitioner paid the fee.', 'The petitioner - not having been heard - seeks relief.',
    'इससे पहले याचिकाकर्ता ने आवेदन दिया था।', 'वहाँ एक याचिकाकर्ता की दुकान है।', 'याचिकाकर्ता किरायेदार है।'])(
    'still notes the singular for the whole side: %s', (text) => {
      expect(noted(text)).toEqual(['many_petitioners'])
    })
})
