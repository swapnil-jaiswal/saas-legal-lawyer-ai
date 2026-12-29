// With more than one party signing in an office and no party whose name matches the deponent, the office the paper
// prints is not placed: the note before the download names the office that was left out. Invented words only.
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
  list.filter((note) => note.kind === 'office_unplaced')

describe('notesBeforeDownload: an office that could not be placed', () => {
  it('names each office left out when more than one deponent-role party signs in an office and neither matches the printed name', () => {
    const list = unplaced(notes(paper({
      parties: [
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d-2', 'deponent', 2, 'Sita Devi', { signingAs: 'next_friend' }),
      ],
    })))
    expect(list.map((note) => note.detail)).toEqual(['guardian', 'next_friend'])
    expect(list.map((note) => note.place)).toEqual(['Party register', 'Party register'])
    expect(list.map((note) => note.sectionId)).toEqual([PARTY_REGISTER_PLACE, PARTY_REGISTER_PLACE])
    expect(list.map((note) => note.itemId)).toEqual([null, null])
    expect(list.map((note) => note.document)).toEqual(['petition', 'petition'])
  })

  it('stays quiet when a deponent-role signing party matches the deponent', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Sita Devi'),
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      ],
      caseDetails: { deponent: 'Ram Prakash' },
    })
    expect(unplaced(notes(m))).toEqual([])
  })

  it('names the office when one deponent-role party signs in an office and no party that swears the paper owns the printed name', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Sita Devi'),
        party('d-1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      ],
      caseDetails: { deponent: 'Asha Imaginary' },
    })
    expect(unplaced(notes(m)).map((note) => note.detail)).toEqual(['guardian'])
  })

  it('stays quiet when the printed name carries a title and the deponent entry matches by folded name', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
        party('r-1', 'respondent', 1, 'Mirel Tandakar', { signingAs: 'attorney' }),
        party('r-2', 'respondent', 2, 'Zorvan Quillfeather', { signingAs: 'guardian' }),
        party('d-1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
      ],
      caseDetails: { deponent: 'Shri Ram Prakash' },
    })
    expect(unplaced(notes(m))).toEqual([])
  })

  it('stays quiet when only a non-deponent party signs in an office, which is not borrowed', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('p-2', 'petitioner', 2, 'Sita Devi'),
      ],
    })
    expect(unplaced(notes(m))).toEqual([])
  })

  it('stays quiet when no deponent-role party carries an office, even with two signing parties left out', () => {
    expect(unplaced(notes(paper()))).toEqual([])
  })

  it('stays quiet where the paper prints no signature or opening line', () => {
    const m = paper({ docTypeId: 'notice_ni_138' })
    expect(unplaced(notes(m, 'notice_ni_138'))).toEqual([])
  })

  it('has the note in English and Hindi naming the office', () => {
    expect(translate('en', 'notes_before_download.kind.office_unplaced',
      { office: translate('en', 'parties.office.guardian') })).toContain('guardian of the minor')
    expect(translate('hi', 'notes_before_download.kind.office_unplaced',
      { office: translate('hi', 'parties.office.guardian') })).toContain('नाबालिग का संरक्षक')
  })
})
