// F1: the tick list and the whole starting body. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, maskDeep } from './masking'
import type { MatterBodyV1 } from './matter'
import { emptyMatter, parseMatterBody } from './matterOps'
import { buildPaperFromCase, carryOffers } from './newPaper'
import { CARRY_KEYS, OFFER_KEYS } from './newPaperTypes'
import type { CarryPicks } from './newPaperTypes'

const AT = '2031-03-01T10:00:00.000Z'
const KEYS = [...CARRY_KEYS, ...OFFER_KEYS]
const picks = (on: boolean, over: Partial<CarryPicks> = {}): CarryPicks =>
  ({ ...(Object.fromEntries(KEYS.map((key) => [key, on])) as unknown as CarryPicks), ...over })

/** What may come along: every value here is expected in the new body when everything is ticked. */
const CARRIED = {
  parties: [
    { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Bhai'], description: 'Shopkeeper',
      age: '41', parentage: 'Son of Orlin', address: 'Lane 4, Zentapur' },
    { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '', roleChosen: false },
    { id: 'h', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: 'A hidden word.', hidden: true }],
  facts: [{ id: 'f1', text: 'Mirel Tandakar sealed the shop.', source: 'advocate', status: 'proposed',
    quote: null, createdAt: AT, carriedFrom: 'earlier_paper' }],
  impugnedOrder: { text: 'Zorvan Bhai shall leave.', date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' },
  bareFacts: 'The shop of ZORVAN QUILLFEATHER stands beside Zentapur School.',
} as const
const SOURCE_FACT = { id: 'f1', text: 'Mirel Tandakar sealed the shop.', source: 'advocate', status: 'confirmed',
  quote: null, createdAt: AT } as const
const DETAILS = { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
  advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' }
const ROW = { id: 'c1', date: '2031-01-09', dateText: '9 January 2031', event: 'mirel tandakar came.', factIds: ['f1'],
  annexureId: 'x1', quote: null, status: 'confirmed' } as const
// Decision (owner's coordinator, safer default): a carried fact and row arrive unconfirmed, marked from the earlier
// paper, and the advocate confirms them again in the new paper.
const CARRIED_ROW = { ...ROW, status: 'proposed', proposedBy: 'model', carriedFrom: 'earlier_paper', annexureId: null } as const

/** One entry for every key of the NEVER list. Each holds the word NEVER, so a copy of any part shows. */
const NEVER: Record<string, unknown> = {
  sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: 'NEVER', revisions: [] } },
  confirmations: [{ id: 'NEVER' }],
  selfChecks: [{ id: 'NEVER' }],
  authorities: [{ id: 'NEVER' }],
  questions: [{ id: 'NEVER', origin: 'model', sectionId: null, text: 'NEVER', factKey: null, status: 'open', answer: null,
    createdAt: AT, answeredAt: null }],
  interview: [{ key: 'delay', answer: 'NEVER', notApplicable: false, answeredAt: AT }],
  docAnswers: { filed_under: 'NEVER' },
  fieldValues: { court_fee: 'NEVER' },
  dateValues: { order_date: 'NEVER' },
  reliefSought: 'NEVER',
  stay: { sought: true, interimRelief: 'NEVER' },
  annexures: [{ id: 'x1', label: 'NEVER', description: 'NEVER', date: null, attached: true, scanned: false }],
  annexureNumberUsed: 7,
  filingChecks: ['NEVER'],
  stayFilingChecks: ['NEVER'],
  diary: [{ id: 'NEVER' }],
  readings: [{ id: 'NEVER' }],
  leftOutDetails: [{ key: 'NEVER', fingerprint: 'NEVER' }],
  // Of the draft record, not of the body: never read from a body either.
  status: 'NEVER', dueDate: 'NEVER', nextDate: 'NEVER', orderNote: 'NEVER', createdAt: 'NEVER', updatedAt: 'NEVER',
  // Not on a list of the plan, so the allow list leaves them out as well.
  earlierProceedingRefs: ['NEVER'],
  entryMode: 'full_form',
  // The form and createDraft decide these for the new draft.
  templateId: 'NEVER', docTypeId: 'NEVER', draftLanguage: 'hi', draftNumerals: 'devanagari', pageSettings: { note: 'NEVER' },
}
const NEVER_DETAILS: Record<string, string> = { counselFor: 'NEVER', deponent: 'NEVER', place: 'NEVER', date: 'NEVER',
  applicationNumber: 'NEVER', earlierPetition: 'NEVER' }
const CLEAN = { ...emptyMatter(), ...structuredClone(CARRIED), facts: [{ ...SOURCE_FACT }], chronology: [structuredClone(ROW)],
  caseDetails: { ...DETAILS } } as unknown as MatterBodyV1
const SOURCE = { ...CLEAN, ...NEVER, caseDetails: { ...DETAILS, ...NEVER_DETAILS } } as unknown as MatterBodyV1
const SOURCE_ID = 'case-source-1'
const build = (source: MatterBodyV1, some: CarryPicks): MatterBodyV1 =>
  buildPaperFromCase({ source, sourceId: SOURCE_ID, picks: some, roles: {} })

describe('carryOffers', () => {
  it('lists every row in order: the CARRY rows ticked, the OFFER rows not, the hidden words locked', () => {
    expect(carryOffers(SOURCE)).toEqual([
      ...CARRY_KEYS.map((key) => ({ key, available: true, ticked: true, locked: false, count: key === 'parties' ? 2 : 1 })),
      ...OFFER_KEYS.map((key) => ({ key, available: true, ticked: false, locked: false, count: 1 })),
      { key: 'hidden_words', available: true, ticked: true, locked: true, count: 1 }])
  })

  it('offers nothing an empty draft does not hold', () => {
    expect(carryOffers(emptyMatter())).toEqual([
      ...KEYS.map((key) => ({ key, available: false, ticked: false, locked: false, count: 0 })),
      { key: 'hidden_words', available: false, ticked: true, locked: true, count: 0 }])
  })

  it('counts no proposed entry, no blank text and no hidden word as a party', () => {
    const thin = { ...emptyMatter(), parties: CLEAN.parties.slice(2), facts: [{ ...SOURCE_FACT, status: 'proposed' }],
      chronology: [{ ...ROW, status: 'proposed' }], bareFacts: ' \n', caseDetails: { court: ' ', advocateName: '' },
      impugnedOrder: { text: ' ', date: null, authority: '', reference: '' } } as unknown as MatterBodyV1
    expect(carryOffers(thin).filter((one) => one.available).map((one) => one.key)).toEqual(['hidden_words'])
  })

  it('offers a row of two fields when either is filled', () => {
    const only = (over: Partial<MatterBodyV1>): string[] =>
      carryOffers({ ...emptyMatter(), ...over }).filter((one) => one.available).map((one) => one.key)
    expect(only({ caseDetails: { bench: 'Bench Two' } })).toEqual(['court'])
    expect(only({ caseDetails: { advocateEnrolment: 'E/17/2031' } })).toEqual(['advocate'])
    expect(only({ impugnedOrder: { text: '', date: '2031-01-05', authority: '', reference: '' } })).toEqual(['impugned_order'])
  })
})

describe('buildPaperFromCase', () => {
  it('brings every field of both lists and nothing else when everything is ticked', () => {
    expect(build(SOURCE, picks(true))).toEqual({ ...emptyMatter(), ...CARRIED, caseDetails: DETAILS,
      chronology: [CARRIED_ROW], caseLink: { root: SOURCE_ID, sourceDraftId: SOURCE_ID } })
  })

  it.each(Object.keys(NEVER))('never copies %s', (key) => {
    const body = build({ ...CLEAN, [key]: NEVER[key] } as unknown as MatterBodyV1, picks(true)) as unknown as Record<string, unknown>
    expect(body[key]).toEqual((emptyMatter() as unknown as Record<string, unknown>)[key])
    expect(JSON.stringify(body)).not.toContain('NEVER')
  })

  it.each(Object.keys(NEVER_DETAILS))('never copies caseDetails.%s', (key) => {
    const body = build({ ...CLEAN, caseDetails: { ...DETAILS, [key]: 'NEVER' } }, picks(true))
    expect(body.caseDetails).toEqual(DETAILS)
  })

  it('does not copy a field it does not know, at any level', () => {
    const extra = { futureField: 'FUTURE' }
    const source = { ...CLEAN, ...extra, parties: CLEAN.parties.map((one) => ({ ...one, ...extra })),
      facts: CLEAN.facts.map((one) => ({ ...one, ...extra })), chronology: CLEAN.chronology.map((one) => ({ ...one, ...extra })),
      impugnedOrder: { ...CLEAN.impugnedOrder, ...extra }, caseDetails: { ...DETAILS, ...extra } } as unknown as MatterBodyV1
    for (const on of [true, false]) {
      const some = picks(true, { parties: on })
      expect(build(source, some)).toEqual(build(CLEAN, some))
      expect(JSON.stringify(build(source, some))).not.toContain('FUTURE')
    }
  })

  it('brings only the hidden words when nothing is ticked', () => {
    expect(build(SOURCE, picks(false))).toEqual({ ...emptyMatter(), parties: [CARRIED.parties[2]],
      caseLink: { root: SOURCE_ID, sourceDraftId: SOURCE_ID } })
  })

  it('puts the confirmed roles into the register', () => {
    const body = buildPaperFromCase({ source: CLEAN, sourceId: SOURCE_ID, picks: picks(true),
      roles: { a: 'respondent', b: 'petitioner' } })
    expect(body.parties.map((one) => [one.id, one.role, one.roleChosen])).toEqual([
      ['a', 'respondent', undefined], ['b', 'petitioner', undefined], ['h', 'other_person', undefined]])
  })

  it('leaves no name of the old case readable, whatever is ticked', () => {
    for (let bits = 0; bits < 2 ** KEYS.length; bits += 1) {
      const some = Object.fromEntries(KEYS.map((key, at) => [key, (bits & (1 << at)) !== 0])) as unknown as CarryPicks
      const { parties, ...rest } = build(SOURCE, some)
      expect(parties.some((one) => one.name === 'Zentapur School' && one.hidden === true), String(bits)).toBe(true)
      expect(JSON.stringify(maskDeep(rest, buildMaskMapFromParties(parties))), String(bits))
        .not.toMatch(/zorvan|quillfeather|mirel|tandakar|zentapur/i)
    }
  })

  it('reads back unchanged, in English and in Hindi', () => {
    const hindi: MatterBodyV1 = { ...CLEAN, bareFacts: 'मिरेल टंडाकर ने दुकान बंद की।',
      parties: [{ id: 'k', role: 'respondent', order: 1, name: 'मिरेल टंडाकर', aliases: [], description: '' }] }
    for (const source of [CLEAN, hindi]) {
      for (const on of [true, false]) {
        const body = build(source, picks(true, { parties: on }))
        expect(body.bareFacts).toBe(source.bareFacts)
        expect(parseMatterBody(JSON.parse(JSON.stringify(body)))).toEqual({ ok: true, matter: body })
      }
    }
    expect(build(hindi, picks(true, { parties: false })).parties).toMatchObject([{ name: 'मिरेल टंडाकर', hidden: true }])
  })

  it('leaves the source as it was and shares nothing with it', () => {
    const source = structuredClone(SOURCE)
    const body = build(source, picks(true))
    body.parties[0]?.aliases.push('Changed')
    body.chronology[0]?.factIds.push('changed')
    if (body.facts[0] !== undefined) body.facts[0].text = 'Changed'
    if (body.impugnedOrder !== null) body.impugnedOrder.text = 'Changed'
    if (body.caseDetails !== undefined) body.caseDetails.court = 'Changed'
    expect(source).toEqual(SOURCE)
  })

  it('hides a party named only in the source title when the parties are not ticked', () => {
    const body = buildPaperFromCase({ source: CLEAN, sourceId: SOURCE_ID, picks: picks(false), roles: {},
      sourceTitle: 'Mirel Tandakar v Invented Board' })
    expect(body.parties.find((one) => one.id === 'b')).toMatchObject({ role: 'other_person', name: 'Mirel Tandakar',
      hidden: true })
    const masked = maskDeep('Mirel Tandakar v Invented Board', buildMaskMapFromParties(body.parties))
    expect(JSON.stringify(masked)).not.toMatch(/tandakar/i)
  })
})
