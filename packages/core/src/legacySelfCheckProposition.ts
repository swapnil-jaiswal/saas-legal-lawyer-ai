// The sentence of a plain citation under the rule used up to release 1.18.0, kept word for word. The advocate's own
// checks saved then hold a hash of that sentence, so their hash is compared with it too. Never used for anything shown.
// The sentence of a proposition ends at a full stop, a question or exclamation mark, or a Devanagari danda, which is
// what Hindi prose uses: a Hindi sentence ends at '।'. quotation.ts cuts a sentence from a marker and stops at Latin
// stops only, so it cannot be reused here.
const SENTENCE_STOPS: ReadonlySet<string> = new Set(['.', '!', '?', '\u0964', '\u0965'])

// A full stop that belongs to one of these does not end a sentence: the short forms of case names, titles and filing
// text. A missing entry only makes the proposition longer; a wrong one cuts a sentence in two.
const SHORT_FORMS: ReadonlySet<string> = new Set(['v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri',
  'hon', 'adv', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol', 'ed', 'ors',
  'anr', 'ltd', 'pvt', 'co', 'corp', 'inc', 'govt', 'dept', 'rs', 'ref', 'annex', 'ex', 'viz', 'cf', 'crl', 'cr', 'civ',
  'misc', 'appl', 'supp', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'])

const WORD_BEFORE_DOT = /[\p{L}\p{M}./]/u
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
// The initials of a report or a court: 'S', 'S.C', 'S.C.C'.
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u

const endsSentenceAt = (text: string, at: number): boolean => {
  const char = text.charAt(at)
  if (!SENTENCE_STOPS.has(char)) return false
  if (char !== '.') return true
  // A full stop inside a number or a dotted word is not a stop.
  if (LETTER_OR_DIGIT.test(text.charAt(at + 1))) return false
  let from = at
  while (from > 0 && at - from < 12 && WORD_BEFORE_DOT.test(text.charAt(from - 1))) from -= 1
  const word = text.slice(from, at)
  if (word === '') return true
  if (DOTTED_INITIALS.test(word)) return false
  return !SHORT_FORMS.has(word.toLowerCase())
}

// The first character of the sentence holding `at`, or 0.
const sentenceStartAt = (text: string, at: number): number => {
  for (let i = at - 1; i >= 0; i -= 1) {
    if (endsSentenceAt(text, i)) return i + 1
  }
  return 0
}

// The character just after the first stop at or after `from`, or the end of the text.
const sentenceEndAt = (text: string, from: number): number => {
  for (let i = from; i < text.length; i += 1) {
    if (endsSentenceAt(text, i)) return i + 1
  }
  return text.length
}

// A marker is not a word of the sentence, well formed or not.
const ANY_MARKER = /\{\{\s*cite\s*:[^{}]*\}\}/gi

// What is left after a citation and its comma are taken out reads as one line: no doubled space, no space before a
// stop, and no comma or other separator left dangling in front of a stop ("Varnal, ." reads "Varnal.").
const tidyProposition = (text: string): string => {
  const tidied = text.replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?\u0964\u0965])/g, '$1')
    .replace(/([,;:])\s*(?=[.,;:!?\u0964\u0965])/g, '')
    .replace(/([.,;:])\s*\1+/g, '$1')
    .trim()
  return LETTER_OR_DIGIT.test(tidied) ? tidied : ''
}

/** The sentence holding [start, end) with the citation and every marker removed, whitespace made one space. */
export const legacySelfCheckProposition = (paragraphText: string, start: number, end: number): string => {
  if (typeof paragraphText !== 'string' || paragraphText === '') return ''
  const text = paragraphText
  const at = Math.max(0, Math.min(Number.isInteger(start) ? start : 0, text.length))
  const stop = Math.max(at, Math.min(Number.isInteger(end) ? end : at, text.length))
  // A position past the last character still belongs to the last sentence, so an offset beyond the text is read as
  // the sentence that ends there rather than as nothing.
  const probe = Math.min(at, text.length - 1)
  const sentence = text.slice(sentenceStartAt(text, probe), at)
    + text.slice(stop, sentenceEndAt(text, Math.max(probe, stop)))
  return tidyProposition(sentence.replace(ANY_MARKER, ''))
}
