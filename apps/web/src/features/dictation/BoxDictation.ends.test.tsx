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
    // A typed comma joins only as an unfinished sum after a currency word, and a word piece gets normal spacing.
    atEnd('1,', '50', '1, 50'),
    atEnd('12,', '345', '12, 345'),
    atEnd('1,', '5.', '1, 5.'),
    atEnd('1,', '50 days', '1, 50 days'),
    ['50', 0, 0, '1,', '1, 50'],
    atEnd('१,', '५०', '१, ५०'),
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

describe('the final number-join rule: the pairs of the report and 80 more', () => {
  const atEnd = (
    value: string, dictated: string, expected: string,
  ): [string, number, number, string, string] => [value, value.length, value.length, dictated, expected]
  const cases: Array<[string, number, number, string, string]> = [
    // The pairs of the report.
    atEnd('May 5,', '2024', 'May 5, 2024'),
    atEnd('Section 138,', '141', 'Section 138, 141'),
    atEnd('In 2024,', '500', 'In 2024, 500'),
    atEnd('धारा १३८,', '१५', 'धारा १३८, १५'),
    atEnd('12.05.', '2024', '12.05.2024'),
    atEnd('12.', '05.2024', '12.05.2024'),
    ['12.05.2024', 6, 10, '2025', '12.05.2025'],
    ['3.5', 2, 3, '25', '3.25'],
    ['1,000.50', 6, 8, '25', '1,000.25'],
    atEnd('१२.०५.', '२०२४', '१२.०५.२०२४'),
    atEnd('₹', '500', '₹500'),
    atEnd('500+', '50', '500+50'),
    atEnd('2024–', '25', '2024–25'),
    atEnd('2024-', '25', '2024-25'),
    // (a) The caret stands inside a typed number, or the replaced selection was a part of one.
    ['35', 1, 1, '.', '3.5'],
    ['3.5', 2, 2, '2', '3.25'],
    ['1,50', 2, 2, '2', '1,250'],
    ['1,000.50', 4, 4, '5', '1,0050.50'],
    ['12.5', 3, 3, '0', '12.05'],
    ['25', 1, 1, ',', '2,5'],
    ['1,000', 4, 4, '5', '1,0050'],
    ['12.05.2024', 3, 5, '06', '12.06.2024'],
    ['12.05.2024', 0, 2, '13', '13.05.2024'],
    ['1,000.50', 2, 5, '500', '1,500.50'],
    ['1,000.50', 6, 7, '3', '1,000.30'],
    ['3.5', 0, 1, '4', '4.5'],
    ['12/05/2024', 6, 10, '2025', '12/05/2025'],
    ['1234-5678', 5, 9, '9012', '1234-9012'],
    ['12.05.24', 6, 8, '25', '12.05.25'],
    // (b) The typed part is an unfinished date and the spoken part finishes it.
    atEnd('01.01.', '2025', '01.01.2025'),
    atEnd('31.12.', '99', '31.12.99'),
    atEnd('12.05.', '25', '12.05.25'),
    atEnd('12.05.', '5', '12.05. 5'),
    atEnd('12.05.', '20245', '12.05. 20245'),
    atEnd('12.05.', '2024.', '12.05. 2024.'),
    atEnd('32.01.', '2024', '32.01. 2024'),
    atEnd('12.13.', '2024', '12.13. 2024'),
    atEnd('00.05.', '2024', '00.05. 2024'),
    atEnd('12/05/', '2024', '12/05/2024'),
    atEnd('12-05-', '2024', '12-05-2024'),
    atEnd('12/05/', '25', '12/05/25'),
    atEnd('12.05.', '२५', '12.05.२५'),
    atEnd('5.6.', '2024', '5.6.2024'),
    atEnd('1.', '1.2025', '1.1.2025'),
    atEnd('31.', '12.2025', '31.12.2025'),
    atEnd('32.', '05.2024', '32. 05.2024'),
    atEnd('12.', '13.2024', '12. 13.2024'),
    atEnd('12.', '05.20245', '12. 05.20245'),
    atEnd('12.', '5.2024', '12.5.2024'),
    atEnd('12.', '05.24', '12. 05.24'),
    atEnd('१२.', '०५.२०२४', '१२.०५.२०२४'),
    // (c) The typed part is an unfinished sum after a currency word and ends with a comma.
    atEnd('Rs 1,', '500', 'Rs 1,500'),
    atEnd('Rs. 1,', '500', 'Rs. 1,500'),
    atEnd('₹1,', '500', '₹1,500'),
    atEnd('₹ 1,00,', '000', '₹ 1,00,000'),
    atEnd('रु 1,', '500', 'रु 1,500'),
    atEnd('रुपये 2,', '50', 'रुपये 2,50'),
    atEnd('Rs 1,00,', '000', 'Rs 1,00,000'),
    atEnd('Rs 1,', '500 days', 'Rs 1, 500 days'),
    atEnd('Rs 1,', '25.', 'Rs 1,25.'),
    atEnd('Rs 1', '500', 'Rs 1 500'),
    atEnd('Rs 1.5', '25', 'Rs 1.5 25'),
    atEnd('Rs 1,5', '00', 'Rs 1,5 00'),
    atEnd('Rs 10,', '000', 'Rs 10,000'),
    atEnd('Rs. 1,000,', '50', 'Rs. 1,000,50'),
    atEnd('रुपये १,', '५००', 'रुपये १,५००'),
    atEnd('Rs1,', '500', 'Rs1,500'),
    atEnd('Rs 1,', '500.', 'Rs 1,500.'),
    atEnd('Rsx 1,', '500', 'Rsx 1, 500'),
    atEnd('cars 1,', '500', 'cars 1, 500'),
    atEnd('Rs 1,2,', '000', 'Rs 1,2,000'),
    atEnd('Rs.1,', '500', 'Rs.1,500'),
    atEnd('Rs 1,000.', '50', 'Rs 1,000. 50'),
    atEnd('Rs', '500', 'Rs 500'),
    // (d) Directly after ₹, an opening bracket, a slash, a plus, or a dash that touches a digit.
    atEnd('₹', '1,500', '₹1,500'),
    atEnd('₹', '५००', '₹५००'),
    atEnd('₹', '500 days', '₹ 500 days'),
    atEnd('(', '500', '(500'),
    atEnd('[', '12', '[12'),
    atEnd('{', '7', '{7'),
    atEnd('18(', '2', '18(2'),
    atEnd('/', '2024', '/2024'),
    atEnd('12/', '05', '12/05'),
    atEnd('1+', '2', '1+2'),
    atEnd('+', '50', '+50'),
    atEnd('2024—', '25', '2024—25'),
    atEnd('Rs 2024–', '25', 'Rs 2024–25'),
    atEnd('held —', '50', 'held — 50'),
    atEnd('held –', '50', 'held – 50'),
    atEnd('—', '50', '— 50'),
    atEnd('amount (', '500', 'amount (500'),
    atEnd('price/', '25', 'price/25'),
    atEnd('₹ ', '500', '₹ 500'),
    atEnd('500-', '50', '500-50'),
    // Every other case keeps one space.
    atEnd('1,', '50', '1, 50'),
    atEnd('12,', '345', '12, 345'),
    atEnd('1,', '5.', '1, 5.'),
    atEnd('no. 7,', '25', 'no. 7, 25'),
    atEnd('para 4,', '5', 'para 4, 5'),
    atEnd('2024,', '500', '2024, 500'),
    atEnd('Section 138', '15', 'Section 138 15'),
    atEnd('age 25', '30', 'age 25 30'),
    atEnd('3.5', '25', '3.5 25'),
    atEnd('1,000', '500', '1,000 500'),
    atEnd('₹1', '500', '₹1 500'),
    atEnd('12.05.', 'abc', '12.05. abc'),
    atEnd('₹', 'abc', '₹ abc'),
    atEnd('12.05.', 'days', '12.05. days'),
  ]

  it.each(cases)('%#: %s with dictated "%s"', (value, start, end, dictated, expected) => {
    expect(insertDictatedText(value, start, end, dictated).value).toBe(expected)
  })
})
