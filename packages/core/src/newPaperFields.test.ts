// F1: the case details, the order and the bare facts. Invented data only.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { carryFields } from './newPaperFields'

const NONE = { court: false, case_number: false, advocate: false, impugned_order: false, bare_facts: false }
const ORDER = { text: 'The shop is shut.', date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' }
const SOURCE: MatterBodyV1 = { ...emptyMatter(), impugnedOrder: ORDER, bareFacts: ' Two lines.\n', caseDetails: {
  court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031', advocateName: 'Advocate Example',
  advocateEnrolment: 'E/17/2031', counselFor: 'Petitioner', deponent: 'Olvane Drustikar', place: 'Zentapur', date: '2031-02-01',
  applicationNumber: '9 of 2031', earlierPetition: 'none_filed' } }
const EMPTY = { impugnedOrder: null, bareFacts: '' }

describe('carryFields', () => {
  it('brings each row by itself', () => {
    const run = (over: Partial<typeof NONE>) => carryFields({ source: SOURCE, picks: { ...NONE, ...over } })
    expect(run({ court: true })).toEqual({ ...EMPTY, caseDetails: { court: 'Invented High Court', bench: 'Bench Two' } })
    expect(run({ case_number: true })).toEqual({ ...EMPTY, caseDetails: { caseNumber: 'Writ C 17 of 2031' } })
    expect(run({ advocate: true })).toEqual({ ...EMPTY,
      caseDetails: { advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' } })
    expect(run({ impugned_order: true })).toEqual({ ...EMPTY, impugnedOrder: ORDER })
    expect(run({ impugned_order: true }).impugnedOrder).not.toBe(ORDER)
    expect(run({ bare_facts: true })).toEqual({ ...EMPTY, bareFacts: ' Two lines.\n' })
  })

  it('writes no caseDetails key when nothing is ticked, nothing is there or all is blank', () => {
    const all = { ...NONE, court: true, case_number: true, advocate: true, impugned_order: true, bare_facts: true }
    for (const got of [carryFields({ source: SOURCE, picks: NONE }), carryFields({ source: emptyMatter(), picks: all }),
      carryFields({ source: { ...emptyMatter(), caseDetails: { court: '  ', advocateName: '' } }, picks: all })]) {
      expect(got).toEqual(EMPTY)
      expect(got).not.toHaveProperty('caseDetails')
    }
  })
})
