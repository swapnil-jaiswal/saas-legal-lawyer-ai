// A counsel-for list of numbered parties holds more than ninety-nine names. Invented parties only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import type { MatterBodyV1, Party } from '../matter'
import { readVakalatnamaFields } from './fields'

const party = (id: string, role: Party['role'], order: number): Party =>
  ({ id, role, order, name: `Invented Party ${id}`, aliases: [], description: '' })

describe('a numbered side longer than ninety-nine', () => {
  const parties: Party[] = Array.from({ length: 105 }, (_at, at) => party(`r${String(at + 1)}`, 'respondent', at + 1))
  const matter = (counselFor: string): MatterBodyV1 => ({ ...emptyMatter(), parties, caseDetails: { counselFor } })

  it('ticks the hundred-and-one parties named in a range 1 to 101', () => {
    const clients = readVakalatnamaFields(matter('Respondent Nos. 1 to 101')).clients
    expect(clients).toHaveLength(101)
    expect(clients[0]).toBe('r1')
    expect(clients[100]).toBe('r101')
  })

  it('still reads a list above ninety-nine', () => {
    const listed = Array.from({ length: 100 }, (_at, at) => String(at + 1)).join(', ')
    expect(readVakalatnamaFields(matter(`Respondent Nos. ${listed}`)).clients).toHaveLength(100)
  })
})
