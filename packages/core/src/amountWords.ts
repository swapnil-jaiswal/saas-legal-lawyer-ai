// Reads the two amounts of a section 138 notice: Indian and Western figures, lakh/lac/crore/thousand, currency
// marks in English and Hindi, Hindi digits and Hindi number words, hyphenated words and sums joined by and, + or और.
// A side counts as read only when every part of the amount was read; then the two are compared. When any part of
// either side was not read, one soft note asks the advocate to check the amounts.
import { docAnswerOf } from './docAnswers'
import { UI_CATALOGUE } from './i18n'
import type { DocumentId, MatterBodyV1 } from './matter'

const AMOUNT_WORDS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  शून्य: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14, पंद्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19, बीस: 20,
  इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25, छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, उनतीस: 29,
  तीस: 30, चालीस: 40, पचास: 50, साठ: 60, सत्तर: 70, अस्सी: 80, नब्बे: 90,
}
const AMOUNT_MULTIPLIERS: Readonly<Record<string, number>> = {
  hundred: 100, thousand: 1000, thousands: 1000, lakh: 100000, lakhs: 100000,
  lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000,
}
const normalizeAmountText = (raw: string): string => raw
  .replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
  .replace(/₹/g, ' ')
  .replace(/(^|[^a-z\p{L}])(?:rs\.?|inr|rupees?)(?![a-z])/giu, '$1 ')
  .replace(/(^|[^a-z\p{L}])(?:रु\.?|रुपये|रुपयों|रुपया)(?![a-z\p{L}])/gu, '$1 ')
  .replace(/करोड़|करोड/g, ' crore ')
  .replace(/लाख/g, ' lakh ')
  .replace(/हज़ार|हजार/g, ' thousand ')
  .replace(/सौ/g, ' hundred ')
  .replace(/और/g, ' and ');
const isValidDigitGroups = (lengths: readonly number[]): boolean => {
  if (lengths.length === 1) return true
  const last = lengths[lengths.length - 1]
  const first = lengths[0]
  if (last !== 3 || first === undefined || first < 1 || first > 3) return false
  return lengths.slice(1, -1).every((length) => length === 2 || length === 3)
};
interface AmountTerm { value: number; end: number; hasMultiplier: boolean }
const readAmountWords = (text: string, start: number): AmountTerm | null => {
  let index = start
  let total = 0
  let current = 0
  let saw = false
  let hasMultiplier = false
  while (index < text.length) {
    const word = /^[a-z\p{L}\p{M}]+(?:[-–][a-z\p{L}\p{M}]+)*/iu.exec(text.slice(index))
    if (word === null) break
    let valid = true
    for (const part of word[0].split(/[-–]/)) {
      const lower = part.toLowerCase()
      const small = AMOUNT_WORDS[lower]
      const multiplier = AMOUNT_MULTIPLIERS[lower]
      if (small !== undefined) {
        current += small
      } else if (multiplier !== undefined) {
        if (lower === 'hundred') current = (current === 0 ? 1 : current) * multiplier
        else {
          total += (current === 0 ? 1 : current) * multiplier
          current = 0
        }
        hasMultiplier = true
      } else {
        valid = false
        break
      }
    }
    if (!valid) break
    saw = true
    index += word[0].length
    let next = index
    while (next < text.length && /\s/.test(text.charAt(next))) next++
    index = next
  }
  return saw ? { value: total + current, end: index, hasMultiplier } : null
};
const readAmountTerm = (text: string, start: number): AmountTerm | null => {
  let index = start
  while (index < text.length && /\s/.test(text.charAt(index))) index++
  const first = text.charAt(index)
  const numeric = /^(?:\d[\d,\s]*(?:\.\d+)?|\.\d+)/.exec(text.slice(index))
  if (numeric !== null && (/\d/.test(first))) {
    const candidate = numeric[0]
    const dot = candidate.indexOf('.')
    const integerPart = dot === -1 ? candidate : candidate.slice(0, dot)
    const groups = [...integerPart.matchAll(/\d+/g)]
    if (groups.length === 0) return null
    let best = 0
    for (let count = 1; count <= groups.length; count++) {
      const lengths = groups.slice(0, count).map((match) => match[0].length)
      if (isValidDigitGroups(lengths)) best = count
    }
    const kept = groups.slice(0, best)
    const lastKept = kept[kept.length - 1]
    if (lastKept === undefined) return null
    const whole = kept.map((match) => match[0]).join('')
    let numberText = whole
    let end: number
    if (best === groups.length && dot !== -1) {
      numberText += candidate.slice(dot)
      end = index + candidate.length
    } else {
      end = index + (lastKept.index ?? 0) + lastKept[0].length
    }
    let value = Number(numberText)
    if (!Number.isFinite(value)) return null
    let after = end
    const suffix = /^\s*\/-/.exec(text.slice(after))
    if (suffix !== null) after += suffix[0].length
    let next = after
    while (next < text.length && /\s/.test(text.charAt(next))) next++
    const word = /^[a-z\p{L}\p{M}]+/iu.exec(text.slice(next))
    const multiplier = word === null ? undefined : AMOUNT_MULTIPLIERS[word[0].toLowerCase()]
    if (word !== null && multiplier !== undefined) {
      value *= multiplier
      after = next + word[0].length
      return { value, end: after, hasMultiplier: true }
    }
    return { value, end: after, hasMultiplier: false }
  }
  return readAmountWords(text, index)
};
export interface AmountRead { value: number | null; complete: boolean }
export const readAmount = (raw: unknown): AmountRead => {
  if (typeof raw !== 'string' || raw.trim() === '') return { value: null, complete: false }
  if (/%|percent|प्रतिशत/i.test(raw)) return { value: null, complete: false }
  const text = normalizeAmountText(raw)
  const parsed = readAmountTerm(text, 0)
  if (parsed === null) return { value: null, complete: false }
  let total = parsed.value
  let index = parsed.end
  let complete = true
  let previousMultiplier = parsed.hasMultiplier
  while (index < text.length) {
    let next = index
    while (next < text.length && /[\s,]/.test(text.charAt(next))) next++
    let afterSeparator = next
    const connector = text.charAt(next) === '+' || /^and(?![a-z])/i.test(text.slice(next))
    if (text.charAt(next) === '+') afterSeparator = next + 1
    else if (/^and(?![a-z])/i.test(text.slice(next))) afterSeparator = next + 3
    const term = readAmountTerm(text, afterSeparator)
    if (term === null) {
      if (connector) complete = false
      break
    }
    if (!connector && !term.hasMultiplier) {
      if (previousMultiplier) complete = false
      break
    }
    total += term.value
    previousMultiplier = term.hasMultiplier
    index = term.end
  }
  return complete ? { value: total, complete: true } : { value: null, complete: false }
};
export const amountNumber = (raw: unknown): number | null => readAmount(raw).value;

const catalogueWords = (key: string, amount?: string): string => {
  const text = UI_CATALOGUE[key]?.en ?? key
  return amount === undefined ? text : text.replace('{amount}', amount)
};
export const SAME_AMOUNT_NOTE = catalogueWords('export_panel.detail.amount_check_same')
export const chequeDemand = (m: MatterBodyV1, document: DocumentId): { status: 'pass' | 'warn'; detail: string[] } => {
  if (document !== 'notice_ni_138') return { status: 'pass', detail: [] }
  const chequeRaw = docAnswerOf(m.docAnswers, 'cheque_amount')
  const demandRaw = docAnswerOf(m.docAnswers, 'demand_amount')
  const typed = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '')
  const chequeTyped = typed(chequeRaw)
  const demandTyped = typed(demandRaw)
  if (chequeTyped === '' && demandTyped === '') return { status: 'pass', detail: [] }
  const cheque = readAmount(chequeRaw)
  const demand = readAmount(demandRaw)
  if (!cheque.complete || !demand.complete || cheque.value === null || demand.value === null) {
    return { status: 'warn', detail: [SAME_AMOUNT_NOTE] }
  }
  if (Math.abs(cheque.value - demand.value) < 1e-6) return { status: 'pass', detail: [] }
  return { status: 'warn', detail: [
    catalogueWords('export_panel.detail.cheque_amount', chequeTyped),
    catalogueWords('export_panel.detail.demand_amount', demandTyped),
  ] }
};
