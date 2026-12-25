import { describe, expect, it } from 'vitest'
import { hindiSoundWord } from './hindiSound'
import { KNOWN_HINDI_ROWS, knownHindiWord } from './hindiSoundKnownWords'
import { convertHindiSound, hindiSoundCommit, hindiWordChoices } from './hindiSoundText'

const rows = KNOWN_HINDI_ROWS.map(([hindi, spellings]) => [hindi, spellings.split(' ')] as const)

describe('the common words the sound scheme cannot spell', () => {
  it('holds only words with a sign or a letter that English letters do not give', () => {
    expect(rows.length).toBeGreaterThan(100)
    for (const [hindi] of rows) expect(hindi, hindi).toMatch(/[ंँ़षटठडढण]/)
  })
  it('gives each spelling to one word only', () => {
    const all = rows.flatMap(([, spellings]) => spellings)
    expect(new Set(all).size).toBe(all.length)
    for (const roman of all) expect(roman).toMatch(/^[a-z]+$/)
  })
  it('writes them in one Unicode form', () => {
    for (const [hindi] of rows) expect(hindi.normalize('NFD').normalize('NFC')).toBe(hindi.normalize('NFC'))
  })
  it('is used when a word ends, in a whole sentence and in the first form offered', () => {
    expect(convertHindiSound('yaachikaa mein nahin hain')).toBe('याचिका में नहीं हैं')
    expect(hindiSoundCommit('nahin ', '', 6, {}).text).toBe('नहीं ')
    expect(hindiWordChoices('nahin')[0]?.devanagari).toBe('नहीं')
  })
  it('leaves a longer word, a capital letter and an unknown word to the scheme', () => {
    expect(hindiSoundWord('mainaa')).not.toContain('मैं')
    expect(hindiSoundWord('Main')).toBe('Main')
    expect(knownHindiWord('constructor')).toBeNull()
    expect(hindiSoundWord('sambandh')).toBe('सम्बन्ध')
  })
})
