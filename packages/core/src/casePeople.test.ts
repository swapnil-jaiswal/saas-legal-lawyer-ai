// C4-1: the people list of a case.
import { describe, expect, it } from 'vitest'
import { personOf, stampOf } from './caseFixtures'
import { hiddenPeople, namesToOffer, peopleWithParties, setPersonHidden } from './casePeople'
import type { Party } from './matter'

const party = (name: string, over: Partial<Party> = {}): Party => ({ id: name, role: 'petitioner', order: 1, name, aliases: [], description: '', ...over })
const held = [personOf('p1', 'Orsolin Vantrepp')]

describe('the people of a case', () => {
  it('grow by the parties and hidden words of a paper, without a role', () => {
    const people = peopleWithParties(held, [party('ORSOLIN  VANTREPP', { aliases: ['Orso Bhai'] }), party('Zentapur School', { hidden: true })], stampOf())
    expect(people).toHaveLength(2)
    expect(people[0]).toMatchObject({ id: 'p1', name: 'Orsolin Vantrepp', aliases: ['Orso Bhai'] })
    expect(people[1]).toMatchObject({ name: 'Zentapur School', kind: 'word' })
    expect(JSON.stringify(people)).not.toContain('petitioner')
    expect(peopleWithParties(people, [party('Orsolin Vantrepp')], stampOf())).toBe(people)
  })
  it('take a word off with its history kept, and a later paper does not put it back', () => {
    const off = setPersonHidden(held, 'p1', false, stampOf('h'))
    expect(hiddenPeople(held)).toHaveLength(1)
    expect(hiddenPeople(off)).toEqual([])
    expect(hiddenPeople(peopleWithParties(off, [party('Orsolin Vantrepp')], stampOf('k')))).toEqual([])
    const on = setPersonHidden(off, 'p1', true, stampOf('m'))
    expect(on[0]?.hide).toHaveLength(2)
    expect(hiddenPeople(on)).toHaveLength(1)
  })
  it('stay hidden when two devices disagree', () => {
    const [off] = setPersonHidden(held, 'p1', false, stampOf('h'))
    const [on] = setPersonHidden(held, 'p1', true, stampOf('k'))
    expect(hiddenPeople([{ ...off!, hide: [...off!.hide, ...on!.hide] }])).toHaveLength(1)
  })
  it('offer a name typed first in an entry and none already listed', () => {
    const names = namesToOffer(['Mr. Kestrin Vayalor met Orsolin Vantrepp at the gate.'], held)
    expect(names.join(' ')).toContain('Kestrin Vayalor')
    expect(names.join(' ')).not.toContain('Orsolin')
  })
})
