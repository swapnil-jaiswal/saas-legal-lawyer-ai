// The demand a section 138 notice must carry: pay within fifteen days of the receipt of the notice (proviso (b)).
// One paragraph asks it, so a heading or a sentence about the demand is no demand. Pure: nothing here reads the wire.
import { docAnswerOf } from './docAnswers'
import type { DocAnswers } from './docAnswers'
import { BLANK_DETAIL } from './parts'

export interface DemandMatter { draftLanguage?: 'en' | 'hi'; docAnswers?: DocAnswers }

const PAY_EN = /\b(?:pay|make\s+payment\s+of|remit)\b/i
const PAY_HI = /भुगतान|अदा/u
const DAYS = /(?<![0-9])15(?![0-9])|\bfifteen\b|१५|पंद्रह|पन्द्रह/i
const RECEIPT_EN = /\b(?:receipt\s+of\s+(?:this|the)\s+notice|on\s+receipt\s+hereof|receiving\s+this\s+notice)\b/i
const RECEIPT_HI = /(?:इस\s+)?नोटिस\s*(?:की|को)?\s*प्राप्ति|प्राप्ति\s*(?:पर|से)/u
// A story of an earlier notice or demand, or the phrase "the demand made in this notice", asks for nothing now.
const EARLIER = /\b(?:earlier|previous|prior|first)\s+(?:notice|demand|letter)\b|(?:पूर्व|पहले)\s*(?:नोटिस|मांग)/iu
const ABOUT_THIS_DEMAND = /\bdemand\s+made\s+in\s+this\s+notice\b/i

/** True only when one paragraph asks the addressee to pay and names fifteen days from receipt of this notice. */
export const hasDemand = (texts: readonly string[]): boolean => texts.some((text) => {
  if (text.trim() === '') return false
  if (ABOUT_THIS_DEMAND.test(text) || EARLIER.test(text)) return false
  const pay = PAY_EN.test(text) || PAY_HI.test(text)
  const days = DAYS.test(text)
  const receipt = RECEIPT_EN.test(text) || RECEIPT_HI.test(text)
  return pay && days && receipt
})

const amountAsTyped = (raw: unknown): string => {
  if (typeof raw !== 'string') return BLANK_DETAIL
  const typed = raw.trim().replace(/^(?:rs\.?|inr)\s*/i, '').replace(/^₹\s*/, '')
  return typed === '' ? BLANK_DETAIL : typed
}

/** The ready demand paragraph in the draft's language, with the cheque amount exactly as typed. */
export const demandParagraph = (m: DemandMatter): string => {
  const amount = amountAsTyped(docAnswerOf(m.docAnswers, 'cheque_amount'))
  if (m.draftLanguage === 'hi') {
    // translator: check
    return `आपसे एतद्द्वारा अपेक्षा की जाती है कि आप मेरे मुवक्किल को चेक की राशि रु. ${amount} इस नोटिस की प्राप्ति के 15 दिन के भीतर अदा करें, अन्यथा मेरे मुवक्किल आपके विरुद्ध नेगोशिएबल इंस्ट्रूमेंट्स एक्ट, 1881 की धारा 138 के अंतर्गत कार्यवाही आरंभ करने के लिए विवश होंगे और इसका जोखिम व खर्च आपका होगा।`
  }
  return `You are hereby called upon to pay the amount of the cheque, Rs. ${amount}, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.`
}
