// Dictated words that end in a sign of punctuation are followed by one space when words come after the caret, and
// by none before a closing sign, a space or a line end.
import { describe, expect, it } from 'vitest'
import { insertDictatedText } from './BoxDictation'

describe('dictated words that end in a sign', () => {
  it.each(['.', ',', ':', ';', '?', '!', '।'])('puts one space after a dictated "%s"', (sign) => {
    const dictated = `The suit is dismissed${sign}`
    expect(insertDictatedText('shall pay', 0, 0, dictated).value).toBe(`${dictated} shall pay`)
  })

  it('keeps a sign against a digit when a digit stands before the sign', () => {
    expect(insertDictatedText('35', 1, 1, '.').value).toBe('3.5')
    expect(insertDictatedText('3.', 2, 2, '5').value).toBe('3.5')
    expect(insertDictatedText('section 3', 9, 9, '.5').value).toBe('section 3.5')
    expect(insertDictatedText('section 3', 9, 9, '. next').value).toBe('section 3. next')
  })

  it('puts no space between the sign and a closing sign, a space or a line end', () => {
    expect(insertDictatedText('the claim)', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.)')
    expect(insertDictatedText('the claim shall pay', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed. shall pay')
    expect(insertDictatedText('the claim', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.')
    expect(insertDictatedText('the claim\n', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.\n')
  })
})
