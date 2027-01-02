import { describe, expect, it } from 'vitest'
import { deponentEntry, deponentOnRegisterFor, earlierPetitionAnswerPrinted, earlierPetitionChoice, earlierPetitionNoneConflict, earlierPetitionNoneConflictDetail, earlierPetitionNothingStated, earlierPetitionQuestion, earlierPetitionRefsPrinted, earlierPetitionStatement } from './filingChoices'
import { definitionFor } from './buildDocument'
import type { InterviewAnswer, MatterBodyV1, Party } from './matter'

const written = (answer: string): InterviewAnswer[] =>
  [{ key: 'earlier_proceedings', answer, notApplicable: false, answeredAt: '2026-01-01T00:00:00.000Z' as InterviewAnswer['answeredAt'] }]

const party = (id: string, role: Party['role'], order: number, name: string): Party => ({ id, role, order, name, aliases: [], description: '' })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

describe('earlierPetitionChoice', () => {
  it.each([
    [undefined, null], ['', null], ['yes', null], ['NONE_FILED', null], [' none_filed', null],
    ['none_filed', 'none_filed'], ['filed', 'filed'],
  ])('reads %j as %j', (stored, wanted) => {
    expect(earlierPetitionChoice(matter({ caseDetails: stored === undefined ? {} : { earlierPetition: stored } }))).toBe(wanted)
  })
  it('reads a matter without case details as no choice', () => {
    expect(earlierPetitionChoice(matter())).toBeNull()
  })
})

describe('earlierPetitionStatement', () => {
  const answer = { key: 'earlier_proceedings' as const,
    answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false, answeredAt: '2026-01-05T09:00:00.000Z' }

  // Decision: with none_filed chosen, any written answer that is not itself a plain no is a conflict: neither
  // line prints and the existing conflict warning stands.
  it('calls none_filed with a written sentence answer a conflict, with no recorded case', () => {
    const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer] })
    expect(earlierPetitionStatement(m)).toBe('conflict')
  })

  it('still calls none_filed a conflict when an earlier case is recorded', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented Writ Petition No. 701 of 2021'] })
    expect(earlierPetitionStatement(m)).toBe('conflict')
  })

  // Decision: a written answer sets none_filed only when the whole answer is one of the fixed short list; a
  // sentence is left open.
  it('leaves a written sentence answer unread when the choice was not made', () => {
    expect(earlierPetitionStatement(matter({ paperLayout: 2, interview: [answer] }))).toBe('unset')
  })

  it('leaves a written Hindi sentence answer unread when the choice was not made', () => {
    const hindi = { ...answer, answer: 'इस आदेश को किसी पूर्व कार्यवाही में चुनौती नहीं दी गई है।' }
    expect(earlierPetitionStatement(matter({ paperLayout: 2, interview: [hindi] }))).toBe('unset')
  })

  it('leaves an affirmative written answer unanswered without a filed choice', () => {
    const yes = { ...answer, answer: 'Yes, the order was challenged in an earlier proceeding.' }
    expect(earlierPetitionStatement(matter({ interview: [yes] }))).toBe('unset')
  })

  it.each([
    'An earlier writ petition is pending before the Invented High Court and the order has not been challenged there.',
    'An earlier petition was filed in 2024 and dismissed as withdrawn but the order has not been challenged since.',
    'A petition under Article 226 is pending and the order has not been challenged.',
    'The order has not been challenged. An earlier petition is pending before the Invented High Court.',
    'The order has not been challenged. An earlier petition was filed before the Invented High Court.',
    'एक पूर्व याचिका उच्च न्यायालय में लंबित है और आदेश को चुनौती नहीं दी गई है।',
    'आदेश को चुनौती नहीं दी गई. एक पूर्व याचिका उच्च न्यायालय में लंबित है.',
  ])('leaves a pending or filed petition with a not-challenged clause unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })

  it.each([
    'The order was challenged in Invented W.P. No. 9 of 2025, which was dismissed on 1 April 2025; it has not been challenged since.',
    'No, the order was challenged in Invented W.P. No. 9 of 2025.',
    'नहीं, इस आदेश को पूर्व याचिका संख्या 9/2025 में चुनौती दी गई है।',
    'An earlier petition was filed in 2024 and dismissed as withdrawn; the order has not been challenged since.',
  ])('leaves an answer with an affirmative part unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })

  it.each([
    'No, the petitioner moved Invented W.P. No. 9 of 2025 against the order.',
    'नहीं, इस आदेश के विरुद्ध पूर्व याचिका दाखिल की गई है।',
    'No — the order was challenged in Invented W.P. No. 9 of 2025.',
  ])('leaves an answer that opens with No but states a filing unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })

  it.each([
    'No earlier petition was filed, but the earlier petition is pending before the High Court.',
    'No earlier petition was filed by the petitioner, and the petitioner is pursuing Invented W.P. No. 9 of 2025 against the order.',
    'No earlier petition was filed; the petitioner went to the High Court in Invented W.P. No. 9 of 2025.',
    'नहीं, कोई पूर्व याचिका दाखिल नहीं हुई, परंतु Invented W.P. No. 9 of 2025 लंबित है।',
    'No earlier petition was filed, but an earlier petition against the order is pending in Invented W.P. No. 9 of 2025.',
  ])('leaves an answer that adds words after a negative phrase unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })

  it.each([
    'No', 'No.', 'None', 'None filed', 'Nil', 'नहीं', 'नहीं।', 'कोई नहीं',
  ])('opens a question and keeps the declaration of before for a plain no typed when the choice was not made: %j', (text) => {
    const m = matter({ paperLayout: 2, interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('none_filed')
    expect(earlierPetitionQuestion(m)).toBe(true)
    expect(earlierPetitionAnswerPrinted(m)).toBe(false)
    expect(earlierPetitionNothingStated(m)).toBe(false)
    // A recorded earlier case: nothing is declared, and the bare no does not print.
    const recorded = { ...m, earlierProceedingRefs: ['Invented W.P. No. 9 of 2025'] }
    expect(earlierPetitionStatement(recorded)).toBe('unset')
    expect(earlierPetitionAnswerPrinted(recorded)).toBe(false)
    // No to the question: nothing is declared, nothing prints, and the checks can say so.
    const off = { ...m, caseDetails: { earlierQuestionDismissed: text } }
    expect(earlierPetitionStatement(off)).toBe('unset')
    expect(earlierPetitionAnswerPrinted(off)).toBe(false)
    expect(earlierPetitionNothingStated(off)).toBe(true)
  })

  it('keeps the question away after No for the same typed answer, and brings it back when the answer changes', () => {
    const m = matter({ paperLayout: 2, interview: [{ ...answer, answer: 'No' }],
      caseDetails: { earlierQuestionDismissed: 'No' } })
    expect(earlierPetitionQuestion(m)).toBe(false)
    const changed = matter({ paperLayout: 2, interview: [{ ...answer, answer: 'None' }],
      caseDetails: { earlierQuestionDismissed: 'No' } })
    expect(earlierPetitionQuestion(changed)).toBe(true)
  })

  it('keeps a recorded earlier case and a written no answer as unset, not a conflict', () => {
    const m = matter({ interview: [answer], earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })
})

describe('deponentEntry', () => {
  const m = matter({ parties: [party('p1', 'petitioner', 1, 'Rovan Selk'), party('d1', 'deponent', 1, ' Rovan Selk '),
    party('p2', 'petitioner', 2, 'Mirel Tandakar')] })
  it('prefers the deponent entry of that name, then register order', () => {
    expect(deponentEntry(m, 'Rovan Selk')?.id).toBe('d1')
    expect(deponentEntry(m, ' Mirel Tandakar ')?.id).toBe('p2')
  })
  it('finds nothing for no name or another name', () => {
    for (const name of [null, undefined, '', '   ', 'Zorvan Quillfeather', 'rovan selk']) expect(deponentEntry(m, name)).toBeNull()
  })
})

describe('deponentOnRegisterFor', () => {
  const definition = definitionFor('injunction_application')
  const partyWith = (id: string, role: Party['role'], order: number, name: string, roleChosen?: false): Party =>
    ({ ...party(id, role, order, name), ...(roleChosen === undefined ? {} : { roleChosen }) })

  it('leaves out a petitioner whose role is not chosen', () => {
    const m = matter({ parties: [partyWith('p1', 'petitioner', 1, 'Zorvan Quillfeather', false),
      partyWith('r1', 'respondent', 1, 'Mirel Tandakar')] })
    expect(deponentOnRegisterFor(m, definition)).toBeNull()
  })

  it('takes the one chosen petitioner when another petitioner has no role chosen', () => {
    const m = matter({ parties: [partyWith('p1', 'petitioner', 1, 'Zorvan Quillfeather', false),
      partyWith('p2', 'petitioner', 2, 'Kavren Solwick'), partyWith('r1', 'respondent', 1, 'Mirel Tandakar')] })
    expect(deponentOnRegisterFor(m, definition)?.id).toBe('p2')
  })

  it('takes the sole petitioner as the deponent of a stay vacation application', () => {
    const stayVacation = definitionFor('interim_order_application')
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r1', 'respondent', 2, 'Mirel Tandakar')] })
    expect(deponentOnRegisterFor(m, stayVacation)?.name).toBe('Zorvan Quillfeather')
  })
})

describe('earlierPetitionChoice: a written answer on a new draft', () => {
  const asked = (answer: string): MatterBodyV1 => matter({ paperLayout: 2, interview: written(answer) })

  it.each([
    ['No', null],
    ['No.', null],
    ['नहीं', null],
    ['No, an earlier petition is pending', null],
    ['No — it was filed and dismissed', null],
  ])('never reads a new draft\'s written %j as a choice: %j', (answer, wanted) => {
    expect(earlierPetitionChoice(asked(answer))).toBe(wanted)
  })

  it('turns the stored none_filed choice (Yes, print it) into the declaration once, hiding the typed plain no', () => {
    const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: written('No') })
    expect(earlierPetitionStatement(m)).toBe('none_filed')
    expect(earlierPetitionAnswerPrinted(m)).toBe(false)
    expect(earlierPetitionQuestion(m)).toBe(false)
    expect(earlierPetitionNoneConflict(m)).toBe(false)
  })

  it('stops a stored none_filed choice against a recorded earlier case, and releases it when the case is removed', () => {
    const stopped = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'] })
    expect(earlierPetitionStatement(stopped)).toBe('conflict')
    expect(earlierPetitionNoneConflict(stopped)).toBe(true)
    const released = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' } })
    expect(earlierPetitionStatement(released)).toBe('none_filed')
    expect(earlierPetitionNoneConflict(released)).toBe(false)
    expect(earlierPetitionRefsPrinted(released)).toEqual([])
  })

  it('stops a stored none_filed choice against a written answer that says more than a plain no', () => {
    const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: written('Invented W.P. No. 12 of 2020 was dismissed') })
    expect(earlierPetitionStatement(m)).toBe('conflict')
    expect(earlierPetitionNoneConflict(m)).toBe(true)
  })

  it('names the two causes of the none_filed stop apart, and the Brief answer first when both are there', () => {
    const recorded = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'] })
    expect(earlierPetitionNoneConflictDetail(recorded)).toBe('conflict_none_record')
    const fuller = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: written('Invented W.P. No. 12 of 2020 was dismissed') })
    expect(earlierPetitionNoneConflictDetail(fuller)).toBe('conflict_none')
    const both = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'],
      interview: written('Invented W.P. No. 12 of 2020 was dismissed') })
    expect(earlierPetitionNoneConflictDetail(both)).toBe('conflict_none')
    // A plain no typed beside a recorded earlier case is the recorded case alone.
    const plainWithRecord = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'], interview: written('No') })
    expect(earlierPetitionNoneConflictDetail(plainWithRecord)).toBe('conflict_none_record')
    // The other way round: filed is stored and the answer is a bare no, with or without a recorded case.
    const filedNo = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'filed' }, interview: written('No') })
    expect(earlierPetitionNoneConflictDetail(filedNo)).toBe('conflict_filed_no')
    expect(earlierPetitionNoneConflictDetail({ ...filedNo, earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'] })).toBe('conflict_filed_no')
    expect(earlierPetitionNoneConflictDetail({ ...filedNo, paperLayout: 1 })).toBeNull()
    // No stop: nothing to name.
    expect(earlierPetitionNoneConflictDetail(matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: written('No') }))).toBeNull()
    expect(earlierPetitionNoneConflictDetail(matter({ paperLayout: 2 }))).toBeNull()
  })

  it('leaves filed with typed details as it was', () => {
    const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'], interview: written('Invented W.P. No. 12 of 2024 was dismissed.') })
    expect(earlierPetitionStatement(m)).toBe('filed')
    expect(earlierPetitionAnswerPrinted(m)).toBe(true)
    expect(earlierPetitionQuestion(m)).toBe(false)
    expect(earlierPetitionNoneConflict(m)).toBe(false)
  })

  it('asks nothing for a typed answer with more words than a plain no', () => {
    const m = asked('No earlier petition was not filed.')
    expect(earlierPetitionStatement(m)).toBe('unset')
    expect(earlierPetitionQuestion(m)).toBe(false)
    expect(earlierPetitionAnswerPrinted(m)).toBe(true)
  })

  it('asks nothing when nothing is typed and no choice is stored', () => {
    expect(earlierPetitionQuestion(matter({ paperLayout: 2 }))).toBe(false)
    expect(earlierPetitionStatement(matter({ paperLayout: 2 }))).toBe('unset')
  })

  it('still prints a written answer that did not produce a none_filed choice', () => {
    const filed = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'filed' },
      earlierProceedingRefs: ['Invented W.P. No. 12 of 2024'], interview: written('Invented written answer.') })
    expect(earlierPetitionStatement(filed)).toBe('filed')
    expect(earlierPetitionAnswerPrinted(filed)).toBe(true)
  })

  // Decision: with none_filed chosen, a written answer that is not itself a plain no is a conflict.
  it.each([
    'Yes. Writ Petition No. 123 of 2024 against the same order was dismissed on 3 March 2025.',
    'I filed an earlier petition on 4 May.',
    'मैंने 4 मई को पहले एक याचिका दायर की थी।',
    'The order has not been challenged.',
    'No earlier petition was not filed',
  ])('calls none_filed with a written non-plain-no answer a conflict: %j', (text) => {
    const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: written(text) })
    expect(earlierPetitionStatement(m)).toBe('conflict')
    expect(earlierPetitionAnswerPrinted(m)).toBe(false)
  })

  it('keeps none_filed with a fixed-list written no answer and no recorded case', () => {
    for (const text of ['No', 'No.', 'None', 'None filed', 'Nil', 'नहीं', 'नहीं।', 'कोई नहीं']) {
      const m = matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: written(text) })
      expect(earlierPetitionStatement(m), text).toBe('none_filed')
      expect(earlierPetitionAnswerPrinted(m), text).toBe(false)
    }
  })

  it('keeps an old draft with none_filed and a written sentence answer as live', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' }, interview: written('The order has not been challenged.') })
    expect(earlierPetitionStatement(m)).toBe('conflict')
  })

  it('leaves an old draft with the same written no answer as no choice', () => {
    expect(earlierPetitionChoice(matter({ interview: written('No') }))).toBeNull()
    expect(earlierPetitionStatement(matter({ interview: written('No') }))).toBe('unset')
  })
})
