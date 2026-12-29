// The demand a section 138 notice must carry: pay within fifteen days of the receipt of the notice (proviso (b)).
// The whole body is judged sentence by sentence, then over neighbouring paragraphs: one sentence clears it, words
// that name payment and days without a clear demand leave it unclear, and the rest is none. Pure: no wire, no clock.
import { docAnswerOf } from './docAnswers'
import type { DocAnswers } from './docAnswers'
import { BLANK_DETAIL } from './parts'
import { revisionInForce } from './sections'
import { snapshotOf } from './paragraphEdit'
import type { ParagraphSnapshot } from './paragraphEdit'
import type { MatterBodyV1, Paragraph } from './matter'
import type { IsoDateTime } from './types'

export interface DemandMatter { draftLanguage?: 'en' | 'hi'; docAnswers?: DocAnswers }

/** A clear demand, payment and days named without one, or neither. */
export type DemandState = 'clear' | 'unclear' | 'none'

// A full stop after an abbreviation does not end a sentence (Rs. 5,00,000 stays in one sentence).
const ABBREVIATION = /\b(?:Rs|Inr|No|Nos|Sec|Smt|Shri|Sri|Mr|Mrs|Ms|Dr|Co|Ltd|Pvt|Vs|Viz|Etc|Sr|Jr|Dt|S\/o|D\/o|W\/o|C\/o)\./gi
const STOP = '\u0001'
const splitSentences = (text: string): string[] => {
  const guarded = text
    .replace(ABBREVIATION, (all) => all.replace('.', STOP))
    .replace(/(रु)\./g, `$1${STOP}`)
  return guarded
    .split(/(?<=[.!?।])\s+|\n+/u)
    .map((part) => part.split(STOP).join('.').trim())
    .filter((part) => part !== '')
}

const PAY_EN = /\b(?:pay|pays|paying|paid|payment|payments|remit|remits|remitting|remittance|demanded)\b/i
const PAY_HI = /भुगतान|अदा(?:यगी)?(?!ल)/u

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'पन्द्रह': 15, 'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60,
  '१५': 15,
}
const NUM_SRC = `[0-9]{1,3}|${Object.keys(WORD_NUMBERS).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}`
const DAY_RE = new RegExp(`(?<![0-9A-Za-z\\u0900-\\u097F])(${NUM_SRC})(?:\\s*\\(\\s*(${NUM_SRC})\\s*\\))?\\s*(?:days?|दिन)`, 'giu')
const numberOf = (token: string): number | null => {
  if (/^[0-9]+$/.test(token)) return Number(token)
  return WORD_NUMBERS[token] ?? WORD_NUMBERS[token.toLowerCase()] ?? null
}
const dayValues = (sentence: string): number[] => {
  const out: number[] = []
  for (const match of sentence.matchAll(new RegExp(DAY_RE.source, DAY_RE.flags))) {
    const main = numberOf(match[1] ?? '')
    const nested = match[2] === undefined ? null : numberOf(match[2])
    const value = main ?? nested
    if (value !== null) out.push(value)
  }
  return out
}

// Words that make a sentence a request to pay, not a statement about payment.
const ASK_EN = /\b(?:call(?:ed|s)?\s+upon|require[sd]?|requiring|demand(?:s|ed|ing)?|request(?:s|ed|ing)?|direct(?:s|ed|ing)?|ask(?:s|ed|ing)?|instruct(?:s|ed|ing)?|please|kindly|must|shall|should|make\s+(?:the\s+)?payment|to\s+pay|to\s+be\s+paid|payment\s+(?:is|be)\s+(?:demanded|required))\b/i
const ASK_EN_START = /^\s*(?:please\s+|kindly\s+)?(?:pay|remit|make\s+(?:the\s+)?payment)\b/i
const ASK_HI = /(?:करें(?!ग)|कर\s+दें|करने\s+की\s+मांग|मांग\s+(?:की\s+)?जाती|अपेक्षा|सूचित\s+किया\s+जाता|करना\s+होगा|करने\s+का\s+(?:निर्देश|आदेश))/u

// A sentence that asks for payment and names fifteen days, counted from receipt or service of this notice.
const RECEIPT_EN = /\breceipt\s+(?:of\s+)?(?:this|the)\s+(?:legal\s+|said\s+|captioned\s+|aforesaid\s+)?notice\b|\breceipt\s+hereof\b|\bdate\s+of\s+receipt\b|\b(?:on|after|upon|from)\s+(?:the\s+|its\s+)?receipt\b|\breceipt\b(?!\s+of\s+(?:that|the\s+said|my|our|the\s+previous|the\s+earlier))|\bservice\s+(?:of\s+)?(?:this\s+|the\s+)?(?:legal\s+|said\s+)?notice\b|\bservice\s+hereof\b|\bserved\s+(?:up)?on\s+you\b|\bthis\s+notice\s+is\s+(?:served|received)\b|\breceiving\s+this\s+notice\b/i
const RECEIPT_HI = /(?<!(?:उस|पूर्व|पहले)\s)(?:नोटिस\s*(?:की|को)?\s*(?:प्राप्ति|प्राप्त|तामील|सेवा|मिलने)|(?:इस\s+)?नोटिस\s+(?:की\s+)?(?:तामील|प्राप्ति|सेवा)|नोटिस\s+(?:के\s+|को\s+|की\s+)?(?:प्राप्त|मिलने)\s+(?:होने\s+)?(?:के|पर|से)|तामील\s+(?:होने\s+)?(?:के|पर|से)|प्राप्ति\s*(?:पर|से))/u

const DENIAL = /\b(?:need\s+not|no\s+need|not\s+required|not\s+necessary|do\s+not\s+(?:have|need)|not\s+(?:liable|obliged|bound)\s+to\s+pay)\b|आवश्यकता\s+नहीं|जरूरत\s+नहीं|ज़रूरत\s+नहीं|(?<![\p{L}\p{M}])न\s+करें|मत\s+करें/iu
const REPLY = /\b(?:reply|replies|replied|respond|explain|clarif\w*|inform\s+(?:me|us)|why|show\s+cause)\b|उत्तर|जवाब|स्पष्टीकरण|कारण\s+बत|क्यों|बताएं|बताइए/u
// A condition standing before the payment asked for makes it no demand ("if you fail", "failing which" before it).
const CONDITION_BEFORE = /\b(?:if|in\s+case|in\s+the\s+event|unless|should\s+you|failing\s+which|without\s+prejudice|in\s+default)\b/i

const classifySentence = (sentence: string): DemandState => {
  const s = sentence.trim()
  if (s === '') return 'none'
  const payEn = PAY_EN.exec(s)
  const payHi = PAY_HI.exec(s)
  const positions = [payEn?.index, payHi?.index].filter((at): at is number => at !== undefined)
  if (positions.length === 0) return 'none'
  const firstPay = Math.min(...positions)
  const days = dayValues(s)
  if (days.length === 0) return 'none'
  const has15 = days.includes(15)
  const otherDay = days.some((value) => value !== 15)
  if (!has15 || otherDay) return 'unclear'
  if (!(ASK_EN.test(s) || ASK_EN_START.test(s) || ASK_HI.test(s))) return 'unclear'
  if (DENIAL.test(s) || REPLY.test(s)) return 'unclear'
  const before = s.slice(0, firstPay)
  if (CONDITION_BEFORE.test(before)) return 'unclear'
  if (/यदि|अगर/u.test(before) && /नहीं|(?<![\p{L}\p{M}])न\s+कर/u.test(s)) return 'unclear'
  if (!(RECEIPT_EN.test(s) || RECEIPT_HI.test(s))) return 'unclear'
  return 'clear'
}

const rank: Readonly<Record<DemandState, number>> = { none: 0, unclear: 1, clear: 2 }
const best = (a: DemandState, b: DemandState): DemandState => (rank[b] > rank[a] ? b : a)

/** Clear, unclear or none, judged sentence by sentence over the whole body, then over neighbouring paragraphs. */
export const demandState = (texts: readonly string[]): DemandState => {
  const paragraphs = texts.map((text) => text.trim())
  const sentences = paragraphs.map(splitSentences)
  let state: DemandState = 'none'
  for (const list of sentences) {
    for (const sentence of list) state = best(state, classifySentence(sentence))
  }
  // A demand written across the end of one paragraph and the start of the next.
  for (let at = 0; at + 1 < sentences.length; at += 1) {
    const last = sentences[at]?.at(-1)
    const first = sentences[at + 1]?.[0]
    if (last === undefined || first === undefined) continue
    state = best(state, classifySentence(`${last} ${first}`))
  }
  return state
}

/** True only when the body holds a clear demand. */
export const hasDemand = (texts: readonly string[]): boolean => demandState(texts) === 'clear'

// Closing paragraphs, recognised by whole words only: a part of a word (अधिकारी, प्रतिशत) is never a closing.
const NOT_LETTER = '(?<![\\p{L}\\p{M}])'
const NOT_LETTER_AFTER = '(?![\\p{L}\\p{M}])'
const CLOSING: readonly RegExp[] = [
  /\b(?:reserv(?:e|es|ed|ing))\b[\s\S]{0,80}?\brights?\b/i,
  /\brights?\b[\s\S]{0,40}?\b(?:reserved|protected)\b/i,
  /\b(?:copy|duplicate)\b[\s\S]{0,80}?\b(?:retained|kept|preserved)\b/i,
  /\byours\s+(?:faithfully|sincerely|truly)\b/i,
  /भवदीय/u,
  new RegExp(`${NOT_LETTER}प्रति\\s+सुरक्षित${NOT_LETTER_AFTER}`, 'u'),
  new RegExp(`${NOT_LETTER}अधिकार\\s+सुरक्षित${NOT_LETTER_AFTER}`, 'u'),
  new RegExp(`${NOT_LETTER}सर्वाधिकार\\s+सुरक्षित${NOT_LETTER_AFTER}`, 'u'),
]
export const isClosingParagraph = (text: string): boolean => CLOSING.some((re) => re.test(text))

/** Where the demand paragraph goes: right after the last paragraph that is not a closing one. */
export const demandInsertIndex = (texts: readonly string[]): number => {
  for (let at = texts.length - 1; at >= 0; at -= 1) {
    const text = texts[at] ?? ''
    if (text.trim() !== '' && !isClosingParagraph(text)) return at + 1
  }
  return 0
}

// The currency mark before an amount: Rs., Rs, ₹, रु., रुपये.
const CURRENCY_FRONT = /^(?:rs\.?|inr|₹|रुपये|रु\.?)\s*/iu
// A stray full stop, comma or "/-" at the end, taken off once as one tail.
const CURRENCY_TAIL = /(?:\s*\/-)?[\s.,]*$/u
const trimAmount = (raw: string): string => raw.trim().replace(CURRENCY_FRONT, '').replace(CURRENCY_TAIL, '').trim()
const prefixed = (language: 'en' | 'hi' | undefined, value: string): string =>
  `${language === 'hi' ? 'रु. ' : 'Rs. '}${value}`
// A figure in India or plain writing: 1,25,000; 1, 25, 000; 125000; 5.5. A space after a comma is part of the figure.
const isDigitAmount = (value: string): boolean => /^(?:[0-9]{1,3}(?:,\s*[0-9]{2,3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)$/.test(value)

/**
 * The cheque amount as the demand paragraph prints it: words alone as typed without a currency mark, "5 lakh" as
 * typed after the mark, a figure of digits with "/-", and the blank when none is typed.
 */
export const demandAmountText = (raw: unknown, language?: 'en' | 'hi'): string => {
  const typed = typeof raw === 'string' ? raw.trim() : ''
  if (typed === '') return prefixed(language, BLANK_DETAIL)
  if (!/[0-9]/.test(typed)) return typed
  const value = trimAmount(typed)
  if (value === '') return prefixed(language, BLANK_DETAIL)
  if (isDigitAmount(value)) return prefixed(language, `${value.replace(/\s+/g, '')}/-`)
  return prefixed(language, value)
}

/** The value of an amount in any written form: 5,00,000 = 5 lakh = 5,00,000/- = 1, 25, 000; null when it is words. */
export const amountValue = (raw: unknown): number | null => {
  if (typeof raw !== 'string') return null
  const value = trimAmount(raw)
  if (value === '') return null
  const match = /^((?:[0-9]{1,3}(?:,\s*[0-9]{2,3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?))(?:\s*(lakhs?|lacs?|लाख|crores?|करोड़|thousands?|हजार|k))?/iu.exec(value)
  if (match === null) return null
  const digits = match[1]
  if (digits === undefined) return null
  const number = Number(digits.replace(/[,\s]/g, ''))
  if (!Number.isFinite(number)) return null
  const scale = (match[2] ?? '').toLowerCase()
  if (scale === '') return number
  if (scale === 'crore' || scale === 'crores' || scale === 'करोड़') return number * 10000000
  if (scale === 'thousand' || scale === 'thousands' || scale === 'हजार') return number * 1000
  return number * 100000
}

/** The amount as a short label for a message: no currency mark and no stray tail (never matter text beyond it). */
export const amountText = (raw: unknown): string => (typeof raw === 'string' ? trimAmount(raw) : '')

/** The sums named in one sentence, each with its value (null when written only in words). */
export const demandSums = (sentence: string): { text: string; value: number | null }[] => {
  const sums: { text: string; value: number | null }[] = []
  const pattern = /(?:\b(?:rs\.?|inr)\s*|₹\s*|(?:रु\.?|रुपये)\s*)((?:[0-9]{1,3}(?:,\s*[0-9]{2,3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)(?:\s*(?:lakhs?|lacs?|लाख|crores?|करोड़|thousands?|हजार|k))?)/giu
  for (const match of sentence.matchAll(pattern)) {
    const figure = match[1]
    if (figure === undefined) continue
    sums.push({ text: figure.trim(), value: amountValue(figure) })
  }
  return sums
}

/** The sums named in the clear demand sentences of the body, sentence by sentence and across neighbours. */
export const demandSentenceSums = (texts: readonly string[]): { text: string; value: number | null }[] => {
  const lists = texts.map((text) => splitSentences(text.trim()))
  const sums: { text: string; value: number | null }[] = []
  const add = (sentence: string): void => {
    if (classifySentence(sentence) === 'clear') sums.push(...demandSums(sentence))
  }
  for (const list of lists) for (const sentence of list) add(sentence)
  for (let at = 0; at + 1 < lists.length; at += 1) {
    const last = lists[at]?.at(-1)
    const first = lists[at + 1]?.[0]
    if (last === undefined || first === undefined) continue
    // A demand already whole in one sentence is read on its own; the pair is read only for a demand split across them.
    if (classifySentence(last) === 'clear' || classifySentence(first) === 'clear') continue
    add(`${last} ${first}`)
  }
  return sums
}

/** Sentinel in the detail of the amount check when the cheque amount box is empty. */
export const ENTER_CHEQUE_AMOUNT = 'enter_cheque_amount'

/** The ready demand paragraph in the draft's language, with the cheque amount as it prints. */
export const demandParagraph = (m: DemandMatter): string => {
  const language = m.draftLanguage === 'hi' ? 'hi' : 'en'
  const amount = demandAmountText(docAnswerOf(m.docAnswers, 'cheque_amount'), language)
  if (language === 'hi') {
    // translator: check
    return `आपसे एतद्द्वारा अपेक्षा की जाती है कि आप मेरे मुवक्किल को चेक की राशि ${amount} इस नोटिस की प्राप्ति के 15 दिन के भीतर अदा करें, अन्यथा मेरे मुवक्किल आपके विरुद्ध नेगोशिएबल इंस्ट्रूमेंट्स एक्ट, 1881 की धारा 138 के अंतर्गत कार्यवाही आरंभ करने के लिए विवश होंगे और इसका जोखिम व खर्च आपका होगा।`
  }
  return `You are hereby called upon to pay the amount of the cheque, ${amount}, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.`
}

/** One insertion of the demand paragraph in the notice body, with the undo step of the paragraph it stands beside. */
export interface DemandInsertion { matter: MatterBodyV1; hostId: string; id: string; text: string; before: ParagraphSnapshot }

/**
 * Adds the demand paragraph to the notice body's revision in force as an ordinary paragraph, after the last one that
 * is not a closing one. Nothing is added when the body already holds a clear demand or is empty. A stale section
 * stays stale with its reason; any other section is left drafted, as on any change of its paragraphs.
 */
export const insertDemandParagraph = (m: MatterBodyV1, opts: { id: string; at: IsoDateTime }): DemandInsertion | null => {
  const draft = m.sections.notice_body
  if (draft === undefined) return null
  const revision = revisionInForce(draft)
  if (revision === null) return null
  const texts = revision.paragraphs.map((p) => p.text)
  if (!texts.some((text) => text.trim() !== '')) return null
  if (demandState(texts) === 'clear') return null
  const at = demandInsertIndex(texts)
  const text = demandParagraph(m)
  const added: Paragraph = { id: opts.id, text, factIds: [], basis: null }
  const host = revision.paragraphs[at - 1] ?? revision.paragraphs[0]
  if (host === undefined) return null
  const before: ParagraphSnapshot = { ...snapshotOf(host), added: [{ id: opts.id, text }] }
  const paragraphs = [...revision.paragraphs.slice(0, at), added, ...revision.paragraphs.slice(at)]
  const revisions = draft.revisions.map((one) => one.rev === revision.rev ? { ...one, paragraphs } : one)
  const section = draft.status === 'stale'
    ? { ...draft, revisions }
    : { ...draft, status: 'drafted' as const, staleBecause: null, revisions }
  return { matter: { ...m, sections: { ...m.sections, notice_body: section } }, hostId: host.id, id: opts.id, text, before }
}
