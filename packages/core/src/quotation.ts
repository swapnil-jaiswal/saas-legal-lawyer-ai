// Word-for-word comparison of a quotation in a draft with the text fetched from the judgment.
// Pure: no I/O, no clock. Every result is computed from the two strings passed in.
//
// The documented normalisation is the only difference allowed: both sides are normalised to NFC (NFC decomposes the
// precomposed nukta letters, so the precomposed and base + nukta spellings compare as one string), the format
// characters that carry nothing are dropped (zero-width space as a word separator, byte order mark, soft hyphen
// and bidi marks), zero-width joiners and non-joiners are kept because they change Devanagari letter shapes,
// whitespace runs (including NBSP and a line break) become one space with none beside a danda, the ends are
// dropped, curly quotes and guillemets become straight ones, and en and em dashes become '-'. Case and punctuation
// are kept, so a quotation that changes either one does not match.

export interface QuotationComparison {
  exact: boolean
  // Index in the normalised quote where the longest match ends, or null when the quote is exact.
  // An empty quote reports 0: nothing can be matched.
  firstDifferenceAt: number | null
}

export interface PassageOffsets {
  start: number   // index into the original source, inclusive
  end: number     // index into the original source, exclusive
}

export interface QuotationSpan {
  text: string    // the passage together with its quote marks
  start: number   // index into the original text, inclusive
  end: number     // index into the original text, exclusive
}

/** Quotations shorter than this many words are ordinary speech or a term of art, unless a citation marker is in the
 * same sentence: then they are a short quotation the draft relies on and they are checked too. */
const MIN_QUOTE_WORDS = 8

/** The shortest quotation that is checked beside a citation marker: one word, as in a quoted word or term of art. */
const SHORT_QUOTE_WORDS = 1

/** The citation marker the draft carries, by stable reference id. A marker is not a word of the sentence. */
const CITE_MARKER_SOURCE = '\\{\\{\\s*cite\\s*:[A-Za-z0-9_-]+\\s*#[A-Za-z0-9_-]+\\s*\\}\\}'

const SENTENCE_END = /[.!?]/

// Short forms whose full stop does not end a sentence: case names, titles and the references of filing text. A wrong
// entry only makes a shown sentence longer, while a missing one cuts "Rovan v. Selk" in two.
const SHORT_FORMS: ReadonlySet<string> = new Set(['v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri',
  'km', 'hon', 'adv', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol', 'ed',
  'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'govt', 'dept', 'dt', 'rs', 'ref', 'annex', 'ex', 'viz', 'cf', 'crl', 'cr',
  'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug',
  'sep', 'sept', 'oct', 'nov', 'dec'])

/** True when the character at `i` ends a sentence: not inside a number, and not the stop of a short form or initial. */
const endsSentence = (text: string, i: number): boolean => {
  const char = text.charAt(i)
  if (!SENTENCE_END.test(char)) return false
  if (char !== '.') return true
  if (/[\p{L}\p{N}]/u.test(text.charAt(i + 1))) return false
  let from = i
  while (from > 0 && i - from < 12 && /[\p{L}\p{M}./]/u.test(text.charAt(from - 1))) from -= 1
  const word = text.slice(from, i)
  if (/^(?:\p{Lu}\.)*\p{Lu}$/u.test(word)) return false
  return !SHORT_FORMS.has(word.toLowerCase())
}

/**
 * Word characters, so a match ending or starting inside a longer word is rejected: "notice" is not exact inside
 * "notices". Devanagari vowel signs and the virama are combining marks (category M), so they belong to their word.
 */
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u

const isWordChar = (char: string | undefined): boolean => char !== undefined && WORD_CHAR.test(char)

/** True when `index` does not split a cluster of the mapped text: the index is its start or its end. */
type BoundaryAt = (index: number) => boolean

/** True when `needle` occurs at `at` in `haystack`, on cluster boundaries where known, and neither word end sits
 *  inside a longer word. An edge that falls inside a cluster would return a passage only part of which matched. */
function boundedAt(haystack: string, needle: string, at: number, boundaryAt?: BoundaryAt): boolean {
  if (at < 0 || needle.length === 0) return false
  if (boundaryAt !== undefined && (!boundaryAt(at) || !boundaryAt(at + needle.length))) return false
  const startsWithWordChar = isWordChar(needle.charAt(0))
  const endsWithWordChar = isWordChar(needle.charAt(needle.length - 1))
  if (startsWithWordChar && isWordChar(at === 0 ? undefined : haystack.charAt(at - 1))) return false
  if (endsWithWordChar && isWordChar(haystack.charAt(at + needle.length))) return false
  return true
}

/** The first occurrence of `needle` at or after `from` that sits on word boundaries, or -1. */
function boundedIndex(haystack: string, needle: string, from: number, boundaryAt?: BoundaryAt): number {
  if (needle.length === 0) return -1
  let at = haystack.indexOf(needle, Math.max(from, 0))
  while (at !== -1) {
    if (boundedAt(haystack, needle, at, boundaryAt)) return at
    at = haystack.indexOf(needle, at + 1)
  }
  return -1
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
export function sentenceSpanForMarker(text: string, at: number): { from: number; to: number } {
  const index = indexQuotations(text)
  const position = Math.max(0, Math.min(at, text.length))
  const { sentence, anchor } = markerAttribution(index, text, position)
  const from = index.sentenceStarts[sentence] ?? 0
  return { from, to: sentenceEndFrom(index, text, Math.max(anchor, from)) }
}

/** An ellipsis separates the segments of one continuous quotation. */
// A single full stop right after the dots closes the words left out, so it belongs to the elision.
const ELLIPSIS_AT = /(?:\.\.\.|\u2026)(?:\.(?!\.))?/y

/** Straight forms of the curly characters the normalisation folds together. */
const FOLDED: Readonly<Record<string, string>> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201a': "'",
  '\u201b': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u201e': '"',
  '\u201f': '"',
  '\u00ab': '"',
  '\u00bb': '"',
  '\u2013': '-',
  '\u2014': '-',
}

interface Normalised {
  text: string
  // For each UTF-16 unit of text, the range of the input it came from: start inclusive, end exclusive. A collapsed
  // whitespace run points at the whole run, and a composed cluster at the whole cluster, so offsets can be mapped
  // back to the original source.
  sourceStart: number[]
  sourceEnd: number[]
}

interface KeptChar {
  text: string
  start: number
  end: number
}

interface QuoteSegment {
  text: string
  startInQuote: number
}

const isWhitespace = (char: string): boolean => /\s/.test(char)

/** A zero-width space separates two words like a space; between a word and a space or at an end it adds nothing. */
const ZERO_WIDTH_SPACE = '\u200b'

/**
 * Format characters that carry neither a sound nor a space: the byte order mark, soft hyphen and bidi marks.
 * Zero-width joiners and non-joiners (U+200C, U+200D) are deliberately not here: in Devanagari they shape the
 * letter, so they stay significant. This is tested before whitespace because /\s/ also matches U+FEFF.
 */
const DROPPED_FORMAT_CHAR = /[\u00ad\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u

/** The Devanagari sentence ends: danda and double danda. */
const DANDA = /[\u0964\u0965]/u

/** Combining marks (vowel signs, nukta, chandrabindu, virama) stay with the letter they follow in one cluster. */
const COMBINING_MARK = /\p{M}/u

/**
 * One normalisation for both sides of the comparison: NFC (so a nukta letter typed precomposed and the same letter
 * written as base + nukta compare as one string; NFC decomposes the precomposed form), zero-width joiners and
 * non-joiners kept while zero-width space, the byte order mark, soft hyphen and bidi marks are handled as above,
 * whitespace runs (including a line break) made one space with no space on either side of a danda, curly quotes and
 * dashes folded, and the ends trimmed.
 */
function normaliseWithOffsets(input: string): Normalised {
  // Pass one, over whole code points: whitespace, format characters and folding.
  const kept: KeptChar[] = []
  let pendingSpace: KeptChar | null = null
  let afterDanda = false
  // A collapsed whitespace run points at the whole run, from its first character to its last.
  const noteSpace = (start: number, end: number): void => {
    if (afterDanda || kept.length === 0) return
    if (pendingSpace === null) pendingSpace = { text: ' ', start, end }
    else pendingSpace.end = end
  }
  for (let i = 0; i < input.length;) {
    const cp = input.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = input.slice(i, i + width)
    const next = i + width
    if (char === ZERO_WIDTH_SPACE) {
      noteSpace(i, next)
      i = next
      continue
    }
    // Format characters are tested before whitespace: a BOM inside a word is dropped, not turned into a space.
    if (DROPPED_FORMAT_CHAR.test(char)) {
      i = next
      continue
    }
    if (isWhitespace(char)) {
      // A run before the first word is dropped, so the start is trimmed.
      noteSpace(i, next)
      i = next
      continue
    }
    const folded = FOLDED[char] ?? char
    if (DANDA.test(folded)) {
      // A space before or after a danda is typography, not meaning: drop it on both sides of the comparison.
      pendingSpace = null
      kept.push({ text: folded, start: i, end: next })
      afterDanda = true
      i = next
      continue
    }
    if (pendingSpace !== null) {
      kept.push(pendingSpace)
      pendingSpace = null
    }
    kept.push({ text: folded, start: i, end: next })
    afterDanda = false
    i = next
  }
  // Pass two: normalise each letter with its combining marks to NFC. NFC decomposes the precomposed nukta letters
  // (they are composition exclusions), so both spellings come out as base + nukta. Every unit of the cluster points
  // at the whole range of the input the cluster came from.
  let text = ''
  const sourceStart: number[] = []
  const sourceEnd: number[] = []
  for (let at = 0; at < kept.length;) {
    let close = at + 1
    while (close < kept.length && COMBINING_MARK.test((kept[close] as KeptChar).text)) close += 1
    let raw = ''
    for (let k = at; k < close; k += 1) raw += (kept[k] as KeptChar).text
    const composed = raw.normalize('NFC')
    const start = (kept[at] as KeptChar).start
    const end = (kept[close - 1] as KeptChar).end
    text += composed
    for (let k = 0; k < composed.length; k += 1) {
      sourceStart.push(start)
      sourceEnd.push(end)
    }
    at = close
  }
  // A trailing whitespace run is never written, so the end is trimmed too.
  return { text, sourceStart, sourceEnd }
}

/** True when `at` is the start or the end of a cluster of the normalised text, never the middle of one: a match that
 *  ends or starts inside a cluster (a symbol with a variation selector, a letter with its nukta) has quoted only part
 *  of it, so it is not exact. */
const onClusterBoundary = (normalised: Normalised, at: number): boolean =>
  at <= 0 || at >= normalised.text.length || normalised.sourceStart[at] !== normalised.sourceStart[at - 1]

/** Collapse whitespace (zero-width space as a separator), drop the format characters that carry nothing (keeping
 *  ZWJ and ZWNJ), normalise to NFC, straighten quotes, turn en and em dashes into '-', and drop spaces beside a
 *  danda. */
export const normalizeForQuote: (s: string) => string = (s) => normaliseWithOffsets(s).text

/**
 * The normalisation used by the build before joiners were kept, kept only to find a "differs" finding stored by that
 * build: whitespace runs become one space with none beside a danda, every format character is dropped (zero-width
 * joiner and non-joiner included), curly quotes and guillemets and en and em dashes are folded, and the text is
 * normalised to NFC. Never used for a comparison.
 */
export const normalizeForQuoteLegacy: (s: string) => string = (input) => {
  let text = ''
  let pendingSpace = false
  let afterDanda = false
  for (let i = 0; i < input.length;) {
    const cp = input.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = input.slice(i, i + width)
    i += width
    // Whitespace is tested first, as the older normalisation did: a byte order mark reads as a space there.
    if (isWhitespace(char)) {
      if (!afterDanda && text.length > 0) pendingSpace = true
      continue
    }
    if (/\p{Cf}/u.test(char)) continue
    const folded = FOLDED[char] ?? char
    if (DANDA.test(folded)) {
      pendingSpace = false
      text += folded
      afterDanda = true
      continue
    }
    if (pendingSpace) {
      text += ' '
      pendingSpace = false
    }
    text += folded
    afterDanda = false
  }
  return text.normalize('NFC')
}

/** Split a normalised quote into its ellipsis-separated segments, keeping each segment's index in the quote.
 *  An ellipsis inside [brackets] belongs to the bracketed words left out, not to the split (R6). */
function splitSegments(quote: string): QuoteSegment[] {
  const segments: QuoteSegment[] = []
  const push = (end: number, from: number): void => {
    const slice = quote.slice(from, end)
    const text = slice.trim()
    if (/[^.\s]/u.test(text)) segments.push({ text, startInQuote: from + (slice.length - slice.trimStart().length) })
  }
  let from = 0
  for (let i = 0; i < quote.length; i += 1) {
    const char = quote.charAt(i)
    if (char === '[') {
      const close = quote.indexOf(']', i + 1)
      if (close >= 0) { i = close; continue }
    }
    if (char !== '.' && char !== '\u2026') continue
    ELLIPSIS_AT.lastIndex = i
    const match = ELLIPSIS_AT.exec(quote)
    if (match === null) continue
    push(i, from)
    i += match[0].length - 1
    from = i + 1
  }
  push(quote.length, from)
  // Without a letter or a digit nothing is quoted: dots alone are never an exact quotation.
  return segments.some((segment) => /[\p{L}\p{N}]/u.test(segment.text)) ? segments : []
}

interface LiteralPiece {
  text: string
  offset: number
  boundedStart: boolean
  boundedEnd: boolean
}

/** Words outside [square brackets] in a segment, in order. A bracket may stand for anything. */
function bracketPieces(segment: string): LiteralPiece[] {
  const pieces: LiteralPiece[] = []
  const pattern = /\[[^\]]*\]/g
  let from = 0
  let hit: RegExpExecArray | null
  const parts: { text: string; at: number; afterBracket: boolean }[] = []
  while ((hit = pattern.exec(segment)) !== null) {
    parts.push({ text: segment.slice(from, hit.index), at: from, afterBracket: from > 0 })
    from = hit.index + hit[0].length
  }
  parts.push({ text: segment.slice(from), at: from, afterBracket: from > 0 })
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i] as { text: string; at: number; afterBracket: boolean }
    const lead = part.text.length - part.text.trimStart().length
    const text = part.text.trim()
    if (text === '') continue
    // R6: a piece that touches a bracket without a space needs no word boundary on that side ([N]otice, voi[d],
    // [t]he); every other edge needs one.
    const touchesStart = part.afterBracket && !/^\s/u.test(part.text)
    const touchesEnd = i < parts.length - 1 && !/\s$/u.test(part.text)
    pieces.push({
      text,
      offset: part.at + lead,
      boundedStart: !touchesStart,
      boundedEnd: !touchesEnd,
    })
  }
  return pieces
}

const pieceAt = (source: string, needle: string, from: number, checkStart: boolean, checkEnd: boolean,
  boundaryAt?: BoundaryAt): number => {
  if (needle.length === 0) return -1
  let at = source.indexOf(needle, Math.max(from, 0))
  while (at !== -1) {
    const onCluster = boundaryAt === undefined || (boundaryAt(at) && boundaryAt(at + needle.length))
    const startOk = !checkStart || !isWordChar(needle.charAt(0))
      || at === 0 || !isWordChar(source.charAt(at - 1))
    const endOk = !checkEnd || !isWordChar(needle.charAt(needle.length - 1))
      || !isWordChar(source.charAt(at + needle.length))
    if (onCluster && startOk && endOk) return at
    at = source.indexOf(needle, at + 1)
  }
  return -1
}

/** Longest k such that `quote.slice(0, k)` occurs in `source` on word boundaries. Callers know the whole quote is absent. */
function longestOccurringPrefix(quote: string, source: string, boundaryAt?: BoundaryAt): number {
  for (let end = quote.length - 1; end > 0; end -= 1) {
    if (boundedIndex(source, quote.slice(0, end), 0, boundaryAt) >= 0) return end
  }
  return 0
}

/**
 * The quoted words without the one pair of quotation marks the draft puts around them: the marks belong to the draft,
 * and no judgment holds them. Marks inside the quotation stay and are compared. An outer pair of single quotes is
 * stripped only when the source does not also begin and end with single quotes (then they may belong to the text).
 */
const insideMarks = (normalisedQuote: string, normalisedSource: string): { words: string; from: number } => {
  if (normalisedQuote.length > 2) {
    const first = normalisedQuote.charAt(0)
    const last = normalisedQuote.charAt(normalisedQuote.length - 1)
    if ((first === '"' || first === "'") && first === last) {
      const sourceQuoted = normalisedSource.length > 2
        && normalisedSource.charAt(0) === "'" && normalisedSource.charAt(normalisedSource.length - 1) === "'"
      if (first === '"' || !sourceQuoted) return { words: normalisedQuote.slice(1, -1), from: 1 }
    }
  }
  return { words: normalisedQuote, from: 0 }
}

/** The plain comparison of the whole quotation, segment by segment, on word boundaries. */
const plainComparison = (segments: QuoteSegment[], normalisedSource: string, from: number,
  boundaryAt?: BoundaryAt): QuotationComparison => {
  let cursor = 0
  for (const segment of segments) {
    const at = boundedIndex(normalisedSource, segment.text, cursor, boundaryAt)
    if (at < 0) {
      const inSlice = boundaryAt === undefined ? undefined : (i: number): boolean => boundaryAt(cursor + i)
      const matched = longestOccurringPrefix(segment.text, normalisedSource.slice(cursor), inSlice)
      return { exact: false, firstDifferenceAt: from + segment.startInQuote + matched }
    }
    cursor = at + segment.text.length
  }
  return { exact: true, firstDifferenceAt: null }
}

/**
 * Exact when the normalised quote occurs in the normalised source, on word boundaries and with ellipsis segments in
 * order. The plain comparison of the whole quotation comes first; a quotation that holds [brackets] is read with
 * each bracket standing for anything only when the plain comparison fails, and a quotation made only of bracketed
 * words is compared as it stands. Otherwise the index in the normalised quote where the longest match ends.
 */
export const compareQuotation: (quote: string, source: string) => QuotationComparison = (quote, source) => {
  const normalisedQuote = normalizeForQuote(quote)
  const normalised = normaliseWithOffsets(source)
  const normalisedSource = normalised.text
  const boundaryAt: BoundaryAt = (at) => onClusterBoundary(normalised, at)
  const { words, from } = insideMarks(normalisedQuote, normalisedSource)
  if (normalisedQuote.length === 0) return { exact: false, firstDifferenceAt: 0 }
  const segments = splitSegments(words)
  if (segments.length === 0) return { exact: false, firstDifferenceAt: 0 }
  const plain = plainComparison(segments, normalisedSource, from, boundaryAt)
  if (plain.exact || !/\[[^\]]*\]/.test(words)) return plain
  let cursor = 0
  for (const segment of segments) {
    const pieces = bracketPieces(segment.text)
    if (pieces.length === 0) return plain
    for (const piece of pieces) {
      const at = pieceAt(normalisedSource, piece.text, cursor, piece.boundedStart, piece.boundedEnd, boundaryAt)
      if (at < 0) {
        const inSlice = (i: number): boolean => boundaryAt(cursor + i)
        const matched = longestOccurringPrefix(piece.text, normalisedSource.slice(cursor), inSlice)
        return { exact: false, firstDifferenceAt: from + segment.startInQuote + piece.offset + matched }
      }
      cursor = at + piece.text.length
    }
  }
  return { exact: true, firstDifferenceAt: null }
}

/**
 * Locate the quoted passage in the original source and return offsets into that original text.
 * Ellipsis segments must appear in order, on word boundaries, and the span runs from the start of the first to the
 * end of the last. Null when a segment is absent or the segments are out of order.
 */
export const findPassage: (quote: string, source: string) => PassageOffsets | null = (quote, source) => {
  const normalised = normaliseWithOffsets(source)
  const { text, sourceStart, sourceEnd } = normalised
  const boundaryAt: BoundaryAt = (at) => onClusterBoundary(normalised, at)
  const normalisedQuote = insideMarks(normalizeForQuote(quote), text).words
  const segments = splitSegments(normalisedQuote)
  if (segments.length === 0) return null
  let cursor = 0
  let first = -1
  let last = -1
  for (const segment of segments) {
    const at = boundedIndex(text, segment.text, cursor, boundaryAt)
    if (at < 0) return null
    if (first < 0) first = at
    last = at + segment.text.length - 1
    cursor = at + segment.text.length
  }
  const start = sourceStart[first]
  const end = sourceEnd[last]
  if (start === undefined || end === undefined) return null
  return { start, end }
}

const wordCount = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length

/**
 * Quotations in double quotes, straight or curly, with their offsets in the draft. A quotation of eight words or more
 * is always taken. A short one (one to seven words) is taken only when a citation marker is attributed to the same
 * sentence, because that is a quotation the draft uses for an authority; one far from any marker is ordinary speech.
 * The draft is indexed once, so every short quotation is decided without rescanning the text.
 */
export const extractQuotations: (text: string) => QuotationSpan[] = (text) => {
  const spans: QuotationSpan[] = []
  if (typeof text !== 'string' || text.length === 0) return spans
  const index = indexQuotations(text)
  // The same attribution the proposition uses: the sentences that a citation marker speaks of.
  const markedSentences = new Set<number>()
  for (const start of index.markerStarts) markedSentences.add(markerAttribution(index, text, start).sentence)
  const pattern = /"([^"]*)"|\u201c([^\u201d]*)\u201d/g
  for (;;) {
    const match = pattern.exec(text)
    if (!match) return spans
    if (match[0].length === 0) {
      pattern.lastIndex += 1
      continue
    }
    const inner = match[1] ?? match[2] ?? ''
    const words = wordCount(inner)
    if (words < MIN_QUOTE_WORDS) {
      if (words < SHORT_QUOTE_WORDS) continue
      if (!markedSentences.has(sentenceOf(index, match.index))) continue
    }
    spans.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
}
