export { compareQuotation } from './quotation';
import type { IsoDate, IsoDateTime } from './types';
// Four separate checks, never folded into one status. A service error is lookup_failed, never not_found.
// not_checked: the look-up has not run for this citation yet. It is never shown as found.
export type IdentityCheck = 'found' | 'details_differ' | 'not_found' | 'lookup_failed' | 'not_checked';
export type QuotationCheck = 'exact' | 'differs' | 'not_checked' | 'not_applicable';   // not_applicable: no quotation
export type SupportCheck = 'supported' | 'unsupported' | 'not_checked';
export type LaterTreatmentCheck = 'not_checked';   // the app never checks later treatment
export interface CitationChecks { identity: IdentityCheck; quotation: QuotationCheck; support: SupportCheck; laterTreatment: LaterTreatmentCheck }
export interface Authority { id: string; ikDocId: string; title: string; citation: string; court: string; date: IsoDate | null; fetchedAt: IsoDateTime }
// A citation pattern found in text. It does not say which authority it is; resolveAuthorities does that.
export interface CitationMatch { text: string; start: number; end: number }
export interface ResolvedCitation { match: CitationMatch; authorityId: string | null }   // null: not on the list
// The advocate's confirmation of one proposition and passage pair in one paragraph. It holds no citation text. It
// lapses when paragraphHash, propositionHash or passageHash no longer equals the stored one, or when ikDocId no longer
// equals the ikDocId of the authority with that authorityId. Hashes are SHA-256, hex, of NFC text with runs of whitespace made one
// space and trimmed. paragraphHash is taken over the paragraph text before paragraph numbers are put in (the
// unnumbered source text, as given to numberParagraphs); propositionHash is taken over the same unnumbered source
// form. In the paragraph and in the proposition a cross-reference is
// hashed by the stable id of the paragraph it points to, never by its displayed number or that paragraph's text.
// So renumbering alone never lapses a confirmation, and pointing a reference at another paragraph does.
// propositionHash: the sentence or span stating the proposition; passageHash: the matched passage of the authority.
export interface CitationConfirmation { key: string; passageId: string; paragraphId: string; authorityId: string; ikDocId: string; confirmedAt: IsoDateTime;
  paragraphHash: string; propositionHash: string; passageHash: string }

// ---- private scanning helpers -------------------------------------------------
// A span of the source text. Offsets index into the string that was searched.
interface RawSpan { start: number; end: number }

const YEAR_TOKEN = '(?:19|20)\\d{2}'

// A reporter abbreviation or a court token. It must start with a capital, which is what keeps prose words out.
const REPORTER_ABB = '[A-Z][A-Za-z.&]{0,11}'

// Year first: an optional bracketed year, an optional volume, one to four reporter tokens, then a page.
const YEAR_FIRST_SOURCE = [
  '(?<![\\w(])',
  '\\(?\\s*', YEAR_TOKEN, '\\s*\\)?',
  '(?:\\s*\\(\\s*\\d{1,4}\\s*\\)|\\s+\\d{1,4})?',
  '(?:\\s+', REPORTER_ABB, '){1,4}',
  '\\s+\\d{1,4}(?:\\s*\\(\\s*[A-Za-z]{1,4}\\s*\\))?',
].join('')

// Reporter first, with the year in brackets after it.
const REPORTER_FIRST_SOURCE = [
  '(?<![\\w])(?:AIR|ILR)\\b',
  '(?:\\s+', YEAR_TOKEN, '\\s*)?',
  '(?:\\s*\\([^)]{1,12}\\)\\s*)?',
  '(?:', REPORTER_ABB, '\\s+){0,3}',
  '\\d{1,4}(?![\\d])',
].join('')

const citationSources = (): string[] => [YEAR_FIRST_SOURCE, REPORTER_FIRST_SOURCE]

// At least one standalone all-capitals token: a reporter name, not a word of prose that happens to sit between digits.
const REPORTER_WORD = /(?:^|[\s(])(?:AIR|ILR|[A-Z][A-Z&.]{1,})(?=$|[\s),.;:])/

const overlapsAny = (span: RawSpan, others: RawSpan[]): boolean =>
  others.some((other) => span.start < other.end && other.start < span.end)

// Where a marker stops: at its closing braces, at a lone closing brace, or at anything that cannot be in one.
// Stopping at a lone brace keeps a damaged marker from swallowing the sound marker that follows it.
const markerEnd = (text: string, from: number): number => {
  for (let i = from; i < text.length; i += 1) {
    const char = text.charAt(i)
    if (char === '{') return i
    if (char === '}') return text.charAt(i + 1) === '}' ? i + 2 : i + 1
    if (char === '\n' || char === '\r') return i
  }
  return text.length
}

// Every {{cite:...}} region, well formed or not, so that a marker is never read as prose.
const markerSpans = (text: string): RawSpan[] => {
  const spans: RawSpan[] = []
  const opener = /\{\{\s*cite\s*:/gi
  let match: RegExpExecArray | null = opener.exec(text)
  while (match !== null) {
    const end = markerEnd(text, match.index + match[0].length)
    spans.push({ start: match.index, end })
    opener.lastIndex = Math.max(end, match.index + match[0].length)
    match = opener.exec(text)
  }
  return spans
}

const mergeSpans = (spans: RawSpan[]): RawSpan[] => {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end)
  const merged: RawSpan[] = []
  for (const span of sorted) {
    const last = merged[merged.length - 1]
    if (last !== undefined && span.start < last.end) {
      if (span.end > last.end) last.end = span.end
      continue
    }
    merged.push({ start: span.start, end: span.end })
  }
  return merged
}

const isSpan = (value: unknown): value is RawSpan =>
  typeof value === 'object' && value !== null &&
  Number.isInteger((value as RawSpan).start) && Number.isInteger((value as RawSpan).end) &&
  (value as RawSpan).start >= 0 && (value as RawSpan).end >= (value as RawSpan).start

const isAuthority = (value: unknown): value is Authority => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<Authority>
  return typeof candidate.id === 'string' && typeof candidate.citation === 'string'
}

const authorityList = (list: Authority[]): Authority[] => (Array.isArray(list) ? list.filter(isAuthority) : [])

const wholeWordAt = (haystack: string, needle: string): boolean => {
  if (needle.length === 0) return false
  let from = haystack.indexOf(needle)
  while (from !== -1) {
    const before = from === 0 ? '' : haystack.charAt(from - 1)
    const after = haystack.charAt(from + needle.length)
    const boundedBefore = before === '' || !/[A-Za-z0-9]/.test(before)
    const boundedAfter = after === '' || !/[A-Za-z0-9]/.test(after)
    if (boundedBefore && boundedAfter) return true
    from = haystack.indexOf(needle, from + 1)
  }
  return false
}

// ---- findCitations -----------------------------------------------------------

export const findCitations = (text: string): CitationMatch[] => {
  if (typeof text !== 'string' || text.length === 0) return []
  const skip = markerSpans(text)
  const found: RawSpan[] = []
  for (const source of citationSources()) {
    const pattern = new RegExp(source, 'g')
    let match: RegExpExecArray | null = pattern.exec(text)
    while (match !== null) {
      if (match[0].length === 0) {
        pattern.lastIndex += 1
      } else {
        const span: RawSpan = { start: match.index, end: match.index + match[0].length }
        if (!overlapsAny(span, skip) && REPORTER_WORD.test(match[0])) found.push(span)
      }
      match = pattern.exec(text)
    }
  }
  return mergeSpans(found).map((span) => ({ text: text.slice(span.start, span.end), start: span.start, end: span.end }))
}

// ---- resolveAuthorities -------------------------------------------------------

export const resolveAuthorities = (matches: CitationMatch[], list: Authority[]): ResolvedCitation[] => {
  if (!Array.isArray(matches)) return []
  const byCitation = new Map<string, string>()
  for (const authority of authorityList(list)) {
    const key = normalizeCitation(authority.citation)
    if (key !== '' && !byCitation.has(key)) byCitation.set(key, authority.id)
  }
  return matches.map((match) => {
    if (!isSpan(match)) return { match, authorityId: null }
    const key = normalizeCitation(match.text)
    if (key === '') return { match, authorityId: null }
    const exact = byCitation.get(key)
    if (exact !== undefined) return { match, authorityId: exact }
    // A draft may cite the short form of an entry that carries a longer reported citation.
    for (const [listed, id] of byCitation) {
      if (listed.length > key.length && wholeWordAt(listed, key)) return { match, authorityId: id }
    }
    return { match, authorityId: null }
  })
}

// ---- blockUnlisted ------------------------------------------------------------

export const blockUnlisted = (text: string, list: Authority[]): { blocked: CitationMatch[] } => {
  const resolved = resolveAuthorities(findCitations(text), list)
  return { blocked: resolved.filter((entry) => entry.authorityId === null).map((entry) => entry.match) }
}

// ---- parseIndianKanoonUrl -----------------------------------------------------

const IK_HOST_SUFFIX = 'indiankanoon.org'
const IK_PATH = /^\/(?:doc|docfragment)\/(\d{1,12})\/?$/i

// A pasted link without a scheme is still a link the advocate meant.
const toUrl = (raw: string): URL | null => {
  try {
    return new URL(raw)
  } catch {
    // Fall through to the scheme-less form.
  }
  try {
    return new URL(`https://${raw.replace(/^\/+/, '')}`)
  } catch {
    return null
  }
}

export const parseIndianKanoonUrl = (url: string): { docId: string } | null => {
  if (typeof url !== 'string') return null
  const raw = url.trim()
  if (raw === '') return null
  const parsed = toUrl(raw)
  if (parsed === null) return null
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (host !== IK_HOST_SUFFIX && !host.endsWith(`.${IK_HOST_SUFFIX}`)) return null
  const path = IK_PATH.exec(parsed.pathname)
  if (path === null) return null
  const docId = path[1]
  return docId === undefined ? null : { docId }
}

export type CitationStatus = 'found' | 'found_details_differ' | 'found_passage_unsupported' | 'not_found' | 'lookup_failed' | 'not_checked';
export const CITE_MARKER_SOURCE = '\\{\\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\\}\\}';
export interface AuthorityPassage { id: string; start: number; end: number; sha256: string }   // offsets into IkDocResponse.text; no text stored
// Persist metadata and offsets only, never judgment text. A failed lookup does not erase a past confirmation.
export interface AuthorityEntry { authority: Authority; source: 'search' | 'link'; addedAt: IsoDateTime;
  identity: IdentityCheck | 'pending'; passages: AuthorityPassage[] }
export interface CiteOccurrence { key: string; paragraphId: string; authorityId: string; passageId: string; start: number; end: number }
  // key = `${paragraphId}:${authorityId}#${passageId}:${n}`; n is zero-based within the paragraph, not a display number.
// Session only. Support is advisory. Later treatment is always not_checked.
export interface CitationCheck extends CitationChecks {
  occurrence: CiteOccurrence; proposition: string;
  differingFields: ('title' | 'citation' | 'court' | 'date')[];
  firstDifferenceAt: number | null; supportReason: string | null;
  supportOutcome: 'supports' | 'does_not_support' | 'unclear' | 'not_run' | 'lookup_failed';
  passageStatus: 'available' | 'not_found' | 'lookup_failed' | 'changed';
}
export type ConfirmationFingerprint = Omit<CitationConfirmation, 'confirmedAt'>;
export type ConfirmationState = 'current' | 'lapsed' | 'missing';
export interface DownloadGate { allowed: boolean; blocking: { key: string; reason: 'missing' | 'lapsed' | 'not_found' | 'lookup_failed' }[]; unlisted: number }
// Exempt only explicit earlier proceeding references. Replace other unlisted spans with [citation removed].

const REMOVED = '[citation removed]'

// One canonical spelling, so that a citation written in two ways compares equal.
export const normalizeCitation = (c: string): string => {
  if (typeof c !== 'string') return ''
  let text = c.normalize('NFC')
  text = text.replace(/[\u00A0\u2007\u2009\u202F\u2028\u2029]/g, ' ')
  text = text.replace(/[\u2010-\u2015\u2212\u2043]/g, '-')
  text = text.replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D]/g, '"')
  text = text.replace(/\s+/g, ' ').trim()
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
  text = text.replace(/([^\s(])\s*\(/g, '$1 (')
  text = text.replace(/\)\s*(?=[^\s)])/g, ') ')
  text = text.replace(/[\s,;:]+$/g, '')
  // A reporter abbreviation typed in lower case is the same reporter.
  text = text.replace(/(^|[\s(])([a-z]{2,6})(?=$|[\s),;:])/g, (_all, before: string, word: string) => `${before}${word.toUpperCase()}`)
  return text
}

export const stripUnlisted = (text: string, list: Authority[], allow: string[]): { text: string; removed: CitationMatch[] } => {
  const source = typeof text === 'string' ? text : ''
  const exempt = new Set((Array.isArray(allow) ? allow : []).map((entry) => normalizeCitation(entry)))
  const resolved = resolveAuthorities(findCitations(source), list)
  const spans: RawSpan[] = []
  for (const entry of resolved) {
    if (entry.authorityId !== null) continue
    if (exempt.has(normalizeCitation(entry.match.text))) continue
    spans.push({ start: entry.match.start, end: entry.match.end })
  }
  const merged = mergeSpans(spans)
  let out = ''
  let cursor = 0
  for (const span of merged) {
    out += source.slice(cursor, span.start) + REMOVED
    cursor = span.end
  }
  out += source.slice(cursor)
  return {
    text: out,
    removed: merged.map((span) => ({ text: source.slice(span.start, span.end), start: span.start, end: span.end })),
  }
}

// A marker is kept only when it is exactly the contract form and both ids are known.
const STRICT_MARKER = /^\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}$/
const LOOSE_MARKER = /^\{\{\s*cite\s*:\s*([A-Za-z0-9_-]+)\s*#\s*([A-Za-z0-9_-]+)\s*\}\}$/

export const validateCiteMarkers = (text: string, list: AuthorityEntry[]): { text: string; removed: string[] } => {
  const source = typeof text === 'string' ? text : ''
  const known = new Map<string, Set<string>>()
  for (const entry of Array.isArray(list) ? list : []) {
    if (typeof entry !== 'object' || entry === null) continue
    const authority = entry.authority
    if (typeof authority !== 'object' || authority === null || typeof authority.id !== 'string') continue
    const passages = Array.isArray(entry.passages) ? entry.passages : []
    known.set(authority.id, new Set(passages.map((passage) => (typeof passage?.id === 'string' ? passage.id : ''))))
  }
  const removed: string[] = []
  let out = ''
  let cursor = 0
  for (const span of markerSpans(source)) {
    const raw = source.slice(span.start, span.end)
    const loose = LOOSE_MARKER.exec(raw)
    const strict = STRICT_MARKER.test(raw)
    const authorityId = loose?.[1]
    const passageId = loose?.[2]
    const knownAuthority = authorityId === undefined ? undefined : known.get(authorityId)
    const keep = strict && loose !== null && knownAuthority !== undefined && passageId !== undefined && knownAuthority.has(passageId)
    if (keep) continue
    out += source.slice(cursor, span.start)
    cursor = span.end
    removed.push(raw)
  }
  out += source.slice(cursor)
  return { text: out, removed }
}
