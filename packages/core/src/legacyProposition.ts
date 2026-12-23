// The sentence a citation marker belonged to under the rule used up to release 1.18.0, kept word for word. Confirmations
// saved then hold a hash of that sentence, so their hash is compared with it too. Never used for anything shown.
/** The citation marker the draft carries, by stable reference id. A marker is not a word of the sentence. */
const CITE_MARKER_SOURCE = '\\{\\{\\s*cite\\s*:[A-Za-z0-9_-]+\\s*#[A-Za-z0-9_-]+\\s*\\}\\}'

const SENTENCE_END = /[.!?]/

// Short forms whose full stop does not end a sentence: case names, titles and the references of filing text. A wrong
// entry only makes a shown sentence longer, while a missing one cuts "Rovan v. Selk" in two.
const SHORT_FORMS: ReadonlySet<string> = new Set(['v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri',
  'km', 'hon', "hon'ble", 'hon\u2019ble', 'adv', 'advs', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para',
  'paras', 'pg', 'pp', 'vol', 'ed', 'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'corpn', 'govt', 'dept', 'dt', 'rs',
  'ref', 'annex', 'ex', 'viz', 'cf', 'crl', 'cr', 'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'ld', 'sr', 'jr', 'mt', 'addl',
  'asstt', 'spl', 'dist', 'distt', 'ss', 'ch', 'resp', 'petr', 'w.p', 'slp'])

const LEADING_MARKS = /^['\u2019"\u201c([]+/
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u

/** True when the word, read as written, is initials or a short form. */
const matchesShortFormOrInitial = (candidate: string): boolean => candidate !== ''
  && (DOTTED_INITIALS.test(candidate) || SHORT_FORMS.has(candidate.toLowerCase()))

/** The initials test and the short-form test read the word, the word without leading quote or bracket marks, and
 *  the part after its last apostrophe (likewise stripped). A mark in front of a word is an opening quotation mark,
 *  and an apostrophe inside a name (O'B.) starts no new word. */
const isShortFormOrInitial = (word: string): boolean => {
  if (matchesShortFormOrInitial(word)) return true
  const stripped = LEADING_MARKS.test(word) ? word.replace(LEADING_MARKS, '') : word
  if (stripped !== word && matchesShortFormOrInitial(stripped)) return true
  const at = Math.max(stripped.lastIndexOf("'"), stripped.lastIndexOf('\u2019'))
  return at >= 0 && matchesShortFormOrInitial(stripped.slice(at + 1))
}

/** True when the character at `i` ends a sentence: not inside a number, and not the stop of a short form or initial. */
const endsSentence = (text: string, i: number): boolean => {
  const char = text.charAt(i)
  if (!SENTENCE_END.test(char)) return false
  if (char !== '.') return true
  if (/[\p{L}\p{N}]/u.test(text.charAt(i + 1))) return false
  let from = i
  while (from > 0 && i - from < 12 && /[\p{L}\p{M}./'\u2019]/u.test(text.charAt(from - 1))) from -= 1
  return !isShortFormOrInitial(text.slice(from, i))
}

/**
 * Where the sentences start and end, and where the citation markers stand, all found in one pass over the draft.
 * With this index the work stays proportional to the length of the text, not to the number of quotations times its
 * length: a short quotation no longer rescans the sentence holding it.
 */
interface QuoteIndex {
  sentenceStarts: number[]   // sorted; 0, then the first character after a sentence stop and a space
  stops: number[]            // sorted; every sentence-stop character
  markerStarts: number[]     // sorted; the first character of every citation marker
  markerEnds: number[]       // sorted; the index just after every citation marker
}

function indexQuotations(text: string): QuoteIndex {
  const sentenceStarts = [0]
  const stops: number[] = []
  const markerStarts: number[] = []
  const markerEnds: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    if (endsSentence(text, i)) {
      stops.push(i)
      if (/\s/.test(text.charAt(i + 1))) sentenceStarts.push(i + 1)
    }
  }
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g')
  for (let hit = marker.exec(text); hit !== null; hit = marker.exec(text)) {
    markerStarts.push(hit.index)
    markerEnds.push(hit.index + hit[0].length)
    if (hit[0].length === 0) marker.lastIndex += 1
  }
  return { sentenceStarts, stops, markerStarts, markerEnds }
}

/** The last entry not greater than `value`, or -1 when every entry is greater. */
function lastAtOrBefore(sorted: number[], value: number): number {
  let low = 0
  let high = sorted.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >>> 1
    if ((sorted[middle] as number) <= value) {
      found = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return found
}

/** The first entry not less than `value`, or the length when every entry is smaller. */
function firstAtOrAfter(sorted: number[], value: number): number {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((sorted[middle] as number) < value) low = middle + 1
    else high = middle
  }
  return low
}

/** A citation marker with the spaces in front of it, read at one position only. */
const MARKER_AFTER = new RegExp('[ \\t]*' + CITE_MARKER_SOURCE, 'y')

/** Only a space or a tab may stand between a sentence stop and a marker that belongs to that sentence. */
const SPACE_OR_TAB = /[ \t]/

/** The index in sentenceStarts of the sentence that holds `at`. Every text has sentence 0, so this is never -1. */
function sentenceOf(index: QuoteIndex, at: number): number {
  return Math.max(lastAtOrBefore(index.sentenceStarts, at), 0)
}

/** The marker that ends exactly at `at`, as the index of its first character, or -1. */
function markerEndingAt(index: QuoteIndex, at: number): number {
  const found = firstAtOrAfter(index.markerEnds, at)
  if (found >= index.markerEnds.length || index.markerEnds[found] !== at) return -1
  return index.markerStarts[found] as number
}

/**
 * The one attribution rule, used both by the quotation check and by the proposition shown beside a marker, so the
 * two can never disagree: which sentence a citation marker belongs to.
 *
 * A marker that follows a sentence stop with only spaces, tabs and other markers between belongs to the sentence
 * that stops there: `the court said "...". {{cite:a#s}}` is one assertion, so the marker is not lost to the next
 * sentence. A marker after a line break, or at the start of a paragraph, belongs to the sentence after it.
 *
 * Returns the sentence's index in sentenceStarts, and the position from which its stop is searched: the stop that
 * takes the marker when it stands after one, else the marker itself, so a full stop inside the sentence (as in
 * "3.14") does not cut it short.
 */
function markerAttribution(index: QuoteIndex, text: string, at: number): { sentence: number; anchor: number } {
  let pos = at
  for (;;) {
    let before = pos
    while (before > 0 && SPACE_OR_TAB.test(text.charAt(before - 1))) before -= 1
    const earlier = markerEndingAt(index, before)
    if (earlier >= 0) {
      pos = earlier
      continue
    }
    if (before > 0 && endsSentence(text, before - 1)) {
      return { sentence: sentenceOf(index, before - 1), anchor: before - 1 }
    }
    return { sentence: sentenceOf(index, at), anchor: at }
  }
}

/** Where the sentence ends: its first stop at or after `from` plus one, and any markers that follow it, since they
 * speak of that sentence. */
function sentenceEndFrom(index: QuoteIndex, text: string, from: number): number {
  const stop = firstAtOrAfter(index.stops, from)
  let to = stop < index.stops.length ? (index.stops[stop] as number) + 1 : text.length
  for (;;) {
    MARKER_AFTER.lastIndex = to
    const hit = MARKER_AFTER.exec(text)
    if (hit === null || hit[0].length === 0) return to
    to += hit[0].length
  }
}

/**
 * The sentence a citation marker at `at` belongs to, as offsets into the original text. The proposition shown for a
 * marker is cut from exactly this span, and a short quotation is checked only when a marker is attributed to the
 * sentence that holds it.
 */
function sentenceSpanForMarker(text: string, at: number): { from: number; to: number } {
  const index = indexQuotations(text)
  const position = Math.max(0, Math.min(at, text.length))
  const { sentence, anchor } = markerAttribution(index, text, position)
  const from = index.sentenceStarts[sentence] ?? 0
  return { from, to: sentenceEndFrom(index, text, Math.max(anchor, from)) }
}

const CITE_MARKER = new RegExp(CITE_MARKER_SOURCE, 'g')

export const legacyPropositionFor = (paragraphText: string, markerStart: number): string => {
  if (paragraphText.trim() === '') return ''
  const { from, to } = sentenceSpanForMarker(paragraphText, markerStart)
  return paragraphText.slice(from, to)
    .replace(CITE_MARKER, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim()
}
