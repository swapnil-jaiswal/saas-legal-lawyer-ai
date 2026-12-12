// Word-for-word comparison of a quotation in a draft with the text fetched from the judgment.
// Pure: no I/O, no clock. Every result is computed from the two strings passed in.
//
// The documented normalisation is the only difference allowed: whitespace runs (including NBSP) become one space,
// the ends are dropped, curly quotes become straight ones, and en and em dashes become '-'. Case and punctuation are
// kept, so a quotation that changes either one does not match.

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

/**
 * Word characters, so a match ending or starting inside a longer word is rejected: "notice" is not exact inside
 * "notices". Devanagari vowel signs and the virama are combining marks (category M), so they belong to their word.
 */
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u

const isWordChar = (char: string | undefined): boolean => char !== undefined && WORD_CHAR.test(char)

/** True when `needle` occurs at `at` in `haystack` and neither of its word ends sits inside a longer word. */
function boundedAt(haystack: string, needle: string, at: number): boolean {
  if (at < 0 || needle.length === 0) return false
  const startsWithWordChar = isWordChar(needle.charAt(0))
  const endsWithWordChar = isWordChar(needle.charAt(needle.length - 1))
  if (startsWithWordChar && isWordChar(at === 0 ? undefined : haystack.charAt(at - 1))) return false
  if (endsWithWordChar && isWordChar(haystack.charAt(at + needle.length))) return false
  return true
}

/** The first occurrence of `needle` at or after `from` that sits on word boundaries, or -1. */
function boundedIndex(haystack: string, needle: string, from: number): number {
  if (needle.length === 0) return -1
  let at = haystack.indexOf(needle, Math.max(from, 0))
  while (at !== -1) {
    if (boundedAt(haystack, needle, at)) return at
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
}

function indexQuotations(text: string): QuoteIndex {
  const sentenceStarts = [0]
  const stops: number[] = []
  const markerStarts: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i)
    if (SENTENCE_END.test(char)) {
      stops.push(i)
      if (/\s/.test(text.charAt(i + 1))) sentenceStarts.push(i + 1)
    }
  }
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g')
  for (let hit = marker.exec(text); hit !== null; hit = marker.exec(text)) {
    markerStarts.push(hit.index)
    if (hit[0].length === 0) marker.lastIndex += 1
  }
  return { sentenceStarts, stops, markerStarts }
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

/**
 * The sentence holding the span. A citation marker standing just after the sentence stop belongs to that sentence:
 * "the court said \"...\". {{cite:a#s}}" is one assertion, so the marker is not lost to the next sentence.
 */
function sentenceSpan(index: QuoteIndex, text: string, start: number, end: number): { from: number; to: number } {
  const before = lastAtOrBefore(index.sentenceStarts, start)
  const from = before < 0 ? 0 : (index.sentenceStarts[before] as number)
  const stop = firstAtOrAfter(index.stops, Math.max(end, from))
  let to = stop < index.stops.length ? (index.stops[stop] as number) + 1 : text.length
  for (;;) {
    MARKER_AFTER.lastIndex = to
    const hit = MARKER_AFTER.exec(text)
    if (hit === null || hit[0].length === 0) return { from, to }
    to += hit[0].length
  }
}

/** True when a citation marker starts inside [from, to). */
function markerInSpan(index: QuoteIndex, from: number, to: number): boolean {
  const at = firstAtOrAfter(index.markerStarts, from)
  return at < index.markerStarts.length && (index.markerStarts[at] as number) < to
}

/** An ellipsis separates the segments of one continuous quotation. */
const ELLIPSIS_PATTERN = /\.\.\.|\u2026/g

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
  '\u2013': '-',
  '\u2014': '-',
}

interface Normalised {
  text: string
  // For each character of text, the index of the character in the input it came from. A collapsed whitespace run
  // points at its first character, so offsets can be mapped back to the original source.
  sourceIndex: number[]
}

interface QuoteSegment {
  text: string
  startInQuote: number
}

const isWhitespace = (char: string): boolean => /\s/.test(char)

function normaliseWithOffsets(input: string): Normalised {
  let text = ''
  const sourceIndex: number[] = []
  let pendingSpace = -1
  for (let i = 0; i < input.length; i += 1) {
    const char = input.charAt(i)
    if (isWhitespace(char)) {
      // Keep the first index of the run. A run before the first word is dropped, so the start is trimmed.
      if (text.length > 0 && pendingSpace < 0) pendingSpace = i
      continue
    }
    if (pendingSpace >= 0) {
      text += ' '
      sourceIndex.push(pendingSpace)
      pendingSpace = -1
    }
    text += FOLDED[char] ?? char
    sourceIndex.push(i)
  }
  // A trailing whitespace run is never written, so the end is trimmed too.
  return { text, sourceIndex }
}

/** Collapse whitespace, turn NBSP into a space, straighten curly quotes, and turn en and em dashes into '-'. */
export const normalizeForQuote: (s: string) => string = (s) => normaliseWithOffsets(s).text

/** Split a normalised quote into its ellipsis-separated segments, keeping each segment's index in the quote. */
function splitSegments(quote: string): QuoteSegment[] {
  const segments: QuoteSegment[] = []
  ELLIPSIS_PATTERN.lastIndex = 0
  let from = 0
  for (;;) {
    const match = ELLIPSIS_PATTERN.exec(quote)
    const slice = quote.slice(from, match ? match.index : quote.length)
    const text = slice.trim()
    if (text.length > 0) segments.push({ text, startInQuote: from + (slice.length - slice.trimStart().length) })
    if (!match) return segments
    from = match.index + match[0].length
  }
}

/** Longest k such that `quote.slice(0, k)` occurs in `source` on word boundaries. Callers know the whole quote is absent. */
function longestOccurringPrefix(quote: string, source: string): number {
  for (let end = quote.length - 1; end > 0; end -= 1) {
    if (boundedIndex(source, quote.slice(0, end), 0) >= 0) return end
  }
  return 0
}

/**
 * Exact when the normalised quote occurs in the normalised source, on word boundaries and with ellipsis segments in
 * order. Otherwise the index in the normalised quote where the longest match ends.
 */
export const compareQuotation: (quote: string, source: string) => QuotationComparison = (quote, source) => {
  const normalisedQuote = normalizeForQuote(quote)
  const normalisedSource = normalizeForQuote(source)
  if (normalisedQuote.length === 0) return { exact: false, firstDifferenceAt: 0 }
  const segments = splitSegments(normalisedQuote)
  if (segments.length === 0) return { exact: false, firstDifferenceAt: 0 }
  if (segments.length === 1) {
    if (boundedIndex(normalisedSource, normalisedQuote, 0) >= 0) return { exact: true, firstDifferenceAt: null }
    return { exact: false, firstDifferenceAt: longestOccurringPrefix(normalisedQuote, normalisedSource) }
  }
  let cursor = 0
  for (const segment of segments) {
    const at = boundedIndex(normalisedSource, segment.text, cursor)
    if (at < 0) {
      const matched = longestOccurringPrefix(segment.text, normalisedSource.slice(cursor))
      return { exact: false, firstDifferenceAt: segment.startInQuote + matched }
    }
    cursor = at + segment.text.length
  }
  return { exact: true, firstDifferenceAt: null }
}

/**
 * Locate the quoted passage in the original source and return offsets into that original text.
 * Ellipsis segments must appear in order, on word boundaries, and the span runs from the start of the first to the
 * end of the last. Null when a segment is absent or the segments are out of order.
 */
export const findPassage: (quote: string, source: string) => PassageOffsets | null = (quote, source) => {
  const normalisedQuote = normalizeForQuote(quote)
  const { text, sourceIndex } = normaliseWithOffsets(source)
  const segments = splitSegments(normalisedQuote)
  if (segments.length === 0) return null
  let cursor = 0
  let first = -1
  let last = -1
  for (const segment of segments) {
    const at = boundedIndex(text, segment.text, cursor)
    if (at < 0) return null
    if (first < 0) first = at
    last = at + segment.text.length - 1
    cursor = at + segment.text.length
  }
  const start = sourceIndex[first]
  const lastIndex = sourceIndex[last]
  if (start === undefined || lastIndex === undefined) return null
  return { start, end: lastIndex + 1 }
}

const wordCount = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length

/**
 * Quotations in double quotes, straight or curly, with their offsets in the draft. A quotation of eight words or more
 * is always taken. A short one (one to seven words) is taken only when a citation marker stands in the same sentence,
 * because that is a quotation the draft uses for an authority; one far from any marker is ordinary speech. The draft
 * is indexed once, so every short quotation is decided without rescanning the text.
 */
export const extractQuotations: (text: string) => QuotationSpan[] = (text) => {
  const spans: QuotationSpan[] = []
  if (typeof text !== 'string' || text.length === 0) return spans
  const index = indexQuotations(text)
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
      const { from, to } = sentenceSpan(index, text, match.index, match.index + match[0].length)
      if (!markerInSpan(index, from, to)) continue
    }
    spans.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
}
