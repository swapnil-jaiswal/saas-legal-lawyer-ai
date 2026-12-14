// A surname beside another person's given name belongs to that person, also when the given name is an initial or stands
// at the end of the line above, as in text copied out of a PDF. Every name here is invented.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

const map = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle', 'कोशेल'], order: 0 },
  { id: 'b', name: 'तवरिन कोशेल', aliases: [], order: 1 }] as never)
const roundTrip = (text: string): string => {
  const masked = mask(text, map)
  expect(masked).not.toMatch(/qoshelle/iu)
  expect(findUnmasked(masked, map)).toEqual([])
  return unmask(masked, map)
}

describe('a shared surname comes back as it was typed', () => {
  it.each([
    'W/o Balmir\nQoshelle resides there.',
    'W/o Balmir \r\n  Qoshelle resides there.',
    'S/o B. Qoshelle, aged 70.',
    'S/o B.Qoshelle, aged 70.',
    'S/o B. K. Qoshelle, aged 70.',
    'S/o Mohd. Qoshelle, aged 70.',
    "Balmir Qoshelle's land was sold.",
  ])('%j', (text) => { expect(roundTrip(text)).toBe(text) })

  it('a title or the end of a sentence still means the client', () => {
    expect(mask('Mr. Qoshelle protested.', map)).toBe('Mr. [[PARTY_1]] protested.')
    expect(mask('Shri\nQoshelle protested.', map)).toBe('Shri\n[[PARTY_1]] protested.')
    expect(mask('It was paid to Balmir.\nQoshelle protested.', map)).toBe('It was paid to Balmir.\n[[PARTY_1]] protested.')
    expect(mask('He met Balmir.\n\nQoshelle protested.', map)).toBe('He met Balmir.\n\n[[PARTY_1]] protested.')
    expect(mask('Balmir\n\nQoshelle protested.', map)).toBe('Balmir\n\n[[PARTY_1]] protested.')
  })
})
