import { describe, expect, it } from 'vitest'
import { mask, unmask, type MaskMap } from './masking'

// A hidden entry with the key of a visible name gives way to that name, but its own spelling still comes back as typed.
const roundTrip = (text: string, map: MaskMap): { masked: string; back: string } => {
  const masked = mask(text, map)
  return { masked, back: unmask(masked, map) }
}

describe('a hidden entry that shares its key with a visible name', () => {
  it('gives back a name typed in capitals', () => {
    const map: MaskMap = { entries: [
      { original: 'Mirel Tandakar', token: '[[PARTY_1]]' },
      { original: 'MIREL TANDAKAR', token: '[[PARTY_2]]', hidden: true },
    ] }
    const { masked, back } = roundTrip('Smt. MIREL TANDAKAR signed; Mirel Tandakar left.', map)
    expect(masked).toBe('Smt. [[PARTY_2]] signed; [[PARTY_1]] left.')
    expect(back).toBe('Smt. MIREL TANDAKAR signed; Mirel Tandakar left.')
  })

  it('gives back a number typed with another separator', () => {
    const alias = ['98765', '43210']
    const map: MaskMap = { entries: [
      { original: 'Rovan Selk', token: '[[PARTY_1]]' },
      { original: alias.join(' '), token: '[[PARTY_1]]' },
      { original: alias.join('-'), token: '[[PARTY_2]]', hidden: true },
    ] }
    const text = `Call Rovan at ${alias.join('-')}.`
    const { masked, back } = roundTrip(text, map)
    expect(masked).not.toContain(alias[1])
    expect(back).toBe(text)
  })
})
