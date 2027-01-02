// The dates an advocate typed in a type's date fields, as statements they made (piece FX3, part B finding 1).
//
// A date a type asks for and the advocate fills in is something they have asserted, so it stands behind a paragraph
// the way a confirmed fact does: a paragraph may cite `date:<key>` and state that date. Nothing here is stored in the
// matter — a date fact exists only for the length of one request and one check — so a matter keeps exactly the facts
// the advocate entered, and no screen and no file ever shows a fact that is not there. Pure: no I/O, no clock.
//
// The same holds for the typed answers of a few paper types: the cheque notice's cheque answers, and every shown answer of a
// new bail or substitution application (paperLayout 2), each as one confirmed fact `answer:<key>`.
import type { DocQuestion, DocTypeDefinition } from './doctype'
import type { Fact, MatterBodyV1 } from './matter'
import { isIsoDate } from './drafts'
import { dateInWords } from './dateWords'
import { applyNumeralScript } from './devanagari'
import { draftNumerals } from './draftLanguage'
import { translate } from './i18n'
import { hasAmbiguousWord, mentionsOfThing, statedDates } from './grounding'
import { isNewPaperLayout } from './paperLayout'
import { docAnswerOf, docQuestionScreenLabel, provisionWithoutBlank, questionShown } from './docAnswers'
import { catalogueHindi } from './hindiPrint'

// The id of the fact that stands for one date field. The prefix keeps it apart from every id a stored fact has, and
// the key is the definition's own, so the model is shown the same name the screen uses.
export const dateFactId = (key: string): string => `date:${key}`

// The receipt-side dates live in the cheque box on the same notice and have no place in its dateFields list:
// they still travel as facts when the advocate typed them, with the meaning they have in that box.
const EXTRA_DATE_FIELDS: Readonly<Record<string, readonly { key: string; label: string }[]>> = {
  notice_ni_138: [
    { key: 'bank_information_date', label: 'Date the bank\u2019s information was received' },
    { key: 'notice_received_date', label: 'Date the drawer received the notice' },
    { key: 'notice_return_date', label: 'Date the notice came back unclaimed' },
    { key: 'notice_refusal_date', label: 'Date the notice was refused' },
  ],
}
const dateFieldsFor = (definition: DocTypeDefinition): readonly { key: string; label: string }[] =>
  [...definition.dateFields, ...(EXTRA_DATE_FIELDS[definition.id] ?? [])]

const MONTHS: readonly string[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']

// A date as a person says it: 13 October 2026. The parts come from the stored ISO value and nothing is added to it.
export const spokenDate = (date: string): string =>
  `${String(Number(date.slice(8, 10)))} ${MONTHS[Number(date.slice(5, 7)) - 1] ?? ''} ${date.slice(0, 4)}`.replace(/\s+/g, ' ')

// The same date in Hindi, with the month names the catalogue already holds (through dateInWords) and the numerals
// the draft itself asked for. A date the catalogue refuses (a year below 1000) keeps its Hindi month and day.
const hindiSpokenDate = (date: string, numerals: 'latin' | 'devanagari'): string => {
  const words = dateInWords(date, 'hi') ?? (dateInWords(`2000-${date.slice(5)}`, 'hi') ?? '').replace(/2000$/, date.slice(0, 4))
  return applyNumeralScript(words === '' ? spokenDate(date) : words, numerals)
}

// The label a date field already has in the catalogue, or the definition's own label when the catalogue holds none
// for this field's key.
export const dateFieldLabel = (field: { key: string; label: string }, hindi: boolean): string => {
  if (!hindi) return field.label
  const key = `doctype.date.${field.key}`
  const word = translate('hi', key)
  if (word !== key) return word
  const cheque = translate('hi', `cheque.field.${field.key}`)
  return cheque === `cheque.field.${field.key}` ? field.label : cheque
}

const ISO_OF = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

// A confirmed fact says the date of one field when that field's own thing stands at the date: "date on the cheque:
// ...", "cheque dated ...", "date of the bank's return memo: ...", "return memo is dated ...". A fact naming another
// event (the presentation, the notice) or another paper (a lease) does not offer a date for this field.
const OFFER_PATTERNS: Readonly<Record<string, RegExp>> = {
  return_memo_date: /(?:(?:the\s+)?(?:bank'?s\s+|bank\s+)?(?:return\s+memo|वापसी\s+मेमो)(?:\s+(?:is|was))?\s+(?:dated|दिनांकित)\s*|(?:date\s+of\s+(?:the\s+)?(?:bank'?s\s+|bank\s+)?(?:return\s+memo|वापसी\s+मेमो))|(?:वापसी\s+मेमो\s+(?:की\s+)?(?:तिथि|दिनांक))\s*(?:is\s+)?[:：—–-]?\s*)/i,
  cheque_date: /(?:(?:the\s+)?(?:cheque|चेक)(?:\s+(?:is|was))?\s+(?:dated|दिनांकित)\s*|(?:date\s+on\s+(?:the\s+)?(?:cheque|चेक))|(?:चेक\s+(?:की\s+)?(?:तिथि|दिनांक))\s*(?:is\s+)?[:：—–-]?\s*)/i,
}

/** The one full date a text holds, or null when it holds none or more than one different date. */
const oneDateIn = (text: string): string | null => {
  const dates = new Set<string>()
  for (const stated of statedDates(text)) {
    const date = stated.date
    if (date === null || date.year === null || date.day === null) continue
    dates.add(ISO_OF(date.year, date.month, date.day))
  }
  return dates.size === 1 ? [...dates][0]! : null
}

/** The date a confirmed fact offers for one empty field, with the whole fact it comes from. */
export interface DateOffer {
  /** The ISO date the fact holds for the field. */
  date: string;
  /** The whole confirmed fact, as the advocate wrote it, so the screen can show which cheque (or memo) is meant. */
  fact: string;
}

/**
 * For each still-empty date field, the one date a confirmed fact holds for that very field, to be offered beside the
 * field and taken only when the advocate presses to use it. Nothing is filled: the field stays empty until then. A
 * typed value always wins, two dates or none offer nothing, and a fact that holds another cheque or memo, an
 * ambiguous word (earlier, security, other ...) or two cheques offers nothing.
 */
export const dateOffersFromFacts = (matter: MatterBodyV1, definition: DocTypeDefinition | null): Record<string, DateOffer> => {
  const out: Record<string, DateOffer> = {}
  if (definition === null || definition.dateFields.length === 0) return out
  const typed = matter.dateValues ?? {}
  const confirmed = matter.facts.filter((fact) => fact.status === 'confirmed')
  for (const field of definition.dateFields) {
    if (isIsoDate((typed[field.key] ?? '').trim())) continue
    const pattern = OFFER_PATTERNS[field.key]
    if (pattern === undefined) continue
    const dates = new Map<string, string>()
    for (const fact of confirmed) {
      if (hasAmbiguousWord(fact.text) || mentionsOfThing(fact.text, field.key) !== 1) continue
      if (!pattern.test(fact.text)) continue
      const date = oneDateIn(fact.text)
      if (date !== null && !dates.has(date)) dates.set(date, fact.text)
    }
    if (dates.size !== 1) continue
    for (const [date, fact] of dates) out[field.key] = { date, fact }
  }
  return out
}

// The label an answer fact opens with when its question has no answers-table row: a short statement, never the
// question itself, and in Hindi never the English in brackets that the screen shows beside a Hindi question.
// translator: check
const ANSWER_FACT_LABELS: Readonly<Record<string, { en: string; hi: string }>> = {
  filed_under: { en: 'Filed under', hi: 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर' },
  before_arrest: { en: 'Application for bail before arrest', hi: 'गिरफ़्तारी से पहले ज़मानत का आवेदन' },
  grounds_for_bail: { en: 'Grounds for bail', hi: 'ज़मानत के आधार' },
}

/**
 * The matter with one more confirmed fact for each date the advocate entered, at the end of `facts` and in the order
 * the definition lists its date fields. A field left blank, or holding anything that is not a real calendar date, adds
 * nothing: the app never turns a typing mistake into a fact. The cheque notice's cheque answers, and each shown answer of a
 * new bail or substitution application, are added the same way as `answer:<key>`. A matter with nothing of the kind
 * (every version 1 matter, an old draft, any other paper with no date entered) gives the same object back.
 */
export const withDateFacts = (matter: MatterBodyV1, definition: DocTypeDefinition | null): MatterBodyV1 => {
  if (definition === null) return matter
  const newLayout = isNewPaperLayout(matter)
  const answerFactsType = definition.id === 'criminal_application' || definition.id === 'substitution_application'
  if (definition.dateFields.length === 0 && !(newLayout && answerFactsType)) return matter
  const values = matter.dateValues ?? {}
  const hindi = matter.draftLanguage === 'hi'
  const numerals = draftNumerals(matter)
  // Only a confirmed row stands in for the typed date: a proposed one with the same words is not yet a fact, and the
  // date the advocate typed counts beside it. A confirmed row stands in only when it says the same date: the matter
  // keeps no time for a typed edit, so any same-id row that names another date (or is not confirmed) is stale.
  const confirmed = matter.facts.filter((fact) => fact.status === 'confirmed')
  // Rows are removed by identity, not by id: two rows can share an id, and one matching row must not keep a stale
  // sibling alive (the grounding map takes the last row for an id).
  const removed = new Set<Fact>()
  const added: Fact[] = []
  for (const field of dateFieldsFor(definition)) {
    const id = dateFactId(field.key)
    const sameId = matter.facts.filter((fact) => fact.id === id)
    const written = (values[field.key] ?? '').trim()
    if (!isIsoDate(written)) {
      // A date field present but cleared in the typed values retracts an older stored row for the same field: a
      // cleared date never falls back to a stored one. A field absent from the values (a legacy matter) leaves any
      // stored row standing.
      if (Object.prototype.hasOwnProperty.call(values, field.key) && written === '') {
        for (const fact of sameId) removed.add(fact)
      }
      continue
    }
    const englishText = `${field.label}: ${spokenDate(written)}.`
    const hindiText = (script: 'latin' | 'devanagari'): string =>
      `${dateFieldLabel(field, true)}: ${hindiSpokenDate(written, script)}।`
    const text = hindi ? hindiText(numerals) : englishText
    // A stored sentence counts as the same date in English, in the draft language, and in either numeral script, so
    // a script change alone does not replace a saved confirmation.
    const variants = hindi ? [text, englishText, hindiText(numerals), hindiText(numerals === 'latin' ? 'devanagari' : 'latin')] : [text, englishText]
    const matches = (fact: Fact): boolean => variants.includes(fact.text)
    // A draft that already holds this date fact under its id, by the English sentence or Hindi wording an older
    // draft stored, keeps the first such confirmed row as stored: a second one is never added.
    const sameIdConfirmed = sameId.filter((fact) => fact.status === 'confirmed')
    const matchingSameId = sameIdConfirmed.filter(matches)
    for (const fact of sameId) if (!matchingSameId.includes(fact)) removed.add(fact)
    for (const fact of matchingSameId.slice(1)) removed.add(fact)
    if (matchingSameId.length > 0) continue
    // A matching row under another id stands in only when no same-id row was just replaced; when a stale same-id
    // row was dropped, the typed date is added afresh under its canonical id so references to `date:<key>` resolve.
    if (sameId.length === 0 && confirmed.some(matches)) continue
    added.push({
      id,
      text,
      source: 'advocate',
      status: 'confirmed',
      quote: null,
      // The fact is never stored, so it carries no time of its own; the field exists because a Fact has one.
      createdAt: '',
    })
  }
  // The cheque answers the advocate typed are facts the notice body may state, beside the answers line.
  if (definition.id === 'notice_ni_138') {
    for (const key of ['cheque_particulars', 'cheque_amount', 'demand_amount'] as const) {
      const raw = matter.docAnswers?.[key]
      if (typeof raw !== 'string') continue
      const id = `answer:${key}`
      const value = raw.trim()
      const sameId = matter.facts.filter((fact) => fact.id === id)
      if (value === '') {
        // A cleared answer retracts the stored row, as a cleared date field does.
        for (const fact of sameId) removed.add(fact)
        continue
      }
      const label = translate(hindi ? 'hi' : 'en', `doctype.question.${key}`)
      const text = hindi ? `${label}: ${value}।` : `${label}: ${value}.`
      const matching = sameId.filter((fact) => fact.status === 'confirmed' && fact.text === text)
      for (const fact of sameId) if (!matching.includes(fact)) removed.add(fact)
      for (const fact of matching.slice(1)) removed.add(fact)
      if (matching.length === 0) {
        added.push({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: '' })
      }
    }
  }
  // The bail and substitution answers the advocate typed stand as confirmed facts too, one for each shown question,
  // in a new draft only. An answer left blank (or a question hidden by its showWhen) adds no fact and retracts any
  // stored row with that id. The answer text stays as typed, trimmed only at its ends.
  if (newLayout && answerFactsType) {
    const answerOf = (question: DocQuestion): string => {
      let value = docAnswerOf(matter.docAnswers, question.key)
      if (value === undefined && question.defaultFromAnswer !== undefined) {
        const from = docAnswerOf(matter.docAnswers, question.defaultFromAnswer)
        if (typeof from === 'string' && from.trim() !== '') value = from
      }
      if (value === undefined) {
        if (question.screenDefault !== undefined) return ''
        value = question.defaultAnswer
      }
      if (value === undefined) return ''
      if (typeof value === 'boolean') {
        return value
          ? (hindi ? (catalogueHindi('doctype.answer.yes') ?? 'Yes') : 'Yes')
          : (hindi ? (catalogueHindi('doctype.answer.no') ?? 'No') : 'No')
      }
      const trimmed = value.trim()
      return question.key === 'filed_under' ? provisionWithoutBlank(trimmed, true) : trimmed
    }
    for (const question of definition.questions) {
      const id = `answer:${question.key}`
      const sameId = matter.facts.filter((fact) => fact.id === id)
      const answer = questionShown(question, matter.docAnswers) ? answerOf(question) : ''
      if (answer === '') {
        for (const fact of sameId) removed.add(fact)
        continue
      }
      const row = definition.answersTable?.rows.find((one) => one.kind === 'answer' && one.question === question.key)
      const short = ANSWER_FACT_LABELS[question.key]
      const label = row !== undefined
        ? (hindi ? row.labelHi : row.label)
        : short !== undefined ? (hindi ? short.hi : short.en)
          : (hindi ? docQuestionScreenLabel(definition, question, 'hi') : question.label)
      // translator: check
      const text = hindi
        ? `${label}, अधिवक्ता के अनुसार: ${answer}${/[.?!।]$/.test(answer) ? '' : '।'}`
        : `${label}, as the advocate states: ${answer}${/[.?!]$/.test(answer) ? '' : '.'}`
      const matching = sameId.filter((fact) => fact.status === 'confirmed' && fact.text === text)
      for (const fact of sameId) if (!matching.includes(fact)) removed.add(fact)
      for (const fact of matching.slice(1)) removed.add(fact)
      if (matching.length === 0) {
        added.push({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: '' })
      }
    }
  }
  if (added.length === 0 && removed.size === 0) return matter
  return { ...matter, facts: [...matter.facts.filter((fact) => !removed.has(fact)), ...added] }
}
