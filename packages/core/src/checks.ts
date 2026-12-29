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
import { sentenceEndsAt } from './sentences';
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
  const heldCourt = fieldKey(claimed.court) !== '';
  const heldDate = fieldKey(claimed.date) !== '';
  // A court or date the search hit did not carry is a detail not known yet, never a difference: a lookup by id
  // fills it, and there is no place to type the missing value in. A value the advocate has, and which differs,
  // still differs.
  if (heldCourt && !sameField(claimed.court, meta.court)) differs.court = true;
  if (heldDate && !sameField(claimed.date, meta.date)) differs.date = true;
  // A judgment held by title only cannot be told apart from another judgment of the same title: the advocate must
  // confirm which one it is, so the details of the lookup are put to them instead of passing as found.
  const titleOnly = fieldKey(claimed.title) !== '' && wanted === '' && !heldCourt && !heldDate;
  if (titleOnly && sameField(claimed.title, meta.title)) {
    differs.citation = true;
    differs.court = true;
    differs.date = true;
  }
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
  if (check.identity === 'not_found') return 'not_found';
  // A confirmed passage that can no longer be located in the judgment is not_found too: the citation is not shown as
  // found, whatever the confirmation says, even before the judgment itself has been checked.
  if (check.passageStatus === 'not_found') return 'not_found';
  if (check.passageStatus === 'changed') return 'found_details_differ';
  if (check.identity === 'not_checked' && check.quotation !== 'differs') return 'not_checked';
  if (check.support === 'unsupported') return 'found_passage_unsupported';
  if (check.identity === 'details_differ' || check.quotation === 'differs') {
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
// A citation marker may carry spaces around its parts, the spacing the quotation reader accepts; the same marker is
// taken out of a quotation's words here so the words on either side are kept apart.
const QUOTE_CITE_MARKER = /\{\{\s*cite\s*:\s*[A-Za-z0-9_-]+\s*#\s*[A-Za-z0-9_-]+\s*\}\}/g;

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
    .replace(/\s+([.,;:!?\u0964\u0965])/g, '$1')
    .trim();
};

// SHA-256 over the UTF-8 bytes, lowercase hex. WebCrypto, so the same call works in the browser and in tests.
export const sha256Hex: Sha256HexFn = async (text) => {
  const subtle = typeof crypto === 'undefined' ? undefined : crypto.subtle;
  if (subtle === undefined) throw new Error('WebCrypto is not available in this context.');
  const bytes = new TextEncoder().encode(text);
  const digest = await subtle.digest('SHA-256', bytes);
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
  /** The quotation rests only on an added mark pair (< >, &quot; or backticks), never on an old quotation mark. */
  addedMark?: boolean
}

type QuoteKind = 'double-straight' | 'double-curly' | 'double-low' | 'single-straight' | 'single-curly'
  | 'single-low' | 'guillemet' | 'angle' | 'html-quote' | 'backtick-single' | 'backtick-double'

const QUOTE_KINDS: readonly QuoteKind[] = ['double-straight', 'double-curly', 'double-low', 'guillemet',
  'single-straight', 'single-curly', 'single-low']
const SINGLE_KINDS: ReadonlySet<QuoteKind> = new Set(['single-straight', 'single-curly', 'single-low'])
const WORDISH = /[\p{L}\p{M}\p{N}]/u
const isWordish = (char: string | undefined): boolean => char !== undefined && WORDISH.test(char)
const hasLetterOrDigit = (value: string): boolean => /[\p{L}\p{N}]/u.test(value)
const NON_ASCII_WORD = /[\p{L}\p{N}]/u
const isQuoteLetterOrDigit = (cp: number, char: string): boolean =>
  (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)
  || (cp > 127 && NON_ASCII_WORD.test(char))
// Counts the same words in a range without slicing the text, stopping once `limit` words are found (R7).
const quoteWordsUpTo = (text: string, from: number, to: number, limit: number): number => {
  let count = 0
  let inWord = false
  const counting = quotationIndexVisits.enabled
  for (let at = from; at < to;) {
    if (counting) quotationIndexVisits.steps += 1
    const cp = text.codePointAt(at) as number
    const width = cp > 0xFFFF ? 2 : 1
    at += width
    const char = width === 1 ? text.charAt(at - 1) : String.fromCodePoint(cp)
    const isSpace = cp === 32 || (cp >= 9 && cp <= 13) || (cp > 127 && /\s/u.test(char))
    const isBreak = isSpace || cp === 0x2026 || cp === 0x2013 || cp === 0x2014
      || (cp === 46 && at < to && text.charCodeAt(at) === 46)
    if (isBreak) {
      if (inWord) {
        count += 1
        inWord = false
        if (count >= limit) return count
      }
      continue
    }
    if (isQuoteLetterOrDigit(cp, char)) inWord = true
  }
  return inWord ? count + 1 : count
}
const quoteWordCount = (value: string): number =>
  quoteWordsUpTo(value, 0, value.length, Number.MAX_SAFE_INTEGER)
const isDigitChar = (char: string): boolean => char >= '0' && char <= '9'

const CITE_MARKER_AT = new RegExp('^' + CITE_MARKER_SOURCE)

// A single quote mark after a word ending in s and before a space closes the quotation when a citation marker or
// the sentence end follows it (bug 46: 'the parties' {{cite:a1#p1}} and 'required' {{cite:a2#p1}} is two quotations
// and not one), and when it closes an open quotation before a lower-case word, a bracket or "and" (scan 6 M1).
// Otherwise it is the possessive apostrophe of "the landlords' rights".
const singleQuoteClosesAfter = (text: string, i: number): boolean => {
  let at = i + 1
  while (at < text.length && /\s/u.test(text.charAt(at))) at += 1
  if (at >= text.length) return true
  // A citation marker is short: a bounded slice keeps the look-ahead linear over a long paragraph.
  if (text.startsWith('{{', at) && CITE_MARKER_AT.test(text.slice(at, at + 200))) return true
  if (sentenceEndsAt(text, at)) return true
  return !apostropheReadsAsPossessive(text, i)
}

const isSingleQuoteMark = (char: string): boolean =>
  char === "'" || char === '\u2018' || char === '\u2019' || char === '\u201A'

// "'15 days'" quotes a period or a sum, where "'24 the Court" writes a year short.
const FIGURE_WITH_UNIT = /^[0-9]+\s+(?:hours?|days?|weeks?|months?|years?|rupees|lakhs?|crores?|per\s*cent)(?!\p{L})/iu

// A mark that is certainly an apostrophe, not a quotation mark: inside a word, in "Ltd.'s" and before a decade
// ("'90s"). A mark after s before a space is the ambiguous case this file is deciding.
const certainApostropheAt = (text: string, j: number): boolean => {
  const prev = text.charAt(j - 1)
  const next = text.charAt(j + 1)
  if (isWordish(prev) && isWordish(next)) return true
  if ((prev === '.' || prev === ')' || prev === ']') && next === 's' && !isWordish(text.charAt(j + 2))) return true
  return isDigitChar(next) && isDigitChar(text.charAt(j + 2)) && !FIGURE_WITH_UNIT.test(text.slice(j + 1, j + 24))
}

const wordsBetween = (text: string, from: number, to: number): number =>
  text.slice(from + 1, to).split(/\s+/u).filter((word) => word !== '').length

// Scan 6 M1: a mark after s before a space is possessive when the words after it run on to a later closing mark
// ("tenants' rights" inside a quotation), and also when no single mark follows in the same sentence (an unclosed
// quotation, bug 28 F1). It closes its quotation when the next single mark in the sentence opens a new quotation:
// the mark stands after a lower-case word, a bracket or "and" before that next quotation.
const apostropheReadsAsPossessive = (text: string, i: number): boolean => {
  // Read backwards, so a closing mark is met before the mark that opened its quotation: that pair is already closed.
  let open = 0
  let closers = 0
  let openedAt = -1
  for (let j = i - 1; j >= 0 && j >= i - 4000; j -= 1) {
    const char = text.charAt(j)
    if ((char === '.' || /[!?\u0964\u0965]/u.test(char)) && sentenceEndsAt(text, j)) break
    if (!isSingleQuoteMark(char) || certainApostropheAt(text, j)) continue
    const prev = text.charAt(j - 1)
    const wordPrev = isWordish(prev)
    const wordNext = isWordish(text.charAt(j + 1))
    if (wordPrev && wordNext) continue
    if ((prev === 's' || prev === 'S') && /\s/u.test(text.charAt(j + 1))) {
      if (closesBeforeContinuation(text, j)) closers += 1
      continue
    }
    if (!wordPrev && wordNext) {
      if (closers > 0) closers -= 1
      else {
        open += 1
        if (openedAt < 0) openedAt = j
      }
    } else if (wordPrev && !wordNext) closers += 1
  }
  if (open <= 0) return true
  for (let k = i + 1; k < text.length; k += 1) {
    const char = text.charAt(k)
    if ((char === '.' || /[!?\u0964\u0965]/u.test(char)) && sentenceEndsAt(text, k)) {
      // "...the claims of the tenants' under the Act are barred.'": a mark right after the stop is the closing one,
      // so the earlier mark is a possessive inside the quotation, even when no later possessive was seen.
      if (isSingleQuoteMark(text.charAt(k + 1))) return true
      return !closesBeforeContinuation(text, i)
    }
    if (!isSingleQuoteMark(char) || certainApostropheAt(text, k)) continue
    const prev = text.charAt(k - 1)
    if ((prev === 's' || prev === 'S') && /\s/u.test(text.charAt(k + 1))) {
      // Scan 6 46d LOW: a later possessive after s ("the landlords' and the tenants' claims") shows the first mark
      // is a possessive too, not the closing quote. Only for a phrase that short: after a quoted clause ("'the order
      // binds the parties' and the tenants' claims") the first mark did close it, unless a closing mark still follows.
      if (!closesBeforeContinuation(text, k) && wordsBetween(text, openedAt, i) < 4) return true
      continue
    }
    const wordPrev = isWordish(prev)
    const wordNext = isWordish(text.charAt(k + 1))
    if (wordPrev && wordNext) continue
    return wordPrev && !wordNext
  }
  return !closesBeforeContinuation(text, i)
}

// Scan 6 46c M1 and 46d M1: with no later single quote in the sentence, a single quote after s closes its
// quotation when what follows is a continuation (a bracket, a dash, a new opening quote or a lower-case word that
// carries the sentence on: prepositions, conjunctions, pronouns, auxiliaries and common verbs such as "before",
// "without", "under", "unless", "after", "while", "when", "since", "because", "against" or "during"); before a
// noun ("tenants' rights") it stays the possessive apostrophe. A verb that is also a noun after a possessive
// ("tenants' notes", "records", "needs") is left out, as is a word like "own" or "other".
const CONTINUATION_AFTER_QUOTE: ReadonlySet<string> = new Set([
  'a', 'about', 'above', 'across', 'after', 'again', 'against', 'ago', 'all', 'along', 'already', 'also', 'although',
  'among', 'amongst', 'an', 'and', 'another', 'any', 'are', 'around', 'as', 'at', 'away', 'be', 'because',
  'been', 'before', 'behind', 'below', 'beneath', 'beside', 'besides', 'between', 'beyond', 'both', 'but', 'by', 'can',
  'could', 'despite', 'did', 'do', 'does', 'down', 'during', 'each', 'either', 'else', 'even', 'ever', 'every',
  'except', 'for', 'from', 'had', 'has', 'have', 'he', 'her', 'here', 'hers', 'herself', 'him',
  'himself', 'his', 'how', 'however', 'if', 'in', 'inside', 'into', 'is', 'it', 'its', 'itself', 'just', 'later',
  'less', 'like', 'may', 'me', 'might', 'more', 'most', 'much', 'must', 'my', 'myself', 'near', 'neither',
  'never', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'onto', 'or', 'our', 'ours',
  'ourselves', 'out', 'outside', 'over', 'per', 'perhaps', 'rather', 'same', 'she', 'should', 'since',
  'so', 'some', 'still', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there',
  'these', 'they', 'this', 'those', 'though', 'through', 'throughout', 'till', 'to', 'too', 'toward', 'towards',
  'under', 'underneath', 'unless', 'until', 'up', 'upon', 'us', 'very', 'via', 'was', 'we', 'were', 'what',
  'whatever', 'when', 'whenever', 'where', 'whereas', 'wherever', 'whether', 'which', 'while', 'who', 'whom', 'whose',
  'why', 'will', 'with', 'within', 'without', 'would', 'yet', 'you', 'your', 'yours', 'yourself', 'yourselves',
  'said', 'says', 'held', 'read', 'stated', 'provides', 'provided', 'applies', 'applied',
  'meant', 'stands', 'stood', 'follows', 'followed', 'remains', 'remained', 'becomes', 'became', 'come',
  'comes', 'go', 'goes', 'give', 'gives', 'gave', 'take', 'takes', 'took', 'make', 'makes', 'made',
  'used', 'needed', 'showed', 'found', 'called',
  'refer', 'refers', 'referred', 'relate', 'relates', 'arise', 'arises', 'carry',
  'carries', 'contain', 'contains', 'include', 'includes', 'require', 'requires', 'required', 'permit', 'permits',
  'prohibit', 'prohibits', 'submit', 'submits', 'submitted', 'argue', 'argues', 'argued', 'contend', 'contends',
  'plead', 'pleads', 'pleaded', 'allege', 'alleges', 'alleged', 'observe', 'observes', 'observed',
  'noted', 'recorded', 'recite', 'recites', 'mentioned', 'declare',
  'declares', 'declared', 'treat', 'treats', 'describe', 'describes', 'define', 'defines', 'prescribe', 'prescribes',
  'impose', 'imposes', 'reject', 'rejects', 'dismiss', 'dismisses', 'accept', 'accepts', 'admit',
  'admits', 'deny', 'denies', 'prove', 'proves', 'establish', 'establishes', 'contradict',
  'contradicts', 'vary', 'varies', 'differ', 'differs', 'affect', 'affects', 'govern', 'governs',
  'extend', 'extends', 'restrict', 'restricts', 'means', 'holds', 'finds', 'reads', 'shows', 'covers', 'falls',
])

// Words that are a verb after a closed quotation ("'binds the parties' means that both are liable") and a noun or an
// adjective after a possessive ("the tenants' notes"). They carry the sentence on only before one of the words below.
const VERB_OR_NOUN_AFTER_QUOTE: ReadonlySet<string> = new Set([
  'notes', 'note', 'record', 'records', 'states', 'uses', 'use', 'needs', 'need', 'show', 'find',
  'calls', 'call', 'deal', 'deals', 'fall', 'change', 'changes', 'limit', 'limits',
  'cover', 'support', 'supports', 'grant', 'grants', 'mention', 'mentions', 'own', 'further', 'many', 'few',
  'other', 'past', 'back',
])
const AFTER_A_VERB: ReadonlySet<string> = new Set([
  'that', 'the', 'a', 'an', 'this', 'these', 'those', 'no', 'not', 'only', 'any', 'every', 'both', 'how', 'what', 'when',
  'where', 'whether', 'why', 'it', 'them', 'him', 'her', 'us', 'its', 'their', 'his', 'our', 'to', 'for', 'within', 'under',
  'as', 'with', 'nothing', 'clearly', 'directly', 'up',
])

const closesBeforeContinuation = (text: string, i: number): boolean => {
  let at = i + 1
  while (at < text.length && /\s/u.test(text.charAt(at))) at += 1
  if (at >= text.length) return false
  const char = text.charAt(at)
  if (char === '(' || char === '[' || char === '\u2014' || char === '\u2013' || char === '-') return true
  if (char === "'" || char === '"' || char === '\u2018' || char === '\u201c') return true
  let end = at
  while (end < text.length && /\p{L}/u.test(text.charAt(end))) end += 1
  if (end === at) return false
  const word = text.slice(at, end).toLowerCase()
  if (CONTINUATION_AFTER_QUOTE.has(word)) return true
  if (!VERB_OR_NOUN_AFTER_QUOTE.has(word)) return false
  const next = /^\s+(\p{L}+)/u.exec(text.slice(end, end + 30))?.[1]
  return next !== undefined && AFTER_A_VERB.has(next.toLowerCase())
}

// An apostrophe, not a quotation mark: between two letters, after a word before a space when the word ends in s
// (landlords' rights) and no citation marker or sentence end follows it, in Ltd.'s and (2)'s, in hon'ble, and
// before a decade ('90s).
const isApostropheAt = (text: string, i: number): boolean => {
  const before = text.charAt(i - 1)
  const after = text.charAt(i + 1)
  if (isWordish(before) && isWordish(after)) return true
  if ((before === 's' || before === 'S') && /\s/u.test(after)) return !singleQuoteClosesAfter(text, i)
  if ((before === '.' || before === ')' || before === ']') && after === 's' && !isWordish(text.charAt(i + 2))) {
    return true
  }
  return false
}

// The one sentence-end rule lives in sentences.ts, shared with quotation.ts and selfCheck.ts.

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
    case 'angle': case 'html-quote': case 'backtick-single': case 'backtick-double': return false
  }
}

// The added pairs are more than one character (or one character that is often markup or a comparison sign), so they
// are paired once, up front, and only when they enclose a quotation of two or more words: `<` and `>` as comparison
// signs, a lone backtick, a backtick typed for an apostrophe and markup such as <b> stay ordinary text. A pair never
// crosses a sentence end, a line break, a citation marker or an old quotation mark, and never swallows one.
const ADDED_OPEN = 1
const ADDED_CLOSE = 2
const ADDED_COVERED = 3
const LINE_BREAK = /[\n\r\u2028\u2029]/
const SENTENCE_STOP_CHAR = /[.!?\u0964\u0965]/
const OLD_DOUBLE_QUOTE = /["\u201C\u201D\u201E\u00AB\u00BB]/
// What may stand right before an added closer: a letter, a digit or closing punctuation, never a space.
const CLOSER_FOLLOWS = /[\p{L}\p{M}\p{N}.,;:!?…)\]}'"»”’।॥]/u
const ANGLE_TAG_WORD = /^(?:input|br|span|div|p|b|i)(?![\p{L}\p{N}])/iu
const ANGLE_BLANK_WORD = /^(?:name|date|place|address|amount|number|insert)(?![\p{L}\p{N}])/iu
// A blank left to fill in (<full address of tenant>, <petitioner name>) is not a quotation, wherever the blank word
// stands among the words of the pair.
const BLANK_WORD = /(?:^|[^\p{L}\p{N}])(?:name|address|date|place|amount|number|age|insert|details)(?=$|[^\p{L}\p{N}])/iu

// "landlords` rights": a backtick after a plural s before a lower-case word is an apostrophe, never a closer.
const pluralBacktickApostrophe = (text: string, at: number): boolean => {
  const prev = text.charAt(at - 1)
  if (prev !== 's' && prev !== 'S') return false
  let k = at + 1
  if (k >= text.length || !/\s/u.test(text.charAt(k))) return false
  while (k < text.length && /\s/u.test(text.charAt(k))) k += 1
  return k < text.length && /\p{Ll}/u.test(text.charAt(k))
}

// True when `at` stands inside an old single quotation opened before it: a backtick opened there never closes on
// that quotation's own straight apostrophe, which would otherwise be taken away from it.
const insideOldSingleQuotation = (text: string, at: number, barrier: Uint8Array): boolean => {
  for (let k = at - 1; k >= 0; k -= 1) {
    if (barrier[k] !== 1) continue
    const char = text.charAt(k)
    if (!isSingleQuoteMark(char)) return false
    if (char === '\u2018' || char === '\u201A') return true
    if (char === '\u2019') return false
    if (isWordish(text.charAt(k - 1))) return false
    const d1 = text.charAt(k + 1)
    const d2 = text.charAt(k + 2)
    const d3 = text.charAt(k + 3)
    if (isDigitChar(d1) && isDigitChar(d2) && !isDigitChar(d3)) return false
    return true
  }
  return false
}

const addedMarkRoles = (text: string): { hints: Uint8Array; kinds: Map<number, QuoteKind>; pairs: Map<number, { close: number; closeLen: number }> } => {
  const n = text.length
  const hints = new Uint8Array(n)
  const kinds = new Map<number, QuoteKind>()
  const pairs = new Map<number, { close: number; closeLen: number }>()
  const cover = (from: number, to: number): void => {
    for (let k = from; k < to; k += 1) if (hints[k] === 0) hints[k] = ADDED_COVERED
  }
  const pair = (open: number, openLen: number, close: number, closeLen: number, kind: QuoteKind): void => {
    hints[open] = ADDED_OPEN
    kinds.set(open, kind)
    hints[close] = ADDED_CLOSE
    kinds.set(close, kind)
    pairs.set(open, { close, closeLen })
    cover(open + 1, open + openLen)
    cover(close + 1, close + closeLen)
  }
  // Barriers: nothing an added pair may cross. A sentence end, a line break, a citation marker and an old quotation
  // mark all stop a pair between its two marks, so an old quotation is never swallowed or changed by an added mark.
  const barrier = new Uint8Array(n)
  for (let i = 0; i < n; i += 1) {
    const char = text.charAt(i)
    if (LINE_BREAK.test(char)) barrier[i] = 1
    else if (SENTENCE_STOP_CHAR.test(char) && sentenceEndsAt(text, i)) barrier[i] = 1
    else if (OLD_DOUBLE_QUOTE.test(char)) barrier[i] = 1
    else if (isSingleQuoteMark(char) && !isApostropheAt(text, i)) barrier[i] = 1
  }
  const markerPattern = new RegExp(QUOTE_CITE_MARKER.source, 'g')
  for (let hit = markerPattern.exec(text); hit !== null; hit = markerPattern.exec(text)) {
    if (hit[0].length === 0) { markerPattern.lastIndex += 1; continue }
    for (let k = hit.index; k < hit.index + hit[0].length; k += 1) barrier[k] = 1
  }
  const nextBarrier = new Int32Array(n + 1)
  nextBarrier[n] = n
  let nextFree = n
  for (let i = n - 1; i >= 0; i -= 1) {
    if (barrier[i] === 1) nextFree = i
    nextBarrier[i] = nextFree
  }
  // Angle brackets: no word beside them, a word right after the opener and right before the closer, at least two
  // words inside, and nothing that looks like a tag, an attribute, a comparison sign, an address, an e-mail, a
  // number with a comparison sign or a blank to fill in (<name of the party>).
  const nextGt = new Int32Array(n + 1)
  nextGt[n] = n
  let gt = n
  for (let i = n - 1; i >= 0; i -= 1) {
    if (text.charAt(i) === '>') gt = i
    nextGt[i] = gt
  }
  for (let i = 0; i < n; i += 1) {
    if (text.charAt(i) !== '<') continue
    const prev = i > 0 ? text.charAt(i - 1) : ''
    const next = text.charAt(i + 1)
    if (i > 0 && isWordish(prev)) continue
    if (next === '' || /[\s<>=/!?]/.test(next)) continue
    const close = nextGt[i + 1] as number
    if (close >= n || close > (nextBarrier[i + 1] as number)) continue
    const inner = text.slice(i + 1, close)
    if (/[<>=]/.test(inner)) continue
    if (/^\s|\s$/.test(inner)) continue
    if (close + 1 < n && isWordish(text.charAt(close + 1))) continue
    if (/^\p{N}/u.test(inner) || /^(?:https?|www)/iu.test(inner)) continue
    if (ANGLE_TAG_WORD.test(inner) || ANGLE_BLANK_WORD.test(inner) || BLANK_WORD.test(inner)) continue
    if (inner.includes('@') || inner.includes('/')) continue
    if (!hasLetterOrDigit(inner) || quoteWordCount(inner) < 2) continue
    pair(i, 1, close, 1, 'angle')
    i = close
  }
  // HTML-escaped double quotes: the same context test as the straight mark, with at least two words between and no
  // barrier between them.
  const HTML_QUOTE = '&quot;'
  let pending = -1
  for (let at = text.indexOf(HTML_QUOTE); at >= 0; at = text.indexOf(HTML_QUOTE, at + HTML_QUOTE.length)) {
    const before = at > 0 ? text.charAt(at - 1) : ''
    const opensAfter = /[,:;)\u0964\u0965]/u.test(before) && hasLetterOrDigit(text.charAt(at + HTML_QUOTE.length))
    if (at === 0 || OPEN_CONTEXT.test(before) || opensAfter) {
      pending = at
    } else if (pending >= 0) {
      if (at <= (nextBarrier[pending + HTML_QUOTE.length] as number)) {
        const inner = text.slice(pending + HTML_QUOTE.length, at)
        if (hasLetterOrDigit(inner) && quoteWordCount(inner) >= 2 && !BLANK_WORD.test(inner)) pair(pending, HTML_QUOTE.length, at, HTML_QUOTE.length, 'html-quote')
      }
      pending = -1
    }
  }
  // Backticks: a single backtick closes with a backtick or a closing apostrophe, a doubled one with `` or ''. The
  // opener is never before a decade or a number and never after a word; a closer follows a letter, digit or closing
  // punctuation and never a space; a backtick after a plural s before a lower-case word is an apostrophe. The next
  // eligible closer of each kind is read once from right to left, so a long run of unclosed marks costs one pass.
  const nextTickClose = new Int32Array(n + 1)
  const nextAposClose = new Int32Array(n + 1)
  const nextDoubleClose = new Int32Array(n + 1)
  nextTickClose[n] = n
  nextAposClose[n] = n
  nextDoubleClose[n] = n
  let tickClose = n
  let aposClose = n
  let doubleClose = n
  for (let j = n - 1; j >= 0; j -= 1) {
    const char = text.charAt(j)
    const follows = j > 0 && CLOSER_FOLLOWS.test(text.charAt(j - 1))
    if (char === '`') {
      if (text.charAt(j + 1) === '`' && !isWordish(text.charAt(j + 2)) && follows) doubleClose = j
      if (text.charAt(j + 1) !== '`' && (j === 0 || text.charAt(j - 1) !== '`') && follows
        && !pluralBacktickApostrophe(text, j)) tickClose = j
    } else if (char === "'") {
      if (text.charAt(j + 1) === "'" && !isWordish(text.charAt(j + 2)) && follows) doubleClose = j
      if (!isApostropheAt(text, j) && !isWordish(text.charAt(j + 1)) && follows) aposClose = j
    }
    nextTickClose[j] = tickClose
    nextAposClose[j] = aposClose
    nextDoubleClose[j] = doubleClose
  }
  for (let i = 0; i < n;) {
    if (text.charAt(i) !== '`') { i += 1; continue }
    let run = 1
    while (i + run < n && text.charAt(i + run) === '`') run += 1
    const prev = i > 0 ? text.charAt(i - 1) : ''
    const next = text.charAt(i + run)
    if ((run !== 1 && run !== 2) || (i > 0 && isWordish(prev)) || next === '' || /\s/.test(next)
      || /\p{N}/u.test(next)) { i += run; continue }
    const limit = nextBarrier[i + run] as number
    let close = -1
    if (run === 2) {
      const candidate = nextDoubleClose[i + 2] as number
      if (candidate < n && candidate <= limit) close = candidate
    } else {
      const tick = nextTickClose[i + 1] as number
      const apos = nextAposClose[i + 1] as number
      const candidate = apos < tick && insideOldSingleQuotation(text, i, barrier) ? tick : Math.min(tick, apos)
      if (candidate < n && candidate <= limit) close = candidate
    }
    if (close < 0) { i += run; continue }
    const inner = text.slice(i + run, close)
    if (!hasLetterOrDigit(inner) || quoteWordCount(inner) < 2 || BLANK_WORD.test(inner)) { i += run; continue }
    const closeLen = run === 2 ? 2 : 1
    pair(i, run, close, closeLen, run === 2 ? 'backtick-double' : 'backtick-single')
    i = close + closeLen
  }
  return { hints, kinds, pairs }
}

const OPEN_CONTEXT = /[\s([{\u201C\u2018\u00AB\u2014\u2013-]/u
const ROLE_NONE = 0
const ROLE_APOSTROPHE = 1
const ROLE_YEAR = 2
const ROLE_OPENER = 3
const ROLE_CLOSER = 4

const SINGLE_MARK = /['\u2018\u2019\u201A]/

const openerKindOf = (char: string): QuoteKind | null => {
  if (char === '"') return 'double-straight'
  if (char === '\u201C') return 'double-curly'
  if (char === '\u201E') return 'double-low'
  if (char === '\u00AB') return 'guillemet'
  if (char === "'") return 'single-straight'
  if (char === '\u2018') return 'single-curly'
  if (char === '\u201A') return 'single-low'
  return null
}

interface RightScan {
  roles: Uint8Array
  markKinds: Map<number, QuoteKind>
  markPairs: Map<number, { close: number; closeLen: number }>
  nextClose: Record<QuoteKind, Int32Array>
  nextMarker: Int32Array
  nextStop: Int32Array
  markerStarts: number[]
  markerSources: string[]
  markerEndToStart: Map<number, number>
}

/** Steps the quotation index takes over citation markers, quotation spans and every loop on its paths. Counting is
 *  off unless a test turns `enabled` on; while it is off no list is wrapped and no counter moves. While it is on a
 *  counted list is a Proxy, so reading one element costs a Proxy read. A test reads the counts to catch a rescan
 *  without depending on the clock; they never change a result. */
export const quotationIndexVisits = {
  enabled: false,
  markers: 0,
  spans: 0,
  steps: 0,
  reset(): void {
    quotationIndexVisits.enabled = false;
    quotationIndexVisits.markers = 0;
    quotationIndexVisits.spans = 0;
    quotationIndexVisits.steps = 0;
  },
};

/** Wraps a list so that reading one of its elements counts a step, only while a test has turned counting on. A
 *  rescan hidden in an array method such as findIndex then counts the steps it takes, and the list itself is
 *  unchanged. While counting is off the list is returned as it is, with no Proxy. */
const countedSteps = <T>(items: T[]): T[] => {
  if (!quotationIndexVisits.enabled) return items;
  return new Proxy(items, {
    get(target, key, receiver) {
      if (typeof key === 'string' && key.length > 0 && key.charCodeAt(0) >= 48 && key.charCodeAt(0) <= 57) {
        quotationIndexVisits.steps += 1;
      }
      return Reflect.get(target, key, receiver);
    },
  });
};

/** One pass from right to left: the next sentence stop, the next citation marker and the next closing mark of
 *  every family, plus the kind of every mark (apostrophe, year, opening, closing) settled once. */
const scanRightToLeft = (text: string): RightScan => {
  const counting = quotationIndexVisits.enabled
  const n = text.length
  const roles = new Uint8Array(n)
  const added = addedMarkRoles(text)
  const addedHints = added.hints
  const addedKinds = added.kinds
  const addedPairs = added.pairs
  const nextStop = new Int32Array(n + 1)
  const nextMarker = new Int32Array(n + 1)
  nextStop[n] = n
  nextMarker[n] = n
  const nextClose = {} as Record<QuoteKind, Int32Array>
  const lastClose = {} as Record<QuoteKind, number>
  let lastOpenSingle = n
  for (const kind of QUOTE_KINDS) {
    const array = new Int32Array(n + 1)
    array[n] = n
    nextClose[kind] = array
    lastClose[kind] = n
  }
  const markerStarts = countedSteps<number>([])
  const markerSources: string[] = []
  const markerEndToStart = new Map<number, number>()
  const markerPattern = new RegExp(CITE_MARKER_SOURCE, 'g')
  for (let hit = markerPattern.exec(text); hit !== null; hit = markerPattern.exec(text)) {
    if (hit[0].length === 0) { markerPattern.lastIndex += 1; continue }
    if (counting) quotationIndexVisits.markers += 1
    markerStarts.push(hit.index)
    markerSources.push(`${hit[1] ?? ''}#${hit[2] ?? ''}`)
    markerEndToStart.set(hit.index + hit[0].length, hit.index)
  }
  let lastStop = n
  let lastMarker = n
  let markerAt = markerStarts.length - 1
  for (let i = n - 1; i >= 0; i -= 1) {
    if (counting) quotationIndexVisits.steps += 1
    if (markerAt >= 0 && markerStarts[markerAt] === i) {
      lastMarker = i; markerAt -= 1
      if (counting) quotationIndexVisits.markers += 1
    }
    nextMarker[i] = lastMarker
    if (sentenceEndsAt(text, i)) lastStop = i
    nextStop[i] = lastStop
    const char = text.charAt(i)
    const hint = addedHints[i] as number
    let role = ROLE_NONE
    let openKind: QuoteKind | null = null
    if (hint === ADDED_COVERED) {
      // Part of a multi-character added mark: read only as a whole, never as a straight quote inside it.
    } else if (hint === ADDED_OPEN) {
      role = ROLE_OPENER
      openKind = addedKinds.get(i) ?? null
    } else if (hint === ADDED_CLOSE) {
      role = ROLE_CLOSER
    } else if (char === '"') {
      const before = i > 0 ? text.charAt(i - 1) : ''
      const opensAfterPunctuation = /[,:;)\u0964\u0965]/u.test(before) && hasLetterOrDigit(text.charAt(i + 1))
      if (i > 0 && !OPEN_CONTEXT.test(before) && !opensAfterPunctuation) role = ROLE_CLOSER
      else { role = ROLE_OPENER; openKind = 'double-straight' }
    } else if (char === '\u201C') {
      role = ROLE_OPENER; openKind = 'double-curly'
    } else if (char === '\u201E') {
      role = ROLE_OPENER; openKind = 'double-low'
    } else if (char === '\u00AB') {
      role = ROLE_OPENER; openKind = 'guillemet'
    } else if (char === '\u201D' || char === '\u00BB') {
      // A double closing mark is never an apostrophe (R3, finding 5).
      role = ROLE_CLOSER
    } else if (SINGLE_MARK.test(char)) {
      if (isApostropheAt(text, i)) role = ROLE_APOSTROPHE
      else if (char === '\u2019') role = ROLE_CLOSER
      else {
        const d1 = text.charAt(i + 1)
        const d2 = text.charAt(i + 2)
        const d3 = text.charAt(i + 3)
        const twoDigits = isDigitChar(d1) && isDigitChar(d2)
        const decade = twoDigits && d3 === 's' && !isWordish(text.charAt(i + 4))
        const kind = openerKindOf(char) as QuoteKind
        if (decade) role = ROLE_YEAR
        else if (twoDigits && !isDigitChar(d3)) {
          // R4 exception: a closing single mark later in the same sentence, with no other opening single mark
          // before it, makes this a quotation and not a year.
          const closing = lastClose[kind] as number
          const stop = nextStop[Math.min(i + 3, n)] as number
          const isYear = closing >= n || closing > stop || lastOpenSingle < closing
          if (char === "'" && isWordish(text.charAt(i - 1))) role = isYear ? ROLE_YEAR : ROLE_CLOSER
          else if (isYear) role = ROLE_YEAR
          else { role = ROLE_OPENER; openKind = kind }
        } else if (char === "'" && isWordish(text.charAt(i - 1))) {
          role = ROLE_CLOSER
        } else {
          role = ROLE_OPENER; openKind = kind
        }
      }
    }
    roles[i] = role
    if (role === ROLE_OPENER && openKind !== null && SINGLE_KINDS.has(openKind)) lastOpenSingle = i
    if (hint === 0) {
      const single = SINGLE_MARK.test(char)
      const apostrophe = single ? isApostropheAt(text, i) : false
      const closeable = single || char === '"' || char === '\u201D' || char === '\u00BB' || char === '\u201C'
      for (const kind of QUOTE_KINDS) {
        if (closeable && closesQuote(kind, text, i) && (!SINGLE_KINDS.has(kind) || !apostrophe)) lastClose[kind] = i
      }
    }
    for (const kind of QUOTE_KINDS) nextClose[kind]![i] = lastClose[kind] as number
  }
  return { roles, markKinds: addedKinds, markPairs: addedPairs, nextClose, nextMarker, nextStop, markerStarts,
    markerSources, markerEndToStart }
}

const draftQuotations = (text: string, scan: RightScan): DraftQuotation[] => {
  const counting = quotationIndexVisits.enabled
  const raw: DraftQuotation[] = []
  const spans = countedSteps(raw)
  const n = text.length
  let i = 0
  while (i < n) {
    if (counting) quotationIndexVisits.steps += 1
    const role = scan.roles[i]
    if (role === ROLE_OPENER) {
      const addedKind = scan.markKinds.get(i)
      const kind = addedKind ?? openerKindOf(text.charAt(i)) as QuoteKind
      const single = SINGLE_KINDS.has(kind)
      const openWidth = kind === 'html-quote' ? 6 : kind === 'backtick-double' ? 2 : 1
      const pair = addedKind === undefined ? undefined : scan.markPairs.get(i)
      const close = addedKind === undefined ? scan.nextClose[kind]![i + openWidth] as number : pair?.close ?? n
      if (close < n) {
        const closeWidth = addedKind === undefined ? 1 : pair?.closeLen ?? 1
        const inner = text.slice(i + openWidth, close)
        // A citation marker is code, not a word, so it never turns a one-word scare quote into a quotation to check.
        const content = inner.replace(QUOTE_CITE_MARKER, ' ')
        const words = quoteWordCount(content)
        // A scare-quoted single word is ordinary speech or a term of art (R7).
        if (content.trim() !== '' && hasLetterOrDigit(content) && words >= 2) {
          spans.push({ text: text.slice(i, close + closeWidth), inner, start: i, end: close + closeWidth, words, single, unclosed: false, addedMark: addedKind !== undefined })
        }
        i = close + closeWidth
        continue
      }
      // R2: an opening mark that never closes is taken up to the first citation marker or the end of its sentence.
      const start = i
      const stopAt = Math.min(scan.nextMarker[i + openWidth] as number, scan.nextStop[i + openWidth] as number)
      const words = quoteWordsUpTo(text, start + openWidth, stopAt, 2)
      if (words >= 2) {
        // The text and words are read on demand: an unclosed opener costs no copy of the rest of its sentence.
        spans.push({
          get text() { return text.slice(start, stopAt) },
          get inner() { return text.slice(start + openWidth, stopAt).trim() },
          start, end: stopAt, words, single, unclosed: true,
        })
      }
      i += 1
      continue
    }
    if (role === ROLE_CLOSER) {
      // R3: a closing mark with no opening mark is one doubt, and reading goes on after it.
      spans.push({ text: text.charAt(i), inner: '', start: i, end: i + 1, words: 0, single: false,
        unclosed: true, orphan: true })
    }
    i += 1
  }
  return raw
}

// What may follow a quotation's closing mark and end the sentence around it: a capital letter, a number, or after a
// citation marker any Hindi word but a joining one (Devanagari has no capitals). All else leaves the sentence going on:
// a small letter, a comma, semicolon, dash or bracket, another quotation, a citation marker. In doubt it goes on, so
// that no quotation is left out of the comparison.
const QUOTE_CONTINUATION_WORD = /^(?:\u0914\u0930|\u0924\u0925\u093e|\u090f\u0935\u0902|\u0935|\u0905\u0925\u0935\u093e|\u092f\u093e|\u0915\u093f\u0928\u094d\u0924\u0941|\u0915\u093f\u0902\u0924\u0941|\u092a\u0930\u0928\u094d\u0924\u0941|\u092a\u0930\u0902\u0924\u0941|\u0932\u0947\u0915\u093f\u0928|\u091c\u092c\u0915\u093f|\u092c\u0932\u094d\u0915\u093f|\u0905\u092a\u093f\u0924\u0941|\u092f\u093e\u0928\u0940|\u0905\u0930\u094d\u0925\u093e\u0924\u094d|\u0905\u0930\u094d\u0925\u093e\u0924|\u0924\u0924\u094d\u092a\u0936\u094d\u091a\u093e\u0924|\u0915\u094d\u092f\u094b\u0902\u0915\u093f|\u0905\u0924\u0903|\u0938\u093e\u0925|\u092e\u0917\u0930|\u091c\u094b|\u091c\u093f\u0938\u092e\u0947\u0902|\u0924\u093e\u0915\u093f)(?![\p{L}\p{M}])/u
// A quotation that opens behind another has its own sentence when the one before carries its own citation and the new
// one starts as a sentence: a capital letter in a script that has case, or in a caseless script (Hindi) a word that is
// not a joining word. Without that, it stays a quotation of the same sentence.
const quoteOpensSentenceAfterMarker = (text: string, at: number, addedMark = false): boolean => {
  if (addedMark ? /^[^\p{L}\p{N}]{1,8}\p{Lu}/u.test(text.slice(at, at + 12))
    : /^[^\p{L}\p{N}]{1,3}\p{Lu}/u.test(text.slice(at, at + 6))) return true
  const words = text.slice(at + 1, at + 200).replace(/^[^\p{L}\p{N}\p{M}]+/u, '')
  if (/^\p{Lo}/u.test(words)) return !QUOTE_CONTINUATION_WORD.test(words)
  return false
}

const quoteContinuesAfter = (text: string, from: number, roles: Uint8Array, afterMarker = false,
  markKinds?: ReadonlyMap<number, QuoteKind>): boolean => {
  let at = from
  let seenMarker = afterMarker
  const counting = quotationIndexVisits.enabled
  for (;;) {
    if (counting) quotationIndexVisits.steps += 1
    while (at < text.length && /[\s\u200b-\u200d\u2060]/u.test(text.charAt(at))) {
      if (counting) quotationIndexVisits.steps += 1
      at += 1
    }
    if (at >= text.length) return true
    if (roles[at] === ROLE_OPENER) {
      return !(seenMarker && quoteOpensSentenceAfterMarker(text, at, markKinds?.has(at) === true))
    }
    const rest = text.slice(at, at + 400).replace(/[\u200c\u200d]/g, '')
    const marker = CITE_MARKER_AT.exec(rest)
    if (marker !== null) {
      at += marker[0].length
      seenMarker = true
      continue
    }
    if (/^[\p{Lu}\p{N}]/u.test(rest)) return false
    if (/^\p{Lo}/u.test(rest)) return QUOTE_CONTINUATION_WORD.test(rest)
    return true
  }
}

const stopInsideQuotation = (spans: readonly DraftQuotation[], i: number, monotonic = true,
  widest: DraftQuotation | null = null): DraftQuotation | null => {
  if (!monotonic) {
    if (widest === null || !(widest.start < i)) return null
    const contentEnd = widest.unclosed === true ? widest.end : widest.end - 1
    return i < contentEnd ? widest : null
  }
  const at = firstSpanEndingAfter(spans, i)
  const span = spans[at]
  if (span === undefined) return null
  // An unclosed span may hold a later whole quotation: the last span that contains `i` wins.
  const contentEnd = span.unclosed === true ? span.end : span.end - 1
  if (!(span.start < i && i < contentEnd)) return null
  const counting = quotationIndexVisits.enabled
  for (let earlier = at - 1; earlier >= 0; earlier -= 1) {
    if (counting) quotationIndexVisits.steps += 1
    const other = spans[earlier] as DraftQuotation
    if (other.start >= i) continue
    if (other.end < i) break
    return other
  }
  return span
}

const quoteEndsSentence = (text: string, i: number, spans: readonly DraftQuotation[],
  monotonic: boolean, roles: Uint8Array, widest: DraftQuotation | null = null,
  markKinds?: ReadonlyMap<number, QuoteKind>): boolean => {
  if (!sentenceEndsAt(text, i)) return false
  const containing = stopInsideQuotation(spans, i, monotonic, widest)
  if (containing === null) return true
  // A stop inside a quotation never ends the sentence around it when the quotation goes on or the sentence does.
  const contentEnd = containing.unclosed === true ? containing.end : containing.end - 1
  if (/[^\s]/u.test(text.slice(i + 1, contentEnd))) return false
  return !quoteContinuesAfter(text, containing.end, roles, false, markKinds)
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
  const counting = quotationIndexVisits.enabled
  let low = 0
  let high = stops.length
  while (low < high) {
    if (counting) quotationIndexVisits.steps += 1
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

/** One pass over a paragraph: its quotations and the sentence boundaries a citation marker is read against. Each
 *  paragraph is read alone (R1): no quotation is joined across paragraphs. */
export const indexDraftQuotations = (text: string): DraftQuotationIndex => {
  // One right-to-left pass fixes every mark's kind, the sentence stops, the next closing mark of each family and
  // the next citation marker. The quotation spans are then read in one left-to-right pass; a sentence stop is read
  // against them, so a stop inside a quotation that goes on is never taken for the end of the sentence around it.
  const scan = scanRightToLeft(text)
  const counting = quotationIndexVisits.enabled
  const rawSpans = draftQuotations(text, scan)
  const spans = countedSteps(rawSpans)
  const monotonic = spans.every((span, at) => at === 0 || span.end >= (spans[at - 1] as DraftQuotation).end)
  const stops = countedSteps<number>([])
  // When span ends are not ordered, the widest span opened before each stop is kept in one sweep instead of
  // scanning every span at every stop (R7).
  let spanCursor = 0
  let widest: DraftQuotation | null = null
  for (let i = 0; i < text.length; i += 1) {
    if (counting) quotationIndexVisits.steps += 1
    if (!monotonic) {
      while (spanCursor < spans.length && (spans[spanCursor] as DraftQuotation).start < i) {
        const span = spans[spanCursor] as DraftQuotation
        if (counting) {
          quotationIndexVisits.spans += 1
          quotationIndexVisits.steps += 1
        }
        if (widest === null || span.end > widest.end) widest = span
        spanCursor += 1
      }
    }
    if (quoteEndsSentence(text, i, spans, monotonic, scan.roles, widest, scan.markKinds)) stops.push(i)
  }
  const stopSet = new Set(stops)
  const markerEndToStart = scan.markerEndToStart
  const markerStarts = scan.markerStarts
  const markerSources = scan.markerSources
  // A quotation with a citation marker directly after it is paired with that marker's passage. Recorded once,
  // with a cursor over both ordered lists.
  let markerCursor = 0
  for (const span of spans) {
    if (counting) {
      quotationIndexVisits.spans += 1
      quotationIndexVisits.steps += 1
    }
    while (markerCursor < markerStarts.length && (markerStarts[markerCursor] as number) < span.end) {
      if (counting) {
        quotationIndexVisits.markers += 1
        quotationIndexVisits.steps += 1
      }
      markerCursor += 1
    }
    const nextMarker = markerStarts[markerCursor]
    if (nextMarker !== undefined && /^[\s.,;:!?\u0964\u0965]*$/u.test(text.slice(span.end, nextMarker))) {
      span.followedByMarker = true
      span.followedBySource = markerSources[markerCursor]
    }
  }
  const sentenceFor = (at: number): { from: number; to: number } => {
    const position = Math.max(0, Math.min(at, text.length))
    let pos = position
    for (;;) {
      if (counting) quotationIndexVisits.steps += 1
      let before = pos
      // The spaces quotation.ts skips, and no others: the sentence compared is the sentence the panel shows.
      while (before > 0 && /[ \t]/.test(text.charAt(before - 1))) {
        if (counting) quotationIndexVisits.steps += 1
        before -= 1
      }
      const earlier = markerEndToStart.get(before)
      if (earlier !== undefined) { pos = earlier; continue }
      let probe = before - 1
      while (probe > 0 && /["'\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u201F\u00AB\u00BB]/.test(text.charAt(probe))) {
        if (counting) quotationIndexVisits.steps += 1
        probe -= 1
      }
      if (probe >= 0 && stopSet.has(probe)) {
        return { from: lastStopBefore(stops, probe) + 1, to: probe + 1 }
      }
      break
    }
    const previous = lastStopBefore(stops, position)
    const next = firstStopFrom(stops, position)
    return { from: previous + 1, to: next < 0 ? text.length : next + 1 }
  }
  return { spans: rawSpans, sentenceFor }
}

// What each sentence, candidate list and loose-quotation table is for one paragraph is read once: every citation of
// the paragraph asks the same questions of the same index, and the index lives as long as the paragraph's check.
interface QuotationLookupCache {
  monotonic: boolean
  sentences: Map<number, { from: number; to: number }>
  candidates: Map<number, DraftQuotation[]>
}
const quotationLookups = new WeakMap<DraftQuotationIndex, QuotationLookupCache>()
const lookupsFor = (index: DraftQuotationIndex): QuotationLookupCache => {
  const held = quotationLookups.get(index)
  if (held !== undefined) return held
  const spans = index.spans
  const monotonic = spans.every((span, at) => at === 0 || span.end >= (spans[at - 1] as DraftQuotation).end)
  const built: QuotationLookupCache = { monotonic, sentences: new Map(), candidates: new Map() }
  quotationLookups.set(index, built)
  return built
}
const sentenceOf = (index: DraftQuotationIndex, cache: QuotationLookupCache,
  at: number): { from: number; to: number } => {
  const held = cache.sentences.get(at)
  if (held !== undefined) return held
  const sentence = index.sentenceFor(at)
  cache.sentences.set(at, sentence)
  return sentence
}
// First span whose start is at or after `value`: starts are in reading order.
const firstSpanStartingAtOrAfter = (spans: readonly DraftQuotation[], value: number): number => {
  let low = 0
  let high = spans.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((spans[middle] as DraftQuotation).start < value) low = middle + 1
    else high = middle
  }
  return low
}
const candidateSpansFor = (index: DraftQuotationIndex, cache: QuotationLookupCache,
  markerStart: number): DraftQuotation[] => {
  const held = cache.candidates.get(markerStart)
  if (held !== undefined) return held
  const { from, to } = sentenceOf(index, cache, markerStart)
  const spans = index.spans
  const found: DraftQuotation[] = []
  if (cache.monotonic) {
    const low = firstSpanEndingAfter(spans, from)
    const high = Math.max(low, firstSpanStartingAtOrAfter(spans, to))
    for (let at = low; at < high; at += 1) {
      const span = spans[at] as DraftQuotation
      if (span.start >= from || hasLetterOrDigit(span.text.slice(from - span.start))) found.push(span)
    }
  } else {
    for (const span of spans) {
      if (span.end > from && span.start < to
        && (span.start >= from || hasLetterOrDigit(span.text.slice(from - span.start)))) found.push(span)
    }
  }
  cache.candidates.set(markerStart, found)
  return found
}

/** Every quotation of the sentence the marker belongs to. A quotation over two sentences overlaps it and is kept; one
 *  that ended with the sentence before reaches in with its closing mark alone and belongs to that sentence. */
export const quotationCandidates = (index: DraftQuotationIndex, markerStart: number): DraftQuotation[] =>
  candidateSpansFor(index, lookupsFor(index), markerStart).slice()

// For one paragraph of markers, every loose quotation grouped by the key of the marker that answers for it.
const looseCache = new WeakMap<DraftQuotationIndex,
  WeakMap<readonly CiteOccurrence[], Map<string, Map<string, DraftQuotation[]>>>>()
const firstMarkerAtOrAfter = (here: readonly CiteOccurrence[], value: number): CiteOccurrence | undefined => {
  let low = 0
  let high = here.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((here[middle] as CiteOccurrence).start < value) low = middle + 1
    else high = middle
  }
  return here[low]
}
const looseTableFor = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  paragraphId: string): Map<string, DraftQuotation[]> => {
  let byMarkers = looseCache.get(index)
  if (byMarkers === undefined) { byMarkers = new WeakMap(); looseCache.set(index, byMarkers) }
  let byParagraph = byMarkers.get(markers)
  if (byParagraph === undefined) { byParagraph = new Map(); byMarkers.set(markers, byParagraph) }
  const held = byParagraph.get(paragraphId)
  if (held !== undefined) return held
  const byKey = new Map<string, DraftQuotation[]>()
  const here = markers.filter((marker) => marker.paragraphId === paragraphId).sort((a, b) => a.start - b.start)
  if (here.length > 0) {
    const cache = lookupsFor(index)
    const covered = new Set<DraftQuotation>()
    for (const marker of here) for (const span of candidateSpansFor(index, cache, marker.start)) covered.add(span)
    for (const span of index.spans) {
      if (covered.has(span)) continue
      const answers = firstMarkerAtOrAfter(here, span.end) ?? here[here.length - 1]
      if (answers === undefined) continue
      const list = byKey.get(answers.key)
      if (list === undefined) byKey.set(answers.key, [span])
      else list.push(span)
    }
  }
  byParagraph.set(paragraphId, byKey)
  return byKey
}

/** The quotations of the paragraph that stand in no cited sentence, for the one marker that answers for them: the next
 *  one after the quotation, or else the last one before it. Where a sentence ends is read from punctuation and can be
 *  read wrongly, so such a quotation is never passed over in silence: one that is not in the passage is a doubt.
 *  Pass only markers whose judgment is in the register: another marker has no row to show the doubt on. */
export const looseQuotations = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): DraftQuotation[] => {
  const held = looseTableFor(index, markers, self.paragraphId).get(self.key)
  return held === undefined ? [] : held.slice()
}

/** Every marker of this paragraph that stands in the same sentence as this one, including itself. */
export const sameSentenceMarkers = (index: DraftQuotationIndex, markers: readonly CiteOccurrence[],
  self: CiteOccurrence): CiteOccurrence[] => {
  const cache = lookupsFor(index)
  const mine = sentenceOf(index, cache, self.start)
  const found: CiteOccurrence[] = []
  for (const other of markers) {
    if (other.paragraphId !== self.paragraphId) continue
    const theirs = sentenceOf(index, cache, other.start)
    if (mine.from < theirs.to && theirs.from < mine.to) found.push(other)
  }
  return found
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
// Three dots at the end say that words were left out: taking one of them away would leave two, which say nothing.
const ENDS_IN_THREE_DOTS = /(?<!\.\s*)\.\s*\.\s*\.\s*$/u
const withoutTrailingStop = (inner: string): string =>
  ENDS_IN_THREE_DOTS.test(inner) ? inner : inner.replace(/[.,।॥]\s*$/u, '')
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

// A quotation inside a quotation is written with single marks where the judgment has double ones: the two sides are
// read with one kind of mark. An apostrophe inside a word is unchanged by this. A mark behind a figure is left as it
// is, because it may stand for feet or inches: 6' and 6" are not the same measure.
const oneKindOfMark = (value: string): string =>
  value.replace(/(?<!\p{N})["\u201c-\u201f\u00ab\u00bb\u2018-\u201b]/gu, "'")

const compareQuotedWords = (compare: (quote: string, source: string) => QuotationComparison, inner: string,
  passageText: string): QuotationComparison => {
  // A citation marker is code, not a word of the quotation, whether it stands after the closing mark or inside it.
  const words = withoutTrailingStop(inner.replace(QUOTE_CITE_MARKER, ' '))
  const direct = compare(words, passageText)
  if (direct.exact) return direct
  const nested = compare(oneKindOfMark(words), oneKindOfMark(passageText))
  if (nested.exact) return nested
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
  // R5: a quotation with a citation marker directly after it belongs to that marker's passage. Exact there is exact;
  // found only in another readable passage of the sentence is a doubt; found in none, all readable, is a block. Its
  // own passage unreadable, or its source not in the register, is a doubt. A quotation without a marker directly
  // after it may match any passage of the sentence.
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
    // Its own passage could not be read: a doubt, never exact.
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
  for (const candidate of candidates) {
    if (candidate.orphan === true) {
      unsure.push(candidate)
      continue
    }
    const paired = candidate.followedBySource !== undefined
    const ownIndex = !paired || sourceIds.length === 0 ? -1 : sourceIds.indexOf(candidate.followedBySource as string)
    if (paired && ownIndex < 0) {
      // Its source is not in the register (or not among the sentence's sources): a doubt, never a block.
      unsure.push(candidate)
      continue
    }
    const result = ownIndex >= 0 ? matchOwn(ownIndex, candidate.inner)
      : { compared: matchAny(candidate.inner), inOther: false }
    if (candidate.unclosed === true) {
      // R2: unclosed words that stand in a readable passage it compares with are a doubt; otherwise they block.
      if (result.compared.exact || result.inOther || missingSource) {
        unsure.push(candidate)
      } else {
        failed.push(candidate)
        if (firstDifferenceAt === null) firstDifferenceAt = result.compared.firstDifferenceAt
      }
      continue
    }
    if (!result.compared.exact) {
      // A quotation that rests only on an added mark (< >, &quot;, backticks) gives at most the existing doubt,
      // never a definite finding: an exact match already passed above and stays exact.
      if (result.inOther || missingSource || candidate.addedMark === true) {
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
    if (confirmation[field] !== current[field]
      && !(field === 'propositionHash' && confirmation[field] === current.legacyPropositionHash)) return 'lapsed';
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
