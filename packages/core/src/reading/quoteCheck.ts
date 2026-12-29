// S1-3 QUOTE. Contract: ./contract.ts.
// A quote is accepted only when, after the normalisation below, it is a plain substring of the text of the page it
// names. Pure: no I/O, no clock, no platform imports.
//
// The normalisation is the one the contract names, and only that: lower case, NFC, one space for every run of white
// space, curly quotes straight, every dash '-', soft hyphen removed. Two things are added because the page text is
// what a PDF extractor produced, not what the page shows:
//  - a hyphen at a line end inside a word joins it, so 'respon-\ndent' is read as 'respondent';
//  - NFC is applied again after the case folding, because folding can decompose a letter.
// Nothing else is allowed: no edit distance, no word skipping, no pattern built from the quote.
import { MAX_QUOTE_CHARS, MIN_QUOTE_CHARS } from './contract'
import type { NormaliseForMatchFn, QuoteIsOnPageFn } from './contract'
import { seamText } from './docMask'

// An invisible break point, never part of the words. Removed on both sides.
const SOFT_HYPHEN = /\u00ad/gu
// A hyphen at a line end inside a word joins it. The newline has to be there: 'self-help' is one word written with a
// hyphen and is left alone. A word never breaks before a capital or a digit, so 'Act-\nNo' and 'order-\n12' stay two
// pieces; a lower case letter and a Devanagari letter (which has no case, and whose vowel signs are marks) join.
// A hyphen-like mark (U+2010) counts, an en or em dash does not: that is punctuation, not a broken word.
const LINE_END_HYPHEN = /([\p{Ll}\p{Lo}\p{M}])[-\u2010][ \t]*\r?\n[ \t]*([\p{Ll}\p{Lo}\p{M}])/gu
// Hindi is not broken with a hyphen at a line end, so one there is usually the word's own ('माता-' / 'पिता'): the text that
// keeps it is a second reading of the page.
const HINDI_HYPHEN_AT_LINE_END = /([\u0900-\u0963][-\u2010])[ \t]*\r?\n[ \t]*(?=[\u0900-\u0963])/gu
// Curly quotes and prime marks become the straight ones. A single quote that is really an apostrophe is the same mark.
const DOUBLE_QUOTES = /[\u201c\u201d\u201e\u201f\u2033]/g
const SINGLE_QUOTES = /[\u2018\u2019\u201a\u201b\u2032]/g
// U+2010 to U+2015: hyphen, non-breaking hyphen, figure dash, en dash, em dash, horizontal bar. Also the minus sign
// and the small and full width hyphens. All of them are the plain '-'.
const ANY_DASH = /[\u2010-\u2015\u2212\ufe63\uff0d]/g
// Every run of white space, including the no-break space and the narrow ones, is one space.
const WHITESPACE_RUN = /\s+/gu
// A passage has a letter or a digit in it. A run of punctuation or marks of the same length is not a passage: it
// would match a dashed rule or a decorative line on a scanned page and say the quote was found there.
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

const normaliseText = (text: string, foldCase: boolean): string => {
  const folded = text
    .normalize('NFC')
    .replace(SOFT_HYPHEN, '')
    .replace(LINE_END_HYPHEN, '$1$2')
    .replace(DOUBLE_QUOTES, '"')
    .replace(SINGLE_QUOTES, "'")
    .replace(ANY_DASH, '-')
    .replace(WHITESPACE_RUN, ' ')
    .trim()
    .normalize('NFC')
  return foldCase ? folded.toLowerCase().normalize('NFC') : folded
}

export const normaliseForMatch: NormaliseForMatchFn = (text) =>
  typeof text === 'string' ? normaliseText(text, true) : ''

// The same normalisation without case folding, so a check that asks whether a letter after a stop is a capital
// can see the page's case. Same length as the folded text; when folding changes a length the folded text stands
// in and no letter counts as a capital.
const normalisePair = (text: string): { folded: string; cased: string } => {
  const folded = normaliseText(text, true)
  const cased = normaliseText(text, false)
  return { folded, cased: cased.length === folded.length ? cased : folded }
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? value as Record<string, unknown> : null

// A PDF numbers pages; Word and plain text have no pages, so each paragraph is its own unit. A ref of the other kind
// names nothing in this document, whatever the pages array happens to hold.
const kindOf = (source: unknown): 'page' | 'para' => (source === 'pdf' ? 'page' : 'para')

interface FoundPage { page: Record<string, unknown>; text: string }

// The one page or paragraph the ref names, or null when it does not exist, was not read, or is empty.
// The first entry with that ref wins: a duplicate carries no more text than the first one.
const pageAtRef = (pages: readonly unknown[], kind: string, n: number): FoundPage | null => {
  for (const entry of pages) {
    const page = asRecord(entry)
    if (page === null) continue
    const ref = asRecord(page['ref'])
    if (ref === null || ref['kind'] !== kind || ref['n'] !== n) continue
    // The ref exists but that page was not read: a quote cannot be on text that was never there.
    if (page['status'] !== 'read') return null
    const text = page['text']
    return typeof text === 'string' && text !== '' ? { page, text } : null
  }
  return null
}

// A long page is normalised once per page object, so a result of many points costs one pass over the text. The cache
// is dropped with the document, and a page whose text changed is normalised again.
const normalisedPages = new WeakMap<object, { text: string; folded: string; cased: string }>()

const preparedPageText = (page: object, text: string): { folded: string; cased: string } => {
  const cached = normalisedPages.get(page)
  if (cached !== undefined && cached.text === text) return cached
  const prepared = normalisePair(text)
  const entry = { text, folded: prepared.folded, cased: prepared.cased }
  normalisedPages.set(page, entry)
  return entry
}

// A passage begins and ends where a word or a number does: 'lawful possession' is not found in 'unlawful possession',
// nor 'Rs. 50,00' in 'Rs. 50,00,000'. Footnote numbers and lists stand close to other numbers ('May 2020.3 He',
// 'Sections 302,307'), so a stop or a comma between two numbers joins them only in a clear date or a clear amount.
const WORD_CHAR = /[\p{L}\p{M}]/u
const DIGIT = /\p{Nd}/u
const YEAR_AT_END = /(?<!\p{Nd})(?:1[89]|20|१[८९]|२०)\p{Nd}{2}$/u
const AMOUNT_AT_END = /(?:(?:rs|inr|₹|रु|रुपये)[.\s]*\p{Nd}{1,3}|(?<!\p{Nd})\p{Nd}{1,3}(?:,\p{Nd}{2,3})+)$/iu
// A money marker and its amount right before the cut: the dot of a decimal here is not a footnote gap.
const MONEY_AT_END = /(?<![\p{L}])(?:rs|re|inr|₹|रु|रुपये)[.\s]*\p{Nd}[\p{Nd},]*$/iu
// A note number glued after a sentence's stop or a closing quote or bracket is not part of the next word:
// 'house.3He has not left'.
const NOTE_AFTER_STOP = /[.!?।"')\]}»]\p{Nd}{1,3}$/u
// Unit words after a decimal that DECIMAL_AHEAD knows.
const UNIT_WORD = '%|per\\s?cent|acres?|hectares?|lakhs?|crores?|प्रतिशत|एकड़|हेक्टेयर|लाख|करोड़'
// A month name, English or Hindi, full or short, right before a year.
const MONTH_BEFORE_YEAR = /(?<!\p{L})(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर|जन॰|फ़र॰|फर॰|जुल॰|अग॰|सित॰|अक्तू॰|अक्टू॰|नव॰|दिस॰)\.?\s*$/u
// A numeric date (day and month, each with a dot, hyphen or slash) right before a year.
const DATE_BEFORE_YEAR = /(?<!\p{Nd})(?:\p{Nd}{1,2}[.\-/]){2}$/u
// One to three note digits after the dot, not part of a longer number.
const NOTE_DIGITS_AFTER = /^\p{Nd}{1,3}(?!\p{Nd})/u
// A letter directly after one to three note digits: '2020.3He'.
const DIRECT_LETTER_AFTER = /^\p{Nd}{1,3}\p{L}/u
const GROUP_AHEAD = /^,\p{Nd}{2,3}(?!\p{Nd})/u
const GROUP_AT_START = /^\p{Nd}{2,3},\p{Nd}{2,3}(?!\p{Nd})/u
const DATE_CUT = /(?<!\p{Nd})\p{Nd}{1,2}(?:\.\p{Nd}{1,2})?$/u
const DATE_AHEAD = /^\.(?:\p{Nd}{1,2}\.)?(?:1[89]|20|१[८९]|२०)\p{Nd}{2}(?!\p{Nd})/u
const DECIMAL_AHEAD = new RegExp(`^\\.\\p{Nd}{1,2}\\s?(?:${UNIT_WORD})`, 'iu')
// A bracket that is part of a number token holds digits or one letter: '(1)', '(a)' in '125(1)(a)'.
const BRACKET_TOKEN = /^\((?:[\p{Nd}]+|[\p{L}])\)/u

// A dot between digits ends a quotation only when its left side is a four digit year 1800 to 2099 standing
// alone, not after a money mark and not after a decimal comma or dot, and either a month name or a date stands
// right before the year or a letter follows its one to three note digits directly.
const noteYearException = (tail: string, beforeDot: string): boolean => {
  const year = YEAR_AT_END.exec(beforeDot)
  if (year === null) return false
  const beforeYear = beforeDot.slice(0, beforeDot.length - year[0].length)
  const prev = beforeYear.charAt(beforeYear.length - 1)
  if (prev === ',' || (prev === '.' && !DATE_BEFORE_YEAR.test(beforeYear))) return false
  if (MONEY_AT_END.test(beforeDot)) return false
  if (!NOTE_DIGITS_AFTER.test(tail)) return false
  return MONTH_BEFORE_YEAR.test(beforeYear)
    || DATE_BEFORE_YEAR.test(beforeYear)
    || DIRECT_LETTER_AFTER.test(tail)
}

const cutsBefore = (text: string, cased: string, at: number): boolean => {
  const before = text.charAt(at - 1)
  const first = text.charAt(at)
  if (WORD_CHAR.test(before) && WORD_CHAR.test(first)) return true
  // A letter right behind a digit is part of the same number token: '302A'. A glued note number after a
  // sentence's stop is not part of the next word: 'house.3He'.
  if (DIGIT.test(before) && WORD_CHAR.test(first)) {
    return !NOTE_AFTER_STOP.test(text.slice(Math.max(0, at - 8), at))
  }
  // A hyphen between a number and a letter or digit keeps one number token: '302-A'.
  if (before === '-' && DIGIT.test(text.charAt(at - 2)) && (WORD_CHAR.test(first) || DIGIT.test(first))) return true
  // A bracketed number after a section number is part of the same token: '125(1)(a)'.
  if (first === '(' && (DIGIT.test(before) || before === ')') && BRACKET_TOKEN.test(text.slice(at))) return true
  if (!DIGIT.test(first)) return false
  if (DIGIT.test(before)) return true
  if (!DIGIT.test(text.charAt(at - 2))) return false
  const ahead = text.slice(at, at + 12)
  if (before === '.') {
    // A dot between digits is never a quote start, except after a dated year: 'May 2020.3 He'.
    const beforeDot = text.slice(Math.max(0, at - 25), at - 1)
    return !noteYearException(text.slice(at, at + 12), beforeDot)
  }
  return before === ',' && GROUP_AT_START.test(ahead)
}

const cutsAfter = (text: string, cased: string, end: number): boolean => {
  const last = text.charAt(end - 1)
  const next = text.charAt(end)
  if (WORD_CHAR.test(last) && WORD_CHAR.test(next)) return true
  // A dot between digits is never a quote end, except after a dated year: 'May 2020.3 He'.
  if (last === '.' && DIGIT.test(next) && DIGIT.test(text.charAt(end - 2))) {
    const beforeDot = text.slice(Math.max(0, end - 25), end - 1)
    return !noteYearException(text.slice(end, end + 24), beforeDot)
  }
  // A closing bracket followed by an opening bracket stays inside one bracketed number token: '125(1)(a)'.
  if (last === ')' && next === '(' && BRACKET_TOKEN.test(text.slice(end))) return true
  // A letter right behind a digit is part of the same number token: '302A'.
  if (DIGIT.test(last) && WORD_CHAR.test(next)) return true
  if (!DIGIT.test(last)) return false
  // A hyphen between a number and a letter or digit keeps one number token: '302-A'.
  if (next === '-' && (DIGIT.test(text.charAt(end + 1)) || WORD_CHAR.test(text.charAt(end + 1)))) return true
  // A bracketed number after a section number is part of the same token: '125(1)(a)'.
  if (next === '(' && BRACKET_TOKEN.test(text.slice(end))) return true
  const here = text.slice(Math.max(0, end - 24), end)
  // A footnote number can stand right behind a year.
  if (DIGIT.test(next)) {
    return !(YEAR_AT_END.test(here) && !MONEY_AT_END.test(here) && !/^\p{Nd}{3}/u.test(text.slice(end, end + 3)))
  }
  const ahead = text.slice(end, end + 14)
  if (next === '.') {
    if (DECIMAL_AHEAD.test(ahead) || (DATE_CUT.test(here) && DATE_AHEAD.test(ahead))) return true
    if (!DIGIT.test(text.charAt(end + 1))) return false
    // A dot between digits is never a quote end, except after a dated year: 'May 2020.3 He'.
    return !noteYearException(text.slice(end + 1, end + 25), here)
  }
  return next === ',' && AMOUNT_AT_END.test(here) && GROUP_AHEAD.test(ahead)
}

/** The first place at or after `from` where `wanted` stands in `text` without cutting a word or a number; else -1. */
const wholeAt = (text: string, cased: string, wanted: string, from = 0): number => {
  for (let at = text.indexOf(wanted, from); at !== -1; at = text.indexOf(wanted, at + 1)) {
    // A long quote cut at the limit where it had no space to end at is not held to this at its end.
    if (!cutsBefore(text, cased, at)
      && (wanted.length === MAX_QUOTE_CHARS || !cutsAfter(text, cased, at + wanted.length))) return at
  }
  return -1
}

// A page break is a word break unless a hyphen at the line end joins the word. The bodies are joined with one space
// then, so two words on either side stay two words and a quotation that runs them together is refused. When the last
// word has a capital and the next page starts in lower case, the page end may also have cut a name ("As" / "ha"), so
// the text joined with nothing is a second reading. A hyphen may be the word's own ("non-" / "bailable"), so the text
// that keeps it is a second reading too.
const HYPHEN_AT_END = /[\p{Ll}\p{Lo}\p{M}][-\u2010][ \t]*(?![\s\S])/u
const LETTER_AFTER_BREAK = /^[ \t]*[\p{Ll}\p{Lo}\p{M}]/u
const LAST_WORD = /[\p{L}\p{M}]+(?=[^\p{L}\p{M}]*$)/u
const CAPITAL_START = /^[\p{Lu}\p{Lt}]/u
const LOWER_LETTER_START = /^[ \t]*[\p{Ll}]/u

// The body of this page and the body of the next as one text, and the index where the next page's body begins in it,
// measured on that same joined text, for each way the seam can be read. Everything is normalised body by body, so the
// seam index is exact.
const seamReadings = (left: string, right: string): { joined: string; edge: number; cased: string }[] => {
  const here = normalisePair(left)
  const next = normalisePair(right)
  if (HYPHEN_AT_END.test(left) && LETTER_AFTER_BREAK.test(right) && here.folded.endsWith('-')) {
    return [
      { joined: `${here.folded.slice(0, -1)}${next.folded}`, edge: here.folded.length - 1,
        cased: `${here.cased.slice(0, -1)}${next.cased}` },
      { joined: `${here.folded}${next.folded}`, edge: here.folded.length,
        cased: `${here.cased}${next.cased}` },
    ]
  }
  const tail = LAST_WORD.exec(left)
  const lastWord = tail === null ? '' : tail[0]
  const apart = {
    joined: `${here.folded} ${next.folded}`, edge: here.folded.length + 1,
    cased: `${here.cased} ${next.cased}`,
  }
  if (CAPITAL_START.test(lastWord) && LOWER_LETTER_START.test(right)) {
    return [apart, {
      joined: `${here.folded}${next.folded}`, edge: here.folded.length,
      cased: `${here.cased}${next.cased}`,
    }]
  }
  return [apart]
}

/**
 * A passage that runs over the end of the page it names: the body of that page and the body of the page after it, as
 * one text, with the page numbers and running titles between them left out. True only when the match itself crosses
 * that join, so a passage of the next page alone is never accepted for this one. The page after it has to have been
 * read: text that was never read is no text.
 */
const runsOverTheEnd = (pages: readonly unknown[], n: number, wanted: string): boolean => {
  const next = pageAtRef(pages, 'page', n + 1)
  const here = pageAtRef(pages, 'page', n)
  if (next === null || here === null) return false
  return seamReadings(seamText(here.text, '').slice(0, -1), seamText('', next.text).slice(1)).some(({ joined, edge, cased }) => {
    let at = wholeAt(joined, cased, wanted)
    while (at !== -1) {
      if (at < edge && at + wanted.length > edge) return true
      at = wholeAt(joined, cased, wanted, at + 1)
    }
    return false
  })
}

// The one length rule of a quote, measured on its normalised text: padding it with spaces or quotes does not make a
// short fragment long enough, and a long one is not shortened by its own spaces. The live check below and the stored
// read in readingResult measure the same version (the unmasked original, normalised), so a quote that passed live
// passes again on save and reopen. A masked quote on the wire is bounded separately and judged here after its unmask.
const lengthFits = (normalised: string): boolean =>
  normalised.length >= MIN_QUOTE_CHARS && normalised.length <= MAX_QUOTE_CHARS

/** True when the unmasked quote meets the MIN..MAX_QUOTE_CHARS rule on its normalised text. */
export const quoteLengthFits = (quote: unknown): boolean => {
  if (typeof quote !== 'string') return false
  return lengthFits(normaliseForMatch(quote))
}

export const quoteIsOnPage: QuoteIsOnPageFn = (doc, ref, quote) =>
  quoteLengthFits(quote) && passageIsOnPage(doc, ref, quote)

/** The same check without the upper limit, for a long quote that is shortened only after all of it was found. */
export const passageIsOnPage: QuoteIsOnPageFn = (doc, ref, quote) => {
  const document = asRecord(doc)
  const at = asRecord(ref)
  if (document === null || at === null) return false
  if (typeof quote !== 'string') return false
  const pages = document['pages']
  if (!Array.isArray(pages)) return false
  const kind = at['kind']
  if (typeof kind !== 'string' || kind !== kindOf(document['source'])) return false
  const n = at['n']
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return false
  const found = pageAtRef(pages, kind, n)
  if (found === null) return false
  const wanted = normaliseForMatch(quote)
  if (wanted.length < MIN_QUOTE_CHARS) return false
  if (!HAS_LETTER_OR_DIGIT.test(wanted)) return false
  const pageText = preparedPageText(found.page, found.text)
  if (wholeAt(pageText.folded, pageText.cased, wanted) !== -1) return true
  const kept = found.text.replace(HINDI_HYPHEN_AT_LINE_END, '$1')
  if (kept !== found.text) {
    const keptText = normalisePair(kept)
    if (wholeAt(keptText.folded, keptText.cased, wanted) !== -1) return true
  }
  // A name cut by the end of a page is hidden as its whole token on both pages, so a right quotation of it comes
  // back with the full name, which is not on either page alone. Such a passage runs over the end: it is found in the
  // body of this page and the body of the next one together, and it is never shown as a wrong quotation.
  return kind === 'page' && runsOverTheEnd(pages, n, wanted)
}
