// When more than one deponent-role party is recorded as signing in a capacity, no capacity is placed on the signature:
// the note before the download says so once. One deponent-role party with a capacity prints it; no deponent-role party
// with a capacity stays quiet. Invented words only.
import { describe, expect, it } from 'vitest'
import { PARTY_REGISTER_PLACE, notesBeforeDownload } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { translate } from './i18n'
import { emptyMatter } from './matterOps'
import type { DocumentId, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'petition',
  parties: [
    party('p-1', 'petitioner', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
    party('p-2', 'petitioner', 2, 'Sita Devi', { signingAs: 'next_friend' }),
  ],
  caseDetails: { deponent: 'Asha Imaginary', place: 'Invented Town', date: '1 June 2031' },
  sections: {
    affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.')]),
    verification: section('verification', [para('v-1', 'I verify that the facts are true.')]),
  },
  ...over,
})

const notes = (m: MatterBodyV1, document: DocumentId = 'petition'): DownloadNote[] =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })
const unplaced = (list: readonly DownloadNote[]): DownloadNote[] =>
  list.filter((note) => note.kind === 'capacity_unplaced')

describe('notesBeforeDownload: a capacity that could not be placed', () => {
  it('stays quiet when exactly one deponent-role party signs in a capacity', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Sita Devi'),
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      ],
      caseDetails: { deponent: 'Asha Imaginary' },
    })
    expect(unplaced(notes(m))).toEqual([])
  })

  it('gives one note when more than one deponent-role party signs in a capacity', () => {
    const list = unplaced(notes(paper({
      parties: [
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d-2', 'deponent', 2, 'Sita Devi', { signingAs: 'next_friend' }),
      ],
    })))
    const [note] = list
    expect(list).toHaveLength(1)
    if (note === undefined) return
    expect(note.detail).toBe('')
    expect(note.place).toBe('Party register')
    expect(note.sectionId).toBe(PARTY_REGISTER_PLACE)
    expect(note.itemId).toBeNull()
    expect(note.document).toBe('petition')
  })

  it('stays quiet when only non-deponent parties sign in a capacity', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Sita Devi W/o Invented Father', { signingAs: 'attorney' }),
        party('r-1', 'respondent', 1, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: 'Invented Father' },
    })
    expect(unplaced(notes(m))).toEqual([])
  })

  it('stays quiet when no deponent-role party carries a capacity, even with two signing parties left out', () => {
    expect(unplaced(notes(paper()))).toEqual([])
  })

  it('stays quiet where the paper prints no signature or opening line', () => {
    const m = paper({
      docTypeId: 'notice_ni_138',
      parties: [
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d-2', 'deponent', 2, 'Sita Devi', { signingAs: 'next_friend' }),
      ],
    })
    expect(unplaced(notes(m, 'notice_ni_138'))).toEqual([])
  })

  it('has the note in English and Hindi saying more than one deponent-role party signs in a capacity', () => {
    const en = translate('en', 'notes_before_download.kind.capacity_unplaced')
    const hi = translate('hi', 'notes_before_download.kind.capacity_unplaced')
    expect(en).toContain('More than one deponent-role party')
    expect(en).toContain('capacity')
    expect(hi).toContain('एक से अधिक')
    expect(hi).toContain('पद')
  })
})
