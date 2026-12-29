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
    expect(insertDictatedText('3.', 2, 2, '5').value).toBe('3. 5')
    expect(insertDictatedText('section 3', 9, 9, '.5').value).toBe('section 3.5')
    expect(insertDictatedText('section 3', 9, 9, '. next').value).toBe('section 3. next')
  })

  it('puts one space between a closed sentence and a new piece that starts with digits', () => {
    const dated = 'The notice is dated 12.05.2024.'
    expect(insertDictatedText(dated, dated.length, dated.length, '5 persons signed it').value)
      .toBe(`${dated} 5 persons signed it`)
    const section138 = 'Section 138.'
    expect(insertDictatedText(section138, section138.length, section138.length, '15 days').value)
      .toBe('Section 138. 15 days')
    const danda = '138।'
    expect(insertDictatedText(danda, danda.length, danda.length, '15 दिन').value).toBe('138। 15 दिन')
    expect(insertDictatedText('5 persons signed it', 0, 0, dated).value).toBe(`${dated} 5 persons signed it`)
    expect(insertDictatedText('15 days', 0, 0, 'Section 138.').value).toBe('Section 138. 15 days')
  })

  it('puts no space between the sign and a closing sign, a space or a line end', () => {
    expect(insertDictatedText('the claim)', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.)')
    expect(insertDictatedText('the claim shall pay', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed. shall pay')
    expect(insertDictatedText('the claim', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.')
    expect(insertDictatedText('the claim\n', 9, 9, 'is dismissed.').value).toBe('the claim is dismissed.\n')
  })
})

describe('a dictated piece joins the typed text only inside one number (58 cases)', () => {
  const atEnd = (
    value: string, dictated: string, expected: string,
  ): [string, number, number, string, string] => [value, value.length, value.length, dictated, expected]
  const cases: Array<[string, number, number, string, string]> = [
    // Comma-grouped numbers join both ways, and a word piece gets normal spacing.
    atEnd('1,', '50', '1,50'),
    atEnd('12,', '345', '12,345'),
    atEnd('1,', '5.', '1,5.'),
    atEnd('1,', '50 days', '1, 50 days'),
    ['50', 0, 0, '1,', '1,50'],
    atEnd('१,', '५०', '१,५०'),
    // A digit inside a typed number joins it on both sides; a full stop closes a number.
    atEnd('3.', '5', '3. 5'),
    ['5', 0, 0, '3.', '3. 5'],
    ['35', 1, 1, '.', '3.5'],
    atEnd('4.', '25', '4. 25'),
    atEnd('3.', '5 percent', '3. 5 percent'),
    ['25', 1, 1, ',', '2,5'],
    ['3.5', 2, 2, '2', '3.25'],
    ['1,50', 2, 2, '2', '1,250'],
    ['५', 0, 0, '२.', '२. ५'],
    // A sign other than . or , never joins digits.
    ['35', 1, 1, '?', '3? 5'],
    ['35', 1, 1, '!', '3! 5'],
    ['35', 1, 1, ';', '3; 5'],
    ['35', 1, 1, ':', '3: 5'],
    ['35', 1, 1, '।', '3। 5'],
    ['35', 1, 1, '॥', '3॥ 5'],
    // A full stop at the end of a number keeps its space before a new spoken number, whatever stands before it.
    atEnd('Section 138.', '15', 'Section 138. 15'),
    atEnd('Sec. 4.', '5', 'Sec. 4. 5'),
    atEnd('No. 12.', '5', 'No. 12. 5'),
    atEnd('para 7.', '5', 'para 7. 5'),
    atEnd('Rule 15.', '5', 'Rule 15. 5'),
    atEnd('Article 19.', '5', 'Article 19. 5'),
    atEnd('Order 21.', '5', 'Order 21. 5'),
    atEnd('धारा 138.', '5', 'धारा 138. 5'),
    atEnd('नियम 7.', '5', 'नियम 7. 5'),
    atEnd('सं. 4.', '5', 'सं. 4. 5'),
    atEnd('Clause 138.', '15', 'Clause 138. 15'),
    atEnd('Regulation 4.', '5', 'Regulation 4. 5'),
    atEnd('Schedule 2.', '5', 'Schedule 2. 5'),
    atEnd('Annexure 3.', '5', 'Annexure 3. 5'),
    atEnd('Para. 7.', '5', 'Para. 7. 5'),
    atEnd('Sections 138.', '15', 'Sections 138. 15'),
    atEnd('s. 138.', '15', 's. 138. 15'),
    atEnd('u/s 138.', '15', 'u/s 138. 15'),
    atEnd('IPC 138.', '5', 'IPC 138. 5'),
    atEnd('Section 138 r/w 141.', '5', 'Section 138 r/w 141. 5'),
    atEnd('अनुच्छेद 21.', '5', 'अनुच्छेद 21. 5'),
    atEnd('खंड 4.', '5', 'खंड 4. 5'),
    atEnd('He paid Rs. 1,000.', '50', 'He paid Rs. 1,000. 50'),
    atEnd('The total was 500.', '25', 'The total was 500. 25'),
    atEnd('The notice is dated 12.05.2024.', '5', 'The notice is dated 12.05.2024. 5'),
    atEnd('Section 138.', '.5', 'Section 138. 5'),
    // An ordinary word before a decimal point leaves the number open, but a digit glued to a letter is no number.
    atEnd('amount 3.', '5', 'amount 3. 5'),
    atEnd('A1.', '5', 'A1. 5'),
    // A closed sentence keeps its space before a new piece that starts with digits.
    atEnd('The notice is dated 12.05.2024.', '5 persons signed it', 'The notice is dated 12.05.2024. 5 persons signed it'),
    atEnd('138।', '15 दिन', '138। 15 दिन'),
    // A new piece that starts with a sign or a word still gets normal spacing.
    atEnd('section 3', '. next', 'section 3. next'),
    atEnd('section 3', '.5', 'section 3.5'),
    atEnd('Done.', 'next', 'Done. next'),
    ['shall pay', 0, 0, 'The suit is dismissed.', 'The suit is dismissed. shall pay'],
    ['the claim)', 9, 9, 'is dismissed.', 'the claim is dismissed.)'],
    atEnd('the claim', 'is dismissed.', 'the claim is dismissed.'),
    ['the claim\n', 9, 9, 'is dismissed.', 'the claim is dismissed.\n'],
  ]

  it.each(cases)('%#: %s with dictated "%s"', (value, start, end, dictated, expected) => {
    expect(insertDictatedText(value, start, end, dictated).value).toBe(expected)
  })
})
