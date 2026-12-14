// Contract of stream S4B, Hindi typing by sound. Planner-owned: no piece edits this file.
// Each block names the file that implements it.
//
// Decisions taken here, and why.
// 1. The scheme is our own and small: the letters of a word are read from left to right, the longest sound first. A
//    consonant is one sound (k is क), a vowel letter after it is its vowel sign, and a consonant directly before another
//    consonant joins it with a halant (ny is न्य, st is स्त). A word that ends in a consonant keeps the short a
//    (kal is कल), because that is how Hindi words are said. A "ya" inside a word takes the long aa heard in न्याय
//    (nyayalaya is न्यायालय, yatra is यात्रा); a "ya" at the end of a word stays short (laya is लय). The whole scheme
//    is written in plain words in the help table the switch shows, so an advocate can see the rule instead of trusting
//    the app. No third party table, code or word list is used.
// 2. Sound is not the same as spelling. Every word has a list of forms (long or short vowels, halant, anusvara,
//    chandrabindu, nukta, retroflex). The first form is what the scheme gives, and the others are the small choice menu.
//    The app never guesses beyond that and never changes a form the advocate picked.
// 3. What is never touched: a mask ([[PARTY_1]]), a placeholder ([PARTY_1] or {name}), an email address, a web address,
//    a file name, a run of digits (except the draft's own numeral setting), and any word that holds a capital letter.
//    That last rule is how an English word, a citation or a name typed in capitals stays as it was typed. It is shown in
//    the help table.
// 4. Off unless the advocate turns it on. The choice is kept in this browser alone (lib/hindiSoundStore.ts), like the
//    interface language: no account, no relay, nothing leaves the browser.
// 5. A field of another input method is never touched: the hook ignores every composition event (compositionstart to
//    compositionend) and keys pressed while a composition is open.
// 6. The caret is placed at the end of the converted text before it. A word the caret splits is converted in one piece
//    (the whole field is converted, the caret is read from the converted part before it), so typing in the middle of a
//    word does not break the word.

import type { NumeralScript } from './signaturesNext'

/** The numerals of the draft the text goes into (draftLanguage.ts). Latin digits are left as typed. */
export type HindiSoundDigits = NumeralScript

export interface HindiSoundOptions {
  /** Default 'latin': a digit run is left as typed unless the draft itself asks for Devanagari numerals. */
  digits?: HindiSoundDigits
}

/** One row of the help table: what is typed and what it gives. Both strings are shown as they are. */
export interface HindiSoundSchemeRow { typed: string; result: string }

/** The rules the help panel explains, by id: the words of each are in the catalogue (hindi.help.rule.<id>). */
export type HindiSoundRuleId = 'consonants' | 'vowels' | 'join' | 'end' | 'ya' | 'english' | 'danda'

/** The scheme in plain words, shown in the help table of the switch. `id` names the version of the rules. */
export interface HindiSoundScheme {
  id: 'arzi-sound-v1'
  name: string
  about: readonly HindiSoundRuleId[]
  rows: readonly HindiSoundSchemeRow[]
}

/**
 * One word of lower case English letters, and the stop `|` for a danda, turned into Devanagari. A word that holds a
 * capital letter, a digit, an @, a dot, a slash or any other character of an address is returned exactly as it came.
 * The empty string gives the empty string. The function never throws.
 */
export type HindiSoundWordFn = (roman: string) => string

/**
 * A whole field of text. Every word is treated by the rules of hindiSoundWord, except that these runs are copied
 * exactly as they are: a mask `[[...]]`, a placeholder `[...]` or `{...}`, an email address, a web address, a file name
 * (a word ending in .docx, .doc, .pdf, .txt, .rtf, .odt, .xlsx, .csv, .png, .jpg or .jpeg), and a run of digits
 * (rewritten only when options.digits is 'devanagari'). A typed `|` becomes `।`.
 */
export type ConvertHindiSoundFn = (text: string, options?: HindiSoundOptions) => string

export interface HindiSoundEdit { text: string; caret: number }

/**
 * One typing step over a whole field: `text` is the converted field, and `caret` is the length of the converted text
 * that stood before the old caret. A caret below zero or past the end is brought to the nearer end.
 */
export type HindiSoundEditFn = (text: string, caret: number, options?: HindiSoundOptions) => HindiSoundEdit

/** The id of a form. 'as_typed' is always first. The labels live in the catalogue, one key per id. */
export type HindiWordChoiceId =
  | 'as_typed'
  | 'long'
  | 'halant'
  | 'anusvara'
  | 'chandrabindu'
  | 'nukta'
  | 'retroflex'

export interface HindiWordChoice { id: HindiWordChoiceId; devanagari: string }

/**
 * Every form of one word, the form the scheme gives first. A form that reads the same as 'as_typed' is left out, and
 * 'as_typed' is always there, even for a word that is not converted (then it is the only form). Never throws.
 */
export type HindiWordChoicesFn = (roman: string) => readonly HindiWordChoice[]
