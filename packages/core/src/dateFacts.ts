// The dates an advocate typed in a type's date fields, as statements they made (piece FX3, part B finding 1).
//
// A date a type asks for and the advocate fills in is something they have asserted, so it stands behind a paragraph
// the way a confirmed fact does: a paragraph may cite `date:<key>` and state that date. Nothing here is stored in the
// matter — a date fact exists only for the length of one request and one check — so a matter keeps exactly the facts
// the advocate entered, and no screen and no file ever shows a fact that is not there. Pure: no I/O, no clock.
import type { DocTypeDefinition } from './doctype'
import type { Fact, MatterBodyV1 } from './matter'
import { isIsoDate } from './drafts'
import { dateInWords } from './dateWords'
import { applyNumeralScript } from './devanagari'
import { draftNumerals } from './draftLanguage'
import { translate } from './i18n'

// The id of the fact that stands for one date field. The prefix keeps it apart from every id a stored fact has, and
// the key is the definition's own, so the model is shown the same name the screen uses.
export const dateFactId = (key: string): string => `date:${key}`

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
  if (definition === null || definition.dateFields.length === 0) return matter
  const values = matter.dateValues ?? {}
  const hindi = matter.draftLanguage === 'hi'
  const numerals = draftNumerals(matter)
  // Only a confirmed row stands in for the typed date: a proposed one with the same words is not yet a fact, and the
  // date the advocate typed counts beside it. A confirmed row stands in only when it says the same date: the matter
  // keeps no time for a typed edit, so an older confirmed row with the same id that names another date is stale.
  const confirmed = matter.facts.filter((fact) => fact.status === 'confirmed')
  const stale = new Set<string>()
  const added: Fact[] = []
  for (const field of definition.dateFields) {
    const written = (values[field.key] ?? '').trim()
    if (!isIsoDate(written)) continue
    const id = dateFactId(field.key)
    const englishText = `${field.label}: ${spokenDate(written)}.`
    const text = hindi
      ? `${dateFieldLabel(field, true)}: ${hindiSpokenDate(written, numerals)}।`
      : englishText
    // A draft that already holds this date fact, by its id or by the English sentence an older draft stored,
    // keeps it as stored: a second one is never added.
    const sameId = confirmed.filter((fact) => fact.id === id)
    const sameIdMatches = sameId.some((fact) => fact.text === text || fact.text === englishText)
    const standsIn = sameIdMatches || confirmed.some((fact) => fact.text === text || fact.text === englishText)
    // A later typed date wins over an older confirmed row with the same id, so the typed date is confirmed afresh and
    // the stale row does not stand behind a paragraph.
    if (!sameIdMatches) for (const fact of sameId) stale.add(fact.id)
    if (standsIn) continue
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
  if (added.length === 0 && stale.size === 0) return matter
  return { ...matter, facts: [...matter.facts.filter((fact) => !stale.has(fact.id)), ...added] }
}
