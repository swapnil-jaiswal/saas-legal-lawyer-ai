// FX1 finding 4: the endings of an ordinal and the shorthands of the law stay exactly as typed. "1st" used to lose its
// ending to the sound ("1स्त"), and "u/s" was read as two letters and turned round. Made-up words only.
import { describe, expect, it } from 'vitest'
import { convertHindiSound, hindiSoundCommit } from './hindiSoundText'

const kept = (text: string): string => convertHindiSound(text, { digits: 'latin' })

describe('Hindi by sound, a number that carries an ending', () => {
  it('leaves 1st, 2nd, 3rd and 10th as typed', () => {
    expect(kept('1st')).toBe('1st')
    expect(kept('2nd')).toBe('2nd')
    expect(kept('3rd')).toBe('3rd')
    expect(kept('10th')).toBe('10th')
  })

  it('leaves the ending alone in a sentence, and still reads the words around it', () => {
    expect(kept('1st appeal')).toBe(`1st ${kept('appeal')}`)
    expect(kept('the 10th day')).toBe(`${kept('the')} 10th ${kept('day')}`)
    // A word that goes on after the ending is a word, and its letters are still read by sound.
    expect(kept('1star')).not.toBe('1star')
  })

  it('keeps the ending through a typing step as well', () => {
    const step = hindiSoundCommit('kal 1st ', '', 8)
    expect(step.text).toBe(`${kept('kal')} 1st `)
    expect(step.changed).toBe(true)
  })
})

describe('Hindi by sound, a shorthand of the law', () => {
  it('leaves u/s, r/w and w.e.f. as typed', () => {
    expect(kept('u/s')).toBe('u/s')
    expect(kept('r/w')).toBe('r/w')
    expect(kept('w.e.f.')).toBe('w.e.f.')
    expect(kept('w.e.f')).toBe('w.e.f')
    expect(kept('s/o')).toBe('s/o')
  })

  it('leaves them alone in a sentence, beside a number of the law', () => {
    expect(kept('u/s 302 r/w 34')).toBe('u/s 302 r/w 34')
    expect(kept('kal w.e.f. se')).toBe(`${kept('kal')} w.e.f. ${kept('se')}`)
  })

  it('still reads a plain word by sound', () => {
    expect(kept('kal')).not.toBe('kal')
    // A word the shorthand only looks like the start of is still a word.
    expect(kept('u/something')).not.toBe('u/something')
  })
})
