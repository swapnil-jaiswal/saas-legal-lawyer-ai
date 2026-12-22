// A party with no name matches nothing: it adds no entry, alias or placeholder, and a named party beside it is still
// masked under the number its row holds in the register.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, findUnmasked, mask, previewMask } from './masking'

const blank = (over: Record<string, unknown> = {}) =>
  ({ id: 'p0', role: 'petitioner' as const, order: 1, name: '', aliases: [] as string[], description: '', ...over })
const named = (id: string, role: 'petitioner' | 'respondent', order: number, name: string, aliases: string[] = []) =>
  ({ id, role, order, name, aliases, description: '' })

describe('masking a register with a nameless party', () => {
  it('adds no entry, alias or placeholder for the empty row', () => {
    const map = buildMaskMapFromParties([
      blank({ name: '   ', aliases: ['', '  ', 'Zorvan Quillfeather'] }),
      named('p1', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(map.entries.every((entry) => entry.original.trim() !== '')).toBe(true)
    expect(map.entries.map((entry) => entry.original)).toEqual(['Mirel Tandakar'])
    // The named party keeps the number its row holds in the register; the empty row adds no placeholder of its own.
    expect(map.entries.map((entry) => entry.token)).toEqual(['[[PARTY_2]]'])
  })

  it('still masks a named party beside an empty row and leaves no unmasked name', () => {
    const map = buildMaskMapFromParties([blank(), named('p1', 'respondent', 2, 'Mirel Tandakar', ['M. Tandakar'])])
    const masked = mask('Mirel Tandakar through M. Tandakar appeared.', map)
    expect(masked).not.toContain('Mirel')
    expect(masked).not.toContain('Tandakar')
    expect(masked).toContain('[[PARTY_2]]')
    expect(findUnmasked(masked, map)).toEqual([])
    expect(previewMask('Mirel Tandakar appeared.', map).unmaskedHits).toEqual([])
  })

  it('leaves a register holding only a nameless row with no entries at all', () => {
    const map = buildMaskMapFromParties([blank()])
    expect(map.entries).toEqual([])
    expect(mask('Mirel Tandakar appeared.', map)).toBe('Mirel Tandakar appeared.')
  })
})
