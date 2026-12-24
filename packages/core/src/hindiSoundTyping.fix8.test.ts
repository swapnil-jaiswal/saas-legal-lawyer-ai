// Round 8 faults: a dot followed at once by a letter ends the word when what follows is not an address.
// Every string here is invented.
import { describe, expect, it } from 'vitest'
import { convertHindiSound, hindiSoundCommit } from './hindiSoundText'

const AT = String.fromCharCode(64)

const typeIt = (steps: string, from = ''): string => {
  let text = from
  let base = from
  for (const char of steps) {
    text += char
    const step = hindiSoundCommit(text, base, text.length, {})
    text = step.text
    if (step.changed) base = step.text
  }
  return text
}

const HAI_KAL = `${convertHindiSound('hai')}.${convertHindiSound('kal')} `
const SHRI_RAM = `${convertHindiSound('shri')}.${convertHindiSound('ram')} `

describe('a dot between two words', () => {
  it('converts both words of "hai.kal " and "shri.ram "', () => {
    expect(typeIt('hai.kal ')).toBe(HAI_KAL)
    expect(typeIt('shri.ram ')).toBe(SHRI_RAM)
  })

  it('keeps an address whole: an email, a bare domain and www.', () => {
    expect(typeIt(`ram.kumar${AT}example.com `)).toBe(`ram.kumar${AT}example.com `)
    expect(typeIt('example.com ')).toBe('example.com ')
    expect(typeIt('www.')).toBe('www.')
  })

  it('keeps a word with a dot open until the space, then splits it', () => {
    expect(typeIt('hai.kal')).toBe('hai.kal')
    expect(hindiSoundCommit('hai.kal', '', 7, { final: true }).text).toBe(`${convertHindiSound('hai')}.${convertHindiSound('kal')}`)
  })
})
