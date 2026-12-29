// Section 138 notice: one paragraph must demand payment within 15 days of receipt of the notice.
import { describe, expect, it } from 'vitest'
import { demandParagraph, hasDemand } from './noticeDemand'

const READY = 'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.'

describe('hasDemand', () => {
  it('is true for one paragraph that asks to pay and names fifteen days from receipt', () => {
    expect(hasDemand([READY])).toBe(true)
  })

  it('reads pay, remit and payment wording, and Hindi words', () => {
    expect(hasDemand(['Please make payment of the cheque amount within fifteen days of receipt of this notice.'])).toBe(true)
    expect(hasDemand(['Kindly remit the sum within 15 days of the receipt of the notice.'])).toBe(true)
    expect(hasDemand(['आप मेरे मुवक्किल को इस नोटिस की प्राप्ति के 15 दिन में भुगतान करें।'])).toBe(true)
    expect(hasDemand(['चेक की राशि अदा करें, नोटिस की प्राप्ति से १५ दिन के भीतर।'])).toBe(true)
  })

  it('is false when no paragraph asks for payment, or no time is named, or it only tells of an earlier demand', () => {
    expect(hasDemand(['The demand made in this notice is for a cheque amount of Rs. 1,25,000.'])).toBe(false)
    expect(hasDemand(['By my earlier notice I called upon you to pay within 15 days of receipt of that notice.'])).toBe(false)
    expect(hasDemand(['You are called upon to pay the cheque amount to my client.'])).toBe(false)
    expect(hasDemand(['You are called upon to pay within 15 days of the receipt of this notice.'])).toBe(true)
    expect(hasDemand(['You should pay the cheque amount.'])).toBe(false)
    expect(hasDemand([''])).toBe(false)
  })
})

describe('demandParagraph', () => {
  it('gives the ready English paragraph and keeps the typed amount with one Rs.', () => {
    expect(demandParagraph({ docAnswers: { cheque_amount: '1,25,000' } })).toBe(READY)
    expect(demandParagraph({ docAnswers: { cheque_amount: 'Rs. 1,25,000' } })).toBe(READY)
  })

  it('prints the app blank when no amount is typed', () => {
    expect(demandParagraph({})).toContain('Rs. __________')
  })

  it('gives natural court Hindi in a Hindi draft', () => {
    const hi = demandParagraph({ draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    expect(hi).toContain('1,25,000')
    expect(hi).toContain('15 दिन')
    expect(hi).toMatch(/धारा 138/)
    expect(hasDemand([hi])).toBe(true)
  })
})
