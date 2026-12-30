// Piece N13. The notes an advocate is shown before the download: what, where, and a link to the place. Nothing here
// blocks a file that is free today, and nothing here changes a word of the text.
//
// The rule this file pins hardest is the last one: TEN COMPLETE MADE-UP PAPERS GIVE NO NOTE AT ALL. A check that
// shouts on a clean paper is worse than a check that stays quiet, so every kind of note is paired with a clean paper
// that must stay silent.
import { describe, expect, it } from 'vitest'
import type { Basis, ChronologyEntry, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { fold, notesBeforeDownload, readLeftNotes, readWrittenDate, setLeftNote, LEFT_NOTES_KEY } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { PAPER_CHOICES_KEY } from './paperChoices'
import { CASE_STALE_REASON } from './caseTypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'

const AT = '2099-01-01T00:00:00Z'

const para = (id: string, text: string, basis: Basis | null = null): Paragraph =>
  ({ id, text, factIds: [], basis })

const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] })

const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string,
  address: string | undefined = 'Zq 1, Invented Lane, Invented Town'): MatterBodyV1['parties'][number] =>
  ({ id, role, order, name, aliases: [], description: '', ...(address === undefined ? {} : { address }) })

const row = (id: string, date: string | null, dateText: string, event: string): ChronologyEntry =>
  ({ id, date, dateText, event, factIds: [], annexureId: null, quote: null, status: 'confirmed' })

// The filing date every paper is signed with, and the dates around it.
const FILING = '1 June 2026'

const DETAILS: NonNullable<MatterBodyV1['caseDetails']> = {
  court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 7', advocateName: 'Zq Invented Advocate',
  advocateEnrolment: 'ENR-7-7', counselFor: 'Zq Invented Side', deponent: 'Zorvan Quillfeather',
  place: 'Zq Invented Town', date: FILING,
}

// A complete petition: every part a petition normally has, a dated order in the facts, a licence that runs past the
// filing date, a list of dates in order, one petitioner and one respondent, both with an address.
const completeSections = (over: Partial<Partial<Record<SectionId, SectionDraft>>> = {})
  : MatterBodyV1['sections'] => ({
  synopsis: section('synopsis', [para('sy-1', 'The made-up licence should be restored.')]),
  facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed by the made-up authority.'),
    para('f-2', 'The licence No. 42 was valid till 31 December 2030.')]),
  grounds: section('grounds', [para('g-1', 'The said order is arbitrary and was passed without a hearing.')]),
  prayer: section('prayer', [para('pr-1', 'The made-up order may be quashed.')]),
  affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.', 'personal_knowledge')]),
  verification: section('verification', [para('v-1', 'I verify that the facts are true.',
    'personal_knowledge')]),
  ...over,
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ ...party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), age: '33',
    parentage: 'son of Invented Father' }, party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  facts: [], chronology: [row('c-1', '2021-04-12', '12 April 2021', 'The made-up order was passed.'),
    row('c-2', '2026-03-03', '3 March 2026', 'The matter was heard by the made-up authority.')],
  annexures: [], interview: [], sections: completeSections(), questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], caseDetails: { ...DETAILS }, ...over,
})

const notes = (m: MatterBodyV1, left: readonly string[] = [], document: DocumentId = 'petition') =>
  notesBeforeDownload({ matter: m, document, template: null, left })
const first = (list: readonly DownloadNote[], kind: string): DownloadNote | undefined =>
  list.find((note) => note.kind === kind)

describe('notesBeforeDownload: a complete paper says nothing', () => {
  it('gives no note for a complete petition', () => {
    expect(notes(matter())).toEqual([])
  })

  it('gives no note for ten complete made-up papers, in both date forms and both languages', () => {
    const forms = [
      { date: '12 April 2021', filing: '1 June 2026', heard: '3 March 2026' },
      { date: '12.04.2021', filing: '01.06.2026', heard: '03.03.2026' },
      { date: '12/04/2021', filing: '01/06/2026', heard: '03/03/2026' },
      { date: 'April 12, 2021', filing: 'June 1, 2026', heard: 'March 3, 2026' },
      { date: '12 अप्रैल 2021', filing: '1 जून 2026', heard: '3 मार्च 2026' },
      { date: '१२ अप्रैल २०२१', filing: '१ जून २०२६', heard: '३ मार्च २०२६' },
      { date: '2021-04-12', filing: '2026-06-01', heard: '2026-03-03' },
      { date: '12-04-2021', filing: '01-06-2026', heard: '03-03-2026' },
      { date: '12th April 2021', filing: '1st June 2026', heard: '3rd March 2026' },
      { date: '12.04.2021', filing: '1 June 2026', heard: '3 March 2026' },
    ]
    forms.forEach((form, at) => {
      const paper = matter({
        sections: completeSections({
          facts: section('facts', [para('f-1', `The order dated ${form.date} was passed by the made-up authority.`),
            para('f-2', 'The licence No. 42 was valid till 31 December 2030.')]),
        }),
        chronology: [row('c-1', '2021-04-12', form.date, 'The made-up order was passed.'),
          row('c-2', '2026-03-03', form.heard, 'The matter was heard by the made-up authority.')],
        caseDetails: { ...DETAILS, date: form.filing },
      })
      expect(notes(paper), `paper ${String(at + 1)} (${form.date})`).toEqual([])
    })
  })

  it('gives no note for a paper whose facts never name the order but whose list of dates does', () => {
    const paper = matter({
      sections: completeSections({
        facts: section('facts', [para('f-1', 'The made-up authority acted as the papers of the case show.')]),
      }),
    })
    expect(notes(paper)).toEqual([])
  })

  it('says nothing at all with no template, an unknown document type or a damaged body', () => {
    expect(() => notesBeforeDownload({ matter: matter(), document: 'made_up_type', template: null })).not.toThrow()
    expect(notesBeforeDownload({ matter: matter(), document: 'made_up_type', template: null })).toEqual([])
    const damaged = { ...matter(), parties: 'x', chronology: null, sections: null } as unknown as MatterBodyV1
    expect(() => notesBeforeDownload({ matter: damaged, document: 'petition', template: null })).not.toThrow()
  })
})

describe('notesBeforeDownload: a part a paper normally has that is empty', () => {
  it('names an empty verification, which the gate leaves silent, and the place it prints at', () => {
    const list = notes(matter({ sections: completeSections({ verification: section('verification', []) }) }))
    const note = first(list, 'part_missing')
    expect(note).toBeDefined()
    expect(note?.detail).toBe('verification')
    expect(note?.sectionId).toBe('verification')
    expect(note?.document).toBe('petition')
  })

  it('names a list of dates with no row to print', () => {
    const list = notes(matter({ chronology: [] }))
    const note = list.find((one) => one.kind === 'part_missing' && one.detail === 'list_of_dates')
    expect(note).toBeDefined()
    expect(note?.place).toBe('List of dates')
  })

  it('stays silent about the required sections the download gate already names', () => {
    const list = notes(matter({ sections: completeSections({ grounds: section('grounds', []) }) }))
    expect(list.filter((one) => one.kind === 'part_missing').map((one) => one.detail)).toEqual([])
  })

  it('never names a part the file does not carry at all: the stay has no verification of its own', () => {
    const stay = matter({ sections: { stay_application: section('stay_application', [para('sa-1', 'Stay may be granted.')]),
      stay_affidavit: section('stay_affidavit', [para('saf-1', 'I say so.', 'personal_knowledge')]) } })
    expect(notesBeforeDownload({ matter: stay, document: 'stay', template: null, left: [] })
      .filter((one) => one.kind === 'part_missing').map((one) => one.detail)).toEqual([])
  })
})

describe('notesBeforeDownload: a reference with no date and no number', () => {
  it('notes "the said order" where the paper never dates or numbers an order', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted as the papers of the case show.')]),
      grounds: section('grounds', [para('g-1', 'Preliminary submission.'),
        para('g-2', 'The said order is arbitrary.')]),
    }), chronology: [] })
    const list = notes(paper)
    const note = list.find((one) => one.kind === 'reference_undefined')
    expect(note).toBeDefined()
    expect(note?.place).toBe('Grounds, paragraph 2')
    expect(note?.detail).toBe('order')
    expect(note?.sectionId).toBe('grounds')
    expect(note?.itemId).toBe('g-2')
  })

  it('stays silent when the facts date the order, even paragraphs later', () => {
    const paper = matter({ sections: completeSections({
      grounds: section('grounds', [para('g-1', 'The said notice is arbitrary.'), para('g-2', 'The said order is void.')]),
    }) })
    // The facts hold "The order dated 12 April 2021 ...": the order is identified, the notice is not.
    const list = notes(paper)
    expect(list.filter((one) => one.kind === 'reference_undefined').map((one) => one.detail)).toEqual(['notice'])
  })

  it('notes a Hindi reference with no date and no number anywhere', () => {
    const paper = matter({
      sections: completeSections({
        facts: section('facts', [para('f-1', 'प्रश्नगत आदेश के आधार पर कार्रवाई हुई।')]),
        grounds: section('grounds', [para('g-1', 'उक्त आदेश मनमाना है।')]),
      }),
      chronology: [],
      draftLanguage: 'hi',
    })
    const list = notes(paper)
    expect(list.some((one) => one.kind === 'reference_undefined' && one.detail === 'order')).toBe(true)
  })

  it('stays silent when the order is dated only by the calendar date the list of dates prints', () => {
    const paper = {
      ...matter({ sections: completeSections({
        facts: section('facts', [para('f-1', 'The impugned order is without reason.')]),
      }), chronology: [row('c-1', '2030-01-02', '', 'The order was passed.')] }),
      [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_words' },
    } as MatterBodyV1
    expect(notes(paper).filter((one) => one.kind === 'reference_undefined')).toEqual([])
  })

  it('does not read a date beside in-order to or law & order as dating a decision', () => {
    for (const phrase of ['In-order to explain the delay', 'To keep law & order']) {
      const paper = matter({ sections: completeSections({
        facts: section('facts', [para('f-1', `${phrase}, the petitioner relies on the sale deed of 5 March 2030.`)]),
        grounds: section('grounds', [para('g-1', 'The impugned judgment is bad.')]),
      }), chronology: [] })
      expect(notes(paper).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail), phrase)
        .toEqual(['judgment'])
    }
  })
  it('does not read a date beside in order to, in order that, in order for or law and order as dating a decision', () => {
    for (const phrase of ['In order to explain the delay', 'In order that the delay be explained',
      'In order for the delay to be explained', 'For the law and order of the locality']) {
      const paper = matter({ sections: completeSections({
        facts: section('facts', [para('f-1', `${phrase}, the petitioner relies on the sale deed of 5 March 2030.`)]),
        grounds: section('grounds', [para('g-1', 'The impugned judgment is bad.')]),
      }), chronology: [] })
      expect(notes(paper).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail), phrase)
        .toEqual(['judgment'])
    }
  })
  it('does not read a date beside public order as dating a decision', () => {
    for (const phrase of ['To maintain public order', 'To preserve public order']) {
      const paper = matter({ sections: completeSections({
        facts: section('facts', [para('f-1', `${phrase}, the petitioner relies on the sale deed of 5 March 2030.`)]),
        grounds: section('grounds', [para('g-1', 'The impugned judgment is bad.')]),
      }), chronology: [] })
      expect(notes(paper).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail), phrase)
        .toEqual(['judgment'])
    }
  })
  it('stays silent when the date stands in the same paragraph', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-1', 'The said order dated 4 May 2022 is void.')]),
    }), chronology: [] })
    expect(notes(paper).filter((one) => one.kind === 'reference_undefined')).toEqual([])
  })

  it('stays silent when the same paragraph numbers the case', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-1', 'The said order in Case No. 11 of 2020 is void.')]),
    }), chronology: [] })
    expect(notes(paper).filter((one) => one.kind === 'reference_undefined')).toEqual([])
  })
})

describe('notesBeforeDownload: one date written in two forms', () => {
  it('notes the same date written two ways', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12.04.2021 was passed.'),
        para('f-2', 'The order of 12 April 2021 is challenged.')]),
    }), chronology: [row('c-1', '2021-04-12', '12 April 2021', 'The made-up order was passed.'),
      row('c-2', '2026-03-03', '3 March 2026', 'The matter was heard by the made-up authority.')] })
    const list = notes(paper)
    const note = list.find((one) => one.kind === 'date_two_forms')
    expect(note).toBeDefined()
    // The list of dates writes the date by name and the facts write it in numbers: the note stands at the first place
    // the second form is used, and the note says which two forms.
    expect(note?.place).toBe('Facts, paragraph 1')
    expect(note?.detail).toBe('names|numbers')
  })

  it('stays silent when the same date is written the same way twice', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12.04.2021 was passed.'),
        para('f-2', 'The order of 12.04.2021 is challenged.')]),
    }), chronology: [row('c-1', '2021-04-12', '12.04.2021', 'The made-up order was passed.')] })
    expect(notes(paper).filter((one) => one.kind === 'date_two_forms')).toEqual([])
  })

  it('stays silent when two different dates are written in two forms', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12.04.2021 was passed.'),
        para('f-2', 'The notice dated 3 May 2022 was served.')]),
    }), chronology: [row('c-1', '2021-04-12', '12.04.2021', 'The made-up order was passed.')] })
    expect(notes(paper).filter((one) => one.kind === 'date_two_forms')).toEqual([])
  })
})

describe('notesBeforeDownload: a date that cannot be right', () => {
  it('notes a list of dates out of order, at the row that breaks it', () => {
    const paper = matter({ chronology: [
      row('c-1', '2021-04-12', '12 April 2021', 'The order was passed.'),
      row('c-2', '2019-01-05', '5 January 2019', 'The licence was issued.'),
      row('c-3', '2026-03-03', '3 March 2026', 'The matter was heard.'),
    ] })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('List of dates, row 2')
    expect(note?.detail).toBe('list_out_of_order')
  })

  it('uses the stored date of a list row when its written date cannot be read', () => {
    const paper = matter({ chronology: [
      row('c-1', '2021-04-12', '12 April 2021', 'The order was passed.'),
      row('c-2', '2019-01-05', 'in or about January 2019', 'The licence was issued.'),
    ] })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('List of dates, row 2')
    expect(note?.detail).toBe('list_out_of_order')
  })

  it('notes a list of dates row dated after the filing date', () => {
    const paper = matter({ chronology: [
      row('c-1', '2021-04-12', '12 April 2021', 'The order was passed.'),
      row('c-2', '2026-08-09', '9 August 2026', 'The matter was heard.'),
    ] })
    expect(notes(paper).some((one) => one.kind === 'date_order' && one.detail === 'list_after_filing')).toBe(true)
  })

  it('notes the order being challenged dated after the filing date', () => {
    const paper = matter({ impugnedOrder: { text: 'Zq made-up order text.', date: '2026-07-07', authority: 'Zq', reference: 'No. 7' } })
    expect(notes(paper).some((one) => one.kind === 'date_order' && one.detail === 'order_after_filing')).toBe(true)
  })

  it('stays silent when the order under challenge is before the filing date', () => {
    const paper = matter({ impugnedOrder: { text: 'Zq made-up order text.', date: '2021-04-12', authority: 'Zq', reference: 'No. 7' } })
    expect(notes(paper).filter((one) => one.kind === 'date_order')).toEqual([])
  })

  it('notes a licence said to be valid till a day before the filing date', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
        para('f-2', 'The licence No. 42 is valid till 12.03.2026.')]),
    }) })
    expect(notes(paper).some((one) => one.kind === 'date_order' && one.detail === 'valid_ended')).toBe(true)
  })

  it('stays silent about a licence that expired before the filing date, said in the past', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
        para('f-2', 'The licence No. 42 was valid till 12.03.2026 and was not renewed.')]),
    }) })
    expect(notes(paper).filter((one) => one.kind === 'date_order')).toEqual([])
  })

  it('stays silent when no filing date is written', () => {
    const paper = matter({ caseDetails: { ...DETAILS, date: '' } })
    expect(notesBeforeDownload({ matter: paper, document: 'petition', template: null, left: [] })
      .filter((one) => one.kind === 'date_order')).toEqual([])
  })

  it('says nothing about a date only when the filing date is a date it can read', () => {
    const paper = matter({ caseDetails: { ...DETAILS, date: 'the day the file is signed' } })
    expect(notesBeforeDownload({ matter: paper, document: 'petition', template: null, left: [] })
      .filter((one) => one.kind === 'date_order')).toEqual([])
  })
})

describe('notesBeforeDownload: Devanagari digits in a written date', () => {
  it('reads a written date in Devanagari digits as the same date in Latin digits', () => {
    expect(fold('११.०१.२०३०')).toBe('11.01.2030')
    expect(readWrittenDate('११.०१.२०३०')).toBe('2030-01-11')
  })

  it('notes a list of dates row dated only in Devanagari digits after the filing date', () => {
    const paper = matter({ chronology: [row('c-1', null, '१५.०१.२०३०', 'The matter was heard.')] })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('List of dates, row 1')
    expect(note?.detail).toBe('list_after_filing')
  })

  it('notes a list of dates row after a filing date written in Devanagari digits', () => {
    const paper = matter({ caseDetails: { ...DETAILS, date: '११.०१.२०३०' },
      chronology: [row('c-1', '2030-01-15', '१५.०१.२०३०', 'The matter was heard.')] })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('List of dates, row 1')
    expect(note?.detail).toBe('list_after_filing')
  })

  it('reads no date out of a number whose leading digit is in another script', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order of 2 April 2021 is challenged.'),
        para('f-2', 'The order dated ১2.04.2021 was passed.')]),
    }) })
    expect(notes(paper).filter((one) => one.kind === 'date_two_forms')).toEqual([])
    const hearing = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
        para('f-2', 'The hearing was held on ১1.06.2030.')]),
    }) })
    expect(notes(hearing).filter((one) => one.kind === 'date_order')).toEqual([])
  })

  it('reads a written date that carries a Hindi era word', () => {
    const paper = matter({ caseDetails: { ...DETAILS, date: '१ जून सन् २०२६' },
      sections: completeSections({
        facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
          para('f-2', 'The hearing was held on १५.०१.२०३०.')]),
      }) })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('Facts, paragraph 2')
    expect(note?.detail).toBe('hearing_after_filing')
  })

  it('notes the same date in two forms where one form is written in Devanagari digits', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12.04.2021 was passed.'),
        para('f-2', 'The order of १२ अप्रैल २०२१ is challenged.')]),
    }), chronology: [] })
    const note = notes(paper).find((one) => one.kind === 'date_two_forms')
    expect(note?.place).toBe('Facts, paragraph 2')
    expect(note?.detail).toBe('numbers|names')
  })

  it('notes a list of dates row out of order when the rows are written in Devanagari digits', () => {
    const paper = matter({ caseDetails: { ...DETAILS, date: '1 June 2031' }, chronology: [
      row('c-1', '2030-01-15', '१५.०१.२०३०', 'The order was passed.'),
      row('c-2', '2030-01-10', '१०.०१.२०३०', 'The licence was issued.'),
    ] })
    const note = first(notes(paper), 'date_order')
    expect(note?.place).toBe('List of dates, row 2')
    expect(note?.detail).toBe('list_out_of_order')
  })
})

describe('notesBeforeDownload: one petitioner and the word petitioners', () => {
  it('notes "petitioners" where the draft has one petitioner', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
        para('f-2', 'The petitioners have no other remedy.')]),
    }) })
    const note = notes(paper).find((one) => one.kind === 'party_count')
    expect(note?.place).toBe('Facts, paragraph 2')
    expect(note?.detail).toBe('one_petitioner')
  })

  it('stays silent about "petitioners" where the draft has two petitioners', () => {
    const paper = matter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'petitioner', 2, 'Mirel Tandakar'),
        party('p-3', 'respondent', 3, 'Harn Vellin')],
      sections: completeSections({
        facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
          para('f-2', 'The petitioners have no other remedy.')]),
      }),
    })
    expect(notes(paper).filter((one) => one.kind === 'party_count')).toEqual([])
  })

  it('notes "the petitioner" where the draft has two petitioners, but not "petitioner No. 2"', () => {
    const withPlain = matter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'petitioner', 2, 'Mirel Tandakar'),
        party('p-3', 'respondent', 3, 'Harn Vellin')],
      sections: completeSections({
        facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
          para('f-2', 'The petitioner has no other remedy.')]),
      }),
    })
    expect(notes(withPlain).some((one) => one.kind === 'party_count' && one.detail === 'many_petitioners')).toBe(true)
    const withNumber = matter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'petitioner', 2, 'Mirel Tandakar'),
        party('p-3', 'respondent', 3, 'Harn Vellin')],
      sections: completeSections({
        facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
          para('f-2', 'The petitioner No. 2 has no other remedy.')]),
      }),
    })
    expect(notes(withNumber).filter((one) => one.kind === 'party_count')).toEqual([])
  })

  it('notes the Hindi plural where there is one petitioner', () => {
    const paper = matter({
      sections: completeSections({
        facts: section('facts', [para('f-1', 'प्रश्नगत आदेश दिनांक 12 अप्रैल 2021 को पारित हुआ।'),
          para('f-2', 'याचिकाकर्तागण के पास कोई अन्य उपाय नहीं है।')]),
      }),
      draftLanguage: 'hi',
    })
    expect(notes(paper).some((one) => one.kind === 'party_count' && one.detail === 'one_petitioner')).toBe(true)
  })
})

describe('notesBeforeDownload: a party with no address', () => {
  const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  const onPaper = (m: MatterBodyV1, document: DocumentId = 'petition') =>
    notesBeforeDownload({ matter: m, document, template: template(), left: [] })
  const withDescription = (p: MatterBodyV1['parties'][number], description: string) => ({ ...p, description })

  it('notes each printed party whose register entry holds no address, one row each, on a paper that prints addresses', () => {
    const paper = matter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather', ''), party('p-2', 'respondent', 2, 'Mirel Tandakar',
        '  ')],
    })
    const list = onPaper(paper).filter((one) => one.kind === 'party_address')
    expect(list.map((one) => one.place)).toEqual(['Party register, row 1', 'Party register, row 2'])
    expect(list.map((one) => one.itemId)).toEqual(['p-1', 'p-2'])
  })

  it('stays silent when every party has an address', () => {
    expect(notes(matter()).filter((one) => one.kind === 'party_address')).toEqual([])
  })

  it('never notes a hidden word or a role the file does not print', () => {
    const paper = matter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar'),
        { id: 'w-1', role: 'other_person', order: 3, name: 'Hiddenmade Name', aliases: [], description: '', hidden: true },
        party('p-3', 'deponent', 4, 'Zorvan Quillfeather')],
    })
    expect(notes(paper).filter((one) => one.kind === 'party_address')).toEqual([])
  })

  it('gives no address note at all for a paper that prints no addresses', () => {
    const paper = matter({
      docTypeId: 'counter_affidavit',
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather', ''),
        party('p-2', 'respondent', 2, 'Mirel Tandakar', '')],
    })
    for (const document of ['counter_affidavit', 'writ_rejoinder_affidavit', 'misc_application', 'replication'] as const) {
      expect(onPaper(paper, document).filter((one) => one.kind === 'party_address'), document).toEqual([])
    }
  })

  it('gives no address note for an office or the State described through, द्वारा or a place', () => {
    const paper = matter({
      parties: [
        party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        withDescription(party('p-2', 'respondent', 2, 'Union of India', ''),
          'through Principal Secretary, Basic Education, Civil Secretariat, Lucknow'),
        withDescription(party('p-3', 'respondent', 3, 'State of U.P.', ''),
          'मुख्य सचिव, शिक्षा विभाग द्वारा'),
        withDescription(party('p-4', 'respondent', 4, 'Invented Board', ''),
          'Office at Civil Secretariat, Lucknow'),
        withDescription(party('p-5', 'respondent', 5, 'Invented Nigam', ''), 'District Magistrate, Lucknow'),
        party('p-6', 'respondent', 6, 'Mirel Tandakar', ''),
      ],
    })
    const list = onPaper(paper).filter((one) => one.kind === 'party_address')
    expect(list.map((one) => one.itemId)).toEqual(['p-6'])
  })

  it('reads one description with one rule: addresses, offices, and non-addresses, English and Hindi', () => {
    // 40 lines: a place word, a UP district or a big city, an office gone through, and the many non-addresses.
    const table: readonly (readonly [string, boolean])[] = [
      ['Village Rampur', true], ['Mohalla Sarai', true], ['House No. 12', true], ['R/o Rampur', true],
      ['resident of Rampur', true], ['District Sitapur', true], ['Tehsil Sadar', true],
      ['P.O. Rampur', true], ['P.S. Kotwali', true], ['12 Gandhi Road', true], ['Lajpat Nagar', true],
      ['Rajiv Colony', true], ['Shiv Vihar', true], ['PIN 201301', true], ['Sitapur', true], ['Jhansi', true],
      ['Lucknow', true], ['Delhi', true], ['Mumbai', true], ['Bengaluru', true],
      ['Through its Principal Secretary', true], ['THROUGH ITS SECRETARY', true],
      ['through Principal Secretary, Basic Education, Civil Secretariat, Lucknow', true],
      ['प्रमुख सचिव के माध्यम से', true], ['जरिये प्रमुख सचिव', true], ['मुख्य सचिव द्वारा', true],
      ['निवासी रामपुर', true], ['ग्राम रामपुर', true], ['मोहल्ला सराय', true], ['जिला सीतापुर', true],
      ['तहसील सदर', true], ['थाना कोतवाली', true], ['पोस्ट रामपुर', true],
      ['Aged about 40 years, Advocate', false], ['Son of Ozra Quillfeather, Farmer', false],
      ['Director, Finance', false], ['at present unemployed', false], ['Road contractor', false],
      ['पुत्र ओज़रा, कृषक', false], ['Employee No. 456789', false],
    ]
    expect(table).toHaveLength(40)
    for (const [description, holds] of table) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(!holds)
    }
  })

  it('still asks for an address when the place word is only part of a designation, a relation or a degree', () => {
    for (const description of ['House Officer', 'Extension Officer', 'Near Relative', 'District Cooperative Bank',
      'जिला सहकारी बैंक', 'पोस्ट डॉक्टरेट']) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(true)
    }
  })

  it('counts opposite and behind a named landmark as a place, like near', () => {
    for (const description of ['Opposite Zorvan Temple', 'Behind Zorvan Temple', 'Near Zorvan Stand']) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(false)
    }
  })

  it('counts bare cities from the shared list of UP district towns and Indian capitals and High Court seats', () => {
    for (const description of ['Bikaner', 'Haridwar', 'Cuttack', 'Nainital', 'बीकानेर', 'हरिद्वार', 'नैनीताल']) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(false)
    }
  })

  it('reads an English Post Office as a place, like the Hindi one', () => {
    for (const description of ['Post Office, Zorvanpur', 'Post Office Zorvanpur']) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(false)
    }
  })

  it('counts common address words, English and Hindi, as a place in a description', () => {
    const table = ['Civil Lines', 'Zorvan Chauraha', 'Qasba Zorvanpur', 'Indira Purwa', 'गांधी चौराहा', 'सिविल लाइन्स',
      'Zorvan Tiraha', 'Mohan Kheda', 'Zorvan Kasba', 'Mohan Katra', 'Sadar Cantt', 'Zorvan Extension']
    for (const description of table) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(false)
    }
  })

  it('counts every place word with a word or number, any case, and refuses a designation or a degree', () => {
    const table: readonly (readonly [string, boolean])[] = [
      ['12, GANDHI ROAD', true], ['12, Gandhi Marg', true], ['Plot 5, River Enclave', true],
      ['Ram Chowk', true], ['Near Bus Stand', true], ['12, gandhi road', true], ['12 gandhi lane', true],
      ['5, river path', true], ['7, shiv puram', true], ['9, nehru bazar', true], ['4, sadar ganj', true],
      ['गांधी मार्ग', true], ['12, गांधी रोड', true], ['राम चौक', true], ['शिव नगर', true],
      ['पोस्ट ग्रेजुएट', false], ['District Basic Education Officer', false],
    ]
    expect(table).toHaveLength(17)
    for (const [description, holds] of table) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(!holds)
    }
  })

  it('reads a dotless Vill as a village', () => {
    for (const description of ['Vill Zorvan', 'Vill. Zorvan']) {
      const paper = matter({
        parties: [
          party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
          withDescription(party('p-2', 'respondent', 2, 'Mirel Tandakar', ''), description),
        ],
      })
      const noted = onPaper(paper).filter((one) => one.kind === 'party_address').map((one) => one.itemId)
      expect(noted.includes('p-2'), description).toBe(false)
    }
  })
})

describe('notesBeforeDownload: leave it, until the text changes', () => {
  it('does not give back a note that was left, and gives it back when the paragraph changes', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-1', 'The said order is arbitrary.')]),
    }), chronology: [] })
    const open = notes(paper)
    const note = open.find((one) => one.kind === 'reference_undefined')
    expect(note).toBeDefined()
    const left = setLeftNote(paper, note!.key, note!.fingerprint, true)
    expect(readLeftNotes(left)).toHaveLength(1)
    expect(notes(left, readLeftNotes(left)).filter((one) => one.kind === 'reference_undefined')).toEqual([])
    // The text changes by one word: the record lapses and the note comes back.
    const changed = { ...left, sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-1', 'The said order is plainly arbitrary.')]),
    }) }
    expect(notes(changed, readLeftNotes(changed)).some((one) => one.kind === 'reference_undefined')).toBe(true)
  })

  it('forgets a record that is given back, and keeps no empty field on the draft', () => {
    const paper = matter()
    const left = setLeftNote(paper, 'a-made-up-key', '0123456789abcdef', true)
    const back = setLeftNote(left, 'a-made-up-key', '0123456789abcdef', false)
    expect(readLeftNotes(back)).toEqual([])
    expect(Object.hasOwn(back, LEFT_NOTES_KEY)).toBe(false)
    expect(Object.keys(paper).includes(LEFT_NOTES_KEY)).toBe(false)
  })

  it('drops a damaged record and never blocks opening', () => {
    const damaged = { ...matter(), [LEFT_NOTES_KEY]: ['no separator here', 42, null, { key: 'x' },
      'a-made-up-key', 'key\u001fnot-a-fingerprint'] } as unknown as MatterBodyV1
    expect(readLeftNotes(damaged)).toEqual([])
    expect(() => notes(damaged, readLeftNotes(damaged))).not.toThrow()
  })

  it('keeps a record of another note when one is given back', () => {
    let body = setLeftNote(matter(), 'key-one', '0123456789abcdef', true)
    body = setLeftNote(body, 'key-two', 'fedcba9876543210', true)
    body = setLeftNote(body, 'key-one', '0123456789abcdef', false)
    expect(readLeftNotes(body)).toEqual(['key-two\u001ffedcba9876543210'])
  })
})

describe('notesBeforeDownload: a note whose key holds other signs can be left', () => {
  it('leaves a stale section whose reason holds a colon, and keeps it left', () => {
    const paper = matter({ sections: completeSections({
      facts: { ...section('facts', [para('f-1', 'The made-up authority acted.')]),
        status: 'stale', staleBecause: CASE_STALE_REASON },
    }), chronology: [] })
    const note = notes(paper).find((one) => one.kind === 'section_stale')
    expect(note).toBeDefined()
    expect(note!.key).toContain(':')
    const left = setLeftNote(paper, note!.key, note!.fingerprint, true)
    expect(notes(left, readLeftNotes(left)).filter((one) => one.kind === 'section_stale')).toEqual([])
  })

  it('leaves keys holding commas, brackets and Hindi letters', () => {
    const key = 'section_stale|facts|-|कारण, [नाम]: बदला गया'
    const left = setLeftNote(matter(), key, '0123456789abcdef', true)
    expect(readLeftNotes(left)).toEqual([`${key}\u001f0123456789abcdef`])
  })

  it('keeps reading a key stored in the old form', () => {
    const stored = { ...matter(), [LEFT_NOTES_KEY]: ['section_stale|facts|-|a fact changed\u001f0123456789abcdef'] } as unknown as MatterBodyV1
    expect(readLeftNotes(stored)).toEqual(['section_stale|facts|-|a fact changed\u001f0123456789abcdef'])
    const back = setLeftNote(stored, 'section_stale|facts|-|a fact changed', '0123456789abcdef', false)
    expect(readLeftNotes(back)).toEqual([])
  })

  it('refuses control characters and newlines, and keeps a length limit', () => {
    for (const bad of ['bad\nkey', 'bad\rkey', 'bad\tkey', 'bad\u001fkey', 'bad\u0000key']) {
      const left = setLeftNote(matter(), bad, '0123456789abcdef', true)
      expect(readLeftNotes(left)).toEqual([])
    }
    expect(readLeftNotes(setLeftNote(matter(), 'a'.repeat(300), '0123456789abcdef', true))).toHaveLength(1)
    expect(readLeftNotes(setLeftNote(matter(), 'a'.repeat(301), '0123456789abcdef', true))).toEqual([])
  })
})

describe('notesBeforeDownload: edges a hostile paper finds', () => {
  it('reads no date out of a day the month does not hold, and gives no note about it', () => {
    const paper = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The order dated 31.02.2026 was passed.'),
        para('f-2', 'The order of 31 February 2026 is challenged.')]),
    }), chronology: [] })
    expect(notes(paper).filter((one) => one.kind === 'date_two_forms' || one.kind === 'date_order')).toEqual([])
  })

  it('gives one note for a place, not one for every column the file prints of it', () => {
    const paper = matter({
      sections: completeSections({ facts: section('facts', [para('f-1', 'The made-up authority acted.')]) }),
      chronology: [row('c-1', null, 'no date written', 'The order was passed on 12.04.2021.'),
        row('c-2', null, 'no date written', 'The order was passed on 12 April 2021.')],
    })
    // Two rows, each printing its event: the same date in two forms is reported once per place it stands at.
    const forms = notes(paper).filter((one) => one.kind === 'date_two_forms')
    expect(forms.map((one) => one.place)).toEqual(['List of dates, row 2'])
  })

  it('keeps the same name for a note whose text changed, and another fingerprint', () => {
    const one = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-9', 'The said order is arbitrary.')]),
    }), chronology: [] })
    const two = matter({ sections: completeSections({
      facts: section('facts', [para('f-1', 'The made-up authority acted.')]),
      grounds: section('grounds', [para('g-9', 'The said order is plainly arbitrary.')]),
    }), chronology: [] })
    const first = notes(one).find((note) => note.kind === 'reference_undefined')
    const second = notes(two).find((note) => note.kind === 'reference_undefined')
    expect(first?.key).toBe(second?.key)
    expect(first?.fingerprint).not.toBe(second?.fingerprint)
  })

  it('reads a Hindi date in Devanagari digits and a Hindi paper still gives no note for it', () => {
    const paper = matter({
      sections: completeSections({
        facts: section('facts', [para('f-1', 'प्रश्नगत आदेश दिनांक १२ अप्रैल २०२१ को पारित हुआ।')]),
        grounds: section('grounds', [para('g-1', 'प्रश्नगत आदेश मनमाना है।')]),
      }),
      chronology: [row('c-1', '2021-04-12', '१२ अप्रैल २०२१', 'प्रश्नगत आदेश पारित हुआ।')],
      caseDetails: { ...DETAILS, date: '१ जून २०२६' },
      draftLanguage: 'hi',
    })
    expect(notes(paper)).toEqual([])
  })
})