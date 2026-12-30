// A typed answer the paper never shows is named in a soft note before the download. Invented words only.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }],
})

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'second_appeal',
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  sections: {
    facts: section('facts', 'The invented record shows the disputed order.'),
    questions_of_law: section('questions_of_law', 'The invented question for the court.'),
    grounds_of_appeal: section('grounds_of_appeal', 'The grounds against the invented decree.'),
    prayer: section('prayer', 'The invented relief is sought.'),
  },
  dateValues: { decree_date: '2026-10-15' },
  ...over,
})

const typedNotes = (m: MatterBodyV1): DownloadNote[] =>
  notesBeforeDownload({ matter: m, document: 'second_appeal', template: null, left: [] })
    .filter((note) => note.kind === 'typed_answer_unprinted')

describe('notesBeforeDownload: a typed answer missing from the paper', () => {
  it('names the questions of law that appear nowhere in the printed text', () => {
    const m = paper({
      docAnswers: { questions_of_law: 'Whether the invented notice was valid.' },
    })
    const notes = typedNotes(m)
    expect(notes.length).toBe(1)
    expect(notes[0]?.detail).toBe('Which questions of law arise for decision?|Whether the invented notice was valid.')
  })

  it('stays quiet when three words in a row of the answer are in the paper', () => {
    const m = paper({
      sections: { ...paper().sections,
        questions_of_law: section('questions_of_law', 'We ask whether the invented notice was valid here.') },
      docAnswers: { questions_of_law: 'Whether the invented notice was valid.' },
    })
    expect(typedNotes(m)).toEqual([])
  })

  it('stays quiet when a number in the answer is in the paper', () => {
    const m = paper({
      sections: { ...paper().sections,
        grounds_of_appeal: section('grounds_of_appeal', 'The decree dated 15 October 2026 is challenged.') },
      docAnswers: { decree_under_appeal: 'Decree 15 of the Invented Civil Court' },
    })
    expect(typedNotes(m)).toEqual([])
  })

  it('names the decision under appeal and the earlier proceedings when absent', () => {
    const m = paper({
      docAnswers: {
        decree_under_appeal: 'Invented decree of the Invented Civil Court',
        earlier_proceedings: 'No earlier proceeding was filed.',
      },
    })
    expect(typedNotes(m).map((note) => note.detail.split('|')[0]).sort()).toEqual([
      'Are there earlier proceedings between the parties?', 'Which decree is under appeal?',
    ])
  })

  it('names a typed answer to the document type\u2019s own question, not only the fixed four', () => {
    const m = paper({
      docTypeId: 'replication',
      sections: {
        reply: section('reply', 'The reply answers the invented plaint.'),
        verification: section('verification', 'Verified at Invented Town.'),
      },
      docAnswers: { reply_being_answered: 'Invented reply of the defendant filed on 1 January 2026' },
    })
    const notes = notesBeforeDownload({ matter: m, document: 'replication', template: null, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')
    expect(notes.length).toBe(1)
    expect(notes[0]?.detail).toBe('Which reply this answers|Invented reply of the defendant filed on 1 January 2026')
  })

  it('stays quiet when a Hindi typed answer appears verbatim in the paper', () => {
    const m = paper({
      sections: { ...paper().sections,
        questions_of_law: section('questions_of_law', 'क्या आदेश वैध है'),
      },
      docAnswers: { questions_of_law: 'क्या आदेश वैध है' },
    })
    expect(typedNotes(m)).toEqual([])
  })

  it('names an older draft\u2019s typed answer kept only in the interview', () => {
    const m = paper({
      interview: [{ key: 'earlier_proceedings', answer: 'No earlier proceeding was filed.',
        notApplicable: false, answeredAt: '2099-01-01T00:00:00Z' }],
    })
    const notes = typedNotes(m)
    expect(notes.length).toBe(1)
    expect(notes[0]?.detail).toBe('Are there earlier proceedings between the parties?|No earlier proceeding was filed.')
  })
})
