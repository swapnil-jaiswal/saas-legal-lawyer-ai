// Reads the two amounts of a section 138 notice. An answer is read only when the whole text is one figure in
// digits (Indian or plain grouping), with an optional currency prefix, trailing "/-", at most one "only" word
// (before or after the bracketed part) and one bracketed part after the figure that holds no letters or digits,
// which is not read. A bracketed part with words or digits makes the answer unread, so it never counts as
// agreeing. Both answers read and equal pass; both read and differing warn with the two labels; anything else
// passes silently when the two texts are identical, and otherwise gives one soft note asking the advocate to
// check the amounts. It never blocks.
import { docAnswerOf, docQuestionAnswerOf } from './docAnswers'
import { definitionFor } from './buildDocument'
import { UI_CATALOGUE } from './i18n'
import type { DocumentId, MatterBodyV1 } from './matter'

const PREFIX = /^(?:rupees|rs\.?|inr\.?|₹|रुपये|रु\.?)[^\S\r\n]*/iu
const FIGURE = /^(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?/
const TAIL = /^(?:[^\S\r\n]*\/-)?(?:[^\S\r\n]*(?:only|मात्र|केवल)[^\S\r\n]*(?:\([^\S\r\n]*[^\p{L}\p{N}()]*[^\S\r\n]*\))?|[^\S\r\n]*\([^\S\r\n]*[^\p{L}\p{N}()]*[^\S\r\n]*\)[^\S\r\n]*(?:only|मात्र|केवल)?)?[^\S\r\n]*$/iu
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
const readDigits = (raw: unknown): AmountDigits | null => {
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(PREFIX, '')
  const figure = FIGURE.exec(text)
  if (figure === null || !groupingValid(figure[1] ?? '')) return null
  const tail = text.slice(figure[0].length)
  if (!TAIL.test(tail)) return null
  const integer = (figure[1] ?? '').replace(/,/g, '').replace(/^0+(?=\d)/, '')
  const fraction = (figure[2] ?? '').replace(/0+$/, '')
  const digits = fraction === '' ? integer : `${integer}.${fraction}`
  const value = Number(digits)
  return Number.isFinite(value) ? { digits, value } : null
}
export const readAmount = (raw: unknown): AmountRead => {
  const read = readDigits(raw)
  return read === null ? { value: null, complete: false } : { value: read.value, complete: true }
};
export const amountNumber = (raw: unknown): number | null => readAmount(raw).value;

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
