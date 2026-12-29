// The dates an advocate typed in a type's date fields, as statements they made (piece FX3, part B finding 1), and the
// answers to a paper's own questions for a paper whose definition sets answerFacts (the bail application), as
// statements they made too.
//
// A date a type asks for and the advocate fills in is something they have asserted, so it stands behind a paragraph
// the way a confirmed fact does: a paragraph may cite `date:<key>` and state that date. So does an answer to a
// question a paper asks, cited as `answer:<key>`. Nothing here is stored in the matter — such a fact exists only for
// the length of one request and one check — so a matter keeps exactly the facts the advocate entered, and no screen
// and no file ever shows a fact that is not there. Pure: no I/O, no clock.
import type { DocTypeDefinition } from './doctype'
import type { Fact, MatterBodyV1 } from './matter'
import { isIsoDate } from './drafts'
import { dateInWords } from './dateWords'
import { applyNumeralScript } from './devanagari'
import { draftNumerals } from './draftLanguage'
import { translate } from './i18n'
import { docAnswerOf } from './docAnswers'

// The id of the fact that stands for one date field. The prefix keeps it apart from every id a stored fact has, and
// the key is the definition's own, so the model is shown the same name the screen uses.
export const dateFactId = (key: string): string => `date:${key}`

// The id of the fact that stands for one answered question of a paper whose definition sets answerFacts. Its own
// prefix keeps it apart from every stored fact and from every date fact, and the key is the question's own.
export const answerFactId = (key: string): string => `answer:${key}`

const MONTHS: readonly string[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']

// A date as a person says it: 13 October 2026. The parts come from the stored ISO value and nothing is added to it.
const spokenDate = (date: string): string =>
  `${String(Number(date.slice(8, 10)))} ${MONTHS[Number(date.slice(5, 7)) - 1] ?? ''} ${date.slice(0, 4)}`.replace(/\s+/g, ' ')

// The same date in Hindi, with the month names the catalogue already holds (through dateInWords) and the numerals
// the draft itself asked for. A date the catalogue refuses (a year below 1000) keeps its Hindi month and day.
const hindiSpokenDate = (date: string, numerals: 'latin' | 'devanagari'): string => {
  const words = dateInWords(date, 'hi') ?? (dateInWords(`2000-${date.slice(5)}`, 'hi') ?? '').replace(/2000$/, date.slice(0, 4))
  return applyNumeralScript(words === '' ? spokenDate(date) : words, numerals)
}

// The label a date field already has in the catalogue, or the definition's own label when the catalogue holds none
// for this field's key.
const dateFieldLabel = (field: { key: string; label: string }, hindi: boolean): string => {
  if (!hindi) return field.label
  const key = `doctype.date.${field.key}`
  const word = translate('hi', key)
  return word === key ? field.label : word
}

/**
 * The matter with one more confirmed fact for each date the advocate entered, at the end of `facts` and in the order
 * the definition lists its date fields. A field left blank, or holding anything that is not a real calendar date, adds
 * nothing: the app never turns a typing mistake into a fact. A definition with no date fields (every version 1 matter)
 * and a matter with no date entered give the same object back, so a matter that carries no such date is untouched.
 */
export const withDateFacts = (matter: MatterBodyV1, definition: DocTypeDefinition | null): MatterBodyV1 => {
  if (definition === null || (definition.dateFields.length === 0 && definition.answerFacts !== true)) return matter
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
  for (const field of definition.dateFields) {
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
  // The answers to a paper's own questions, for a paper whose definition asks for them as facts (the bail
  // application). Each answer the advocate typed or chose is one more confirmed fact, word for word, in question
  // order: the answer reaches the model as a fact it may cite, and as nothing else. A blank answer adds none.
  if (definition.answerFacts === true) {
    const answers = matter.docAnswers ?? {}
    for (const question of definition.questions) {
      const id = answerFactId(question.key)
      const sameId = matter.facts.filter((fact) => fact.id === id)
      const value = docAnswerOf(answers, question.key)
      const answer = value === undefined ? '' : typeof value === 'boolean'
        ? (hindi ? translate('hi', value ? 'doctype.answer.yes' : 'doctype.answer.no') : value ? 'Yes' : 'No')
        : value.trim()
      if (answer === '') {
        // A present but blank answer retracts an older stored row for the same question, as a cleared date does.
        if (Object.prototype.hasOwnProperty.call(answers, question.key)) for (const fact of sameId) removed.add(fact)
        continue
      }
      const name = (question.short ?? question.label).replace(/[?.]+$/, '').trim()
      // A Hindi draft takes the Hindi short name from the catalogue, as a date fact takes the date field's Hindi label.
      // The catalogue keeps the English in brackets until a translator confirms it; the fact sent to the model
      // carries the Hindi name alone.
      const shortKey = `doctype.question_short.${definition.id}.${question.key}`
      const hindiName = translate('hi', shortKey)
      const nameOnly = hindiName === shortKey ? name : hindiName.replace(/\s*\([^)]*[A-Za-z][^)]*\)\s*$/, '').trim()
      const text = hindi
        ? translate('hi', 'doctype.answer_fact.stated', { name: nameOnly, answer })
        : `${name}, as the advocate states: ${answer}`
      const sameIdConfirmed = sameId.filter((fact) => fact.status === 'confirmed')
      const matchingSameId = sameIdConfirmed.filter((fact) => fact.text === text)
      for (const fact of sameId) if (!matchingSameId.includes(fact)) removed.add(fact)
      for (const fact of matchingSameId.slice(1)) removed.add(fact)
      if (matchingSameId.length > 0) continue
      if (sameId.length === 0 && confirmed.some((fact) => fact.text === text)) continue
      added.push({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: '' })
    }
  }
  if (added.length === 0 && removed.size === 0) return matter
  return { ...matter, facts: [...matter.facts.filter((fact) => !removed.has(fact)), ...added] }
}
