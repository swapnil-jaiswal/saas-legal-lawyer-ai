// Words the advocate hides from the model that are not parties: a school, an office, a village. Each one is kept in the
// matter's register with `hidden: true`, so the one mask map covers it on every path. It is never printed, never shown
// as a party and never counted as one.
import type { Party } from './matter'
import { compareForm, buildMaskMapFromParties, isCommonWord, isLongNumber, namesOnly, numberSpellings, NOT_A_NAME } from './masking'

export type HideProblem = 'too_short' | 'common_word' | 'already_hidden' | 'looks_like_code'

// The description the model reads for a hidden word: one fixed phrase, never a word of the advocate's own text. It
// says what the token is, so the model cannot take a hidden word for a party to the case.
export const HIDDEN_WORD_DESCRIPTION = 'A word or name the advocate chose to hide. It is not a party to the case.'

export const isHiddenWord = (party: Party): boolean => party.hidden === true

/** The parties the advocate registered, without the hidden words. Same array back when none is hidden. */
export const realParties = (parties: readonly Party[]): readonly Party[] =>
  parties.some(isHiddenWord) ? parties.filter((party) => !isHiddenWord(party)) : parties

/** The hidden words, in the order they were hidden. */
export const hiddenWordsOf = (parties: readonly Party[]): readonly Party[] => parties.filter(isHiddenWord)

/** The register after an edit of the real parties: the hidden words stay, after them. */
export const withRealParties = (before: readonly Party[], real: readonly Party[]): Party[] =>
  [...real, ...hiddenWordsOf(before)]

// A run of letters and the marks that belong to them: the words of a phrase, whatever punctuation stands between them.
const WORD = /\p{L}[\p{L}\p{M}]*/gu
const LETTER_OR_MARK = /[\p{L}\p{M}]/u
// A letter count of two is asked of a phrase, so a single letter is never masked in the middle of a word. A short number
// is never hidden either: it would mask a date. A telephone, Aadhaar or account number may be hidden.
const LEAST_LETTERS = 2
// A token of the app is no word to hide: it would print as the token itself, and the model would read the wrong
// placeholder.
const CODE_MARKS = /\[\[|\]\]|\{\{|\}\}/u
const CODE_NAME = /^PARTY(?:_\d+)?$/i

// Trims the phrase and folds the runs of space inside it: a phrase typed across a line break, or pasted with a no-break
// space in it, is the one phrase the advocate means.
const fold = (text: string): string => text.replace(/\s+/gu, ' ').trim()

const lettersIn = (text: string): number => Array.from(text).filter((char) => LETTER_OR_MARK.test(char)).length

const wordsIn = (text: string): string[] => text.match(WORD) ?? []

// The fixed words of a request: its field names, its tasks, the keys of the sections and the document types and the
// fixed answers. A hidden word is replaced in every text of a request, so hiding one of these would break the request
// itself. They are ordinary words of drafting and name nobody.
const REQUEST_WORDS: ReadonlySet<string> = new Set((
  'matterid requestid task extract draft revise section support check sectionid matter context authorities current '
  + 'instruction doctype language maskedtext proposition passage passages query page docid parties name role description '
  + 'facts id text chronology datetext event annexure annexures label interview key answer answers question '
  + 'impugnedorder authority reliefsought stay sought interimrelief paragraphs factids basis title citation true false null '
  + 'hi petitioner respondent proforma deponent other person territorial jurisdiction maintainability alternative remedy '
  + 'delay earlier proceedings necessary urgency personal knowledge records legal advice '
  + 'cause dates misc condonation early hearing amendment substitution notice tpa subject body ni replication reply rejoinder '
  + 'evidence particulars statement documents relied closing first second questions law fafo special '
  + 'preliminary submissions para wise counter affidavit injunction application brief facts prima facie case '
  + 'balance of convenience irreparable injury urgency and ex parte relief injunction prayer'
).split(' '))

/** True when the phrase, read without joiners, marks and spaces, is one of those fixed words: "Ex-tract", "masked text". */
const isRequestWord = (text: string): boolean =>
  REQUEST_WORDS.has(text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase())

/** True when the phrase is nothing but ordinary words, months, job titles or fixed words of a request. */
const onlyCommonWords = (text: string): boolean => {
  const words = wordsIn(text)
  return isRequestWord(text) || words.length > 0 && words.every((word) => isCommonWord(word) || REQUEST_WORDS.has(compareForm(word)))
}

/** True when the phrase holds a placeholder or is a token itself. */
const looksLikeCode = (text: string): boolean => CODE_MARKS.test(text) || CODE_NAME.test(text)

// Two spellings of one name are the same name here: case, spacing and the punctuation of an address are folded, the
// same form the mask map compares with, so a phrase it would mask is a phrase the register already holds. A title is
// folded too, and a register field that holds more than the name is read as the mask map reads it: "Smt. Kesar Devi" is
// the party registered as "Kesar Devi w/o ...", who is hidden already and must stay a party.
const alreadyHeld = (parties: readonly Party[], text: string): boolean =>
  parties.some((party) => [party.name, ...party.aliases, party.signingFor ?? ''].some((raw) => compareForm(raw ?? '') === compareForm(text)))
  || namesOnly(text, buildMaskMapFromParties([...realParties(parties)]))

/**
 * The register with one hidden word added: a Party of role 'other_person', hidden, with no aliases, last in the
 * register and with the next order number. A phrase too short to be a name, a short number, a phrase of ordinary words,
 * months or job titles, a placeholder and a name the register already holds are refused, each with its own problem.
 */
export const addHiddenWord = (parties: readonly Party[], text: string, newId: () => string):
  { ok: true; parties: Party[] } | { ok: false; problem: HideProblem } => {
  const name = fold(text ?? '')
  // The checks run in this order: a phrase that is too short or a token is named as such before it is weighed as
  // ordinary words, because "PARTY" reads as a court word as well.
  const number = isLongNumber(name)
  if (!number && lettersIn(name) < LEAST_LETTERS) {
    return { ok: false, problem: lettersIn(name) === 0 && /\p{Nd}/u.test(name) ? 'looks_like_code' : 'too_short' }
  }
  if (looksLikeCode(name)) return { ok: false, problem: 'looks_like_code' }
  if (onlyCommonWords(name)) return { ok: false, problem: 'common_word' }
  if (number ? parties.some((party) => isHiddenWord(party) && numberSpellings(name, party.name).length > 0)
    : alreadyHeld(parties, name)) return { ok: false, problem: 'already_hidden' }
  const order = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const word: Party = { id: newId(), role: 'other_person', order, name, aliases: [], description: '', hidden: true }
  return { ok: true, parties: [...parties, word] }
}

export const removeHiddenWord = (parties: readonly Party[], id: string): Party[] =>
  parties.filter((party) => !(isHiddenWord(party) && party.id === id))

// A hidden word added from the guard's refused place (addGuardEntries). The mark says the word was added
// explicitly, so it stays beside a visible party's name or alias of the same key and wins at its exact spelling
// (masking.ts). Only addGuardEntries writes it: hidden words stored in papers before it carry no mark and keep the
// behaviour they had.
export type GuardParty = Party & { guard?: true }

const GUARD_MARK = 'guard' as const

/**
 * The matter with each exact piece added as a hidden word of its own, marked guard. The common-word refusal and
 * the already-held refusal are left out: a piece of the advocate's own refused text is kept as it stands, also
 * beside a visible party's name or alias or an ordinary word. A piece too short to be hidden, a placeholder or a
 * piece already hidden exactly is left out. The register it is given is left as it was.
 */
export const addGuardEntries = <T extends { parties: readonly Party[] }>(matter: T,
  pieces: readonly (string | null | undefined)[], newId?: () => string): T => {
  const used = new Set(matter.parties.map((party) => party.id))
  // A hidden word that lost its mark (an older app saves the paper without it) gets it back, in its own row.
  const marked = new Set(matter.parties.filter((party) => isHiddenWord(party) && (party as GuardParty).guard === true)
    .map((party) => party.name))
  const unmarked = new Set(matter.parties.filter((party) => isHiddenWord(party) && !marked.has(party.name))
    .map((party) => party.name))
  const held = new Set(marked)
  const remarked = new Set<string>()
  const added: GuardParty[] = []
  let order = matter.parties.reduce((highest, party) => Math.max(highest, party.order), 0)
  let serial = 0
  for (const piece of pieces) {
    const name = typeof piece === 'string' ? piece.trim() : ''
    if (name === '' || held.has(name)) continue
    const number = isLongNumber(name)
    if (!number && lettersIn(name) < LEAST_LETTERS) continue
    if (looksLikeCode(name)) continue
    if (unmarked.has(name)) {
      remarked.add(name)
      held.add(name)
      continue
    }
    let id: string
    if (newId !== undefined) id = newId()
    else {
      do {
        serial += 1
        id = `guard-${String(serial)}`
      } while (used.has(id))
    }
    used.add(id)
    held.add(name)
    order += 1
    const word = { id, role: 'other_person', order, name, aliases: [], description: '', hidden: true,
      [GUARD_MARK]: true } as GuardParty
    added.push(word)
  }
  const parties = remarked.size === 0 ? matter.parties : matter.parties.map((party) =>
    (isHiddenWord(party) && remarked.has(party.name) ? { ...party, [GUARD_MARK]: true } as GuardParty : party))
  return { ...matter, parties: [...parties, ...added] }
}

/** The parties without the guard's mark, for a paper that belongs to no case. */
export const withoutGuardMarks = (parties: readonly Party[]): Party[] => parties.map((party) => {
  if ((party as GuardParty).guard === undefined) return party
  const { guard: _mark, ...rest } = party as GuardParty
  return rest
})

// ---- suggestions ---------------------------------------------------------------------------------------------
// Words that make a phrase a place or an office. They are read in either case, so "Zentapur school" and "Zentapur
// School" are the one suggestion.
const PLACE_WORDS: ReadonlySet<string> = new Set(['school', 'college', 'university', 'hospital', 'bank', 'company',
  'limited', 'ltd', 'corporation', 'trust', 'society', 'mill', 'factory', 'hotel', 'temple', 'branch', 'board', 'nigam',
  'vidyalaya'])
// The small words a phrase may carry between its capitalised words and the place word, one at most ("Zentapur of
// School"). They never start a phrase and never count as the capitalised part.
const SMALL_WORDS: ReadonlySet<string> = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by'])
const CAPITALISED = /^\p{Lu}/u
const SPACE_BETWEEN = /^\s+$/u
// A run of letters and the marks that belong to them, with the invisible joiners a paste leaves inside a word.
const WORD_RUN = /[\p{L}\p{M}](?:[\p{L}\p{M}]|[\u200c-\u200d\u2060\u00ad])*/gu

/**
 * Names of places and offices found in the text ("Zentapur school"), offered for hiding. One or more capitalised words
 * followed by a place or an office word in either case, with at most one small word between; each once, in the order
 * of the text; nothing when the capitalised part is only ordinary words ("The Bank", "District Board") and nothing for
 * a phrase with no capital at all ("the school"). Capitalisation is an English habit: a Devanagari word carries no
 * capital letter, so a Hindi phrase is never offered, and no attempt is made to read Hindi place words or to guess one.
 * Never leaves the browser.
 */
export const suggestPlaces = (text: string): string[] => {
  if (typeof text !== 'string' || text === '') return []
  const words = [...text.matchAll(WORD_RUN)].map((match) => ({ text: match[0], at: match.index ?? 0 }))
  const endOf = (index: number): number => (words[index]?.at ?? 0) + (words[index]?.text.length ?? 0)
  // Two words are neighbours when only space stands between them: punctuation, a dash or a line end breaks a phrase.
  const adjacent = (index: number): boolean => SPACE_BETWEEN.test(text.slice(endOf(index), words[index + 1]?.at ?? 0))
  const suggested: string[] = []
  const seen = new Set<string>()
  for (let end = 0; end < words.length; end += 1) {
    if (!PLACE_WORDS.has(compareForm(words[end]?.text ?? ''))) continue
    let start = -1
    let small = 0
    for (let back = end - 1; back >= 0; back -= 1) {
      if (!adjacent(back)) break
      const word = words[back]?.text ?? ''
      if (SMALL_WORDS.has(compareForm(word))) {
        small += 1
        if (small > 1) break
        continue
      }
      if (!CAPITALISED.test(word)) break
      start = back
    }
    if (start < 0) continue
    // The capitalised part is every word before the place word but the small words; it must hold a word that names a
    // place or a person, not only the grammar of a sentence.
    const head = words.slice(start, end).filter((word) => !SMALL_WORDS.has(compareForm(word.text)))
    if (head.length === 0 || head.every((word) => NOT_A_NAME.has(compareForm(word.text)))) continue
    const phrase = text.slice(words[start]?.at ?? 0, endOf(end)).normalize('NFC').replace(/\s+/gu, ' ').trim()
    const key = compareForm(phrase)
    if (seen.has(key)) continue
    seen.add(key)
    suggested.push(phrase)
  }
  return suggested
}
