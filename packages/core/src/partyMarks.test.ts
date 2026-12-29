// A party stand-in mark: put back only on save, from the request's own map, and only as a double-bracketed mark in
// another case or with spaces inside the brackets; on screen a mark still in double brackets is a hidden name.
// Invented data only.
import { describe, expect, it } from 'vitest'
import type { MaskMap } from './masking'
import { canonicalPartyMarks, hiddenPartyMarks, settlePartyMarks } from './partyMarks'

const MAP: MaskMap = { entries: [
  { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
  { original: 'Mirel Tandakar', token: '[[PARTY_2]]' },
] }

describe('settlePartyMarks on save', () => {
  it.each([
    ['exact token', '[[PARTY_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['another case', '[[party_2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['spaces inside the brackets', '[[ PARTY_2 ]] paid the fee.', 'Mirel Tandakar paid the fee.'],
    ['spaces around the underscore', '[[PARTY_ 2]] paid the fee.', 'Mirel Tandakar paid the fee.'],
  ])('puts back a double-bracketed mark in %s', (_why, text, expected) => {
    expect(settlePartyMarks(text, MAP)).toBe(expected)
  })

  it.each([
    ['a bare mark', 'the third party_1 claimed the fee.'],
    ['an underscore-joined word', 'my_party_1 claimed the fee.'],
    ['ordinary words', 'Party 2 of the agreement claimed the fee.'],
    ['a mark with one bracket', '[PARTY_2] claimed the fee.'],
    ['a number no party has', '[[PARTY_9]] claimed the fee.'],
  ])('leaves %s exactly as written', (_why, text) => {
    expect(settlePartyMarks(text, MAP)).toBe(text)
  })
})

describe('canonicalPartyMarks before the checks', () => {
  it('writes a variant mark as the token the map holds, never the name', () => {
    expect(canonicalPartyMarks('[[ party_2 ]] paid the fee.', MAP)).toBe('[[PARTY_2]] paid the fee.')
  })
  it('leaves bare words and unknown numbers as written', () => {
    expect(canonicalPartyMarks('party_2 and [[PARTY_9]] paid.', MAP)).toBe('party_2 and [[PARTY_9]] paid.')
  })
})

describe('hiddenPartyMarks on screen', () => {
  const label = (n: string): string => `Hidden name ${n}`
  it.each([
    ['an exact mark', '[[PARTY_3]] paid.', 'Hidden name 3 paid.'],
    ['another case', '[[party_3]] paid.', 'Hidden name 3 paid.'],
    ['spaces inside the brackets', '[[ PARTY_3 ]] paid.', 'Hidden name 3 paid.'],
  ])('shows %s as the hidden name, never raw code', (_why, text, expected) => {
    expect(hiddenPartyMarks(text, label)).toBe(expected)
  })
  it('leaves a bare mark as written', () => {
    expect(hiddenPartyMarks('party_3 paid.', label)).toBe('party_3 paid.')
  })
})
