// A note in brackets about where the model took a year from is taken out when the answer is read in, so it can never
// print. Only a bracket whose whole text fits the closed pattern goes; a bracket that tells the event stays.
import { describe, expect, it } from 'vitest'
import { parseExtractOutput, withoutYearNote } from './grounding'

const read = (event: string): string => {
  const out = parseExtractOutput({ facts: [], chronology: [{ dateText: '3 March 2031', event, quote: 'passed on 3 March 2031' }], questions: [] })
  return out?.chronology[0]?.event ?? ''
}

describe('a bracket about where the year came from is taken out when the answer is read in', () => {
  const go = [
    'The order was passed (year taken from the order)',
    'The order was passed (the year stated in the petition)',
    'The order was passed (year as per the order)',
    'The order was passed (year given in the notice)',
    'The order was passed (year stated in the letter)',
    'The order was passed (year stated in the document)',
    'The order was passed (year recorded in the notice)',
    'The order was passed (year was stated in the notice)',
    'The order was passed (year stated on the deed)',
    'The order was passed (year stated per the record)',
    'The order was passed (year stated in the affidavit)',
    'The order was passed (year stated in the memo)',
    'The order was passed (year 2031 stated in the order)',
    'The order was passed (year: 2031, taken from the record)',
    'The order was passed (2031, taken from the order)',
    'The order was passed (2031 mentioned in the cheque)',
    'The order was passed (1900, taken from the order)',
    'The order was passed (2031 taken from the order dated 3 March 2031)',
    'The order was passed (2031 stated in the order dated 3 March 2031).',
    // a source of up to six words that ends in one of the source words
    'The order was passed (year stated in the impugned order)',
    'The order was passed (year noted in the said notice)',
    'The order was passed (year taken from the trial court record)',
    'The order was passed (year as per the trial court order)',
    'The order was passed (year 2031 taken from the impugned order)',
    'The order was passed (2031 as stated in the impugned order)',
    "The order was passed (year as recorded in the trial court's order)",
    'The order was passed (year stated in the sale notice).',
    'आदेश पारित हुआ (वर्ष आदेश से लिया गया)',
    'आदेश पारित हुआ (वर्ष आदेश में उल्लिखित)',
    'आदेश पारित हुआ (वर्ष पत्र में बताया गया है)',
    'आदेश पारित हुआ (वर्ष २०३१ नोटिस में दिया गया है)',
    'आदेश पारित हुआ (सन् २०३१ आदेश में लिखा है)',
  ]
  it.each(go)('takes it out of "%s"', (event) => {
    const out = read(event)
    const want = event.includes('आदेश पारित') ? 'आदेश पारित हुआ'
      : event.endsWith(').') ? 'The order was passed.' : 'The order was passed'
    expect(out).toBe(want)
    expect(withoutYearNote(event)).not.toMatch(/year|वर्ष|लिया|stated in|taken from/i)
  })

  it('keeps the words before it whole and leaves no double space', () => {
    expect(read('The order was passed (year taken from the order) on 3 March 2031'))
      .toBe('The order was passed on 3 March 2031')
    expect(read('The order was passed. (2031 stated in the notice)')).toBe('The order was passed.')
  })
})

describe('a bracket that belongs to the event stays as written', () => {
  const stay = [
    'The shop was sealed (Annexure 2)',
    'The post was abolished (in 2031 the post was abolished)',
    'The petitioner joined (year 2031 batch)',
    'The order was challenged (the 2031 order)',
    'The order was challenged (order dated 3 March 2031)',
    'The appeal was filed (filed in 2031)',
    'The post was filled (2031)',
    'The review was held (yearly review 2031)',
    'The return was filed (Year 2031 returns)',
    'The dues were paid (for the year 2031)',
    'दुकान सील की गई (अनुलग्नक २)',
    'पद समाप्त किया गया (वर्ष २०३१ बैच)',
    'पद समाप्त किया गया (२०३१ में पद समाप्त)',
    'आदेश दिनांकित था (आदेश दिनांक ३ मार्च २०३१)',
    'The hearing was held (hearing was on 3 March 2031)',
    'The fee was paid (year 2031 counsel)',
    'The report was filed (the year-end report of 2031)',
    'The matter was listed (matter of 2031)',
    'The session was held (2031-2032 session)',
    'The batch was trained (year 2031)',
    'The order was passed (taken from the order)',
    'The order was passed (as stated in the material).',
    'The cheque amount (stated in the notice) was fifty thousand rupees.',
    'The cheque amount was fifty thousand rupees (amount noted in the order).',
    'The notice was served (as stated in the notice).',
    'The cheque was issued (for Rs 5000 given in the notice) to the company.',
    'The land was sold (the 2031 sale mentioned in the order).',
    'The order was passed (2031 batch stated in the order).',
    'The order was passed (year 5000 stated in the order).',
    'The order was passed (year 1899 stated in the order).',
    'The order was passed (year 2201 stated in the order).',
    'The order was passed (year 2031 or 2032 stated in the order).',
    'The order was passed (order of 2031).',
    // what the closed pattern leaves out: the bracket begins elsewhere, a word is not in the pattern, or the source
    'The witness was examined (the statement was recorded in 2031).',
    'The appeal was dismissed (the order was given in 2031).',
    'The tenant was evicted (the 2031 notice was given).',
    'The payment was made (the cheque was given in 2031).',
    'The document was produced (the deed was written in 2031).',
    'The report was filed (the report was written in 2031).',
    'The witness was examined (the statement was read in 2031).',
    'The witness deposed (the report was shown in 2031).',
    'The court held (the order was adopted in 2031).',
    'The petition was dismissed (the order is of 2031).',
    'The petition was dismissed (the order was of 2031).',
    'आदेश पारित हुआ (आदेश २०३१ में दिया गया)।',
    'रिपोर्ट दाखिल की गई (रिपोर्ट २०३१ में लिखा गया)।',
    'भुगतान किया गया (चेक २०३१ में दिया गया)।',
    'The order was passed (year from the order dated 3 March 2031).',
    'The order was passed (3 year stated in the order).',
    'The order was passed (2031 dated 3 March stated in the order).',
    'The order was passed (2031 stated in the order dated 3 Smarch 2031).',
    'The order was passed (year stated in the report).',
    'The order was passed (year stated in the statement).',
    'The order was passed (year stated in the said notice of the court of the district of the state record).',
    'The order was passed (year stated in the material as 2031)',
    'The order was passed (year from the quote)',
    'The order was passed (year borrowed from the order)',
    'The order was passed (year inferred from the record)',
    'The order was passed (year supplied by the notice)',
    'The order was passed (year given in the paper)',
    'The order was passed (year mentioned in the case file)',
    'The order was passed (year according to the order)',
    'The order was passed (year of the order)',
    'The order was passed (year read from the document)',
    'The order was passed (year from the letter)',
    'The order was passed (as 2200 stated in the notice)',
    'आदेश पारित हुआ (आदेश से लिया गया वर्ष)',
    'आदेश पारित हुआ (वर्ष २०३१ सामग्री में बताया गया है)',
    'आदेश पारित हुआ (वर्ष शपथपत्र में स्पष्ट बताया गया है)',
    'आदेश पारित हुआ (२०३१ चेक में उल्लिखित)',
  ]
  it.each(stay)('keeps "%s"', (event) => {
    expect(read(event)).toBe(event)
    expect(withoutYearNote(event)).toBe(event)
  })
})
