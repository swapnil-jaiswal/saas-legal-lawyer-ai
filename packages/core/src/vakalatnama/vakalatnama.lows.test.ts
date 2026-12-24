// The other side's word ends a numbered party list only after a number has been read. Made-up names only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import type { MatterBodyV1, Party } from '../matter'
import { readVakalatnamaFields } from './fields'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
const R1 = party('r1', 'respondent', 1, 'State of Invented Pradesh')
const R2 = party('r2', 'respondent', 2, 'Invented Board')

const ticked = (counselFor: string): readonly string[] =>
  readVakalatnamaFields({ ...emptyMatter(), parties: [P1, P2, R1, R2], caseDetails: { counselFor } } as MatterBodyV1).clients

describe('counsel for a numbered side, both side words in one phrase', () => {
  it('reads the number after the first side word of "Respondent/Applicant No. 2"', () => {
    expect(ticked('Respondent/Applicant No. 2')).toEqual(['r2'])
  })

  it('reads the number after the first side word of "Appellant/Respondent No. 2"', () => {
    expect(ticked('Appellant/Respondent No. 2')).toEqual(['p2'])
  })

  it('ticks only what the registered client list supports when both sides are clients', () => {
    // Both Petitioner No. 1 and Respondent No. 2 are registered clients; the list started on the petitioner side.
    expect(ticked('Petitioner No. 1 and Respondent No. 2')).toEqual(['p1'])
  })
})
