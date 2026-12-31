import { describe, expect, it } from 'vitest'
import { deponentEntry, deponentOnRegisterFor, earlierPetitionChoice, earlierPetitionStatement } from './filingChoices'
import { definitionFor } from './buildDocument'
import type { MatterBodyV1, Party } from './matter'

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

  it('keeps none_filed when the interview answer says no earlier proceeding, with no recorded case', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer] })
    expect(earlierPetitionStatement(m)).toBe('none_filed')
  })

  it('still calls none_filed a conflict when an earlier case is recorded', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented Writ Petition No. 701 of 2021'] })
    expect(earlierPetitionStatement(m)).toBe('conflict')
  })

  it('reads a written no answer as none_filed when the choice was not made', () => {
    expect(earlierPetitionStatement(matter({ interview: [answer] }))).toBe('none_filed')
  })

  it('reads a written Hindi no answer as none_filed when the choice was not made', () => {
    const hindi = { ...answer, answer: 'इस आदेश को किसी पूर्व कार्यवाही में चुनौती नहीं दी गई है।' }
    expect(earlierPetitionStatement(matter({ interview: [hindi] }))).toBe('none_filed')
  })

  it.each([
    'आदेश को किसी पूर्व कार्यवाही में चुनौती नहीं दी गई।',
    'इस आदेश को किसी पूर्व कार्यवाही में चुनौती नहीं दी गई।',
  ])('reads a written Hindi no answer without the leading word as none_filed: %j', (text) => {
    const hindi = { ...answer, answer: text }
    expect(earlierPetitionChoice(matter({ interview: [hindi] }))).toBe('none_filed')
    expect(earlierPetitionStatement(matter({ interview: [hindi] }))).toBe('none_filed')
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
    'No', 'None', 'No earlier petition was filed.', 'नहीं', 'कोई नहीं',
  ])('reads a plain no as none_filed when the choice was not made: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBe('none_filed')
    expect(earlierPetitionStatement(m)).toBe('none_filed')
  })

  it.each([
    'No, none was filed.',
    'No, it was never challenged.',
    'No, the earlier petition was not filed.',
    'No, the order has never been challenged.',
    'No earlier petition has ever been filed.',
    'No, no earlier petition was filed.',
    'No earlier petition was filed by the petitioner.',
    'No, the order was not challenged.',
    'No earlier proceedings.',
  ])('reads a wholly negative English answer as none_filed: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBe('none_filed')
    expect(earlierPetitionStatement(m)).toBe('none_filed')
  })

  it.each([
    'No, none was filed by the petitioner.',
    'No, none has been filed by the petitioner.',
    'No, none was filed in any earlier proceeding.',
    'No, nothing has been filed by the petitioner.',
  ])('reads a wholly negative English answer with a fixed tail as none_filed: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBe('none_filed')
    expect(earlierPetitionStatement(m)).toBe('none_filed')
  })

  it.each([
    'No, none filed.',
    'No, it was never filed or challenged.',
    'No, none was filed or challenged.',
    'No earlier petition was filed or challenged.',
    'No such earlier petition was filed.',
    'No, no such earlier petition was filed.',
  ])('reads a reduced or joined negative English answer as none_filed: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBe('none_filed')
    expect(earlierPetitionStatement(m)).toBe('none_filed')
  })

  it.each([
    'No earlier petition was not filed.',
    'No, no earlier petition was not filed.',
  ])('leaves a double-negative English answer unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
  })

  it.each([
    'Yes, an earlier petition was filed.',
    'The order was challenged in Invented W.P. No. 9 of 2025.',
    'An earlier petition was filed before the Invented High Court.',
  ])('leaves an affirming English answer unanswered: %j', (text) => {
    const m = matter({ interview: [{ ...answer, answer: text }] })
    expect(earlierPetitionChoice(m)).toBeNull()
    expect(earlierPetitionStatement(m)).toBe('unset')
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
