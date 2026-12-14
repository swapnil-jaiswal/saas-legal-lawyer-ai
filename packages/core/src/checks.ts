// Citation checks, occurrence keys, proposition text, hashing and the download gate.
// Pure: no I/O, no clock. `now` arrives as a parameter. Every function here may see masked text, so it never
// assumes a name is absent.
import type {
  CitationCheck, CiteOccurrence, ConfirmationState, DownloadGate, QuotationCheck,
} from './citations';
import type { IkDocMeta } from './api';
import type {
  CiteOccurrencesFn, ConfirmationStateFn, ContextTextFn, DownloadGateFn, IdentityFromMetaFn, OverallStatusFn,
  PropositionForFn, Sha256HexFn,
} from './signatures';
import { CITE_MARKER_SOURCE } from './citations';
import { normalizeForQuote, sentenceSpanForMarker } from './quotation';
import type { QuotationComparison } from './quotation';

const DIFFERING_FIELDS = ['title', 'citation', 'court', 'date'] as const;
type DifferingField = (typeof DIFFERING_FIELDS)[number];

const FINGERPRINT_FIELDS = ['key', 'passageId', 'paragraphId', 'authorityId', 'ikDocId',
  'paragraphHash', 'propositionHash', 'passageHash'] as const;

// Fields compare as printed text: NFC, one space between words, no leading or trailing space, case kept.
function fieldKey(value: string | null): string {
  return (value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

function sameField(claimed: string | null, found: string | null): boolean {
  return fieldKey(claimed) === fieldKey(found);
}

// Identity of the judgment from the lookup result. A service error is lookup_failed, never not_found.
export const identityFromMeta: IdentityFromMetaFn = (claimed, result, _now) => {
  if (result.kind === 'failed') return { identity: 'lookup_failed', differingFields: [] };
  if (result.kind === 'not_found') return { identity: 'not_found', differingFields: [] };
  const meta = result.meta;
  const wanted = fieldKey(claimed.citation);
  const foundCitations = meta.citations.map(fieldKey);
  const differs: Partial<Record<DifferingField, true>> = {};
  if (!sameField(claimed.title, meta.title)) differs.title = true;
  // An empty citation is a detail that is not known yet, never a difference: a search hit carries none and a lookup
  // by id fills it. A citation the advocate has, and which is not among the document's citations, still differs.
  if (wanted !== '' && !foundCitations.includes(wanted)) differs.citation = true;
  if (!sameField(claimed.court, meta.court)) differs.court = true;
  if (!sameField(claimed.date, meta.date)) differs.date = true;
  const differingFields = DIFFERING_FIELDS.filter((f) => differs[f] === true);
  return { identity: differingFields.length === 0 ? 'found' : 'details_differ', differingFields: [...differingFields] };
};

export interface DifferingDetail {
  field: DifferingField
  typed: string
  found: string
}

const detailText = (value: string | null | undefined): string => (value ?? '').trim();

/** What the advocate has and what the lookup found for each differing detail, as plain values for the screen. */
export const differingDetailValues = (
  claimed: Pick<{ title: string; citation: string; court: string; date: string | null }, DifferingField>,
  meta: Pick<IkDocMeta, 'title' | 'court' | 'date' | 'citations'>,
  fields: readonly DifferingField[],
): DifferingDetail[] => DIFFERING_FIELDS.filter((field) => fields.includes(field)).map((field) => ({
  field,
  typed: detailText(claimed[field]),
  found: field === 'citation'
    ? meta.citations.map(detailText).filter((value) => value !== '').join('; ')
    : detailText(meta[field]),
}));

// A row may carry the citation text and the typed and found values of its differing details, put there by the hook
// that read them. Extra fields, like quotationDoubtKey, so the stored contract type stays unchanged.
const CITATION_TEXT_KEY = 'displayCitation';
const DIFFERING_DETAILS_KEY = 'differingDetails';

export const withRowContext = (check: CitationCheck,
  context: { citation: string; details: readonly DifferingDetail[] }): CitationCheck => {
  const copy = { ...check } as CitationCheck & Record<string, unknown>;
  if (context.citation.trim() !== '') copy[CITATION_TEXT_KEY] = context.citation.trim();
  else delete copy[CITATION_TEXT_KEY];
  if (context.details.length > 0) {
    copy[DIFFERING_DETAILS_KEY] = context.details.map((detail) => ({ ...detail }));
  } else {
    delete copy[DIFFERING_DETAILS_KEY];
  }
  return copy;
};

/** The citation this row's quotation mismatch is about, when the caller placed one on the row. */
export const checkCitationOf = (check: unknown): string => {
  if (typeof check !== 'object' || check === null) return '';
  const value = (check as Record<string, unknown>)[CITATION_TEXT_KEY];
  return typeof value === 'string' ? value : '';
};

/** The typed and found values of the details that differ on this row, when the caller placed them there. */
export const differingDetailsOf = (check: unknown): readonly DifferingDetail[] => {
  if (typeof check !== 'object' || check === null) return [];
  const raw = (check as Record<string, unknown>)[DIFFERING_DETAILS_KEY];
  if (!Array.isArray(raw)) return [];
  const out: DifferingDetail[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.field !== 'string' || !(DIFFERING_FIELDS as readonly string[]).includes(entry.field)) continue;
    if (typeof entry.typed !== 'string' || typeof entry.found !== 'string') continue;
    out.push({ field: entry.field as DifferingField, typed: entry.typed, found: entry.found });
  }
  return out;
};

// lookup_failed (identity, passage or support) > not_checked > not_found > unsupported > differing details > found.
// A passage that could not be read this session is lookup_failed, never found. A passage whose digest no longer
// matches the confirmed one is a difference, so it is never found either, and the confirmation it belongs to lapses.
// Later treatment is never checked, so it never decides the status and is never written here.
export const overallStatus: OverallStatusFn = (check) => {
  if (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed'
    || check.supportOutcome === 'lookup_failed') return 'lookup_failed';
  if (check.identity === 'not_checked') return 'not_checked';
  if (check.identity === 'not_found') return 'not_found';
  // A confirmed passage that can no longer be located in the judgment is not_found too: the citation is not shown as
  // found, whatever the confirmation says.
  if (check.passageStatus === 'not_found') return 'not_found';
  if (check.support === 'unsupported') return 'found_passage_unsupported';
  if (check.identity === 'details_differ' || check.quotation === 'differs' || check.passageStatus === 'changed') {
    return 'found_details_differ';
  }
  return 'found';
};

// Every citation marker in the draft, in reading order. The key counts markers with the same authority and passage
// zero-based within the paragraph; it is never a displayed number.
export const citeOccurrences: CiteOccurrencesFn = (paragraphs) => {
  const out: CiteOccurrence[] = [];
  for (const paragraph of paragraphs) {
    const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
    let n = 0;
    let hit: RegExpExecArray | null;
    while ((hit = marker.exec(paragraph.text)) !== null) {
      const authorityId = hit[1] ?? '';
      const passageId = hit[2] ?? '';
      out.push({
        key: `${paragraph.id}:${authorityId}#${passageId}:${n}`,
        paragraphId: paragraph.id,
        authorityId,
        passageId,
        start: hit.index,
        end: hit.index + hit[0].length,
      });
      n += 1;
    }
  }
  return out;
};

const CITE_MARKER = new RegExp(CITE_MARKER_SOURCE, 'g');

// The proposition is the sentence holding the marker, as it stands in the unnumbered source: citation markers are
// taken out and cross-references stay, so the paragraph's own number never enters the text. Which sentence that is
// comes from the one attribution rule in quotation.ts, so the proposition and the quotation check always agree: a
// marker standing after the full stop belongs to the sentence before it.
export const propositionFor: PropositionForFn = (paragraphText, markerStart) => {
  if (paragraphText.trim() === '') return '';
  const { from, to } = sentenceSpanForMarker(paragraphText, markerStart);
  return paragraphText.slice(from, to)
    .replace(CITE_MARKER, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
};

// SHA-256 over the UTF-8 bytes, lowercase hex. WebCrypto, so the same call works in the browser and in tests.
export const sha256Hex: Sha256HexFn = async (text) => {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

// Real, unnumbered source text as it is hashed: NFC, whitespace runs made one space, trimmed. Reference ids stay,
// so a displayed number is never part of the hash.
export const contextText: ContextTextFn = (paragraphText) =>
  paragraphText.normalize('NFC').replace(/\s+/g, ' ').trim();


// ---- Draft quotations, their sentence, and the last definite quotation finding --------------------------------
// Every quotation mark style an advocate or a word processor writes: double and single, straight and curly, the low
// curlys, Hindi typography's curly marks and guillemets. A single-quoted single word is a scare quote, not a passage
// to compare, and an apostrophe inside a word is not a quote mark. A quotation that opens in one sentence and closes
// in another is one quotation, taken whole.

export interface DraftQuotation {
  text: string
  inner: string
  start: number
  end: number
  words: number
  single: boolean
  /** An opening mark with no closing mark in this paragraph: it is never an exact quotation. */
  unclosed?: boolean
  /** A closing mark with no opening mark: one bounded doubt, and scanning goes on after it. */
  orphan?: boolean
  /** A citation marker directly after this quotation: it is paired with the passage of that marker. */
  followedByMarker?: boolean
  /** The authority#passage of the citation marker directly after this quotation, when one is directly after it. */
  followedBySource?: string
  /** A quotation that opened in the paragraph before this one. */
  fromEarlierParagraph?: boolean
  /** A short form followed by a capital letter stands after this quotation: the sentence may end there, so a
   *  difference is a doubt the advocate confirms, never a definite finding. */
  doubt?: boolean
}

type QuoteKind = 'double-straight' | 'double-curly' | 'double-low' | 'single-straight' | 'single-curly'
  | 'single-low' | 'guillemet'

const WORDISH = /[\p{L}\p{M}\p{N}]/u
const isWordish = (char: string | undefined): boolean => char !== undefined && WORDISH.test(char)
const hasLetterOrDigit = (value: string): boolean => /[\p{L}\p{N}]/u.test(value)
const quoteWordCount = (value: string): number => value.split(/\s+/).filter((word) => word.length > 0).length

// "the '90s" is a decade and "'24", "'23-'24" are years, not opening single marks. A single mark before two digits
// that no digit and no closing mark follow before the sentence ends is a year (the curly forms too).
const isYearOrDecadeAt = (text: string, i: number, kind: QuoteKind): boolean => {
  if (!/^[0-9]{2}(?![0-9])/.test(text.slice(i + 1))) return false
  if (/^[0-9]{2}s(?![\p{L}\p{N}])/u.test(text.slice(i + 1, i + 4))) return true
  let seenOpener = false
  for (let j = i + 3; j < text.length; j += 1) {
    if (/[.!?\u0964\u0965]/.test(text.charAt(j))) return true
    if (quoteKindAt(text, j) === kind) { seenOpener = true; continue }
    if (closesQuote(kind, text, j)) {
      // A possessive apostrophe after a word ("landlords' association", "landlords' rights") is no closing mark
      // unless another opening mark of this kind stands between the year and it ("In '24 'notice' was given").
      if (!seenOpener && isWordish(text.charAt(j - 1)) && /\s/u.test(text.charAt(j + 1))) {
        let after = j + 1
        while (after < text.length && /\s/u.test(text.charAt(after))) after += 1
        if (isWordish(text.charAt(after))) continue
      }
      return false
    }
  }
  return true
}

const quoteKindAt = (text: string, i: number): QuoteKind | null => {
  const char = text.charAt(i)
  if (char === '"') return 'double-straight'
  if (char === '\u201C') return 'double-curly'
  if (char === '\u201E') return 'double-low'
  if (char === '\u00AB') return 'guillemet'
  if (char === "'") {
    if (isWordish(text.charAt(i - 1))) return null
    const before = text.charAt(i - 1)
    const after = text.charAt(i + 1)
    // A straight apostrophe after an abbreviation or a bracket ("Ltd.'s", "(2)'s") or before a decade or a year is
    // not an opening mark: reading it as one would swallow every quotation after it in the paragraph.
    if ((before === '.' || before === ')' || before === ']') && after === 's' && !isWordish(text.charAt(i + 2))) {
      return null
    }
    if (isYearOrDecadeAt(text, i, 'single-straight')) return null
    return 'single-straight'
  }
  if (char === '\u2018') return isYearOrDecadeAt(text, i, 'single-curly') ? null : 'single-curly'
  if (char === '\u201A') return isYearOrDecadeAt(text, i, 'single-low') ? null : 'single-low'
  return null
}

const closesQuote = (kind: QuoteKind, text: string, j: number): boolean => {
  const char = text.charAt(j)
  const singleBoundary = !isWordish(text.charAt(j + 1))
  switch (kind) {
    case 'double-straight': return char === '"' || char === '\u201D'
    case 'double-curly': return char === '\u201D' || char === '"'
    case 'double-low': return char === '\u201C' || char === '\u201D' || char === '"'
    case 'guillemet': return char === '\u00BB'
    case 'single-straight': return (char === "'" || char === '\u2019') && singleBoundary
    case 'single-curly': return (char === '\u2019' || char === "'") && singleBoundary
    case 'single-low': return (char === '\u2018' || char === '\u2019' || char === "'") && singleBoundary
  }
}

const draftQuotations = (text: string, from = 0): DraftQuotation[] => {
  const spans: DraftQuotation[] = []
  let i = from
  while (i < text.length) {
    const kind = quoteKindAt(text, i)
    if (kind === null) {
      // A closing mark with no opening mark before it in this paragraph is one bounded malformed span: a doubt,
      // never the rest of the paragraph, so what follows it is still read on its own.
      if (text.charAt(i) === '\u201D' || text.charAt(i) === '\u00BB') {
        spans.push({ text: text.charAt(i), inner: '', start: i, end: i + 1, words: 0, single: false,
          unclosed: true, orphan: true })
        i += 1; continue
      }
      i += 1; continue
    }
    let close = -1
    for (let j = i + 1; j < text.length; j += 1) {
      if (closesQuote(kind, text, j)) { close = j; break }
    }
    const single = kind !== 'double-straight' && kind !== 'double-curly' && kind !== 'double-low' && kind !== 'guillemet'
    if (close < 0) {
      // A single mark that never closes is one bounded doubt, never the rest of the paragraph: reading goes on
      // from the next character, so a later quotation in double marks is still read on its own.
      if (single) {
        if (text.slice(i + 1).trim() !== '') {
          spans.push({ text: text.charAt(i), inner: '', start: i, end: i + 1, words: 0, single: true,
            unclosed: true, orphan: true })
        }
        i += 1; continue
      }
      const rest = text.slice(i + 1)
      // A double closing mark with no opening mark before it in this paragraph and no words after it is a closing
      // mark alone: one bounded doubt, not an unclosed quotation of the marker and punctuation that follow.
      if (rest.trim() !== '' && !hasLetterOrDigit(rest.replace(CITE_MARKER, ''))) {
        spans.push({ text: text.charAt(i), inner: '', start: i, end: i + 1, words: 0, single: false,
          unclosed: true, orphan: true })
        i += 1; continue
      }
      // An opening mark that never closes is a quotation too and an unclosed quotation can never be exact.
      if (rest.trim() !== '' && hasLetterOrDigit(rest)) {
        spans.push({ text: text.slice(i), inner: rest, start: i, end: text.length, words: quoteWordCount(rest),
          single, unclosed: true })
      }
      break
    }
    const inner = text.slice(i + 1, close)
    const words = quoteWordCount(inner)
    // A scare-quoted single word is ordinary speech or a term of art, never a passage the draft relies on: no style
    // of quotation mark turns one word into a quotation to compare.
    if (inner.trim() !== '' && hasLetterOrDigit(inner) && words >= 2) {
      spans.push({ text: text.slice(i, close + 1), inner, start: i, end: close + 1, words, single, unclosed: false })
    }
    i = close + 1
  }
  return spans
}

// Sentence stops as quotation.ts reads them, plus the Devanagari danda and double danda that end a Hindi sentence.
const QUOTE_STOPS = /[.!?\u0964\u0965]/u
const QUOTE_SHORT_FORMS: ReadonlySet<string> = new Set(['v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri',
  'shri', 'km', 'hon', 'adv', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras', 'pg', 'pp', 'vol',
  'ed', 'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'govt', 'dept', 'dt', 'rs', 'ref', 'annex', 'ex', 'viz', 'cf', 'crl',
  'cr', 'civ', 'misc', 'appl', 'supp', 'i.e', 'e.g', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul',
  'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'addl', 'asstt', 'dy', 'jt', 'sr', 'jr', 'secy', 'commr', 'distt',
  'cri', 'ltr', 'regd', 'retd', 'approx', 'pet', 'applt', 'resp', 'sub', 'ch', 'fig', 'col', 'lt', 'maj', 'capt', 'prof', 'er',
  'deptt', 'messrs', 'suptd', 'insp', 'spl', 'ct', 'ld', 'advo', 'honble', "hon'ble", 'hon\u2019ble',
  'gen', 'brig', 'adm', 'cmde', 'sgt'])

// Short forms that never end a sentence: case-name links, titles, ranks and designations. Only a short form that
// can truly end a sentence leaves a doubt when a capital letter follows it.
const SHORT_FORMS_THAT_MAY_END: ReadonlySet<string> = new Set(['sub', 'annex', 'ors', 'anr', 'ltd', 'co', 'corp'])

// "etc" is not a short form here: it commonly ends a sentence. A small letter after it keeps the sentence going
// ("etc. in the order"), while a capital letter ends it.
const nextWordAfter = (text: string, i: number): string => {
  let at = i + 1
  while (at < text.length && /\s/u.test(text.charAt(at))) at += 1
  return text.charAt(at)
}
const nextWordIsCapital = (text: string, i: number): boolean => /\p{Lu}/u.test(nextWordAfter(text, i))
const nextWordIsSmall = (text: string, i: number): boolean => /\p{Ll}/u.test(nextWordAfter(text, i))

// What may follow a quotation's closing mark and end the sentence around it: a capital letter, a number, or after a
// citation marker any Hindi word but a joining one (Devanagari has no capitals). All else leaves the sentence going on:
// a small letter, a comma, semicolon, dash or bracket, another quotation, a citation marker. In doubt it goes on, so
// that no quotation is left out of the comparison.
const QUOTE_CONTINUATION_WORD = /^(?:और|तथा|एवं|व|अथवा|या|किन्तु|किंतु|परन्तु|परंतु|लेकिन|जबकि|\u092c\u0932\u094d\u0915\u093f|\u0905\u092a\u093f\u0924\u0941|\u092f\u093e\u0928\u0940|\u0905\u0930\u094d\u0925\u093e\u0924\u094d|\u0905\u0930\u094d\u0925\u093e\u0924|\u0924\u0924\u094d\u092a\u0936\u094d\u091a\u093e\u0924|\u0915\u094d\u092f\u094b\u0902\u0915\u093f|\u0905\u0924\u0903|\u0938\u093e\u0925|\u092e\u0917\u0930|\u091c\u094b|\u091c\u093f\u0938\u092e\u0947\u0902|\u0924\u093e\u0915\u093f)(?![\p{L}\p{M}])/u
const CITE_MARKER_AT = new RegExp('^' + CITE_MARKER_SOURCE)

// A quotation that opens behind another has its own sentence when the one before carries its own citation and the new
// one starts as a sentence: a capital letter in a script that has case, or in a caseless script (Hindi) a word that is
// not a joining word. Without that, it stays a quotation of the same sentence.
const quoteOpensSentenceAfterMarker = (text: string, at: number): boolean => {
  if (/^[^\p{L}\p{N}]{1,3}\p{Lu}/u.test(text.slice(at, at + 6))) return true
  const words = text.slice(at + 1, at + 200).replace(/^[^\p{L}\p{N}\p{M}]+/u, '')
  if (/^\p{Lo}/u.test(words)) return !QUOTE_CONTINUATION_WORD.test(words)
  return false
}

const quoteContinuesAfter = (text: string, from: number, afterMarker = false): boolean => {
  let at = from
  while (at < text.length && /[\s\u200b-\u200d\u2060]/u.test(text.charAt(at))) at += 1
  if (at >= text.length) return true
  // A quotation behind a quotation goes on with the sentence, unless the one before has its own citation and this one
  // opens with a capital letter: "... is void." [citation] "The order was passed", the High Court said.
  // Without a citation of its own it is a loose quotation then: a doubt, never a finding against the one before.
  if (quoteKindAt(text, at) !== null) return !(afterMarker && quoteOpensSentenceAfterMarker(text, at))
  const rest = text.slice(at, at + 400).replace(/[\u200c\u200d]/g, '')
  const marker = CITE_MARKER_AT.exec(rest)
  if (marker !== null) return quoteContinuesAfter(text, at + marker[0].length, true)
  if (/^[\p{Lu}\p{N}]/u.test(rest)) return false
  if (/^\p{Lo}/u.test(rest)) return QUOTE_CONTINUATION_WORD.test(rest)
  return true
}

const stopInsideQuotation = (spans: readonly DraftQuotation[], i: number): DraftQuotation | null => {
  // Spans stand in reading order and do not overlap, so the one that can hold `i` is the first whose end is after it.
  const at = firstSpanEndingAfter(spans, i)
  const span = spans[at]
  if (span === undefined) return null
  const contentEnd = span.unclosed === true ? span.end : span.end - 1
  return span.start < i && i < contentEnd ? span : null
}

const quoteEndsSentence = (text: string, i: number, spans: readonly DraftQuotation[],
  ambiguous?: number[]): boolean => {
  const char = text.charAt(i)
  if (!QUOTE_STOPS.test(char)) return false
  if (char === '.') {
    if (/[\p{L}\p{N}]/u.test(text.charAt(i + 1))) return false
    let from = i
    while (from > 0 && i - from < 12 && /[\p{L}\p{M}./'\u2019]/u.test(text.charAt(from - 1))) from -= 1
    const word = text.slice(from, i)
    // "C.A.", "Crl.A.", "w.e.f.", "Addl.": a dotted word whose every part is a letter or a short form is no stop.
    const parts = word.split('.')
    if (/^\p{Lu}$/u.test(word)) return false
    if (QUOTE_SHORT_FORMS.has(word.toLowerCase())) {
      // A short form followed by a capital letter may be the end of the sentence only when it can truly end one:
      // "v.", "Hon.", "Ltd." in a case name never do. Then a quotation before it is a doubt, never a finding.
      if (ambiguous !== undefined && SHORT_FORMS_THAT_MAY_END.has(word.toLowerCase()) && nextWordIsCapital(text, i)) {
        ambiguous.push(i)
      }
      return false
    }
    if (word.toLowerCase() === 'etc' && nextWordIsSmall(text, i)) return false
    if (parts.length > 1 && parts.every((part) => /^\p{L}$/u.test(part) || QUOTE_SHORT_FORMS.has(part.toLowerCase()))) return false
  }
  const containing = stopInsideQuotation(spans, i)
  if (containing === null) return true
  // A stop inside a quotation never ends the sentence around it when the quotation goes on or the sentence does.
  const contentEnd = containing.unclosed === true ? containing.end : containing.end - 1
  if (/[^\s]/u.test(text.slice(i + 1, contentEnd))) return false
  return !quoteContinuesAfter(text, containing.end)
}

const lastStopBefore = (stops: readonly number[], value: number): number => {
  let low = 0
  let high = stops.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >>> 1
    if ((stops[middle] as number) < value) { found = middle; low = middle + 1 } else high = middle - 1
  }
  return found < 0 ? -1 : (stops[found] as number)
}

const firstStopFrom = (stops: readonly number[], value: number): number => {
  let low = 0
  let high = stops.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((stops[middle] as number) < value) low = middle + 1
    else high = middle
  }
  return low < stops.length ? (stops[low] as number) : -1
}

// First span whose end is after `value`: spans stand in reading order and do not overlap, so ends are ordered too.
const firstSpanEndingAfter = (spans: readonly DraftQuotation[], value: number): number => {
  let low = 0
  let high = spans.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((spans[middle] as DraftQuotation).end <= value) low = middle + 1
    else high = middle
  }
  return low
}

export interface DraftQuotationIndex {
  spans: readonly DraftQuotation[]
  /** The sentence a marker at `at` belongs to: a marker after the stop with only spaces or other markers between
   *  belongs to the sentence that stops there; a marker after a line break or at the start belongs to the next. */
  sentenceFor(at: number): { from: number; to: number }
}

/** The last opening mark in `text` that closes nowhere in it, with its kind, or null. */
const unclosedOpenIn = (text: string): { start: number; kind: QuoteKind; single: boolean } | null => {
  let i = 0
  while (i < text.length) {
    const kind = quoteKindAt(text, i)
    if (kind === null) { i += 1; continue }
    let close = -1
    for (let j = i + 1; j < text.length; j += 1) {
      if (closesQuote(kind, text, j)) { close = j; break }
    }
    if (close >= 0) { i = close + 1; continue }
    const rest = text.slice(i + 1)
    if (rest.trim() === '' || !hasLetterOrDigit(rest.replace(CITE_MARKER, ''))) return null
    const single = kind !== 'double-straight' && kind !== 'double-curly' && kind !== 'double-low' && kind !== 'guillemet'
    return { start: i, kind, single }
  }
  return null
}

/** One pass over a paragraph: its quotations and the sentence boundaries a citation marker is read against. When
 *  `previousText` is given and a quotation opens in it without closing, the quotation is joined here and compared
 *  once with the passages of the sentence that closes it. */
export const indexDraftQuotations = (text: string, previousText?: string): DraftQuotationIndex => {
  let joined: DraftQuotation | undefined
  let joinedEnd = 0
  if (previousText !== undefined && previousText !== '') {
    const earlier = unclosedOpenIn(previousText)
    if (earlier !== null) {
      // Only a closing mark that has no opening mark of its kind before it in THIS paragraph can end the earlier
      // paragraph's quotation: a complete quotation here is read on its own, never swallowed by the earlier opener.
      let close = -1
      let seenOpener = false
      const ambiguous = earlier.kind === 'double-straight' || earlier.kind === 'single-straight'
      for (let j = 0; j < text.length; j += 1) {
        if (quoteKindAt(text, j) === earlier.kind) {
          let ownClose = -1
          for (let k = j + 1; k < text.length; k += 1) {
            if (closesQuote(earlier.kind, text, k)) { ownClose = k; break }
          }
          if (ownClose >= 0) { j = ownClose; continue }
          if (!ambiguous) { seenOpener = true; continue }
        }
        if (closesQuote(earlier.kind, text, j)) {
          if (!seenOpener) { close = j; break }
          continue
        }
      }
      if (close >= 0) {
        const previousSlice = previousText.slice(earlier.start)
        const inner = `${previousSlice.slice(1)} ${text.slice(0, close)}`
        joined = { text: `${previousSlice} ${text.slice(0, close + 1)}`, inner,
          start: -(previousSlice.length + 1), end: close + 1, words: quoteWordCount(inner),
          single: earlier.single, unclosed: false, fromEarlierParagraph: true }
        joinedEnd = close + 1
      }
    }
  }
  // The quotation spans are worked out first: a sentence stop is read against them, so a stop inside a quotation
  // that goes on (a small letter, conjunction, comma, another quotation mark or a citation marker follows) is
  // never taken for the end of the sentence around it.
  const spans = joined === undefined ? draftQuotations(text) : [joined, ...draftQuotations(text, joinedEnd)]
  const stops: number[] = []
  const ambiguous: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    if (quoteEndsSentence(text, i, spans, ambiguous)) stops.push(i)
  }
  const stopSet = new Set(stops)
  const markerEndToStart = new Map<number, number>()
  const markerStarts: number[] = []
  const markerSources: string[] = []
  const markerPattern = new RegExp(CITE_MARKER_SOURCE, 'g')
  for (let hit = markerPattern.exec(text); hit !== null; hit = markerPattern.exec(text)) {
    if (hit[0].length === 0) { markerPattern.lastIndex += 1; continue }
    markerEndToStart.set(hit.index + hit[0].length, hit.index)
    markerStarts.push(hit.index)
    markerSources.push(`${hit[1] ?? ''}#${hit[2] ?? ''}`)
  }
  // A quotation with a citation marker directly after it is paired with that marker's passage. Recorded once,
  // with a cursor over both ordered lists.
  let markerCursor = 0
  for (const span of spans) {
    while (markerCursor < markerStarts.length && (markerStarts[markerCursor] as number) < span.end) markerCursor += 1
    const nextMarker = markerStarts[markerCursor]
    if (nextMarker !== undefined && /^[\s.,;:!?\u0964\u0965]*$/u.test(text.slice(span.end, nextMarker))) {
      span.followedByMarker = true
      span.followedBySource = markerSources[markerCursor]
    }
  }
  // A short form before a capital letter may have ended the sentence: a quotation before it and a citation after it
  // stand in different sentences then, so a difference is a doubt, never a finding against the quotation. Each
  // boundary uses ordered lookups over the stops, markers and spans, never a scan of all of them.
  for (const boundary of ambiguous) {
    const from = lastStopBefore(stops, boundary) + 1
    const next = firstStopFrom(stops, boundary)
    const to = next < 0 ? text.length : next + 1
    const markerStartsAt = firstStopFrom(markerStarts, boundary + 1)
    if (markerStartsAt < 0 || markerStartsAt >= to) continue
    let spanIndex = firstSpanEndingAfter(spans, from)
    while (spanIndex < spans.length) {
      const span = spans[spanIndex] as DraftQuotation
      if (span.end > boundary) break
      if (span.start < to) span.doubt = true
      spanIndex += 1
    }
  }
  const sentenceFor = (at: number): { from: number; to: number } => {
    const position = Math.max(0, Math.min(at, text.length))
    let pos = position
    for (;;) {
      let before = pos
      // The spaces quotation.ts skips, and no others: the sentence compared is the sentence the panel shows.
      while (before > 0 && /[ \t]/.test(text.charAt(before - 1))) before -= 1
      const earlier = markerEndToStart.get(before)
      if (earlier !== undefined) { pos = earlier; continue }
      let probe = before - 1
      while (probe > 0 && /["'\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u201F\u00AB\u00BB]/.test(text.charAt(probe))) probe -= 1
      if (probe >= 0 && stopSet.has(probe)) {
        return { from: lastStopBefore(stops, probe) + 1, to: probe + 1 }
      }
      break
    }
    const previous = lastStopBefore(stops, position)
    const next = firstStopFrom(stops, position)
    return { from: previous + 1, to: next < 0 ? text.length : next + 1 }
  }
  return { spans, sentenceFor }
}

/** Every quotation of the sentence the marker belongs to. A quotation over two sentences overlaps it and is kept; one
 *  that ended with the sentence before reaches in with its closing mark alone and belongs to that sentence. */
export const quotationCandidates = (index: DraftQuotationIndex, markerStart: number): DraftQuotation[] => {
  const { from, to } = index.sentenceFor(markerStart)
  return index.spans.filter((span) => span.end > from && span.start < to
    && (span.start >= from || span.fromEarlierParagraph === true || hasLetterOrDigit(span.text.slice(from - span.start))))
}

/** The quotations of the paragraph that stand in no cited sentence, for the one marker that answers for them: the next
 *  one after the quotation, or else the last one before it. Where a sentence ends is read from punctuation and can be
 *  read wrongly, so such a quotation is never passed over in silence: one that is not in the passage is a doubt.
 *  Pass only markers whose judgment is in the register: another marker has no row to show the doubt on. */
export const looseQuotations = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): DraftQuotation[] => {
  const here = markers.filter((marker) => marker.paragraphId === self.paragraphId).sort((a, b) => a.start - b.start)
  if (here.length === 0) return []
  const covered = new Set<DraftQuotation>()
  for (const marker of here) for (const span of quotationCandidates(index, marker.start)) covered.add(span)
  return index.spans.filter((span) => {
    if (covered.has(span)) return false
    const answers = here.find((marker) => marker.start >= span.end) ?? here[here.length - 1]
    return answers !== undefined && answers.key === self.key
  })
}

/** Every marker of this paragraph that stands in the same sentence as this one, including itself. */
export const sameSentenceMarkers = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): CiteOccurrence[] => {
  const mine = index.sentenceFor(self.start)
  return markers.filter((other) => {
    if (other.paragraphId !== self.paragraphId) return false
    const theirs = index.sentenceFor(other.start)
    return mine.from < theirs.to && theirs.from < mine.to
  })
}

/** True when another citation marker of a different source stands in the same sentence as this one. */
export const otherSourceBeside = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): boolean => {
  const mineSource = `${self.authorityId}#${self.passageId}`
  return sameSentenceMarkers(index, markers, self).some((other) =>
    other.key !== self.key && `${other.authorityId}#${other.passageId}` !== mineSource)
}

export interface QuotationVerdict {
  quotation: QuotationCheck
  firstDifferenceAt: number | null
  doubt: boolean
  failed: DraftQuotation[]
}

// A comma, full stop or danda inside a draft's closing mark belongs to the draft's sentence, not to the quoted words:
// it never blocks a right quotation. A single-quoted term of art inside a quotation is a mark, not a word: when the
// comparison fails with those marks, it is tried again without them, and a wrong word still fails.
const withoutTrailingStop = (inner: string): string => inner.replace(/[.,।]\s*$/u, '')
const withoutSingleQuoteDelimiters = (value: string): string => {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const char = value.charAt(i)
    if (char === "'" || char === '\u2018' || char === '\u2019') {
      const before = i > 0 ? value.charAt(i - 1) : ''
      const after = i + 1 < value.length ? value.charAt(i + 1) : ''
      if (!(isWordish(before) && isWordish(after))) continue
    }
    out += char
  }
  return out
}

const compareQuotedWords = (compare: (quote: string, source: string) => QuotationComparison, inner: string,
  passageText: string): QuotationComparison => {
  const words = withoutTrailingStop(inner)
  const direct = compare(words, passageText)
  if (direct.exact) return direct
  const bare = withoutSingleQuoteDelimiters(words)
  if (bare !== words) {
    const relaxed = compare(bare, passageText)
    if (relaxed.exact) return relaxed
  }
  return direct
}

/** Compares every candidate quotation with every marked passage of its sentence. One match passes. When every
 *  passage could be read and none matches, the difference is a definite finding. A passage that could not be read,
 *  or a quotation whose attachment is unclear, leaves a doubt the advocate must confirm. */
export const evaluateQuotations = (
  candidates: readonly DraftQuotation[], passageText: string | readonly (string | null)[],
  _otherSource: boolean, compare: (quote: string, source: string) => QuotationComparison,
  loose: readonly DraftQuotation[] = [], sourceIds: readonly string[] = [],
): QuotationVerdict => {
  const sources = typeof passageText === 'string' ? [passageText] : passageText
  const readable = sources.filter((text): text is string => text !== null)
  const missingSource = readable.length === 0 || readable.length < sources.length
  const matchAny = (inner: string): QuotationComparison => {
    let firstFailure: QuotationComparison | null = null
    for (const source of readable) {
      const compared = compareQuotedWords(compare, inner, source)
      if (compared.exact) return compared
      if (firstFailure === null) firstFailure = compared
    }
    return firstFailure ?? { exact: false, firstDifferenceAt: 0 }
  }
  // A quotation with a citation marker directly after it belongs to that marker's passage, whatever the number of
  // marks in the sentence: it is compared with that passage first. Found only in another passage of the sentence it
  // is a doubt; found in none (all passages readable) it is a definite finding. Only a quotation with no marker
  // directly after it may match any passage of the sentence.
  const paired = sourceIds.length === 0 && candidates.length > 1 && candidates.length === sources.length
    && candidates.every((candidate) => candidate.followedByMarker === true)
  const matchPaired = (index: number, inner: string): { compared: QuotationComparison; inOther: boolean } => {
    const own = sources[index]
    if (own !== undefined && own !== null) {
      const ownCompared = compareQuotedWords(compare, inner, own)
      if (ownCompared.exact) return { compared: ownCompared, inOther: false }
      for (const source of readable) {
        if (compareQuotedWords(compare, inner, source).exact) return { compared: ownCompared, inOther: true }
      }
      return { compared: ownCompared, inOther: false }
    }
    // Its own passage could not be read: words found only in another passage are a doubt, never exact.
    const foundElsewhere = matchAny(inner)
    return { compared: { ...foundElsewhere, exact: false }, inOther: true }
  }
  const matchOwn = (ownIndex: number, inner: string): { compared: QuotationComparison; inOther: boolean } => {
    const own = sources[ownIndex]
    if (own !== undefined && own !== null) {
      const ownCompared = compareQuotedWords(compare, inner, own)
      if (ownCompared.exact) return { compared: ownCompared, inOther: false }
      for (const source of readable) {
        if (compareQuotedWords(compare, inner, source).exact) return { compared: ownCompared, inOther: true }
      }
      return { compared: ownCompared, inOther: false }
    }
    // Its own passage could not be read: words found only in another passage are a doubt, never exact.
    const foundElsewhere = matchAny(inner)
    return { compared: { ...foundElsewhere, exact: false }, inOther: true }
  }
  const unsure = loose.filter((quote) => quote.orphan === true || quote.unclosed === true || !matchAny(quote.inner).exact)
  if (candidates.length === 0) {
    return unsure.length > 0 ? { quotation: 'not_checked', firstDifferenceAt: null, doubt: true, failed: unsure }
      : { quotation: 'not_applicable', firstDifferenceAt: null, doubt: false, failed: [] }
  }
  const failed: DraftQuotation[] = []
  let firstDifferenceAt: number | null = null
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
    const candidate = candidates[candidateIndex] as DraftQuotation
    if (candidate.orphan === true) {
      unsure.push(candidate)
      continue
    }
    if (candidate.unclosed === true) {
      // An opening mark with no closing mark here may be closed by the paragraph that follows: a doubt, not a block.
      unsure.push(candidate)
      continue
    }
    const ownIndex = candidate.followedBySource === undefined || sourceIds.length === 0
      ? -1 : sourceIds.indexOf(candidate.followedBySource)
    const result = ownIndex >= 0 ? matchOwn(ownIndex, candidate.inner)
      : paired ? matchPaired(candidateIndex, candidate.inner)
        : { compared: matchAny(candidate.inner), inOther: false }
    if (!result.compared.exact) {
      if (result.inOther || candidate.doubt === true || missingSource) {
        unsure.push(candidate)
        continue
      }
      failed.push(candidate)
      if (firstDifferenceAt === null) firstDifferenceAt = result.compared.firstDifferenceAt
    }
  }
  if (failed.length === 0) {
    return unsure.length > 0 ? { quotation: 'not_checked', firstDifferenceAt: null, doubt: true, failed: unsure }
      : { quotation: 'exact', firstDifferenceAt: null, doubt: false, failed: [] }
  }
  return { quotation: 'differs', firstDifferenceAt, doubt: false, failed }
}

export const quotationDoubtKey = 'quotationDoubt'
/** True on a row whose quotation belongs to no single source of the sentence: a doubt, not a definite finding. */
export const quotationDoubtOf = (check: unknown): boolean =>
  typeof check === 'object' && check !== null && (check as Record<string, unknown>)[quotationDoubtKey] === true

/** The canonical text of one quotation's words, used only to match a stored finding to the same quotation. */
export const canonicalQuotationText = (inner: string): string => normalizeForQuote(inner)

// The last definite quotation finding travels in the draft body as an extension field, the way pageSettings and
// 'pdf-filing' do: parseMatterBody keeps a key it does not name, and the body goes to the backup and back. Only the
// passage id, the authority id, the digest of the quoted words and the place they differ are kept, never judgment text.
export const QUOTATION_FINDINGS_KEY = 'citationQuotationFindings'

export interface QuotationFindingRecord {
  authorityId: string
  passageId: string
  quotationHash: string
  firstDifferenceAt: number | null
}

const HASH64 = /^[0-9a-f]{64}$/
const MAX_STORED_FINDINGS = 1000

export const readQuotationFindings = (body: unknown): QuotationFindingRecord[] => {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return []
  const raw = (body as Record<string, unknown>)[QUOTATION_FINDINGS_KEY]
  if (!Array.isArray(raw)) return []
  const kept: QuotationFindingRecord[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const entry = item as Record<string, unknown>
    const authorityId = entry.authorityId
    const passageId = entry.passageId
    const quotationHash = entry.quotationHash
    const first = entry.firstDifferenceAt
    if (typeof authorityId !== 'string' || authorityId.trim() === '' || authorityId.length > 1024) continue
    if (typeof passageId !== 'string' || passageId.trim() === '' || passageId.length > 1024) continue
    if (typeof quotationHash !== 'string' || !HASH64.test(quotationHash)) continue
    if (!(first === null || (typeof first === 'number' && Number.isSafeInteger(first) && first >= 0))) continue
    const key = `${authorityId}\u0000${passageId}\u0000${quotationHash}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push({ authorityId, passageId, quotationHash, firstDifferenceAt: first })
    if (kept.length >= MAX_STORED_FINDINGS) break
  }
  return kept
}

const orderedFindings = (findings: readonly QuotationFindingRecord[]): QuotationFindingRecord[] => {
  const seen = new Set<string>()
  const unique: QuotationFindingRecord[] = []
  for (const finding of findings) {
    const key = `${finding.authorityId}\u0000${finding.passageId}\u0000${finding.quotationHash}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push({ ...finding })
  }
  return unique.sort((a, b) => a.authorityId.localeCompare(b.authorityId) || a.passageId.localeCompare(b.passageId)
    || a.quotationHash.localeCompare(b.quotationHash))
}

export const sameQuotationFindings = (a: readonly QuotationFindingRecord[], b: readonly QuotationFindingRecord[]): boolean =>
  JSON.stringify(orderedFindings(a)) === JSON.stringify(orderedFindings(b))

/** Writes the findings as the body's extension field, or removes it when none stands; the body is not mutated. */
export const withQuotationFindings = <T extends object>(body: T, findings: readonly QuotationFindingRecord[]): T => {
  const copy = { ...(body as Record<string, unknown>) }
  const ordered = orderedFindings(findings)
  if (ordered.length === 0) delete copy[QUOTATION_FINDINGS_KEY]
  else copy[QUOTATION_FINDINGS_KEY] = ordered
  return copy as T
}

// A confirmation is current while every id (including ikDocId) and all three hashes still match. There is no
// session or time expiry: age alone never lapses a confirmation.
export const confirmationState: ConfirmationStateFn = (confirmation, current) => {
  if (confirmation === undefined) return 'missing';
  for (const field of FINGERPRINT_FIELDS) {
    if (confirmation[field] !== current[field]) return 'lapsed';
  }
  return 'current';
};

// The gate walks the source occurrences, not the checks: an occurrence with no check yet still blocks, so an
// empty check list can never open the gate. Support is advisory and does not block. A confirmed occurrence whose
// passage has changed lapses, and one whose passage could not be read this session blocks until it is read again.
export const downloadGate: DownloadGateFn = (checks, states, unlistedRemaining, occurrences) => {
  const checked = new Map<string, CitationCheck>();
  for (const check of checks) checked.set(check.occurrence.key, check);
  const blocking: DownloadGate['blocking'] = [];
  for (const occurrence of occurrences) {
    const check = checked.get(occurrence.key);
    const state: ConfirmationState | undefined = states.get(occurrence.key);
    const reason = blockReason(check, state);
    if (reason !== null) blocking.push({ key: occurrence.key, reason });
  }
  return { allowed: blocking.length === 0 && unlistedRemaining === 0, blocking, unlisted: unlistedRemaining };
};

// A definite finding is a fact about the citation itself, never a doubt: the passage is not there, the
// words differ, the judgment is missing or its details differ. No confirmation of any age can cover it.
export const definiteFinding = (check: CitationCheck): boolean =>
  check.identity === 'not_found' || check.identity === 'details_differ'
  || check.quotation === 'differs' || check.passageStatus === 'not_found' || check.passageStatus === 'changed';

function blockReason(check: CitationCheck | undefined, state: ConfirmationState | undefined): DownloadGate['blocking'][number]['reason'] | null {
  if (check === undefined || check.identity === 'not_checked') return 'missing';
  // A definite finding blocks before any confirmation is read: a stored confirmation never opens the gate over it.
  if (check.identity === 'not_found' || check.passageStatus === 'not_found') return 'not_found';
  if (check.passageStatus === 'changed') return 'lapsed';
  if (check.identity === 'details_differ' || check.quotation === 'differs') return 'not_found';
  if (state === undefined || state === 'missing') return 'missing';
  if (state === 'lapsed') return 'lapsed';
  if (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed') return 'lookup_failed';
  // The confirmed passage no longer matches its stored digest: the confirmation lapses and the download waits for a
  // fresh confirmation, whatever state the caller passed in.
  return null;
}
