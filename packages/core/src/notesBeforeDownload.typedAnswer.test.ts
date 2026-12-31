// A typed answer the paper never shows is named in a soft note before the download. Invented words only.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload, readLeftNotes, setLeftNote } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import { formatSuitCourtAnswer } from './civilCourts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }],
})

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, docTypeId: 'second_appeal',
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

  it('stays quiet on an old draft without paperLayout 2', () => {
    const m = paper({ paperLayout: undefined, docAnswers: { questions_of_law: 'Invented answer that is unprinted.' } })
    expect(typedNotes(m)).toEqual([])
  })

  it('keys the note by the stable question id, never by the answer text, and keeps Leave it for a long answer', () => {
    const long = 'Invented words about the disputed reply '.repeat(12).trim()
    expect(long.length).toBeGreaterThan(400)
    const m = paper({
      docTypeId: 'replication',
      sections: {
        reply: section('reply', 'The reply answers the invented plaint.'),
        verification: section('verification', 'Verified at Invented Town.'),
      },
      docAnswers: { reply_being_answered: long },
    })
    const notes = notesBeforeDownload({ matter: m, document: 'replication', template: null, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')
    expect(notes.length).toBe(1)
    const note = notes[0]!
    expect(note.key).toContain('reply_being_answered')
    expect(note.key).not.toContain(long)
    expect(note.key.length).toBeLessThanOrEqual(300)
    expect(note.detail).toContain(long)
    expect(note.fingerprint).toMatch(/^[0-9a-f]{16}$/)
    const next = setLeftNote(m, note.key, note.fingerprint, true)
    const remaining = notesBeforeDownload({ matter: next, document: 'replication', template: null, left: readLeftNotes(next) })
      .filter((one) => one.kind === 'typed_answer_unprinted')
    expect(remaining).toEqual([])
  })

  it('ignores notes saved under the old answer-text key and drops a damaged long entry without breaking', () => {
    const answer = 'Invented answer that is unprinted.'
    const m = paper({ docAnswers: { questions_of_law: answer } })
    const oldKey = `typed_answer_unprinted|questions_of_law|-|Which questions of law arise for decision?|${answer}`
    const saved = { ...m, notesLeftBeforeDownload: [`${oldKey}\u001f0123456789abcdef`] }
    expect(typedNotes(saved).length).toBe(1)
    const tooLong = `typed_answer_unprinted|questions_of_law|-|${'x'.repeat(400)}`
    const damaged = { ...m, notesLeftBeforeDownload: [`${tooLong}\u001f0123456789abcdef`] }
    expect(readLeftNotes(damaged)).toEqual([])
    expect(typedNotes(damaged).length).toBe(1)
  })

  it('stays quiet when the cause title prints a chosen court answer', () => {
    const m = paper({
      docTypeId: 'injunction_application',
      sections: {
        brief_facts: section('brief_facts', 'The invented facts are stated.'),
        prima_facie_case: section('prima_facie_case', 'The invented prima facie case is stated.'),
        balance_of_convenience: section('balance_of_convenience', 'The invented balance is stated.'),
        irreparable_injury: section('irreparable_injury', 'The invented injury is stated.'),
        injunction_prayer: section('injunction_prayer', 'The invented relief is sought.'),
        application_affidavit: section('application_affidavit', 'The invented oath is stated.'),
      },
      docAnswers: { court: formatSuitCourtAnswer('family_court', '') },
    })
    const notes = notesBeforeDownload({ matter: m, document: 'injunction_application',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')
    expect(notes).toEqual([])
  })

  it('never shows the stored court marker in a note detail', () => {
    const m = paper({
      draftLanguage: 'hi',
      docTypeId: 'injunction_application',
      sections: {
        brief_facts: section('brief_facts', 'The invented facts are stated.'),
        prima_facie_case: section('prima_facie_case', 'The invented prima facie case is stated.'),
        balance_of_convenience: section('balance_of_convenience', 'The invented balance is stated.'),
        irreparable_injury: section('irreparable_injury', 'The invented injury is stated.'),
        injunction_prayer: section('injunction_prayer', 'The invented relief is sought.'),
        application_affidavit: section('application_affidavit', 'The invented oath is stated.'),
      },
      docAnswers: { court: formatSuitCourtAnswer('district_judge', '', 'Invented Town') },
    })
    const notes = notesBeforeDownload({ matter: m, document: 'injunction_application',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')
    for (const note of notes) expect(note.detail).not.toContain('suit-court:')
  })

  it('stays quiet on a Hindi draft whose cause title prints the court heading in Hindi', () => {
    const sections = {
      brief_facts: section('brief_facts', 'काल्पनिक तथ्य कहे गए हैं।'),
      prima_facie_case: section('prima_facie_case', 'काल्पनिक प्रथम दृष्टया केस कहा गया है।'),
      balance_of_convenience: section('balance_of_convenience', 'काल्पनिक सुविधा संतुलन कहा गया है।'),
      irreparable_injury: section('irreparable_injury', 'काल्पनिक अपूरणीय क्षति कही गई है।'),
      injunction_prayer: section('injunction_prayer', 'काल्पनिक राहत मांगी गई है।'),
      application_affidavit: section('application_affidavit', 'काल्पनिक शपथ कही गई है।'),
    }
    const chosen = paper({
      draftLanguage: 'hi',
      docTypeId: 'injunction_application',
      sections,
      docAnswers: { court: formatSuitCourtAnswer('district_judge', '', 'Invented Town') },
    })
    expect(notesBeforeDownload({ matter: chosen, document: 'injunction_application',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')).toEqual([])
    const legacy = paper({
      draftLanguage: 'hi',
      docTypeId: 'injunction_application',
      sections,
      docAnswers: { court: 'Family Court' },
    })
    expect(notesBeforeDownload({ matter: legacy, document: 'injunction_application',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, left: [] })
      .filter((note) => note.kind === 'typed_answer_unprinted')).toEqual([])
  })

  it('leaves out a yes or no answer the paper need not print', () => {
    const m = paper({ docAnswers: { appeal_late: 'Yes' } })
    expect(typedNotes(m)).toEqual([])
  })

  it('finds whole numbers and whole words only: day 7 is not found in day 17', () => {
    const m = paper({
      sections: { ...paper().sections,
        questions_of_law: section('questions_of_law', 'The notice was served on day 17 of the month.') },
      docAnswers: { questions_of_law: 'Day 7 of the notice' },
    })
    expect(typedNotes(m).length).toBe(1)
    const words = paper({
      sections: { ...paper().sections,
        questions_of_law: section('questions_of_law', 'The catalogue stands as the invented record.') },
      docAnswers: { questions_of_law: 'cat' },
    })
    expect(typedNotes(words).length).toBe(1)
  })
})
