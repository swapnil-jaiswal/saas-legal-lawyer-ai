// The demand of a new section 138 notice against the cheque amount: what stops, what does not, and the one
// confirmation (a part payment endorsed on the cheque) with its two sums. Invented data only.
import { describe, expect, it } from 'vitest'
import { CHEQUE_SUM_KEY, chequeSumMismatch, chequeSumConfirmed, withChequeSumConfirmed } from './chequeSum'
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
    ['an extra sum without its sign', '5,000', pay('Rs. 5,000 plus 500/-'), 'warn'],
    ['an extra grouped sum without its sign', '5,000', pay('Rs. 5,000 and 3,000'), 'warn'],
    ['interest by rate and a date', '5,000', pay('Rs. 5,000/- with interest at 12% from 1 May 2030'), 'pass'],
    ['the exact sum with other words in brackets', '5,000', pay('Rs. 5,000 (and five hundred more)'), 'warn'],
    ['in words only', '5,000', pay('rupees five thousand'), 'warn'],
    ['the exact sum and separate interest', '5,000', pay('Rs. 5,000 with interest of Rs. 300'), 'block'],
    ['another sum and separate interest', '5,000', pay('Rs. 4,000 with interest of Rs. 300'), 'block'],
    ['two cheques that add up to the amount', '5,000', pay('Rs. 2,000 and Rs. 3,000'), 'warn'],
    ['two cheques, one of them the amount', '5,000', pay('Rs. 5,000 and Rs. 3,000'), 'block'],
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
    expect(withChequeSumConfirmed(old, true).docAnswers).toEqual(old.docAnswers)
  })
})

const HI = (sum: string): string =>
  `आपसे अपेक्षा की जाती है कि आप चेक की राशि ${sum} इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।`

describe('what the advocate can confirm', () => {
  const ROWS: readonly (readonly [string, string, string, 'part' | 'extra' | 'repeat' | null | 'none'])[] = [
    ['a total above the cheque', '5,000', pay('Rs. 3,000 and Rs. 3,000'), null],
    ['a total equal to the cheque', '5,000', pay('Rs. 2,000 and Rs. 3,000'), 'none'],
    ['the cheque amount and another sum', '5,000', pay('Rs. 5,000 and Rs. 500'), 'extra'],
    ['the same said to be principal', '5,000', pay('Rs. 5,000 and an additional Rs. 500 in principal'), 'extra'],
    ['the same said to be costs: words decide nothing', '5,000', pay('Rs. 5,000 with costs of Rs. 500'), 'extra'],
    ['the cheque amount twice', '5,000', pay('Rs. 5,000, that is Rs. 5,000,'), 'repeat'],
    ['the cheque amount with its words', '5,000', pay('Rs. 5,000 (Rupees five thousand only)'), 'none'],
    ['two lower sums', '5,000', pay('Rs. 4,000 and Rs. 500'), 'part'],
    ['a lower sum and one that lifts the total above', '5,000', pay('Rs. 4,000 and Rs. 1,500'), null],
    ['three sums, one the cheque amount', '5,000', pay('Rs. 5,000, Rs. 300 and Rs. 200'), 'extra'],
    ['three sums that add up', '5,000', pay('Rs. 2,000, Rs. 2,000 and Rs. 1,000'), 'none'],
    ['three sums above', '5,000', pay('Rs. 2,000, Rs. 2,000 and Rs. 2,000'), null],
    ['two cheques with their own sums, one of them typed', '5,000', pay('Rs. 5,000 for the first cheque and Rs. 3,000 for the second'), 'extra'],
    ['a sum told outside the demand', '5,000', `The cheque of Rs. 9,000 was discussed. ${pay('Rs. 5,000')}`, 'none'],
    ['words in brackets that are no repetition of the sum', '5,000', pay('Rs. 5,000 (and five hundred more)'), 'none'],
    ['a full Hindi demand, total above', '5,000', HI('रु. ३,००० और रु. ३,०००'), null],
    ['a full Hindi demand, another sum', '5,000', HI('रु. ५,००० और मूल राशि के अतिरिक्त रु. ५००'), 'extra'],
    ['a full Hindi demand, lower', '5,000', HI('रु. ४,०००'), 'part'],
    ['a full Hindi demand, equal', '5,000', HI('रु. ५,०००'), 'none'],
    ['one higher sum', '5,000', pay('Rs. 6,000'), null],
    ['Hindi digits, total above', '५,०००', pay('रु. ३,००० और रु. ३,०००'), null],
    ['Hindi digits, another sum', '5,000', pay('रु. ५,००० और रु. ५००'), 'extra'],
  ]
  it.each(ROWS)('%s', (_name, cheque, demand, reason) => {
    const m = notice(cheque, demand)
    const mismatch = chequeSumMismatch(m)
    expect(mismatch === null ? 'none' : mismatch.reason).toBe(reason)
    expect(item(m)?.status === 'block').toBe(reason !== 'none')
    const yes = withChequeSumConfirmed(m, true)
    if (reason === null || reason === 'none') {
      // Nothing is stored, and a stored answer for these very sums would not count either.
      expect(yes.docAnswers).toEqual(m.docAnswers)
      const forced = { ...m, docAnswers: { ...m.docAnswers, [CHEQUE_SUM_KEY]: mismatch?.pair ?? '500000' } }
      expect(item(forced)?.status === 'block').toBe(reason === null)
      return
    }
    expect(item(yes)?.status).toBe('warn')
    expect(item(yes)?.detail).toEqual([mismatch?.cheque, mismatch?.demanded])
    expect(withChequeSumConfirmed(yes, false)).toEqual(m)
    expect(item(withChequeSumConfirmed(yes, false))?.status).toBe('block')
    // Another other sum, or another cheque amount: the answer no longer counts.
    const answers = yes.docAnswers
    expect(item({ ...notice(cheque, demand.replace(/ (within 15 days|इस सूचना)/, ' and Rs. 77 $1')), docAnswers: answers })?.status).toBe('block')
    expect(item({ ...m, docAnswers: { ...answers, cheque_amount: '9,999' } })?.status).toBe('block')
  })
  it('an old draft is never asked', () => {
    const old = notice('5,000', pay('Rs. 5,000 and Rs. 500'), null)
    expect(chequeSumMismatch(old)).toBeNull()
    expect(item(old)?.status).toBe('warn')
  })
})

describe('the confirmation of a part payment', () => {
  const typed = notice('5,000', pay('Rs. 4,000'))
  it('lets the balance stand as a warning, and can be taken back', () => {
    const yes = withChequeSumConfirmed(typed, true)
    expect(yes.docAnswers?.[CHEQUE_SUM_KEY]).toBe('500000|400000')
    expect(chequeSumConfirmed(yes, chequeSumMismatch(yes))).toBe(true)
    expect(item(yes)).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: ['5,000', '4,000'] })
    expect(withChequeSumConfirmed(yes, false)).toEqual(typed)
  })
  it('no longer counts once either sum changes', () => {
    const answers = withChequeSumConfirmed(typed, true).docAnswers
    expect(item({ ...notice('5,000', pay('Rs. 3,000')), docAnswers: answers })?.status).toBe('block')
    expect(item({ ...typed, docAnswers: { ...answers, cheque_amount: '6,000' } })?.status).toBe('block')
  })
  it('is never stored for a demand above the cheque amount, or for an equal one', () => {
    for (const sum of ['Rs. 6,000', 'Rs. 5,000']) {
      const m = notice('5,000', pay(sum))
      expect(withChequeSumConfirmed(m, true).docAnswers).toEqual(m.docAnswers)
    }
    expect(item(notice('5,000', pay('Rs. 6,000'), 2, { [CHEQUE_SUM_KEY]: '500000|600000' }))?.status).toBe('block')
  })
})
