// ONE sentence-end rule for the core: the proposition shown for a citation, the quotation check and the self-check
// all cut sentences here, so they can never disagree about where a sentence ends.
//
// A sentence ends at a Devanagari danda or double danda, a question or exclamation mark, or an English full stop
// that is not inside a number or dotted word and not the stop of a short form (case names, titles and the
// references of filing text) or an initial. "etc." keeps the sentence going only before a lower-case word; before a
// capital letter or at the end it closes the sentence.

/** Short forms whose full stop does not end a sentence. Case-insensitive, stored lower-case. A wrong entry only
 * makes a shown sentence longer, while a missing one cuts "Rovan v. Selk" or "Ld. Counsel" in two. */
export const SENTENCE_SHORT_FORMS: ReadonlySet<string> = new Set([
  'v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri', 'km', 'hon', 'honble', "hon'ble", 'hon\u2019ble',
  'adv', 'advs', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol', 'ed',
  'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'inc', 'govt', 'dept', 'deptt', 'dt', 'rs', 'ref', 'annex', 'ex', 'exh',
  'viz', 'cf', 'crl', 'cr', 'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar',
  'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'addl', 'asstt', 'asst', 'dy', 'jt', 'sr', 'jr',
  'secy', 'commr', 'distt', 'dist', 'cri', 'ltr', 'regd', 'retd', 'approx', 'pet', 'applt', 'resp', 'sub', 'ch', 'fig',
  'col', 'lt', 'maj', 'capt', 'prof', 'er', 'messrs', 'suptd', 'insp', 'spl', 'spl.jdg', 'ct', 'ld', 'advo', 'gen',
  'brig', 'adm', 'cmde', 'sgt', 's', 'ss', 'kum', 'bros', 'p', 'id', 'ibid', 'all', 'bom', 'cal', 'del', 'mad', 'raj',
  'm.p', 'u.p', 'h.p', 'j.&k', 'p.&h', 'w.p', 's.l.p', 'c.a', 'cr.a', 'cr.p.c', 'c.p.c', 'i.p.c', 'b.n.s', 'b.n.s.s',
  'a.i.r', 's.c.c', 's.c.r', 'o', 'r',
])

const WORD_BEFORE_STOP = /[\p{L}\p{M}./'&\u2019]/u
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u
const SINGLE_LETTER = /^\p{L}$/u
const ALWAYS_ENDS: ReadonlySet<string> = new Set(['?', '!', '\u0964', '\u0965'])

const nextWordAfter = (text: string, at: number): string => {
  let next = at + 1
  while (next < text.length && /\s/u.test(text.charAt(next))) next += 1
  return text.charAt(next)
}

const nextWordIsSmall = (text: string, at: number): boolean => /\p{Ll}/u.test(nextWordAfter(text, at))

/** True when the character at `at` ends a sentence. */
export const sentenceEndsAt = (text: string, at: number): boolean => {
  const char = text.charAt(at)
  if (ALWAYS_ENDS.has(char)) return true
  if (char !== '.') return false
  // A full stop inside a number ("1.5") or a dotted word ("a.b") is not a stop.
  if (LETTER_OR_DIGIT.test(text.charAt(at + 1))) return false
  let from = at
  while (from > 0 && at - from < 12 && WORD_BEFORE_STOP.test(text.charAt(from - 1))) from -= 1
  const word = text.slice(from, at)
  if (word === '') return true
  if (DOTTED_INITIALS.test(word)) return false
  const lower = word.toLowerCase()
  if (SENTENCE_SHORT_FORMS.has(lower)) return false
  if (lower === 'etc' && nextWordIsSmall(text, at)) return false
  const parts = word.split('.')
  if (parts.length > 1 && parts.every((part) => SINGLE_LETTER.test(part) || SENTENCE_SHORT_FORMS.has(part.toLowerCase()))) {
    return false
  }
  return true
}

/** The sentences of `text`, each with its stop, trimmed and with empty pieces left out. */
export function splitSentences(text: string): string[] {
  const out: string[] = []
  let from = 0
  for (let at = 0; at < text.length;) {
    if (sentenceEndsAt(text, at)) {
      const sentence = text.slice(from, at + 1).trim()
      if (sentence !== '') out.push(sentence)
      from = at + 1
      at += 1
      continue
    }
    const cp = text.codePointAt(at) as number
    at += cp > 0xFFFF ? 2 : 1
  }
  const rest = text.slice(from).trim()
  if (rest !== '') out.push(rest)
  return out
}

/** The last sentence of `text`, trimmed, or '' when there is none. */
export function lastSentence(text: string): string {
  const sentences = splitSentences(text)
  return sentences.length === 0 ? '' : (sentences[sentences.length - 1] as string)
}
