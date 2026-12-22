// A party with no name adds no name entry or placeholder of its own, but every non-blank alias it still holds is
// masked under the number its row holds in the register, and a named party beside it is still masked.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, findUnmasked, mask, previewMask } from './masking'

const blank = (over: Record<string, unknown> = {}) =>
  ({ id: 'p0', role: 'petitioner' as const, order: 1, name: '', aliases: [] as string[], description: '', ...over })
const named = (id: string, role: 'petitioner' | 'respondent', order: number, name: string, aliases: string[] = []) =>
  ({ id, role, order, name, aliases, description: '' })

describe('masking a register with a nameless party', () => {
  it('still masks an alias held by the nameless row under its own placeholder number', () => {
    const map = buildMaskMapFromParties([
      blank({ name: '   ', aliases: ['', '  ', 'Zorvan Quillfeather'] }),
      named('p1', 'respondent', 2, 'Mirel Tandakar'),
    ])
    expect(map.entries.every((entry) => entry.original.trim() !== '')).toBe(true)
    expect(map.entries.map((entry) => [entry.original, entry.token])).toEqual([
      ['Mirel Tandakar', '[[PARTY_2]]'],
      ['Zorvan Quillfeather', '[[PARTY_1]]'],
    ])
  })

  it('hides the nameless party\'s alias in the text and leaves no unmasked name beside a named party', () => {
    const map = buildMaskMapFromParties([
      blank({ aliases: ['Zorvan Quillfeather'] }),
      named('p1', 'respondent', 2, 'Mirel Tandakar', ['M. Tandakar']),
    ])
    const masked = mask('Zorvan Quillfeather met Mirel Tandakar and M. Tandakar.', map)
    expect(masked).not.toContain('Zorvan')
    expect(masked).not.toContain('Quillfeather')
    expect(masked).not.toContain('Mirel')
    expect(masked).not.toContain('Tandakar')
    expect(masked).toContain('[[PARTY_1]]')
    expect(masked).toContain('[[PARTY_2]]')
    expect(findUnmasked(masked, map)).toEqual([])
    expect(previewMask('Zorvan Quillfeather appeared.', map).unmaskedHits).toEqual([])
  })

  it('masks the alias of a nameless row even when it is the only row', () => {
    const map = buildMaskMapFromParties([blank({ aliases: ['Zorvan Quillfeather'] })])
    expect(map.entries.map((entry) => [entry.original, entry.token])).toEqual([
      ['Zorvan Quillfeather', '[[PARTY_1]]'],
    ])
    const masked = mask('Zorvan Quillfeather was dismissed.', map)
    expect(masked).toBe('[[PARTY_1]] was dismissed.')
    expect(findUnmasked(masked, map)).toEqual([])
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

  it('leaves a register holding only a nameless row with no aliases with no entries at all', () => {
    const map = buildMaskMapFromParties([blank()])
    expect(map.entries).toEqual([])
    expect(mask('Mirel Tandakar appeared.', map)).toBe('Mirel Tandakar appeared.')
  })
})
