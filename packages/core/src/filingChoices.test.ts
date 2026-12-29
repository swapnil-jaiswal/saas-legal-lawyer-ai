import { describe, expect, it } from 'vitest'
import { deponentEntry, deponentOnRegisterFor, earlierPetitionChoice } from './filingChoices'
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
  const partyWith = (id: string, role: Party['role'], order: number, name: string, roleChosen?: boolean): Party =>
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
})
