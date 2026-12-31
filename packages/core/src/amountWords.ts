// Reads a typed amount of a section 138 notice. It is read only when the whole text is one figure in digits
// (Indian or plain grouping), an optional currency prefix before it, an optional scale word after it (lakh, crore,
// thousand and their Hindi forms), trailing "/-", at most one "only" word, at most one currency word after the
// figure, and one bracketed part that holds no letters or digits, which is not read. A scale word scales the figure
// by whole decimal places, never by floating point; a value finer than one paisa is left unread. A bracketed part
// with words or digits makes the answer unread. An old draft (no paperLayout mark) keeps the older reader below.
import { docAnswerOf, docQuestionAnswerOf } from './docAnswers'
import { definitionFor } from './buildDocument'
import { UI_CATALOGUE } from './i18n'
import type { DocumentId, MatterBodyV1 } from './matter'

const PREFIX = /^(?:rupees|rs\.?|inr\.?|₹|रुपये|रुपए|रु\.?)[^\S\r\n]*/iu
const FIGURE = /^(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d+))?/
const SCALE = /^[^\S\r\n]*(thousands?|k|lakhs?|lacs?|crores?|हजार|हज़ार|लाख|करोड़|करोड)(?![\p{L}\p{M}])/iu
const SCALE_ZEROS: Readonly<Record<string, number>> = {
  thousand: 3, thousands: 3, k: 3, हजार: 3, हज़ार: 3,
  lakh: 5, lakhs: 5, lac: 5, lacs: 5, लाख: 5,
  crore: 7, crores: 7, करोड़: 7, करोड: 7,
}
const SPACE = /^[^\S\r\n]*/
const SLASH = /^\/-/
const ONLY = /^(?:only|मात्र|केवल)(?![\p{L}\p{M}])/iu
const CURRENCY_SUFFIX = /^(?:rupees?|rs\.?|inr\.?|₹|रुपये|रुपए|रु\.?)(?![\p{L}\p{M}])/iu
const BRACKET = /^\([^\p{L}\p{N}()]*\)/u
const groupingValid = (integer: string): boolean => {
  if (!integer.includes(',')) return true
  const groups = integer.split(',')
  const lengths = groups.map((group) => group.length)
  const first = lengths[0]
  const last = lengths[lengths.length - 1]
  if (last !== 3 || first === undefined || first < 1 || first > 3) return false
  return lengths.slice(1, -1).every((length) => length === 2 || length === 3)
}
export interface AmountRead { value: number | null; complete: boolean }
interface AmountDigits { digits: string; value: number }
// The tail after the figure and its scale word: each wrapper at most once, in any order, nothing else.
const tailValid = (tail: string): boolean => {
  let rest = tail
  let slash = false
  let only = false
  let currency = false
  let bracket = false
  for (;;) {
    rest = rest.slice(SPACE.exec(rest)?.[0].length ?? 0)
    if (rest === '') return true
    if (!slash && SLASH.test(rest)) { slash = true; rest = rest.slice(2); continue }
    if (!only) {
      const match = ONLY.exec(rest)
      if (match !== null) { only = true; rest = rest.slice(match[0].length); continue }
    }
    if (!currency) {
      const match = CURRENCY_SUFFIX.exec(rest)
      if (match !== null) { currency = true; rest = rest.slice(match[0].length); continue }
    }
    if (!bracket) {
      const match = BRACKET.exec(rest)
      if (match !== null) { bracket = true; rest = rest.slice(match[0].length); continue }
    }
    return false
  }
}
// Shifts the decimal point right by whole decimal places in the digits themselves, never in floating point.
const scaledDigits = (integer: string, fraction: string, zeros: number): string | null => {
  if (zeros === 0 && fraction.length > 2) return null
  let whole = integer
  let rest = fraction
  if (zeros > 0) {
    if (rest.length <= zeros) {
      whole = whole + rest.padEnd(zeros, '0')
      rest = ''
    } else {
      whole = whole + rest.slice(0, zeros)
      rest = rest.slice(zeros)
    }
  }
  rest = rest.replace(/0+$/, '')
  if (rest.length > 2) return null
  return rest === '' ? whole : `${whole}.${rest}`
}
const readDigits = (raw: unknown): AmountDigits | null => {
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(PREFIX, '')
  const figure = FIGURE.exec(text)
  if (figure === null || !groupingValid(figure[1] ?? '')) return null
  let cursor = figure[0].length
  const scale = SCALE.exec(text.slice(cursor))
  const zeros = scale === null ? 0 : SCALE_ZEROS[(scale[1] ?? '').toLowerCase()] ?? 0
  if (scale !== null) cursor += scale[0].length
  if (!tailValid(text.slice(cursor))) return null
  const integer = (figure[1] ?? '').replace(/,/g, '').replace(/^0+(?=\d)/, '')
  const digits = scaledDigits(integer, figure[2] ?? '', zeros)
  if (digits === null) return null
  const value = Number(digits)
  // The digits are exact even past the safe integer range, and two amounts are compared by their digits, so a
  // large whole figure is read rather than dropped; a value finer than one paisa was already left unread above.
  if (!Number.isFinite(value)) return null
  return { digits, value }
}
export const readAmount = (raw: unknown): AmountRead => {
  const read = readDigits(raw)
  return read === null ? { value: null, complete: false } : { value: read.value, complete: true }
};
export const amountNumber = (raw: unknown): number | null => readAmount(raw).value;

// The reader an old draft (no paperLayout mark) has always used: one figure in digits, an optional currency prefix,
// trailing "/-", at most one "only" word before or after a bracketed part. Scale words and more than two decimal
// places are not read, so an old draft warns exactly as it did before the scale words were added.
const LEGACY_PREFIX = /^(?:rupees|rs\.?|inr\.?|₹|रुपये|रु\.?)[^\S\r\n]*/iu
const LEGACY_FIGURE = /^(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?/
const LEGACY_TAIL = /^(?:[^\S\r\n]*\/-)?(?:[^\S\r\n]*(?:only|मात्र|केवल)[^\S\r\n]*(?:\([^\S\r\n]*[^\p{L}\p{N}()]*[^\S\r\n]*\))?|[^\S\r\n]*\([^\S\r\n]*[^\p{L}\p{N}()]*[^\S\r\n]*\)[^\S\r\n]*(?:only|मात्र|केवल)?)?[^\S\r\n]*$/iu
const readDigitsLegacy = (raw: unknown): AmountDigits | null => {
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(LEGACY_PREFIX, '')
  const figure = LEGACY_FIGURE.exec(text)
  if (figure === null || !groupingValid(figure[1] ?? '')) return null
  const tail = text.slice(figure[0].length)
  if (!LEGACY_TAIL.test(tail)) return null
  const integer = (figure[1] ?? '').replace(/,/g, '').replace(/^0+(?=\d)/, '')
  const fraction = (figure[2] ?? '').replace(/0+$/, '')
  const digits = fraction === '' ? integer : `${integer}.${fraction}`
  const value = Number(digits)
  return Number.isFinite(value) ? { digits, value } : null
}
export const readAmountLegacy = (raw: unknown): AmountRead => {
  const read = readDigitsLegacy(raw)
  return read === null ? { value: null, complete: false } : { value: read.value, complete: true }
};

const catalogueWords = (key: string, amount?: string): string => {
  const text = UI_CATALOGUE[key]?.en ?? key
  return amount === undefined ? text : text.replace('{amount}', amount)
};
export const SAME_AMOUNT_NOTE = catalogueWords('export_panel.detail.amount_check_same')
export const chequeDemand = (m: MatterBodyV1, document: DocumentId): { status: 'pass' | 'warn'; detail: string[] } => {
  if (document !== 'notice_ni_138') return { status: 'pass', detail: [] }
  const typed = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '')
  const definition = definitionFor(document)
  const answerOf = (key: string): string => {
    const question = definition?.questions.find((one) => one.key === key)
    return typed(question === undefined ? docAnswerOf(m.docAnswers, key) : docQuestionAnswerOf(question, m.docAnswers))
  }
  const chequeTyped = answerOf('cheque_amount')
  const demandTyped = answerOf('demand_amount')
  if (chequeTyped === '' && demandTyped === '') return { status: 'pass', detail: [] }
  const cheque = readDigits(chequeTyped)
  const demand = readDigits(demandTyped)
  if (cheque !== null && demand !== null) {
    if (cheque.digits === demand.digits) return { status: 'pass', detail: [] }
    return { status: 'warn', detail: [
      catalogueWords('export_panel.detail.cheque_amount', chequeTyped),
      catalogueWords('export_panel.detail.demand_amount', demandTyped),
    ] }
  }
  if (chequeTyped === demandTyped) return { status: 'pass', detail: [] }
  return { status: 'warn', detail: [SAME_AMOUNT_NOTE] }
};
