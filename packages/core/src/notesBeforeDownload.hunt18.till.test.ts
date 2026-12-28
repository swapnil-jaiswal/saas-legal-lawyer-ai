// A date up to which an order runs is no date of a hearing. Invented data.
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

describe('a date up to which something runs', () => {
  it.each([
    'The petitioners obtained an order sealing the shop till 30 June 2031.',
    'An order of stay is operating up to 30 June 2031.',
    'By the order the shop is to remain sealed until 30 June 2031.',
    'दुकान को 30 जून 2031 तक सील रखने का आदेश दिया गया।',
  ])('is no hearing after the filing date: %s', (text) => {
    expect(noted(text)).not.toContain('hearing_after_filing')
  })

  it.each([
    'The order was passed on 30 June 2031.', 'दिनांक 30 जून 2031 को आदेश पारित हुआ।',
    'The order dated 30 June 2031 runs till 30 July 2031.',
    'Arguments were heard till 30 June 2031.', 'The hearing continued up to 30 June 2031.',
    'The order was not passed until 30 June 2031.', 'सुनवाई 30 जून 2031 तक चली।',
    'आदेश 30 जून 2031 तक पारित नहीं हुआ।', 'Until 30 June 2031, when the order was passed, the shop was sealed.',
  ])('still notes a hearing or order dated after filing: %s', (text) => {
    expect(noted(text)).toContain('hearing_after_filing')
  })
})
