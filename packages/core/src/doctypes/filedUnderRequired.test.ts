// Every document type whose export gate requires a Filed under answer marks that question required, so the
// questions panel shows the marker and the rail says a required question of the type is waiting.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './index'
import { asksFiledUnder, filedUnderRequired } from '../filedUnder'

describe('the Filed under question is marked required wherever the gate requires it', () => {
  it('marks filed_under required on every definition whose gate blocks an empty answer', () => {
    const gateRequired = ALL_DEFINITIONS.filter((d) => asksFiledUnder(d) && filedUnderRequired(d))
    expect(gateRequired.map((d) => d.id)).toEqual(expect.arrayContaining([
      'criminal_application', 'first_appeal', 'second_appeal', 'fafo', 'special_appeal',
      'notice_tpa_106', 'notice_ni_138', 'other_party_application', 'misc_application',
    ]))
    for (const d of gateRequired) {
      const question = d.questions.find((q) => q.key === 'filed_under')
      expect(question?.required, d.id).toBe(true)
    }
  })

  it('leaves Filed under unmarked where the gate does not require it', () => {
    for (const id of ['stay', 'interim_order_application']) {
      const d = ALL_DEFINITIONS.find((x) => x.id === id)
      expect(d, id).toBeDefined()
      expect(d?.questions.find((q) => q.key === 'filed_under')?.required, id).not.toBe(true)
    }
  })
})
