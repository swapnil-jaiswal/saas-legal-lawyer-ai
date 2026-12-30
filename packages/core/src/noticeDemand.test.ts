// Section 138 notice: three outcomes only — the app's own demand or one strict pattern is clear, a paper with no
// 15 days is none, and everything else is unclear (never blocks, drafting adds no second demand).
import { describe, expect, it } from 'vitest'
import { amountValue, demandAmountText, demandInsertIndex, demandParagraph,
  demandState, isClosingParagraph, insertDemandParagraph, markedFigures } from './noticeDemand'
import { emptyMatter } from './matterOps'
import { editParagraph, undoEdit } from './paragraphEdit'
import type { MatterBodyV1 } from './matter'

const READY = 'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000/-, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.';
// An advocate on the record: the app paragraph then speaks for the client, else for the sender themself.
const ADVOCATE = { caseDetails: { advocateName: 'Invented Advocate' } };
const SELF = 'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000/-, to me within 15 days of the receipt of this notice, failing which I will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.';

const CLEAR: readonly string[] = [
  'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice.',
  'You are called upon to pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'I call upon you to pay Rs. 1,25,000 within 15 days of the receipt of this notice.',
  'You are called upon to pay M/s. Kaveri Traders Rs. 1,25,000 within 15 days of receipt of this notice.',
  READY,
  'आपसे भुगतान करने की माँग की जाती है कि रु. 1,25,000 इस सूचना की प्राप्ति के 15 दिन के भीतर दें।',
  'आपसे एतद्द्वारा अपेक्षा की जाती है कि आप मेरे मुवक्किल को चेक की राशि रु. 1,25,000 इस सूचना की प्राप्ति के 15 दिन के भीतर अदा करें।',
]

// Wordings the report names that are not a demand: none may ever read clear.
const NOT_CLEAR: readonly (readonly [string, 'unclear' | 'none'])[] = [
  ['On non-payment within 15 days of receipt of this notice, my client shall prosecute you', 'unclear'],
  ['Should payment not be received within 15 days of this notice', 'unclear'],
  ['This notice does not ask you to pay within 15 days of receipt of this notice', 'unclear'],
  ['You will not be required to pay within 15 days of receipt of this notice', 'unclear'],
  ['भुगतान नहीं हुआ तो 15 दिन के भीतर सामना करना होगा', 'unclear'],
  ['भुगतान ना करें 15 दिन के भीतर', 'unclear'],
  ['The cheque amount has not been paid. You are called upon to return the blank cheques within 15 days of receipt of this notice.', 'unclear'],
  ['On your failure to pay the cheque amount within 15 days of receipt of this notice, my client shall prosecute you.', 'unclear'],
  ['You are not called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.', 'unclear'],
  ['My client does not demand payment of Rs. 1,25,000 within 15 days of receipt of this notice.', 'unclear'],
  ['You are called upon to pay the cheque amount within 15 days of receipt of the earlier notice.', 'unclear'],
  ['You are called upon to pay the cheque amount within 15 days of receipt of this notice, failing which proceedings will follow.', 'unclear'],
  ['If you do not pay Rs. 1,25,000 within 15 days of receipt of this notice, my client will file a complaint.', 'unclear'],
  ['You need not pay anything within 15 days of receipt of this notice.', 'unclear'],
  ['You are requested to explain within 15 days of receipt of this notice why the cheque amount was not paid.', 'unclear'],
  ['इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान न करने पर आपको कार्यवाही का सामना करना होगा।', 'unclear'],
  ['इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान मत करें।', 'unclear'],
  ['आप से इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान करने की आवश्यकता नहीं है।', 'unclear'],
  ['You are called upon to pay the cheque amount to my client.', 'none'],
  ['The cheque was dishonoured and the demand made in this notice was noted.', 'none'],
  ['The demand made in this notice is for a cheque amount of Rs. 1,25,000.', 'none'],
  ['You should pay the sum demanded in this notice.', 'none'],
  ['', 'none'],
]

// Forty wordings of the report: twenty real demands (not none when they name 15 days) and twenty non-demands
// (never clear).
const FORTY_GOOD: readonly string[] = [
  'Through this notice my client calls upon you to pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'You are hereby required to repay Rs. 1,25,000 within 15 days from the date of receipt of this notice.',
  'We call upon you to make good the amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'I call upon you to pay the cheque amount of Rs. 1,25,000 to my client. Kindly do so within 15 days of receipt of this notice.',
  'Without prejudice to our rights, my client calls upon you to pay Rs. 1,25,000 within 15 days of receipt of this notice and inform me of the payment.',
  'You are directed to pay the cheque amount of Rs. 1,25,000 within 15 days of receipt of this notice.',
  'We require you to remit Rs. 1,25,000 within fifteen days of the receipt of this legal notice.',
  'You must pay Rs. 1,25,000 to the holder in due course within 15 days of receipt of this notice.',
  'Demand is hereby made that you pay the cheque amount within 15 clear days from the date of receipt of this notice.',
  'Pay Rs. 1,25,000 to my client within 15 days of receipt of this notice, failing which we shall proceed under section 138.',
  'आप मेरे मुवक्किल को इस नोटिस की प्राप्ति के 15 दिन के भीतर रु. 1,25,000 चुका दें।',
  'आपसे निवेदन है कि नोटिस मिलने के 15 दिवस के भीतर चेक की राशि अदा करें।',
  'इस नोटिस की तामील के 15 दिन के भीतर भुगतान कीजिए।',
  'आप इस नोटिस के मिलने के 15 दिन के भीतर रु. 1,25,000 का भुगतान कर दें।',
  'नोटिस प्राप्त होने के 15 दिन के भीतर मेरे मुवक्किल को राशि चुकाएं।',
  'आपसे अपेक्षा की जाती है कि आप इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान करें।',
  'चेक की राशि रु. 1,25,000 इस नोटिस की तामील के 15 दिन के भीतर अदा करने की मांग की जाती है।',
  'आपको सूचित किया जाता है कि इस नोटिस की प्राप्ति के 15 दिन में भुगतान कीजिए।',
  'मेरे मुवक्किल की ओर से आपको सूचित किया जाता है कि नोटिस मिलने के 15 दिन के भीतर भुगतान करें।',
  'इस नोटिस की प्राप्ति के 15 दिन के भीतर मेरे मुवक्किल को चेक की राशि अदा कीजिए।',
]
const FORTY_BAD: readonly (readonly [string, 'unclear' | 'none'])[] = [
  ['Upon your failure to make payment within 15 days of receipt of this notice, proceedings will be started against you.', 'unclear'],
  ['You are hereby informed that you are not required to pay Rs. 1,25,000 within 15 days of receipt of this notice.', 'unclear'],
  ['My client hereby states that he does not demand the cheque amount within 15 days of receipt of this notice.', 'unclear'],
  ['You are directed to pay the cheque amount within 15 days of receipt of the previous notice.', 'unclear'],
  ['If you do not pay Rs. 1,25,000 within 15 days of receipt of this notice, my client will file a complaint.', 'unclear'],
  ['You need not pay anything within 15 days of receipt of this notice.', 'unclear'],
  ['You are requested to explain within 15 days of receipt of this notice why the cheque amount was not paid.', 'unclear'],
  ['In case payment is not made within 15 days of receipt of this notice, proceedings shall follow.', 'unclear'],
  ['Please pay the cheque amount within 30 days of receipt of this notice.', 'none'],
  ['You are called upon to pay Rs. 1,25,000 within 15 days of receipt of my earlier notice.', 'unclear'],
  ['इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान न करने पर आपको कार्यवाही का सामना करना होगा।', 'unclear'],
  ['आपसे इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान करने की आवश्यकता नहीं है।', 'unclear'],
  ['इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान मत करें।', 'unclear'],
  ['इस नोटिस की प्राप्ति के 15 दिन के भीतर उत्तर देने का निवेदन है, क्योंकि भुगतान नहीं हुआ।', 'unclear'],
  ['पूर्व नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान की मांग की गई थी।', 'unclear'],
  ['यदि आप इस नोटिस की प्राप्ति के 15 दिन के भीतर भुगतान नहीं करते हैं तो कार्यवाही होगी।', 'unclear'],
  ['You are called upon to pay the cheque amount to my client.', 'none'],
  ['The cheque was dishonoured and the demand made in this notice was noted.', 'none'],
  ['The demand made in this notice is for a cheque amount of Rs. 1,25,000.', 'none'],
  ['You should pay the sum demanded in this notice.', 'none'],
]

describe('demandState', () => {
  it.each(CLEAR)('clear: %s', (text) => {
    expect(demandState([text])).toBe('clear')
  })
  it.each(NOT_CLEAR)('not clear: %s -> %s', (text, expected) => {
    expect(demandState([text])).toBe(expected)
  })
  it('the app paragraph is clear in both languages, with its failing which clause', () => {
    expect(demandState([demandParagraph({ ...ADVOCATE, docAnswers: { cheque_amount: '1,25,000' } })])).toBe('clear')
    expect(demandState([demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })])).toBe('clear')
  })
  it('judges all forty wordings of the report: no wrong sentence ever reads clear', () => {
    for (const text of FORTY_GOOD) expect(demandState([text]), text).not.toBe('none')
    for (const [text, expected] of FORTY_BAD) {
      expect(demandState([text]), text).toBe(expected)
      expect(demandState([text]), text).not.toBe('clear')
    }
  })
  it('reads a sentence split by single line breaks as one sentence', () => {
    expect(demandState(['You are called upon to pay\nRs. 1,25,000 to my client\nwithin 15 days of receipt of this notice.']))
      .toBe('clear')
  })
  it('reads the app paragraph with the sum and names changed', () => {
    const changed = READY.replace('my client', 'M/s. Kaveri Traders').replace('Rs. 1,25,000/-', 'Rupees one lakh')
    expect(demandState([changed])).toBe('clear')
  })
  it('names the paragraph that names the days', () => {
    expect(demandState(['The cheque was dishonoured.', 'Nothing about any time limit.', 'The cheque is dated 15 March.'])).toBe('none')
  })
  it('reads digits and words together, clear/working days and a hyphen as the time to pay', () => {
    for (const text of [
      'आपसे अपेक्षा की जाती है कि आप मेरे मुवक्किल को चेक की राशि रु. 1,25,000 इस नोटिस की प्राप्ति के 15 (पंद्रह) दिन के भीतर अदा करें।',
      'आपसे भुगतान करने की माँग की जाती है कि रु. 1,25,000 इस सूचना की प्राप्ति के पंद्रह (15) दिन के भीतर दें।',
      'You are called upon to pay Rs. 1,25,000 within 15-days of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 clear working days of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 working days of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within fifteen (15) days of receipt of this notice.',
    ]) expect(demandState([text]), text).toBe('clear')
  })
  it('reads a demand unclear when the same sentence names another period too', () => {
    for (const text of [
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice and in any case within 7 days of receipt.',
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice, though you are requested to pay within 7 days.',
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice and also within 30 days of receipt.',
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice and within seven days of receipt.',
      `${READY.replace(' at your risk as to costs.', '')} within 7 days of receipt.`,
    ]) expect(demandState([text]), text).toBe('unclear')
  })
  it('reads 15 days written without a space, also with the number in brackets', () => {
    for (const text of [
      'You are called upon to pay Rs. 1,25,000 within 15days of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within 15day of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 (fifteen)days of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within (fifteen)days of receipt of this notice.',
      'आपसे अपेक्षा की जाती है कि आप रु. 1,25,000 इस नोटिस की प्राप्ति के 15दिन के भीतर अदा करें।',
      'आपसे अपेक्षा की जाती है कि आप रु. 1,25,000 इस नोटिस की प्राप्ति के पंद्रहदिन के भीतर अदा करें।',
    ]) expect(demandState([text]), text).toBe('clear')
  })
  it('reads no sum in words after Rs.: the sentence is unclear, never none, and no sum is compared', () => {
    const sentence = 'You are called upon to pay Rs. one lakh twenty five thousand only within 15 days of receipt of this notice.'
    expect(demandState([sentence])).toBe('unclear')
  })
  it('treats सूचना and नोटिस as the same word, and the app paragraph with a changed verb as clear', () => {
    expect(demandState(['आपसे भुगतान करने की माँग की जाती है कि रु. 1,25,000 इस नोटिस की प्राप्ति के 15 दिन के भीतर दें।'])).toBe('clear')
    const appHi = demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    expect(demandState([appHi.replace('नोटिस', 'सूचना')])).toBe('clear')
    expect(demandState([appHi.replace('अदा करें', 'अदा कीजिए')])).toBe('clear')
  })
  it('reads the app paragraph with a plain Hindi demand verb changed as clear', () => {
    const appHi = demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    for (const verb of ['अदा कर दीजिए', 'चुकाना होगा', 'भुगतान करना है']) {
      expect(demandState([appHi.replace('अदा करें', verb)]), verb).toBe('clear')
    }
  })
  it('reads this legal notice and from the date of receipt of this notice as clear', () => {
    for (const text of [
      'You are called upon to pay Rs. 1,25,000 within 15 days of receipt of this legal notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 days from the date of receipt of this notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 days of the receipt of this legal notice.',
      'You are called upon to pay Rs. 1,25,000 within 15 days from the date of receipt of this legal notice.',
    ]) expect(demandState([text]), text).toBe('clear')
  })
  it('reads the app paragraph clear only when its verb slot holds a plain demand', () => {
    const appHi = demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    for (const verb of ['अदा न करें', 'भुगतान नहीं करना है', 'यदि आप चाहें तो अदा करें', 'कुछ करें', 'अदा मत करें']) {
      expect(demandState([appHi.replace('अदा करें', verb)]), verb).toBe('unclear')
    }
    const appEn = demandParagraph({ ...ADVOCATE, docAnswers: { cheque_amount: '1,25,000' } })
    expect(demandState([appEn.replace(', to my client within', ', to my client only if you choose within')])).toBe('unclear')
  })
})

describe('closing paragraphs and the place of the demand', () => {
  it('recognises closing paragraphs by whole words only', () => {
    expect(isClosingParagraph('My client reserves all his rights.')).toBe(true)
    expect(isClosingParagraph('All rights are reserved.')).toBe(true)
    expect(isClosingParagraph('A copy of this notice is retained for our records.')).toBe(true)
    expect(isClosingParagraph('Yours faithfully,')).toBe(true)
    expect(isClosingParagraph('Sincerely,')).toBe(true)
    expect(isClosingParagraph('भवदीय')).toBe(true)
    expect(isClosingParagraph('धन्यवाद।')).toBe(true)
    expect(isClosingParagraph('सादर')).toBe(true)
    expect(isClosingParagraph('प्रति सुरक्षित')).toBe(true)
    expect(isClosingParagraph('सभी अधिकार सुरक्षित')).toBe(true)
    expect(isClosingParagraph('अधिकारी')).toBe(false)
    expect(isClosingParagraph('ब्याज की दर प्रतिशत में है।')).toBe(false)
    expect(isClosingParagraph('Regards,')).toBe(true)
    expect(isClosingParagraph('Thanking you,')).toBe(true)
    expect(isClosingParagraph('Advocate for the payee')).toBe(true)
    expect(isClosingParagraph('Counsel for the complainant')).toBe(true)
    expect(isClosingParagraph('Place: Delhi')).toBe(true)
    expect(isClosingParagraph('Date: 1 January')).toBe(true)
    expect(isClosingParagraph('नोटिस की एक प्रति मेरे कार्यालय में सुरक्षित रखी गई है।')).toBe(true)
  })

  it('goes before the first closing line: Sincerely, Place: Delhi, Counsel, धन्यवाद and सादर', () => {
    expect(demandInsertIndex(['Body text.', 'My client reserves all his rights.', 'Yours faithfully,'])).toBe(1)
    expect(demandInsertIndex(['Body text.', 'Yours faithfully,'])).toBe(1)
    expect(demandInsertIndex(['Body text.'])).toBe(1)
    expect(demandInsertIndex(['Yours faithfully,'])).toBe(0)
    expect(demandInsertIndex(['Body.', 'Sincerely,', 'Advocate'])).toBe(1)
    expect(demandInsertIndex(['Body.', 'Place: Delhi', 'Date: 1 January'])).toBe(1)
    expect(demandInsertIndex(['Body.', 'Counsel for the complainant'])).toBe(1)
    expect(demandInsertIndex(['Body.', 'धन्यवाद।'])).toBe(1)
    expect(demandInsertIndex(['Body.', 'सादर'])).toBe(1)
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
    expect(demandAmountText('Rupees 5,00,000')).toBe('Rs. 5,00,000/-')
  })
  it('keeps the blank when no amount is typed', () => {
    expect(demandAmountText('')).toBe('Rs. __________')
    expect(demandAmountText(undefined, 'hi')).toBe('रु. __________')
  })
})

describe('amounts are read as whole paise or rupees, never floating point', () => {
  it('reads 1.1 lakh as exactly 1,10,000 and a compound 5 lakh 50 thousand as 5,50,000', () => {
    expect(amountValue('1.1 lakh')).toBe(amountValue('1,10,000'))
    expect(amountValue('5 lakh 50 thousand')).toBe(amountValue('5,50,000'))
    expect(amountValue('Rs. 5 lakh, 50 thousand')).toBe(amountValue('5,50,000'))
    expect(amountValue('5 लाख 50 हजार रुपये')).toBe(amountValue('5,50,000'))
  })
  it('counts k as a thousand only when no letter follows it', () => {
    expect(amountValue('Rs. 1,25,000 kindly')).toBe(amountValue('1,25,000'))
    expect(amountValue('125000k')).toBe(amountValue('125000000'))
  })
  it('reads Rupees before and rupees after, prefixes and Devanagari digits; a sum in words alone is unread', () => {
    expect(amountValue('Rupees 9,00,000')).toBe(amountValue('9,00,000'))
    expect(amountValue('9,00,000 rupees')).toBe(amountValue('9,00,000'))
    expect(amountValue('₹९,००,०००')).toBe(amountValue('9,00,000'))
    expect(amountValue('Rupees nine lakh only')).toBeNull()
    expect(amountValue('9 lakh')).toBe(amountValue('9,00,000'))
    expect(amountValue('a sum of 9,00,000/-')).toBe(amountValue('9,00,000'))
  })
  it('reads a decimal scale amount exactly and leaves a sub-paise one unread', () => {
    expect(amountValue('1.5 lakh')).toBe(amountValue('1,50,000'))
    expect(amountValue('1.5 लाख रुपये')).toBe(amountValue('1,50,000'))
    expect(amountValue('2.25 crore')).toBe(amountValue('2,25,00,000'))
    expect(amountValue('1.125 lakh')).toBe(amountValue('1,12,500'))
    expect(amountValue('1.5 thousand')).toBe(amountValue('1,500'))
    expect(amountValue('1.23456789 lakh')).toBeNull()
    expect(amountValue('1.555')).toBeNull()
  })
})

describe('demandParagraph', () => {
  it('gives the ready English paragraph and keeps the typed amount with one Rs.', () => {
    expect(demandParagraph({ ...ADVOCATE, docAnswers: { cheque_amount: '1,25,000' } })).toBe(READY)
    expect(demandParagraph({ ...ADVOCATE, docAnswers: { cheque_amount: 'Rs. 1,25,000' } })).toBe(READY)
  })
  it('prints the app blank when no amount is typed', () => {
    expect(demandParagraph({})).toContain('Rs. __________')
  })
  it('gives natural court Hindi in a Hindi draft', () => {
    const hi = demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    expect(hi).toContain('1,25,000')
    expect(hi).toContain('15 दिन')
    expect(hi).toMatch(/धारा 138/)
    expect(demandState([hi])).toBe('clear')
  })
  it('speaks for my client only when an advocate is named, else for the sender themself', () => {
    expect(demandParagraph({ docAnswers: { cheque_amount: '1,25,000' } })).toBe(SELF)
    expect(demandParagraph({ caseDetails: { advocateName: '  ' }, docAnswers: { cheque_amount: '1,25,000' } })).toBe(SELF)
    expect(demandParagraph({ ...ADVOCATE, docAnswers: { cheque_amount: '1,25,000' } })).toBe(READY)
    const selfHi = demandParagraph({ draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    const advHi = demandParagraph({ ...ADVOCATE, draftLanguage: 'hi', docAnswers: { cheque_amount: '1,25,000' } })
    expect(selfHi).toContain('मुझे')
    expect(selfHi).not.toContain('मुवक्किल')
    expect(advHi).toContain('मेरे मुवक्किल')
    expect(selfHi).not.toBe(advHi)
  })
})

describe('insertDemandParagraph and Undo', () => {
  const body = (paragraphs: string[], status: 'approved' | 'stale' = 'approved',
    staleBecause: string | null = null): MatterBodyV1 => ({
    ...emptyMatter(),
    docTypeId: 'notice_ni_138',
    docAnswers: { cheque_amount: '1,25,000' },
    sections: {
      notice_body: { sectionId: 'notice_body', status, currentRev: 1, staleBecause, revisions: [{
        rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
        paragraphs: paragraphs.map((text, at) => ({ id: `nb-${String(at + 1)}`, text, factIds: [], basis: null })) }] } } as never,
  })

  it('adds before the closing line', () => {
    const m = body(['The cheque was dishonoured.', 'My client reserves all his rights.', 'Yours faithfully,'])
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(out?.matter.sections.notice_body?.revisions[0]?.paragraphs.map((p) => p.id))
      .toEqual(['nb-1', 'new-1', 'nb-2', 'nb-3'])
    expect(out?.hostId).toBe('nb-1')
    expect(out?.matter.sections.notice_body?.status).toBe('drafted')
    const before = insertDemandParagraph(body(['Body.', 'Sincerely,', 'Advocate']), { id: 'new-2', at: '2031-01-01T00:00:00.000Z' })
    expect(before?.matter.sections.notice_body?.revisions[0]?.paragraphs.map((p) => p.id)).toEqual(['nb-1', 'new-2', 'nb-2', 'nb-3'])
  })

  it('writes the sender themself without an advocate and the client with one named', () => {
    const plain = insertDemandParagraph(body(['The cheque was dishonoured.']), { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(plain?.text).toBe(SELF)
    const named = insertDemandParagraph({ ...body(['The cheque was dishonoured.']), ...ADVOCATE },
      { id: 'new-2', at: '2031-01-01T00:00:00.000Z' })
    expect(named?.text).toBe(READY)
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

  it('adds nothing when the body holds 15 days or a currency figure, and adds when neither is there', () => {
    expect(insertDemandParagraph(body(['You need not pay within 15 days of receipt of this notice.']),
      { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })).toBeNull()
    expect(insertDemandParagraph(body(['You were paid Rs. 50,000 by cheque.']),
      { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })).toBeNull()
    const out = insertDemandParagraph(body(['The cheque was dishonoured.']),
      { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    expect(out?.matter.sections.notice_body?.revisions[0]?.paragraphs).toHaveLength(2)
  })

  it('Undo brings back the whole earlier state, its stale reasons included, while nothing changed since', () => {
    const m = body(['The cheque was dishonoured.', 'Yours faithfully,'], 'stale', 'case_register')
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    if (out === null) throw new Error('no insertion')
    const undone = undoEdit(out.matter, 'notice_body', out.hostId, out.before)
    expect(undone.sections.notice_body?.status).toBe('stale')
    expect(undone.sections.notice_body?.staleBecause).toBe('case_register')
  })

  it('Undo of an edit does not restore an old approval after another edit or a stale reason since', () => {
    const approved = body(['First.'], 'approved')
    const a = editParagraph(approved, { sectionId: 'notice_body', paragraphId: 'nb-1', text: 'Second.', at: '2031-01-01T00:00:00.000Z' })
    if (!a.ok) throw new Error('a')
    const b = editParagraph(a.matter, { sectionId: 'notice_body', paragraphId: 'nb-1', text: 'Third.', at: '2031-01-01T00:00:01.000Z' })
    if (!b.ok) throw new Error('b')
    expect(undoEdit(b.matter, 'notice_body', 'nb-1', a.before).sections.notice_body?.status).toBe('drafted')
    const ins = insertDemandParagraph(approved, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    if (ins === null) throw new Error('ins')
    const staleAt: MatterBodyV1 = { ...ins.matter, sections: { ...ins.matter.sections,
      notice_body: { ...ins.matter.sections.notice_body!, status: 'stale', staleBecause: 'case_register' } } }
    const back = undoEdit(staleAt, 'notice_body', ins.hostId, ins.before)
    expect(back.sections.notice_body?.status).toBe('stale')
    expect(back.sections.notice_body?.staleBecause).toBe('case_register')
  })

  it('one step of Undo takes the added paragraph out again', () => {
    const m = body(['The cheque was dishonoured.', 'Yours faithfully,'])
    const out = insertDemandParagraph(m, { id: 'new-1', at: '2031-01-01T00:00:00.000Z' })
    if (out === null) throw new Error('no insertion')
    const undone = undoEdit(out.matter, 'notice_body', out.hostId, out.before)
    expect(undone.sections.notice_body?.revisions[0]?.paragraphs.map((p) => p.text))
      .toEqual(['The cheque was dishonoured.', 'Yours faithfully,'])
  })
})

describe('markedFigures', () => {
  it('reads spaces, line breaks and no-break spaces between the mark and the figure and before a trailing mark', () => {
    const value = [{ text: '50,000', value: 5000000 }]
    for (const text of [
      'Please pay Rs. 50,000 upon receipt.',
      'Please pay Rs.\n50,000 upon receipt.',
      'Please pay Rs.\u00A050,000 upon receipt.',
      'Please pay 50,000/- रुपये upon receipt.',
      'Please pay 50,000/-\nरुपये upon receipt.',
      'Please pay 50,000 /-\u00A0रुपये upon receipt.',
      'Please pay 50,000 रुपये upon receipt.',
    ]) expect(markedFigures([text]), JSON.stringify(text)).toEqual(value)
  })
  it('reads a minus before the mark with a space after it as a negative sum', () => {
    expect(markedFigures(['Please pay Rs. - 50,000 upon receipt.'])).toEqual([{ text: '-50,000', value: -5000000 }])
  })
  it('counts a ₹ sign straight after a letter, while a word mark inside a word is still ignored', () => {
    expect(markedFigures(['Pay Rs. 50,000 and postage₹90,000.']))
      .toEqual([{ text: '50,000', value: 5000000 }, { text: '90,000', value: 9000000 }])
    expect(markedFigures(['furs 50,000'])).toEqual([])
  })
  it('reads only the first 20,000 characters of the section', () => {
    expect(markedFigures([`${'x'.repeat(20000)} Rs. 50,000`])).toEqual([])
    expect(markedFigures([`Rs. 50,000 ${'x'.repeat(20000)}`])).toEqual([{ text: '50,000', value: 5000000 }])
  })
  it('reads a pasted numeric schedule in under 50 ms', () => {
    const text = `Schedule of meter readings: ${'1 '.repeat(40000)}End.`
    const started = Date.now()
    expect(markedFigures([text])).toEqual([])
    expect(Date.now() - started).toBeLessThan(50)
  })
})
