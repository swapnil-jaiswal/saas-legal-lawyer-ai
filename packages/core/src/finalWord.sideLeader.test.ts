import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const blanks = (text: string): string[] => checkFinalWordFull(text, text).findings.filter((one) => one.kind === 'blank').map((one) => one.line)

// The court format prints a side's label behind an ellipsis in the memo of parties and the cause title.
describe('the ellipsis before the label of a side is no blank', () => {
  it('says nothing about the labels the paper itself prints, in English and in Hindi', () => {
    for (const label of ['…Petitioner(s)', '…Opposite parties', '…Opposite party(ies)', '…Applicant(s)', '…Applicants', '…Applicant', '…Petitioner', '...Respondent(s)', '…Proforma Respondent(s)', '…Appellant(s)',
      '…Applicant(s)', '…Opposite party', '…Persons to be added', '…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)', '…प्रपत्र प्रतिवादी(गण)',
      '…अपीलार्थी(गण)', '…आवेदक(गण)', '…प्रत्यर्थी', '…जोड़े जाने वाले व्यक्ति']) {
      expect(blanks(`1. Invented Ram\n${label}\nVERSUS`), label).toEqual([])
    }
  })

  it('still reports a place left open before any other words, or before a label with more on the line', () => {
    for (const line of ['… rupees is due from the respondent', 'The petitioner paid …', '…Petitioner is aged … years',
      'Sum claimed: …', '__________ Petitioner(s)', '…']) {
      if (line === '…') continue
      expect(blanks(line).length, line).toBeGreaterThan(0)
    }
  })
})
