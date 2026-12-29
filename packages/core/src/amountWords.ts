// Reads the two amounts of a section 138 notice. An answer is read only when the whole text is one figure in
// digits (Indian or plain grouping), with an optional currency prefix, trailing "/-", trailing "only" word and
// one bracketed part after the figure that holds no letters, which is not read. A bracketed part with words
// makes the answer unread, so it never counts as agreeing. Both answers read and equal pass; both read and
// differing warn with the two labels; anything else passes silently when the two texts are identical, and
// otherwise gives one soft note asking the advocate to check the amounts. It never blocks.
import { docAnswerOf } from './docAnswers'
import { UI_CATALOGUE } from './i18n'
import type { DocumentId, MatterBodyV1 } from './matter'

const PREFIX = /^(?:rs\.?|₹|रु\.?|रुपये|rupees)\s*/iu
const FIGURE = /^(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?/
const TAIL = /^(?:\s*\/-)?(?:\s*(?:only|मात्र|केवल))?(?:\s*\(\s*[^\p{L}()]*\s*\))?(?:\s*(?:only|मात्र|केवल))?\s*$/iu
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
export const readAmount = (raw: unknown): AmountRead => {
  if (typeof raw !== 'string') return { value: null, complete: false }
  const text = raw.trim().replace(PREFIX, '')
  const figure = FIGURE.exec(text)
  if (figure === null || !groupingValid(figure[1] ?? '')) return { value: null, complete: false }
  const tail = text.slice(figure[0].length)
  if (!TAIL.test(tail)) return { value: null, complete: false }
  const value = Number(figure[1]?.replace(/,/g, '') + (figure[2] === undefined ? '' : `.${figure[2]}`))
  return Number.isFinite(value) ? { value, complete: true } : { value: null, complete: false }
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
  const chequeTyped = typed(docAnswerOf(m.docAnswers, 'cheque_amount'))
  const demandTyped = typed(docAnswerOf(m.docAnswers, 'demand_amount'))
  if (chequeTyped === '' && demandTyped === '') return { status: 'pass', detail: [] }
  const cheque = readAmount(chequeTyped)
  const demand = readAmount(demandTyped)
  if (cheque.complete && demand.complete && cheque.value !== null && demand.value !== null) {
    if (Math.abs(cheque.value - demand.value) < 1e-6) return { status: 'pass', detail: [] }
    return { status: 'warn', detail: [
      catalogueWords('export_panel.detail.cheque_amount', chequeTyped),
      catalogueWords('export_panel.detail.demand_amount', demandTyped),
    ] }
  }
  if (chequeTyped === demandTyped) return { status: 'pass', detail: [] }
  return { status: 'warn', detail: [SAME_AMOUNT_NOTE] }
};