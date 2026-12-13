import { describe, expect, it } from 'vitest'
import { deponentEntry, earlierPetitionChoice } from './filingChoices'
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
