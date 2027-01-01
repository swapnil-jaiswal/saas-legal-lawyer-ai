// A word that two parties share (an alias of one that is a word of another's name) keeps its own token in a new
// draft, so it comes back exactly as written and never as a party's full name. Every name here is invented.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { buildMaskMapFromParties, compareForm, mask, unmask } from './masking'

const NEW = { sharedWordOwnToken: true } as const
const party = (id: string, order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order, name, aliases, description: '' })
const newMap = (parties: readonly Party[]) => buildMaskMapFromParties([...parties], NEW)
const oldMap = (parties: readonly Party[]) => buildMaskMapFromParties([...parties])
const tokenOf = (map: ReturnType<typeof oldMap>, original: string): string | undefined =>
  map.entries.find((entry) => compareForm(entry.original) === compareForm(original))?.token

describe('a word two parties share keeps its own mark', () => {
  it('alias of the first party that is a word of the second party name gets an own token', () => {
    const parties = [party('a', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 2, 'Mirel Tandakar')]
    const text = 'Tandakar signed.'
    const map = newMap(parties)
    expect(tokenOf(map, 'Zorvan Tandakar')).toBe('[[PARTY_1]]')
    expect(tokenOf(map, 'Mirel Tandakar')).toBe('[[PARTY_2]]')
    const own = tokenOf(map, 'Tandakar')
    expect(own).toBeDefined()
    expect(own).not.toBe('[[PARTY_1]]')
    expect(own).not.toBe('[[PARTY_2]]')
    expect(mask(text, map)).toBe(`${own ?? ''} signed.`)
    expect(unmask(mask(text, map), map)).toBe(text)
    // Without the option: the earlier map, which still reads a stand-in saved with it.
    const old = oldMap(parties)
    expect(mask(text, old)).toBe('[[PARTY_1]] signed.')
    expect(unmask(mask(text, old), old)).toBe('Zorvan Tandakar signed.')
  })

  it('the same alias on both parties gets one own token for both', () => {
    const parties = [party('a', 1, 'Zorvan Tandakar', ['Tandakar']),
      party('b', 2, 'Mirel Tandakar', ['Tandakar'])]
    const text = 'Tandakar signed.'
    const map = newMap(parties)
    const own = tokenOf(map, 'Tandakar')
    expect(own).toBe('[[PARTY_3]]')
    expect(map.entries.filter((entry) => compareForm(entry.original) === 'tandakar')).toHaveLength(1)
    expect(mask(text, map)).toBe('[[PARTY_3]] signed.')
    expect(unmask(mask(text, map), map)).toBe(text)
    const old = oldMap(parties)
    expect(mask(text, old)).toBe('[[PARTY_1]] signed.')
  })

  it('alias not a part of its own name still gets its own token, in either register order', () => {
    const one = [party('a', 1, 'Zorvan Quillfeather', ['Tandakar']), party('b', 2, 'Mirel Tandakar')]
    const swapped = [party('b', 1, 'Mirel Tandakar'), party('a', 2, 'Zorvan Quillfeather', ['Tandakar'])]
    for (const [parties, today] of [[one, '[[PARTY_1]]'], [swapped, '[[PARTY_2]]']] as const) {
      const text = 'Tandakar signed.'
      const map = newMap(parties)
      const own = tokenOf(map, 'Tandakar')
      expect(own).toBe('[[PARTY_3]]')
      expect(mask(text, map)).toBe('[[PARTY_3]] signed.')
      expect(unmask(mask(text, map), map)).toBe(text)
      expect(mask(text, oldMap(parties))).toBe(`${today} signed.`)
    }
    expect(tokenOf(newMap(swapped), 'Mirel Tandakar')).toBe('[[PARTY_1]]')
    expect(tokenOf(newMap(swapped), 'Zorvan Quillfeather')).toBe('[[PARTY_2]]')
  })

  it('an alias that is a word of its own party name alone keeps the party token as today', () => {
    const parties = [party('a', 1, 'Zorvan Quillfeather', ['Zorvan'])]
    const text = 'Zorvan signed.'
    const map = newMap(parties)
    expect(tokenOf(map, 'Zorvan')).toBe('[[PARTY_1]]')
    expect(mask(text, map)).toBe('[[PARTY_1]] signed.')
    expect(unmask(mask(text, map), map)).toBe('Zorvan Quillfeather signed.')
  })

  it('full main names keep their tokens when the text gives both', () => {
    const parties = [party('a', 1, 'Zorvan Tandakar', ['Tandakar']),
      party('b', 2, 'Mirel Tandakar', ['Tandakar'])]
    const text = 'Zorvan Tandakar and Mirel Tandakar signed.'
    const map = newMap(parties)
    expect(mask(text, map)).toBe('[[PARTY_1]] and [[PARTY_2]] signed.')
    expect(unmask(mask(text, map), map)).toBe(text)
  })

  it('a shared word of a public body name gets its own token too', () => {
    const parties = [party('a', 1, 'State of Uttar Pradesh', ['State']),
      party('b', 2, 'State Bank of Invented')]
    const text = 'State replied.'
    const map = newMap(parties)
    const own = tokenOf(map, 'State')
    expect(own).toBe('[[PARTY_3]]')
    expect(mask(text, map)).toBe('[[PARTY_3]] replied.')
    expect(unmask(mask(text, map), map)).toBe(text)
    expect(mask(text, oldMap(parties))).toBe('[[PARTY_1]] replied.')
  })

  it('hides a shared word whatever its case or ending, and brings back the words as written', () => {
    const parties = [party('a', 1, 'Zorvan Tandakar', ['Tandakar']), party('b', 2, 'Mirel Tandakar')]
    const map = newMap(parties)
    for (const [text, back] of [['TANDAKAR signed.', 'Tandakar signed.'], ["Tandakar's notice.", "Tandakar's notice."]] as const) {
      const sent = mask(text, map)
      expect(sent).not.toContain('Tandakar')
      expect(sent).not.toContain('TANDAKAR')
      expect(sent).toContain('[[PARTY_3]]')
      expect(unmask(sent, map)).toBe(back)
    }
  })

  it('keeps a typed hidden word beside a shared alias: both hidden, each as written', () => {
    const parties: Party[] = [party('a', 1, 'Zorvan Tandakar', ['Tandakar']),
      party('b', 2, 'Mirel Tandakar'), { id: 'h1', role: 'other_person', order: 3, name: 'Zentapur',
        aliases: [], description: '', hidden: true }]
    const text = 'Zentapur and Tandakar signed.'
    const map = newMap(parties)
    const sent = mask(text, map)
    expect(sent).not.toContain('Zentapur')
    expect(sent).not.toContain('Tandakar')
    expect(unmask(sent, map)).toBe(text)
  })

  it('same rows in Devanagari', () => {
    const rows: { parties: Party[]; text: string }[] = [
      { parties: [party('a', 1, 'ज़ोरवन तंडकर', ['तंडकर']), party('b', 2, 'मीरेल तंडकर')],
        text: 'तंडकर ने नोटिस पर हस्ताक्षर किए।' },
      { parties: [party('a', 1, 'ज़ोरवन क्विलफ़ेदर', ['तंडकर']), party('b', 2, 'मीरेल तंडकर')],
        text: 'तंडकर ने नोटिस पर हस्ताक्षर किए।' },
      { parties: [party('a', 1, 'ज़ोरवन क्विलफ़ेदर', ['मीरेल']), party('b', 2, 'तारोन मीरेल')],
        text: 'मीरेल ने नोटिस पर हस्ताक्षर किए।' },
    ]
    for (const { parties, text } of rows) {
      const map = newMap(parties)
      const sent = mask(text, map)
      expect(sent).toContain('[[PARTY_3]]')
      expect(unmask(sent, map)).toBe(text)
      expect(mask(text, oldMap(parties))).toBe('[[PARTY_1]] ने नोटिस पर हस्ताक्षर किए।')
    }
  })

  it('full main names in Devanagari keep their tokens', () => {
    const parties = [party('a', 1, 'ज़ोरवन तंडकर', ['तंडकर']), party('b', 2, 'मीरेल तंडकर', ['तंडकर'])]
    const text = 'ज़ोरवन तंडकर और मीरेल तंडकर ने हस्ताक्षर किए।'
    const map = newMap(parties)
    expect(mask(text, map)).toBe('[[PARTY_1]] और [[PARTY_2]] ने हस्ताक्षर किए।')
    expect(unmask(mask(text, map), map)).toBe(text)
  })
})
