import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const opening = (age: string, address: string): string => {
  const m = { ...emptyMatter(), caseDetails: { deponent: 'Asha Imaginary' }, parties: [{ id: 'p1', role: 'petitioner',
    order: 1, name: 'Asha Imaginary', aliases: [], age, parentage: 'daughter of Invented Person', address }] } as unknown as MatterBodyV1
  let n = 0
  const out = buildPart('affidavit_opening', {
    matter: m, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  }, () => `id-${++n}`)
  return out.blocks.flatMap((b) => (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')] : [])).join('\n')
}

describe('the deponent line of an affidavit', () => {
  it('does not say years twice when the age was typed with its unit', () => {
    for (const age of ['45 years', '45 Years.', '45 yrs', '45 years old', '45-years', '45 वर्ष', '45']) {
      expect(opening(age, '12 Invented Lane')).toContain('aged about 45 years, daughter of')
    }
  })

  it('does not say "resident of" twice when the address was typed with it', () => {
    for (const address of ['R/o 12 Invented Lane', 'r/o. 12 Invented Lane', 'Resident of 12 Invented Lane',
      'निवासी 12 Invented Lane', '12 Invented Lane']) {
      expect(opening('45', address)).toContain('resident of 12 Invented Lane, the deponent')
    }
  })

  it('keeps an age in months and an address that only starts with the same letters', () => {
    expect(opening('45 years 6 months', 'Rohan Colony')).toContain('aged about 45 years 6 months')
    expect(opening('45', 'Rohan Colony')).toContain('resident of Rohan Colony, the deponent')
  })
})
