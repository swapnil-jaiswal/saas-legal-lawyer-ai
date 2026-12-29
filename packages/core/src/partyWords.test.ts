import { describe, expect, it } from 'vitest'
import { partyNameTexts } from './partyWords'
import { peopleWithParties } from './casePeople'
import type { Party } from './matter'

const stamp = { newId: () => 'x1', at: '2026-01-01T00:00:00.000Z', device: 'd1' }

const party = (over: Partial<Party>): Party => ({
  id: 'p1', role: 'deponent', order: 1, name: 'Ram Prakash', aliases: ['Ramprakash'], description: '', ...over,
})

describe('partyNameTexts', () => {
  it('holds the name and the aliases, and not the person signed for, in English', () => {
    const one = party({ signingFor: 'Zorvan Minor' })
    expect(partyNameTexts(one)).toEqual(['Ram Prakash', 'Ramprakash'])
  })

  it('leaves out the person signed for in Hindi', () => {
    const one = party({ name: 'राम प्रकाश', aliases: ['रामप्रकाश'], signingFor: 'ज़ोरवान अल्पवयस्क' })
    expect(partyNameTexts(one)).toEqual(['राम प्रकाश', 'रामप्रकाश'])
  })

  it('leaves out a blank signingFor', () => {
    expect(partyNameTexts(party({ signingFor: '   ' }))).toEqual(['Ram Prakash', 'Ramprakash'])
    expect(partyNameTexts(party({}))).toEqual(['Ram Prakash', 'Ramprakash'])
  })

  it('gives the person a signing for an entry of his own in the people list of a case', () => {
    const people = peopleWithParties([], [party({ signingFor: 'ज़ोरवान अल्पवयस्क' })], stamp)
    expect(people).toHaveLength(2)
    expect(people[0]?.aliases).toEqual(['Ramprakash'])
    expect(people[1]?.name).toBe('ज़ोरवान अल्पवयस्क')
    expect(people[1]?.id).not.toBe(people[0]?.id)
  })
})
