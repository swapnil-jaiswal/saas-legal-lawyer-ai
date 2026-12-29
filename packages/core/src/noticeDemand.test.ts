// Section 138 notice: the whole body is judged sentence by sentence for a demand to pay within 15 days of receipt.
import { describe, expect, it } from 'vitest'
import { demandAmountText, demandInsertIndex, demandParagraph, demandState, isClosingParagraph,
  insertDemandParagraph } from './noticeDemand'
import { emptyMatter } from './matterOps'
import { undoEdit } from './paragraphEdit'
import type { MatterBodyV1 } from './matter'

const READY = 'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000/-, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.'

// The reviewer's wordings of a good demand: every one of these must come back clear.
const REVIEWER_CLEAR: readonly string[] = [
  'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of receipt hereof.',
  'We require you to pay the cheque amount within fifteen days of the date of receipt of this legal notice.',
  'Payment of Rs. 1,25,000 is demanded within 15 days of the service of this notice.',
  'Please make payment within 15 days of receipt of this notice.',
  'You are requested to make the payment of Rs. 1,25,000 within 15 days from the date of receipt of this notice.',
  'My client demands payment of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are directed to pay the sum of Rs. 1,25,000 within 15 (fifteen) days of receipt of this notice.',
  'Kindly pay Rs. 1,25,000 within fifteen days of the receipt of this notice.',
  'आप मेरे मुवक्किल को नोटिस प्राप्त होने के 15 दिन के भीतर रु. 1,25,000 अदा करें।',
  'आप मेरे मुवक्किल को नोटिस मिलने के 15 दिन में भुगतान करें।',
  'आपसे अपेक्षा की जाती है कि आप इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान कर दें।',
  'आपको सूचित किया जाता है कि नोटिस की तामील से 15 दिन के भीतर चेक की राशि अदा करें।',
  'चेक की राशि का भुगतान इस नोटिस की तामील के 15 दिन के भीतर करने की मांग की जाती है।',
  'You are called upon to pay the cheque amount within 15 days of the service of this legal notice.',
  'I call upon you to pay Rs. 1,25,000 within 15 days of your receipt of this notice.',
  'You are hereby required to pay the amount within 15 days of the receipt of the notice.',
  'My client instructs me to demand payment of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'Pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You must pay Rs. 1,25,000 within fifteen days of receipt of this notice.',
  'The cheque amount of Rs. 1,25,000 shall be paid within 15 days of receipt of this notice.',
  'You are called upon to pay Rs. 1,25,000 within 15 days of the receipt of this notice; failing which proceedings will follow.',
  'Please pay Rs. 1,25,000 within 15 days of receipt of this notice, failing which my client will file a complaint.',
  'As per my earlier letter the cheque was dishonoured. You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are hereby called upon to pay Rs. 1,25,000 to my client within 15 days of receipt of this notice dated today.',
  'Under section 138 you are required to pay the cheque amount within 15 days of receipt of this notice.',
  'I request you to pay Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are called upon to make payment of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'आप इस नोटिस की प्राप्ति से 15 दिन के भीतर चेक की राशि अदा कर दें।',
  'आपसे निवेदन है कि इस नोटिस के मिलने के 15 दिन के अंदर भुगतान करें।',
  'You are called upon to pay Rs. 1,25,000 within 15 days of receipt thereof.',
  'The drawer is hereby called upon to pay the cheque amount within fifteen (15) days of receipt of this notice.',
  'You are called upon to pay the cheque amount within 15 days of the date of receipt of this notice.',
]

// Twenty more of our own, English and Hindi.
const OWN_CLEAR: readonly string[] = [
  READY,
  'Demand is hereby made that you pay Rs. 1,25,000 within 15 days of receipt of this notice.',
  'Through this notice you are called upon to pay the cheque amount within 15 days of the date of service of this notice.',
  'Within 15 days of receipt of this notice, you are called upon to pay the cheque amount of Rs. 1,25,000.',
  'You are requested to pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'Notice is hereby given that you are required to pay Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are called upon to pay the cheque amount within fifteen days from the date of receipt of this notice.',
  'Please remit Rs. 1,25,000 within 15 days of receipt of this notice.',
  'Make the payment of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are hereby called upon to pay Rs. 1,25,000 within 15 days of service of this notice, at your risk as to costs.',
  'आप मेरे मुवक्किल को इस नोटिस की प्राप्ति के पन्द्रह दिन के भीतर रु. 1,25,000 अदा करें।',
  'आपसे एतद्द्वारा मांग की जाती है कि आप नोटिस मिलने के 15 दिन के भीतर भुगतान करें।',
  'आप नोटिस प्राप्त होने के १५ दिन के भीतर चेक की राशि अदा करें।',
  'इस नोटिस की तामील के 15 दिन में भुगतान करने की मांग की जाती है।',
  'You are called upon to pay Rs. 1,25,000 within 15 days of the receipt of this notice dated 1 January.',
  'The amount of the cheque is demanded within 15 days of the receipt of this notice.',
  'You are hereby requested to pay the amount of the cheque within fifteen (15) days from receipt of this notice.',
  'You shall pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'I call upon you to make payment within 15 days of the receipt of this notice.',
  'नोटिस प्राप्त होने के 15 दिन के भीतर रु. 1,25,000 का भुगतान करें।',
]

// Wordings that are not a clear demand, with what they must be called instead.
const NOT_CLEAR: readonly (readonly [string, 'unclear' | 'none'])[] = [
  ['If you fail to pay within 15 days of receipt of this notice, my client will file a complaint', 'unclear'],
  ['You are requested to reply within 15 days of receipt of this notice and explain why you did not pay.', 'unclear'],
  ['You are requested to pay within 30 days of receipt of this notice although the cheque is dated 15 March.', 'unclear'],
  ['You need not pay within 15 days of receipt of this notice.', 'unclear'],
  ['Failing which, you are called upon to pay within 15 days of receipt of this notice.', 'unclear'],
  ['In case you do not pay within 15 days of receipt of this notice, proceedings will follow.', 'unclear'],
  ['यदि आप इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान नहीं करेंगे तो कार्यवाही होगी।', 'unclear'],
  ['आपको इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान करने की आवश्यकता नहीं है।', 'unclear'],
  ['By my earlier notice I called upon you to pay within 15 days of receipt of that notice.', 'unclear'],
  ['You are called upon to pay the cheque amount to my client.', 'none'],
  ['The cheque was dishonoured. The demand made in this notice is noted.', 'none'],
  ['You should pay the cheque amount.', 'none'],
  ['The demand made in this notice is for a cheque amount of Rs. 1,25,000.', 'none'],
  ['', 'none'],
]

describe('demandState', () => {
  it.each(REVIEWER_CLEAR)('clear: %s', (text) => {
    expect(demandState([text])).toBe('clear')
  })
  it.each(OWN_CLEAR)('clear (own): %s', (text) => {
    expect(demandState([text])).toBe('clear')
  })
  it('a demand split over two neighbouring paragraphs is clear', () => {
    expect(demandState(['You are called upon to pay the cheque amount of Rs. 1,25,000',
      'within 15 days of receipt of this notice.'])).toBe('clear')
  })
  it('a paragraph mentioning an earlier letter still clears through its demand sentence', () => {
    expect(demandState(['As per my earlier letter the cheque was dishonoured and the demand was ignored.',
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.'])).toBe('clear')
  })
  it.each(NOT_CLEAR)('not clear: %s -> %s', (text, expected) => {
    expect(demandState([text])).toBe(expected)
  })
  it('reads pay, remit and payment wording, and Hindi words', () => {
    expect(demandState(['Please make payment of the cheque amount within fifteen days of receipt of this notice.'])).toBe('clear')
    expect(demandState(['Kindly remit the sum within 15 days of the receipt of the notice.'])).toBe('clear')
    expect(demandState(['आप मेरे मुवक्किल को इस नोटिस की प्राप्ति के 15 दिन में भुगतान करें।'])).toBe('clear')
    expect(demandState(['चेक की राशि अदा करें, नोटिस की प्राप्ति से १५ दिन के भीतर।'])).toBe('clear')
  })
})

describe('closing paragraphs and the place of the demand', () => {
  it('recognises closing paragraphs by whole words only', () => {
    expect(isClosingParagraph('My client reserves all his rights.')).toBe(true)
    expect(isClosingParagraph('All rights are reserved.')).toBe(true)
    expect(isClosingParagraph('A copy of this notice is retained for our records.')).toBe(true)
    expect(isClosingParagraph('Yours faithfully,')).toBe(true)
    expect(isClosingParagraph('भवदीय')).toBe(true)
    expect(isClosingParagraph('प्रति सुरक्षित')).toBe(true)
    expect(isClosingParagraph('सभी अधिकार सुरक्षित')).toBe(true)
    expect(isClosingParagraph('अधिकारी')).toBe(false)
    expect(isClosingParagraph('ब्याज की दर प्रतिशत में है।')).toBe(false)
  })

  it('goes after the last paragraph that is not a closing one', () => {
    expect(demandInsertIndex(['Body text.', 'My client reserves all his rights.', 'Yours faithfully,'])).toBe(1)
    expect(demandInsertIndex(['Body text.', 'Yours faithfully,'])).toBe(1)
    expect(demandInsertIndex(['Body text.'])).toBe(1)
    expect(demandInsertIndex(['Yours faithfully,'])).toBe(0)
  })
})

describe('demandAmountText', () => {
  it('puts one currency mark on, with /- for a figure of digits only', () => {
    expect(demandAmountText('1,25,000')).toBe('Rs. 1,25,000/-')
    expect(demandAmountText('Rs. 1,25,000')).toBe('Rs. 1,25,000/-')
    expect(demandAmountText('₹1,25,000')).toBe('Rs. 1,25,000/-')
    expect(demandAmountText('Rs 5,00,000.')).toBe('Rs. 5,00,000/-')
    expect(demandAmountText('Rs. 5,00,000.,')).toBe('Rs. 5,00,000/-')
    expect(demandAmountText('5,00,000/-')).toBe('Rs. 5,00,000/-')
    expect(demandAmountText('रु. 5,00,000')).toBe('Rs. 5,00,000/-')
    expect(demandAmountText('रु. 5,00,000', 'hi')).toBe('रु. 5,00,000/-')
  })
  it('keeps words alone as typed, and a scale form after the mark', () => {
    expect(demandAmountText('Rupees five lakh only')).toBe('Rupees five lakh only')
    expect(demandAmountText('5 lakh')).toBe('Rs. 5 lakh')
    expect(demandAmountText('5 लाख', 'hi')).toBe('रु. 5 लाख')
  })
  it('keeps the blank when no amount is typed', () => {
    expect(demandAmountText('')).toBe('Rs. __________')
    expect(demandAmountText(undefined, 'hi')).toBe('रु. __________')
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
    expect(demandState([hi])).toBe('clear')
  })
})

describe('insertDemandParagraph', () => {
  const body = (paragraphs: string[], status: 'approved' | 'stale' = 'approved',
    staleBecause: string | null = null): MatterBodyV1 => ({
    ...emptyMatter(),
    docTypeId: 'notice_ni_138',
    docAnswers: { cheque_amount: '1,25,000' },
    sections: {
      notice_body: { sectionId: 'notice_body', status, currentRev: 1, staleBecause, revisions: [{
        rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
        paragraphs: paragraphs.map((text, at) => ({ id: `nb-${String(at + 1)}`, text, factIds: [], basis: null })) }] },
    } as never,
  })

  it('adds after the last non-closing paragraph', () => {
    const m = body(['The cheque was dishonoured.', 'My client reserves all his rights.', 'Yours faithfully,'])
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(out?.matter.sections.notice_body?.revisions[0]?.paragraphs.map((p) => p.id))
      .toEqual(['nb-1', 'new-1', 'nb-2', 'nb-3'])
    expect(out?.hostId).toBe('nb-1')
    expect(out?.matter.sections.notice_body?.status).toBe('drafted')
  })

  it('keeps a stale section stale with its reason, also the case register reason', () => {
    const m = body(['The cheque was dishonoured.'], 'stale', 'case_register')
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(out?.matter.sections.notice_body?.status).toBe('stale')
    expect(out?.matter.sections.notice_body?.staleBecause).toBe('case_register')
  })

  it('adds nothing when the body already holds a clear demand or is empty', () => {
    expect(insertDemandParagraph(body([READY]), { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })).toBeNull()
    expect(insertDemandParagraph(body(['']), { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })).toBeNull()
  })

  it('one step of Undo takes the added paragraph out again', () => {
    const m = body(['The cheque was dishonoured.', 'Yours faithfully,'])
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    if (out === null) throw new Error('no insertion')
    const undone = undoEdit(out.matter, 'notice_body', out.hostId, out.before)
    expect(undone.sections.notice_body?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(['The cheque was dishonoured.', 'Yours faithfully,'])
  })

  it('still adds over an unclear wording, which the advocate may keep beside it', () => {
    const out = insertDemandParagraph(body(['You need not pay within 15 days of receipt of this notice.']),
      { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(out?.matter.sections.notice_body?.revisions[0]?.paragraphs).toHaveLength(2)
  })
})
