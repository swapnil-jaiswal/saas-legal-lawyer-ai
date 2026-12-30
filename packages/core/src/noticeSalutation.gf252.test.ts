// One salutation-line rule, read by form: a closed greeting; a greeting word and a name ending in a comma; or a
// title and a short name without one. Any other line that looks like a greeting stays in the body and gives a note.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { noticeBodyTypedOpening } from './noticeParties'
import type { MatterBodyV1 } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const typed = (lines: string[]): string | null => noticeBodyTypedOpening({
  docTypeId: 'notice_tpa_106',
  sections: {
    notice_body: {
      sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: lines.map((text, at) => ({ id: `p-${String(at + 1)}`, text, factIds: [], basis: null })) }],
    },
  },
} as unknown as MatterBodyV1).salutationLine

describe('gf252: a salutation line is a short greeting line ending in a comma', () => {
  it.each([
    ['Dear customer,', 'Dear customer,'],
    ['प्रिय महोदय,', 'प्रिय महोदय,'],
    ['Respected Sir,', 'Respected Sir,'],
    ['आदरणीय महोदय,', 'आदरणीय महोदय,'],
    ['Dear Sir,', 'Dear Sir,'],
    ['Sir,', 'Sir,'],
    ['Dear Mr. Verma:', 'Dear Mr. Verma:'],
    ['Dear Sir and Madam,', 'Dear Sir and Madam,'],
    ['श्रीमान शाखा प्रबंधक महोदय,', 'श्रीमान शाखा प्रबंधक महोदय,'],
    ['Dear M/s. Sharma - Gupta Rent A Car,', 'Dear M/s. Sharma - Gupta Rent A Car,'],
    ['Dear M/s. Sharma — Rao Legal Associates,', 'Dear M/s. Sharma — Rao Legal Associates,'],
    ['Dear M/s. Sen & Co., Advocates,', 'Dear M/s. Sen & Co., Advocates,'],
    ['Dear Branch Manager, Kesar Nagar Branch,', 'Dear Branch Manager, Kesar Nagar Branch,'],
    ['Dear Branch Manager', 'Dear Branch Manager'],
    ['Dear Ms. Rao, Advocate,', 'Dear Ms. Rao, Advocate,'],
    ['Dear M/s. IT Solutions:', 'Dear M/s. IT Solutions:'],
    ['माननीय महोदय,', 'माननीय महोदय,'],
    ['महोदय।', 'महोदय।'],
    ['आदरणीय शाखा प्रबंधक', 'आदरणीय शाखा प्रबंधक'],
    ['Dear M/s. RS Traders,', 'Dear M/s. RS Traders,'],
    ['Dear M/s. Sharma – Gupta Associates,', 'Dear M/s. Sharma – Gupta Associates,'],
    ['Dear M/s. IT Solutions,', 'Dear M/s. IT Solutions,'],
    ['Dear M/s. Gupta Rent A Car,', 'Dear M/s. Gupta Rent A Car,'],
    ['आदरणीय मेसर्स शर्मा – गुप्ता एसोसिएट्स,', 'आदरणीय मेसर्स शर्मा – गुप्ता एसोसिएट्स,'],
    ['Dear M/s. 7 Star Traders,', 'Dear M/s. 7 Star Traders,'],
    ['Dear M/s 7 Star Traders', 'Dear M/s 7 Star Traders'],
    ['आदरणीय मेसर्स ७ स्टार ट्रेडर्स,', 'आदरणीय मेसर्स ७ स्टार ट्रेडर्स,'],
    ['Dear Mr. Verma', 'Dear Mr. Verma'],
    ['Dear Shri A.S. Verma,', 'Dear Shri A.S. Verma,'],
    ['Dear Mr. I. Verma,', 'Dear Mr. I. Verma,'],
    ['आदरणीय श्री वर्मा', 'आदरणीय श्री वर्मा'],
    ['Dear Shri Zorvan Quillfeather,', 'Dear Shri Zorvan Quillfeather,'],
    ['आदरणीय श्री वर्मा जी,', 'आदरणीय श्री वर्मा जी,'],
  ])('takes a comma-ended line: %s', (line, expected) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBe(expected)
  })

  it.each(['Sir/Madam', 'Dear Sir:', 'Respected Sir', 'महोदय/महोदया'])('takes the closed greeting without a comma: %s', (line) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBe(line)
  })

  it.each([
    'Dear Sir Please Pay:',
    'Dear Sir please pay,',
    'Dear Messrs. Rao & Sons — Transfer the balance,',
    'Dear M/s. Rao Traders - Reply Required,',
    'Dear M/s. Rao Traders deposit the balance,',
    'Dear M/s. Rao Traders — Collect Documents,',
    'Dear Sir Final Reminder:',
    'Dear Sir INR 50000:',
    'Dear Sir Section 138 Proceedings:',
    'Dear Mr. Verma Attend Hearing:',
    'Dear M/s. Rao Traders Final Reminder,',
    'Dear M/s. Rao Traders — INR 50000,',
    'आदरणीय मेसर्स शर्मा ट्रेडर्स — दुकान खाली कीजिए,',
    'Dear M/s. Sharma Traders — Pay Outstanding Rent,',
    'Dear M/s. Sharma Traders - Final Reminder,',
    'Dear M/s. Sharma Traders — Outstanding Dues,',
    'आदरणीय मेसर्स शर्मा ट्रेडर्स — बकाया किराया,',
    'Dear Mr. Verma — Final Reminder:',
    'Dear Dr. Sharma — Outstanding Dues:',
    'Dear Mr. Verma - Last Notice,',
    'Dear M/s. RS Traders you must pay,',
    'Dear M/s. RS Traders — Cheque No. 123456:',
    'Dear Mr. Verma — Rent for May 2030:',
    'Dear Sir Rs. 50,000:',
    'Dear Mr. Verma Rs. 50000:',
    'Dear Sir — Cheque No. 123456:',
    'Dear Sir - Rent for May 2030:',
    'Dear Sir Cheque No. 123456:',
    'महोदय — चेक संख्या १२३४५६:',
    'Dear Sir Ref. 12/2030:',
    'Sir, with reference to the above:',
    'महोदय, सविनय निवेदन निम्नानुसार:',
    'Dear Mr. Verma you must pay',
    'Dear Sir, Cheque dishonoured due to insufficient funds:',
    'Dear Sir, Ref: Cheque No. 123456:',
    'महोदय, बकाया किराया शेष:',
    'Dear Mr. Verma, you must pay,',
    'महोदय आपको भुगतान करना है:',
    'प्रिय महोदय कृपया भुगतान करें,',
    'Sir you are requested to pay',
    'Dear Sir please pay',
    'Respected Sir you must pay',
  ])('does not take a sentence: %s', (line) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBeNull()
  })

  it('counts at most 10 words on a comma-ended line', () => {
    expect(typed(['Dear one two three four five six seven eight nine,', 'Body.'])).toBe('Dear one two three four five six seven eight nine,')
    expect(typed(['Dear one two three four five six seven eight nine ten,', 'Body.'])).toBeNull()
  })

  it('tells the note before download about every greeting that is used', () => {
    const matter = (line: string) => ({ docTypeId: 'notice_tpa_106', sections: { notice_body: {
      sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p-1', text: line, factIds: [], basis: null }] }] } } }) as unknown as MatterBodyV1
    for (const line of ['Respected Sir,', 'मान्यवर,', 'Dear Mr. Verma:', 'Dear Chief Executive Officer', 'आदरणीय मेसर्स शर्मा ट्रेडर्स — दुकान खाली कीजिए,']) expect(noticeBodyTypedOpening(matter(line)).openingLike).toBe(true)
  })
})
