// The cheque dates and the exact cheque amount reach the drafting request as confirmed facts. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor } from './buildDocument'
import { withDateFacts } from './dateFacts'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'

const notice = () => definitionFor('notice_ni_138')!
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_ni_138',
  facts: [{ id: 'f1', text: 'An invented fact.', source: 'advocate', status: 'confirmed', quote: null, createdAt: '' }],
  ...over,
})
const texts = (m: MatterBodyV1): string[] => withDateFacts(m, notice()).facts.map((f) => f.text)

describe('the cheque dates and amount as facts for the drafting request', () => {
  it('already carried the four date fields, and now carries the receipt and bank dates too', () => {
    const out = texts(matter({ dateValues: {
      cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
      notice_date: '2026-11-10', bank_information_date: '2026-10-21', notice_received_date: '2026-11-24',
      notice_return_date: '2026-11-25', notice_refusal_date: '2026-11-26',
    } }))
    expect(out).toContain('Date on the cheque: 1 October 2026.')
    expect(out).toContain('Date the cheque was presented: 20 October 2026.')
    expect(out).toContain('Date of the return memo: 22 October 2026.')
    expect(out).toContain('Date of the notice: 10 November 2026.')
    expect(out.some((t) => t.includes('21 October 2026'))).toBe(true)
    expect(out.some((t) => t.includes('24 November 2026'))).toBe(true)
    expect(out.some((t) => t.includes('25 November 2026'))).toBe(true)
    expect(out.some((t) => t.includes('26 November 2026'))).toBe(true)
  })

  it('carries the exact cheque amount typed in the cheque answer as a fact', () => {
    const out = texts(matter({ docAnswers: { cheque_amount: 'Rs 2,50,000 (Rupees two lakh fifty thousand only)' } }))
    expect(out.some((t) => t.includes('Rs 2,50,000 (Rupees two lakh fifty thousand only)'))).toBe(true)
  })
})
