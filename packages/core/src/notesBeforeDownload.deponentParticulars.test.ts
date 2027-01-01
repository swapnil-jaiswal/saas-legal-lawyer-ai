// The deponent's age, parentage and address print as blanks in the affidavit's opening line when the register has
// none; the notes before the download say so and point at the register entry. Invented words only.
import { describe, expect, it } from 'vitest'
import { PARTY_REGISTER_PLACE, notesBeforeDownload } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { DocumentId, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'

const oldPaperLayout = (m: MatterBodyV1): void => {
  delete (m as MatterBodyV1 & { paperLayout?: number }).paperLayout
}

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  paperLayout: 2,
  docTypeId: 'petition',
  parties: [
    party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r-1', 'respondent', 2, 'Mirel Tandakar'),
    party('d-1', 'deponent', 3, 'Kavren Solwick', { age: '44', parentage: 'son of Invented Father',
      address: '9 Invented Lane' }),
  ],
  caseDetails: { deponent: 'Kavren Solwick', place: 'Invented Town', date: '1 June 2031' },
  sections: {
    affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.')]),
    verification: section('verification', [para('v-1', 'I verify that the facts are true.')]),
  },
  ...over,
})

const notes = (m: MatterBodyV1, document: DocumentId = 'petition'): DownloadNote[] =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })
const missing = (list: readonly DownloadNote[]): DownloadNote[] =>
  list.filter((note) => note.kind === 'deponent_particulars')

describe('notesBeforeDownload: the deponent particulars in the opening line', () => {
  it('says nothing when age, parentage and address are all in the register entry', () => {
    expect(missing(notes(paper()))).toEqual([])
  })

  it('notes each missing particular once, at the deponent register row it is filled in at', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick', { address: '9 Invented Lane' }),
    ] })
    const list = missing(notes(m))
    expect(list.map((note) => note.detail)).toEqual(['age', 'parentage'])
    expect(list.map((note) => note.place)).toEqual(['Party register, row 3', 'Party register, row 3'])
    expect(list.map((note) => note.sectionId)).toEqual([PARTY_REGISTER_PLACE, PARTY_REGISTER_PLACE])
    expect(list.map((note) => note.itemId)).toEqual(['d-1', 'd-1'])
    expect(list.map((note) => note.document)).toEqual(['petition', 'petition'])
  })

  it('notes all three when the register entry has none of them', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ] })
    expect(missing(notes(m)).map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
  })

  it('stays quiet where the paper prints no opening line', () => {
    const m = paper({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      party('d-1', 'deponent', 3, 'Kavren Solwick'),
    ], docTypeId: 'notice_ni_138' })
    expect(missing(notes(m, 'notice_ni_138'))).toEqual([])
  })

  it('takes the particulars from the sole plaintiff of an injunction and notes no blank name', () => {
    const m = paper({
      docTypeId: 'injunction_application',
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: '', place: 'Invented Town', date: '1 June 2031' },
      sections: {
        application_affidavit: section('application_affidavit', [para('a-1', 'I say that the facts above are true.')]),
      },
    })
    const list = missing(notes(m, 'injunction_application'))
    expect(list.map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
    expect(list.map((note) => note.place)).toEqual(['Party register, row 1', 'Party register, row 1', 'Party register, row 1'])
  })

  it('notes a blank deponent name where the register holds no sole applicant', () => {
    const m = paper({
      docTypeId: 'injunction_application',
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('p-2', 'petitioner', 2, 'Kavren Solwick'),
        party('r-1', 'respondent', 3, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: '', place: 'Invented Town', date: '1 June 2031' },
      sections: {
        application_affidavit: section('application_affidavit', [para('a-1', 'I say that the facts above are true.')]),
      },
    })
    const list = missing(notes(m, 'injunction_application'))
    expect(list.map((note) => note.detail)).toContain('name')
  })

  it('keeps the old draft notes at the register without a row for a sole respondent deponent', () => {
    // An old draft (no paperLayout 2) keeps 1.57.0's notes: deponentOnRegister finds no deponent-role party, so the
    // three particulars are noted at "Party register" with no item, whether the respondent's particulars are filled.
    const old = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
      const m = paper({ docTypeId: 'counter_affidavit',
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        ],
        caseDetails: { deponent: '', place: 'Invented Town', date: '1 June 2031' },
        sections: { preliminary_submissions: section('preliminary_submissions',
          [para('a-1', 'I say that the facts above are true.')]) },
        ...over })
      oldPaperLayout(m)
      return m
    }
    const without = missing(notes(old(), 'counter_affidavit'))
    expect(without.map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
    expect(without.map((note) => note.place)).toEqual(['Party register', 'Party register', 'Party register'])
    expect(without.map((note) => note.itemId)).toEqual([null, null, null])
    const withFill = missing(notes(old({ parties: [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r-1', 'respondent', 2, 'Mirel Tandakar', { age: '44', parentage: 'son of Invented Father',
        address: '9 Invented Lane' }),
    ] }), 'counter_affidavit'))
    expect(withFill.map((note) => note.detail)).toEqual(['age', 'parentage', 'address'])
    expect(withFill.map((note) => note.place)).toEqual(['Party register', 'Party register', 'Party register'])
    expect(withFill.map((note) => note.itemId)).toEqual([null, null, null])
  })

  it('stays quiet when the affidavit has no text, because no opening line prints', () => {
    const m = paper({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 2, 'Mirel Tandakar'),
        party('d-1', 'deponent', 3, 'Kavren Solwick'),
      ],
      sections: {
        affidavit: section('affidavit', [para('a-1', '\u200D')]),
        verification: section('verification', [para('v-1', 'I verify that the facts are true.')]),
      },
    })
    expect(missing(notes(m))).toEqual([])
  })
})
