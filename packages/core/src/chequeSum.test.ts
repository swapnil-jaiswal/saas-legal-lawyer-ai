// The demand of a new section 138 notice against the cheque amount: what stops, what does not, and the one
// confirmation (a part payment endorsed on the cheque) with its two sums. Invented data only.
import { describe, expect, it } from 'vitest'
import { PART_PAYMENT_KEY, chequeSumMismatch, partPaymentConfirmed, withPartPayment } from './chequeSum'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const notice = (cheque: string, demand: string, layout: number | null = 2, extra: Record<string, string> = {}): MatterBodyV1 => ({
  ...emptyMatter(), ...(layout === null ? {} : { paperLayout: layout }), docTypeId: 'notice_ni_138',
  docAnswers: { ...(cheque === '' ? {} : { cheque_amount: cheque }), ...extra },
  sections: { notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
    rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'nb-1', text: demand, factIds: [], basis: null }] }] } } as never,
})
const item = (matter: MatterBodyV1) => exportGate({
  matter, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: 'notice_ni_138',
}).items.find((one) => one.id === 'cheque_demand_amount')
const pay = (sum: string): string => `You are hereby called upon to pay ${sum} within 15 days of receipt of this notice.`

describe('the demand against the cheque amount, new draft', () => {
  it.each([
    ['equal', '5,000', pay('Rs. 5,000'), 'pass'],
    ['equal without a comma', '5,000', pay('Rs. 5000'), 'pass'],
    ['equal with /-', '5000', pay('Rs. 5,000/-'), 'pass'],
    ['the box with /-', '5,000/-', pay('Rs. 5,000'), 'pass'],
    ['equal in Hindi digits', '5,000', pay('Rs. ५,०००'), 'pass'],
    ['lower', '5,000', pay('Rs. 4,000'), 'block'],
    ['higher', '5,000', pay('Rs. 6,000'), 'block'],
    ['one digit off', '5,000', pay('Rs. 50,000'), 'block'],
    ['lower in Hindi digits', '५,०००', pay('Rs. ४,०००'), 'block'],
    ['lower, repeated in words', '5,000', pay('Rs. 4,000/- (Rupees four thousand only)'), 'block'],
    ['lower, repeated in Hindi words', '5,000', pay('रु. ४,००० (चार हज़ार रुपये मात्र)'), 'block'],
    ['equal, repeated in words', '5,000', pay('Rs. 5,000/- (Rupees five thousand only)'), 'warn'],
    ['words in front and costs in figures', '5,000', pay('rupees five thousand with costs of Rs. 200'), 'warn'],
    ['words in front and an equal sum of costs', '200', pay('rupees five thousand with costs of Rs. 300'), 'warn'],
    ['in words only', '5,000', pay('rupees five thousand'), 'warn'],
    ['the exact sum and separate interest', '5,000', pay('Rs. 5,000 with interest of Rs. 300'), 'warn'],
    ['another sum and separate interest', '5,000', pay('Rs. 4,000 with interest of Rs. 300'), 'block'],
    ['two cheques that add up to the amount', '5,000', pay('Rs. 2,000 and Rs. 3,000'), 'warn'],
    ['two cheques, one of them the amount', '5,000', pay('Rs. 5,000 and Rs. 3,000'), 'warn'],
    ['nothing entered', '', pay('Rs. 4,000'), 'empty'],
  ])('%s', (_name, cheque, demand, status) => {
    expect(item(notice(cheque, demand))?.status).toBe(status)
  })

  it('names both sums, and stops also when the box for the demand cannot be read', () => {
    expect(item(notice('5,000', pay('Rs. 4,000')))?.detail).toEqual(['5,000', '4,000'])
    expect(item(notice('5,000', pay('Rs. 4,000'), 2, { demand_amount: 'as above' }))?.status).toBe('block')
  })

  it.each([null, 1])('an old draft (layout %s) keeps its warning and knows no confirmation', (layout) => {
    const old = notice('5,000', pay('Rs. 4,000'), layout)
    expect(item(old)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
    expect(chequeSumMismatch(old)).toBeNull()
    expect(withPartPayment(old, true).docAnswers).toEqual(old.docAnswers)
  })
})

describe('the confirmation of a part payment', () => {
  const typed = notice('5,000', pay('Rs. 4,000'))
  it('lets the balance stand as a warning, and can be taken back', () => {
    const yes = withPartPayment(typed, true)
    expect(yes.docAnswers?.[PART_PAYMENT_KEY]).toBe('500000|400000')
    expect(partPaymentConfirmed(yes, chequeSumMismatch(yes))).toBe(true)
    expect(item(yes)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
    expect(withPartPayment(yes, false)).toEqual(typed)
  })
  it('no longer counts once either sum changes', () => {
    const answers = withPartPayment(typed, true).docAnswers
    expect(item({ ...notice('5,000', pay('Rs. 3,000')), docAnswers: answers })?.status).toBe('block')
    expect(item({ ...typed, docAnswers: { ...answers, cheque_amount: '6,000' } })?.status).toBe('block')
  })
  it('is never stored for a demand above the cheque amount, or for an equal one', () => {
    for (const sum of ['Rs. 6,000', 'Rs. 5,000']) {
      const m = notice('5,000', pay(sum))
      expect(withPartPayment(m, true).docAnswers).toEqual(m.docAnswers)
    }
    expect(item(notice('5,000', pay('Rs. 6,000'), 2, { [PART_PAYMENT_KEY]: '500000|600000' }))?.status).toBe('block')
  })
})
