// A sum written in words in brackets is the sum, not a person: the detail check draws no line for it when the draft
// states the same sum. Invented text only.
import { describe, expect, it } from 'vitest'
import { detailGaps } from './factDetails'

describe('detailGaps: a sum written in words beside its digits is no person', () => {
  it('draws no line when the draft states the same sum', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The plaintiff paid Rs. 5,00,000/- (Rupees Five Lakh only) to the defendant.', status: 'confirmed' }],
      draft: 'The plaintiff paid Rs. 5,00,000/- to the defendant.',
    })
    expect(gaps).toEqual([])
  })

  it('draws no line for a sum in words in brackets with Devanagari digits beside it', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The price was ₹ १२,५०,००० (Rupees Twelve Lakh Fifty Thousand only).', status: 'confirmed' }],
      draft: 'The price was Rs 12,50,000.',
    })
    expect(gaps).toEqual([])
  })

  it('draws no line for a sentence that starts with a money mark', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'Paid Rs. 5,00,000/- by the plaintiff.', status: 'confirmed' }],
      draft: 'The plaintiff paid 5,00,000/-.',
    })
    expect(gaps).toEqual([])
  })

  it('still reports a person beside a sum', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The plaintiff paid Rs. 5,00,000/- to Ramesh Kumar.', status: 'confirmed' }],
      draft: 'The plaintiff paid Rs. 5,00,000/-.',
    })
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['person', 'Ramesh Kumar']])
  })
})
