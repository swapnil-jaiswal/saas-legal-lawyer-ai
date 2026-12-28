// A role word that opens its own clause ("..., which the respondent ignored") does not describe the name before it.
// Invented data.
import { describe, expect, it } from 'vitest'
import { findContradictions } from './consistency'
import { emptyMatter } from './matterOps'
import { DEFAULT_TEMPLATE } from './template'
import type { MatterBodyV1, Party } from './matter'

const party = (id: string, role: Party['role'], name: string): Party =>
  ({ id, role, order: id === 'p' ? 0 : 1, name, aliases: [], description: '' })
const flagged = (text: string): boolean => {
  const m: MatterBodyV1 = { ...emptyMatter(),
    parties: [party('p', 'petitioner', 'Zorvan Quill'), party('r', 'respondent', 'Mirel Tandak')],
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
      createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'x', text, factIds: [], basis: 'records' }] }] } } }
  return findContradictions(m, DEFAULT_TEMPLATE, () => 'c').some((c) => c.kind === 'party_role_mismatch')
}

describe('a role word in a clause of its own', () => {
  it.each([
    'Zorvan Quill gave a representation which the respondent ignored.',
    'Zorvan Quill is a trader whom the respondent knows well.',
    'Zorvan Quill runs a shop, but the respondent sealed it.',
    'Zorvan Quill runs a shop, so the respondent visited it.',
    'Zorvan Quill objected, yet the respondent proceeded.',
    'Zorvan Quill had no notice whereas the respondent claims otherwise.',
    'Zorvan Quill could not attend although the respondent was informed.',
    'Zorvan Quill waited until the respondent arrived.',
    'Zorvan Quill approached the office where the respondent sits.',
    'Zorvan Quill learnt how the respondent acted.',
    'Zorvan Quill asked why the respondent had acted.',
    'Mirel Tandak passed an order which the petitioner challenges.',
    'Mirel Tandak did not hear the petitioner.',
  ])('is no mismatch: %s', (text) => {
    expect(flagged(text)).toBe(false)
  })

  it.each([
    'Zorvan Quill, the respondent, was not heard.',
    'Zorvan Quill (respondent) was not heard.',
    'Zorvan Quill is the respondent.',
    'Zorvan Quill, who is the respondent, was not heard.',
    'Zorvan Quill, arrayed as the respondent, was not heard.',
    'The respondent Zorvan Quill was not heard.',
    'Zorvan Quill is not a stranger but the respondent.',
    'Zorvan Quill is not a stranger, but the respondent.',
    'Zorvan Quill is no stranger, but the respondent in the earlier suit.',
    'Zorvan Quill, although the respondent herein, was not served.',
    'Zorvan Quill, though the respondent, was never heard.',
    'Zorvan Quill, yet the respondent, signed.',
    'Zorvan Quill, though the respondent arrayed at serial 1, was not heard.',
    'Zorvan Quill, although the respondent as per the earlier order, was never served.',
    'Zorvan Quill is no stranger, but the respondent impleaded in the earlier suit.',
    'Zorvan Quill, where the respondent No. 1 herein, resides there.',
  ])('still reports a wrong role: %s', (text) => {
    expect(flagged(text)).toBe(true)
  })
})
