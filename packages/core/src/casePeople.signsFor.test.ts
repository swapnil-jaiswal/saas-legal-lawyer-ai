// The person a deponent signs for is a different person from the deponent in the case's people list.
// Invented names only.
import { describe, expect, it } from 'vitest'
import { personOf, stampOf } from './caseFixtures'
import { hiddenPeople, peopleWithParties, setPersonHidden } from './casePeople'
import { mergeCaseRecords } from './caseMerge'
import { caseRecordOf } from './caseFixtures'
import type { Party } from './matter'

const deponent = (over: Partial<Party> = {}): Party => ({
  id: 'd1', role: 'deponent', order: 1, name: 'Ram Prasad', aliases: [], description: '',
  signingAs: 'guardian', signingFor: 'Aarav Sharma', ...over,
})

describe('the person a deponent signs for in the people list', () => {
  it('has an entry of his own, apart from the deponent, and keeps his id from paper to paper', () => {
    const first = peopleWithParties([], [deponent()], stampOf())
    expect(first).toHaveLength(2)
    const ram = first.find((person) => person.name === 'Ram Prasad')
    const aarav = first.find((person) => person.name === 'Aarav Sharma')
    expect(ram?.aliases).toEqual([])
    expect(aarav).toBeDefined()
    expect(aarav?.id).not.toBe(ram?.id)
    const again = peopleWithParties(first, [deponent()], stampOf('other'))
    expect(again).toBe(first)
    const fresh = peopleWithParties([], [deponent()], stampOf('other'))
    expect(fresh.find((person) => person.name === 'Aarav Sharma')?.id).toBe(aarav?.id)
  })

  it('is never one person with the deponent when either is hidden or removed', () => {
    const people = peopleWithParties([], [deponent()], stampOf())
    const ram = people.find((person) => person.name === 'Ram Prasad')!
    const aarav = people.find((person) => person.name === 'Aarav Sharma')!
    const off = setPersonHidden(people, aarav.id, false, stampOf('h'))
    expect(hiddenPeople(off).map((person) => person.name)).toEqual(['Ram Prasad'])
    expect(off.find((person) => person.name === 'Ram Prasad')?.hide).toEqual([])
    const again = setPersonHidden(people, ram.id, false, stampOf('h'))
    expect(hiddenPeople(again).map((person) => person.name)).toEqual(['Aarav Sharma'])
    expect(again.find((person) => person.name === 'Aarav Sharma')?.hide).toEqual([])
    expect(again.find((person) => person.name === 'Ram Prasad')?.aliases).toEqual([])
    const regrown = peopleWithParties(people.filter((person) => person.id !== aarav.id), [deponent()], stampOf('k'))
    expect(regrown.find((person) => person.name === 'Aarav Sharma')?.id).toBe(aarav.id)
    expect(regrown.find((person) => person.name === 'Ram Prasad')?.id).toBe(ram.id)
    const held = [personOf('p1', 'Ram Prasad')]
    const kept = peopleWithParties(held, [deponent()], stampOf())
    expect(kept.find((person) => person.name === 'Ram Prasad')?.id).toBe('p1')
    expect(kept.filter((person) => person.name === 'Ram Prasad')).toHaveLength(1)
  })

  it('stays apart when two copies of the case are merged', () => {
    const people = peopleWithParties([], [deponent()], stampOf())
    const a = caseRecordOf({ people: [...people] })
    const b = caseRecordOf({ people: people.map((person) => person.name === 'Ram Prasad' ? { ...person, name: 'Ram Prasad Rao' } : person) })
    const merged = mergeCaseRecords(a, b)
    expect(merged.people.filter((person) => person.name.includes('Ram Prasad'))).toHaveLength(1)
    expect(merged.people.filter((person) => person.name === 'Aarav Sharma')).toHaveLength(1)
  })
})
