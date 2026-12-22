// ONE sentence-end rule for the core: the proposition shown for a citation, the quotation check and the self-check
// all cut sentences here with the same stop scan and the same marker attribution, so they can never disagree about
// where a sentence ends.
//
// A sentence ends at a Devanagari danda or double danda, a question or exclamation mark, or an English full stop
// that is not inside a number or dotted word and not the stop of a short form (case names, titles and the references
// of filing text) or an initial. A stop inside an open quotation does not end the sentence while the quotation goes
// on. "etc." keeps the sentence going only before a lower-case word; before a capital letter or at the end it closes
// the sentence. After a stop the next sentence starts past any closing quotes or brackets: at once for a danda or
// double danda, and at a following whitespace character for an English stop.

/** Short forms whose full stop does not end a sentence, matched without regard to case. Stored lower-case. A wrong
 * entry only makes a shown sentence longer, while a missing one cuts "Rovan v. Selk" or "Ld. Counsel" in two. */
export const SENTENCE_SHORT_FORMS: ReadonlySet<string> = new Set([
  'v', 'vs', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri', 'km', 'hon', 'honble', "hon'ble", 'hon\u2019ble',
  'adv', 'advs', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol', 'ed',
  'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'inc', 'govt', 'dept', 'deptt', 'dt', 'rs', 'ref', 'annex', 'ex', 'exh',
  'viz', 'cf', 'crl', 'cr', 'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar',
  'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'addl', 'asstt', 'asst', 'dy', 'jt', 'sr', 'jr',
  'secy', 'commr', 'distt', 'cri', 'ltr', 'regd', 'retd', 'approx', 'applt', 'resp', 'ch', 'fig',
  'lt', 'maj', 'capt', 'prof', 'er', 'messrs', 'suptd', 'insp', 'spl', 'spl.jdg', 'ct', 'ld', 'advo',
  'brig', 'adm', 'cmde', 'sgt', 'ss', 'kum', 'bros', 'ibid',
  'm.p', 'u.p', 'h.p', 'j.&k', 'p.&h', 'w.p', 's.l.p', 'c.a', 'cr.a', 'cr.p.c', 'c.p.c', 'i.p.c', 'b.n.s', 'b.n.s.s',
  'a.i.r', 's.c.c', 's.c.r',
  // Hindi titles and abbreviations: Devanagari has no case.
  'डॉ', 'श्री', 'श्रीमती', 'मो', 'सं', 'क्र', 'पृ', 'रु', 'एड', 'वि',
])

// Reporter names that are also ordinary English words: their short form is kept only when the word is capitalised
// and the next token is a digit or "(" or another short form ("(2020) 3 All. 45", "AIR 1990 Del. 12").
const REPORTER_SHORT_FORMS: ReadonlySet<string> = new Set(['all', 'bom', 'cal', 'del', 'mad', 'raj'])

// Forms that are short forms only when written capitalised ("Dist. Judge", "Id. at 4", "Sub."); the ordinary
// lower-case word ("dist.", "id.", "sub.", "pet.", "gen.", "col.") ends its sentence.
const CAPITALISED_SHORT_FORMS: ReadonlySet<string> = new Set(['dist', 'id', 'sub', 'pet', 'gen', 'col'])
// "No." is kept when capitalised ("No. 12") or when a number follows ("respondent no. 1"), never as bare lower prose.
const NUMBER_SHORT_FORMS: ReadonlySet<string> = new Set(['no', 'nos'])

const WORD_BEFORE_STOP = /[\p{L}\p{M}./'&\u2019]/u
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u
const SINGLE_LETTER = /^[\p{L}]$/u
// One Devanagari letter with any vowel signs, nukta or virama attached: a Hindi initial such as ए. or के.
const DEVANAGARI_INITIAL = /^(?=[\u0900-\u097F])\p{L}\p{M}*$/u
const ALWAYS_ENDS: ReadonlySet<string> = new Set(['?', '!', '\u0964', '\u0965'])
const DANDA = new Set(['\u0964', '\u0965'])

/** Closing marks that may follow a stop and still belong to the sentence that stops there. */
const CLOSING_AFTER_STOP = /["'”’»)\]}»›]/u

/** Characters skipped after a stop before a marker is attributed to the sentence that stopped. */
const CLOSING_MARKS = /["'”’»)\]}»›]/u

const isCapitalised = (word: string): boolean => /^\p{Lu}/u.test(word) && word.slice(1) === word.slice(1).toLowerCase()

const nextCharAtOrAfter = (text: string, from: number): string => {
  let i = from
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  return i < text.length ? text.charAt(i) : ''
}

const nextTokenAfter = (text: string, at: number): string => {
  let i = at + 1
  while (i < text.length && /\s/u.test(text.charAt(i))) i += 1
  if (i >= text.length) return ''
  let j = i
  if (text.charAt(j) === '(') return '('
  if (/[\p{N}]/u.test(text.charAt(j))) return text.charAt(j)
  while (j < text.length && /[\p{L}\p{M}.]/u.test(text.charAt(j))) j += 1
  return text.slice(i, j)
}

const reporterHasContext = (text: string, at: number): boolean => {
  const token = nextTokenAfter(text, at)
  if (token === '' ) return false
  if (token === '(' || /[\p{N}]/u.test(token.charAt(0))) return true
  const bare = token.replace(/\.+$/u, '')
  const lower = bare.toLowerCase()
  if (SENTENCE_SHORT_FORMS.has(lower)) return true
  if (isCapitalised(bare) && (REPORTER_SHORT_FORMS.has(lower) || CAPITALISED_SHORT_FORMS.has(lower))) return true
  return false
}

const nextWordIsSmall = (text: string, at: number): boolean => /\p{Ll}/u.test(nextCharAtOrAfter(text, at + 1))

/** True when the character at `at` ends a sentence, before quotation context is taken into account. */
export const sentenceEndsAt = (text: string, at: number): boolean => {
  const char = text.charAt(at)
  if (ALWAYS_ENDS.has(char)) return true
  if (char !== '.') return false
  // A full stop inside a number ("1.5") or a dotted word ("a.b") is not a stop.
  if (LETTER_OR_DIGIT.test(text.charAt(at + 1))) return false
  let from = at
  while (from > 0 && at - from < 12 && WORD_BEFORE_STOP.test(text.charAt(from - 1))) from -= 1
  const rawWord = text.slice(from, at)
  const first = rawWord.charAt(0)
  const word = first === "'" || first === '’' || first === '‘' || first === '&'
    ? rawWord.replace(/^['’‘&]+/u, '') : rawWord
  if (word === '') return true
  if (DOTTED_INITIALS.test(word)) return false
  const firstCode = word.charCodeAt(0)
  if (firstCode >= 0x0900 && firstCode <= 0x097F && DEVANAGARI_INITIAL.test(word)) return false
  const lower = word.toLowerCase()
  if (SENTENCE_SHORT_FORMS.has(lower)) return false
  if (CAPITALISED_SHORT_FORMS.has(lower)) return !isCapitalised(word)
  if (NUMBER_SHORT_FORMS.has(lower)) return !(isCapitalised(word) || reporterHasContext(text, at))
  if (REPORTER_SHORT_FORMS.has(lower)) return !(isCapitalised(word) && reporterHasContext(text, at))
  if (lower === 'etc' && nextWordIsSmall(text, at)) return false
  const parts = word.split('.')
  if (parts.length > 1 && parts.every((part) => SINGLE_LETTER.test(part) || SENTENCE_SHORT_FORMS.has(part.toLowerCase()))) {
    return false
  }
  return true
}

interface QuotationSpan {
  open: number
  end: number       // index just after the closing mark, or text.length when unclosed
  contentEnd: number // index of the closing mark, or text.length when unclosed
  closed: boolean
}

/** Quotation spans of one pass, straight and curly, with nested marks kept apart. */
function quotationSpans(text: string): QuotationSpan[] {
  const spans: QuotationSpan[] = []
  const stack: { kind: string; open: number }[] = []
  const isLetterOrDigit = (char: string): boolean => char !== '' && /[\p{L}\p{N}]/u.test(char)
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = String.fromCodePoint(cp)
    const top = stack[stack.length - 1]
    const prev = i > 0 ? String.fromCodePoint(text.codePointAt(i - 1) as number) : ''
    const next = i + width < text.length ? String.fromCodePoint(text.codePointAt(i + width) as number) : ''
    let kind = ''
    let opening = false
    let closing = false
    if (char === '"') {
      kind = 'd'
      if (top?.kind === 'd') closing = true
      else opening = true
    } else if (char === '\u201c' || char === '\u201e' || char === '\u00ab' || char === '\u2039') {
      kind = 'd'
      opening = true
    } else if (char === '\u201d' || char === '\u201f' || char === '\u00bb' || char === '\u203a') {
      kind = 'd'
      if (top?.kind === 'd') closing = true
    } else if (char === '\u2018') {
      kind = 's'
      opening = true
    } else if (char === '\u2019') {
      kind = 's'
      const between = isLetterOrDigit(prev) && isLetterOrDigit(next)
      if (top?.kind === 's' && !between) closing = true
      else if (top === undefined && !isLetterOrDigit(prev)) opening = true
    } else if (char === "'") {
      kind = 's'
      const between = isLetterOrDigit(prev) && isLetterOrDigit(next)
      if (top?.kind === 's') {
        if (!between) closing = true
      } else if (!isLetterOrDigit(prev) && !isLetterOrDigit(next)) {
        // A decade such as '90s is not an opening quote.
        opening = true
      }
    }
    if (opening) {
      stack.push({ kind, open: i })
    } else if (closing) {
      const found = stack.length - 1
      if (found >= 0) {
        const item = stack[found] as { kind: string; open: number }
        stack.length = found
        spans.push({ open: item.open, end: i + width, contentEnd: i, closed: true })
      }
    }
    i += width
  }
  for (const item of stack) {
    spans.push({ open: item.open, end: text.length, contentEnd: text.length, closed: false })
  }
  spans.sort((a, b) => a.open - b.open)
  return spans
}

const QUOTE_CONTINUATION_WORD = /^(?:\u0914\u0930|\u0924\u0925\u093e|\u090f\u0935\u0902|\u0935|\u0905\u0925\u0935\u093e|\u092f\u093e|\u0915\u093f\u0928\u094d\u0924\u0941|\u0915\u093f\u0902\u0924\u0941|\u092a\u0930\u0928\u094d\u0924\u0941|\u092a\u0930\u0902\u0924\u0941|\u0932\u0947\u0915\u093f\u0928|\u091c\u092c\u0915\u093f|\u092c\u0932\u094d\u0915\u093f|\u0905\u092a\u093f\u0924\u0941|\u092f\u093e\u0928\u0940|\u0905\u0930\u094d\u0925\u093e\u0924\u094d|\u0905\u0930\u094d\u0925\u093e\u0924|\u0924\u0924\u094d\u092a\u0936\u094d\u091a\u093e\u0924|\u0915\u094d\u092f\u094b\u0902\u0915\u093f|\u0905\u0924\u0903|\u0938\u093e\u0925|\u092e\u0917\u0930|\u091c\u094b|\u091c\u093f\u0938\u092e\u0947\u0902|\u0924\u093e\u0915\u093f)(?![\p{L}\p{M}])/u

/** True when the words after a closing quotation mark continue the same sentence. */
const quoteContinuesAfter = (text: string, from: number): boolean => {
  let at = from
  for (;;) {
    while (at < text.length && /\s/u.test(text.charAt(at))) at += 1
    if (at >= text.length) return false
    // A citation marker is not a word; skip it and look at what follows.
    const rest = text.slice(at)
    const marker = /^\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/.exec(rest)
    if (marker !== null) {
      at += marker[0].length
      continue
    }
    if (/^[\p{Lu}\p{N}]/u.test(rest)) return false
    if (/^\p{Ll}/u.test(rest)) return true
    if (/^\p{Lo}/u.test(rest)) return QUOTE_CONTINUATION_WORD.test(rest)
    if (/^[,;:-]/u.test(rest)) return true
    if (/^["'\u2018\u2019\u201c\u201d\u00ab\u00bb]/u.test(rest)) return true
    return true
  }
}

const stopInsideOpenQuotation = (text: string, at: number, spans: readonly QuotationSpan[]): boolean => {
  for (const span of spans) {
    if (span.open >= at) break
    if (at < span.contentEnd) {
      // The stop is inside the quotation. It does not end the sentence when quoted words follow it.
      if (/[^\s]/u.test(text.slice(at + 1, span.contentEnd))) return true
      if (!span.closed) return true
      return quoteContinuesAfter(text, span.end)
    }
  }
  return false
}

interface SentenceIndex {
  stops: number[]
  starts: number[]
}

const computeSentenceIndex = (text: string): SentenceIndex => {
  const stops: number[] = []
  const starts: number[] = [0]
  const spans = quotationSpans(text)
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) as number
    const width = cp > 0xFFFF ? 2 : 1
    const char = String.fromCodePoint(cp)
    const isCandidate = char === '.' || ALWAYS_ENDS.has(char)
    if (isCandidate && sentenceEndsAt(text, i) && !stopInsideOpenQuotation(text, i, spans)) {
      stops.push(i)
      let next = i + 1
      while (next < text.length && CLOSING_AFTER_STOP.test(text.charAt(next))) next += 1
      const danda = DANDA.has(char)
      if (danda) {
        if (next < text.length) starts.push(next)
      } else if (next < text.length && /\s/u.test(text.charAt(next))) {
        starts.push(next)
      }
    }
    i += width
  }
  return { stops, starts }
}

/** The stop positions and sentence starts of `text`, with stops inside an open quotation left out. */
export function sentenceBoundaries(text: string): { stops: number[]; starts: number[] } {
  const { stops, starts } = computeSentenceIndex(text)
  return { stops, starts }
}

const lastAtOrBefore = (sorted: readonly number[], value: number): number => {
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

const firstAtOrAfter = (sorted: readonly number[], value: number): number => {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((sorted[middle] as number) < value) low = middle + 1
    else high = middle
  }
  return low
}

const CITE_MARKER_AT = /^\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/
const CITE_MARKER_ANY = /\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/g
const SPACE_OR_TAB = /[ \t]/

/** The marker whose text ends exactly at `at`, as its start index, or -1. */
const markerEndingAt = (text: string, at: number): number => {
  if (at <= 0) return -1
  const head = text.slice(Math.max(0, at - 200), at)
  const matches = [...head.matchAll(CITE_MARKER_ANY)]
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const hit = matches[i] as RegExpExecArray
    const start = Math.max(0, at - 200) + hit.index
    if (start + hit[0].length === at) return start
  }
  return -1
}

const isMarkerAt = (text: string, at: number): boolean => at >= 0 && at < text.length && text.startsWith('{{', at)
  && CITE_MARKER_AT.test(text.slice(at))

/** The sentence a citation marker or citation position at `at` belongs to, as offsets into `text`. `endAt` is the
 * end of a plain citation occurrence at `at`, so stops inside the citation itself do not cut its sentence. */
export function sentenceSpanForMarker(text: string, at: number, endAt = at): { from: number; to: number } {
  const { stops, starts } = computeSentenceIndex(text)
  const position = Math.max(0, Math.min(at, text.length))
  const through = Math.max(position, Math.min(endAt, text.length))
  let sentenceStart = starts[Math.max(lastAtOrBefore(starts, position), 0)] ?? 0
  let anchor = position
  let anchoredAtStop = false
  const marker = isMarkerAt(text, position)
  if (marker) {
    let pos = position
    for (;;) {
      let before = pos
      while (before > 0 && SPACE_OR_TAB.test(text.charAt(before - 1))) before -= 1
      const earlier = markerEndingAt(text, before)
      if (earlier >= 0) {
        pos = earlier
        continue
      }
      let probe = before - 1
      while (probe > 0 && CLOSING_MARKS.test(text.charAt(probe))) probe -= 1
      const found = probe >= 0 ? lastAtOrBefore(stops, probe) : -1
      if (probe >= 0 && found >= 0 && stops[found] === probe) {
        sentenceStart = starts[Math.max(lastAtOrBefore(starts, probe), 0)] ?? 0
        anchor = probe
        anchoredAtStop = true
      }
      break
    }
  }
  const from = sentenceStart
  const fromForStop = anchoredAtStop ? anchor : Math.max(anchor, through, from)
  const stopAt = firstAtOrAfter(stops, fromForStop)
  let to: number
  if (stopAt < stops.length) {
    const stop = stops[stopAt] as number
    to = stop + 1
    while (to < text.length && CLOSING_AFTER_STOP.test(text.charAt(to))) to += 1
    for (;;) {
      let probe = to
      while (probe < text.length && SPACE_OR_TAB.test(text.charAt(probe))) probe += 1
      const rest = text.slice(probe)
      const hit = CITE_MARKER_AT.exec(rest)
      if (hit === null) break
      to = probe + hit[0].length
    }
  } else {
    to = text.length
  }
  return { from, to }
}

/** The sentences of `text`, each with its stop, trimmed and with empty pieces left out. */
export function splitSentences(text: string): string[] {
  const out: string[] = []
  const { stops } = computeSentenceIndex(text)
  let from = 0
  for (const stop of stops) {
    let end = stop + 1
    while (end < text.length && CLOSING_AFTER_STOP.test(text.charAt(end))) end += 1
    const sentence = text.slice(from, end).trim()
    if (sentence !== '') out.push(sentence)
    from = end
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
