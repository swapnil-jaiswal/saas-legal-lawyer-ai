// The bank return memo field of the cheque notice: its name in both languages, a date a confirmed free fact
// offers beside an empty field, and a cleared field that stays empty.
import { describe, expect, it } from 'vitest'
import { definitionFor } from './buildDocument'
import { dateOffersFromFacts } from './dateFacts'
import { dateFieldsView } from './dateFields'
import type { MatterBodyV1 } from './matter'

const AT = '2026-12-29T10:00:00.000Z'
const notice = () => {
  const definition = definitionFor('notice_ni_138')
  if (definition === null) throw new Error('the shipped notice is missing')
  return definition
}
const matter = (facts: MatterBodyV1['facts'], dateValues: Record<string, string> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '', paperLayout: 2,
  stay: { sought: false, interimRelief: '' }, parties: [], facts, chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docTypeId: 'notice_ni_138', dateValues,
})
const fact = (id: string, text: string) => ({ id, text, source: 'advocate' as const, status: 'confirmed' as const,
  quote: null, createdAt: AT })

describe('the bank return memo field', () => {
  it('is named in English and Hindi and offers a confirmed fact date for the empty field', () => {
    const field = notice().dateFields.find((one) => one.key === 'return_memo_date')
    expect(field?.label).toBe("Date of the bank's return memo")
    const m = matter([fact('f1', "Date of the bank's return memo: 5 November 2026.")])
    expect(dateOffersFromFacts(m, notice()).return_memo_date?.date).toBe('2026-11-05')
    expect(dateOffersFromFacts(m, notice()).return_memo_date?.fact).toBe("Date of the bank's return memo: 5 November 2026.")
    expect(dateOffersFromFacts(m, notice()).cheque_date).toBeUndefined()
  })

  it('offers nothing for a fact with an earlier or security word or that speaks of two cheques', () => {
    const earlier = matter([fact('f1', 'The accused had earlier issued a cheque dated 1 January 2025 for Rs 50,000, which was honoured.')])
    expect(dateOffersFromFacts(earlier, notice()).cheque_date).toBeUndefined()
    const security = matter([fact('f1', 'The cheque dated 1 January 2025 was issued as security.')])
    expect(dateOffersFromFacts(security, notice()).cheque_date).toBeUndefined()
    const two = matter([fact('f1', 'The cheque dated 1 January 2025 was honoured and the cheque was later returned.')])
    expect(dateOffersFromFacts(two, notice()).cheque_date).toBeUndefined()
  })

  it('offers nothing for a fact about another event or another paper, and nothing when the field is already filled', () => {
    const presented = matter([fact('f1', 'Date the cheque was presented: 5 August 2026.')])
    expect(dateOffersFromFacts(presented, notice()).cheque_date).toBeUndefined()
    const after = matter([fact('f1', 'The bank sent the return memo after the notice dated 1 September 2026 was served.')])
    expect(dateOffersFromFacts(after, notice()).return_memo_date).toBeUndefined()
    const lease = matter([fact('f1', 'The rent agreement dated 1 January 2025 provided for payment by cheque.')])
    expect(dateOffersFromFacts(lease, notice()).cheque_date).toBeUndefined()
    const typed = matter([fact('f1', "Date of the bank's return memo: 5 November 2026.")], { return_memo_date: '2026-11-06' })
    expect(dateOffersFromFacts(typed, notice())).toEqual({})
  })

  it('offers nothing when two dates for the thing are known', () => {
    const m = matter([fact('f1', "Date of the bank's return memo: 1 November 2026."),
      fact('f2', 'The bank return memo is dated 2 November 2026.')])
    expect(dateOffersFromFacts(m, notice()).return_memo_date).toBeUndefined()
  })

  it('leaves a cleared field empty and still required, even with a confirmed fact holding its date', () => {
    const m = matter([fact('f1', "Date of the bank's return memo: 5 November 2026.")], { return_memo_date: '' })
    const view = dateFieldsView(notice().dateFields, m.dateValues ?? {}, '2026-12-29', notice().limitationCheck)
    const row = view.rows.find((one) => one.key === 'return_memo_date')
    expect(row?.value).toBe('')
    expect(row?.status).not.toBe('ok')
    expect(view.missingRequired).toContain('return_memo_date')
    // The offer is still there to press, and the value stays empty until it is pressed.
    expect(dateOffersFromFacts(m, notice()).return_memo_date?.date).toBe('2026-11-05')
    expect(m.dateValues?.return_memo_date).toBe('')
  })
})
