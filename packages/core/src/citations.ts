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

// Spaces inside one citation: a space, a tab or a no-break space. Never a line break, so a run broken across two
// lines is prose, not a citation, and no source can match across a paragraph break.
const SPACE = '[ \\t\\u00A0]'

const YEAR_TOKEN = '(?:19|20)\\d{2}'

// A reporter abbreviation or a court token. It must start with a capital, which is what keeps prose words out.
const REPORTER_ABB = '[A-Z][A-Za-z.&]{0,11}'

// A bracketed part inside a citation: (Cri), (L&S), (Civ) or (3). Short, letters, digits or one ampersand only,
// so a parenthetical phrase of prose is never swallowed into a citation.
const BRACKET_PART = '\\(' + SPACE + '*[A-Za-z0-9&]{1,4}' + SPACE + '*\\)'

// A year, bare or in round or square brackets, with or without a space inside them or after them. A bare year may
// not be the leading digits of a longer number.
const YEAR_PART = '(?:[\\[(]' + SPACE + '*' + YEAR_TOKEN + SPACE + '*[\\])]|' + YEAR_TOKEN + '(?![\\d]))'

// An optional volume: a bare number or a bracketed one, with or without a space after the closing bracket of the
// year, as in a year in round brackets written straight against its volume.
const VOLUME_PART = '(?:' + SPACE + '*\\(' + SPACE + '*\\d{1,4}' + SPACE + '*\\)|' + SPACE + '*\\d{1,4}(?![\\d]))?'

// A run of reporter tokens and bracketed parts, at least one, so a bare year is never a citation. It is not greedy:
// it stops at the shortest form that puts a page after the run, so a capitalised word after the citation is never
// swallowed into it.
const REPORTER_RUN = '(?:(?:' + SPACE + '+' + REPORTER_ABB + ')|' + SPACE + '*' + BRACKET_PART + '){1,5}?'

// The page, with an optional trailing lettered part such as a short capitalised abbreviation in brackets. A numeric
// part may not follow the page, so the year of the next citation is never swallowed into this one.
const PAGE_PART = SPACE + '+\\d{1,4}(?![\\d])(?:' + SPACE + '*\\(' + SPACE + '*[A-Za-z&]{1,4}' + SPACE + '*\\))?'

// Year first: a year in round or square brackets or bare, an optional volume, reporter tokens with any bracketed part,
// then a page. This covers a reporter with no volume, a dotted reporter, a Supp form and an online reporter.
// A year that ends a case number (123/2031) or a date (12.03.2031) starts no citation; one after an opening bracket may,
// because a whole citation is often set in brackets.
const YEAR_FIRST_SOURCE = ['(?<![\\w/])(?<!\\d[.-])', YEAR_PART, VOLUME_PART, REPORTER_RUN, PAGE_PART].join('')

// Reporter first: AIR (also its online series) and ILR, each with a year, an optional volume, reporter tokens and a page, so an ILR report
// with a volume and a court abbreviation is taken whole.
const REPORTER_FIRST_SOURCE = ['(?<![\\w])(?:AIR(?:' + SPACE + '?ONLINE)?|ILR)\\b', SPACE + '*-*', YEAR_PART, VOLUME_PART, REPORTER_RUN, PAGE_PART].join('')

// A Manupatra id: the word MANU followed by three or four slash-separated parts.
const MANU_SOURCE = '(?<![\\w/])MANU\\/[A-Za-z]{1,8}(?:\\/[A-Za-z0-9]{1,8}){1,4}(?![\\w/])'

// A neutral citation: a known court code and a number, colon-separated, with an optional bench part. The code is
// INSC, or a High Court code such as AHC or BHC written as letters ending in HC. A file number such as 2098:GST:42
// carries no court code, so it stays where it is.
const NEUTRAL_SOURCE = '(?<![\\w:])' + YEAR_TOKEN + ':(?:INSC|[A-Z]{1,6}HC)(?:-[A-Z0-9]{1,6})?:\\d{1,8}(?![\\d])'

// A source whose match must still carry a known reporter token, and one that is a citation by its own shape alone.
interface CitationSource { source: string; needsKnownReporter: boolean }
const citationSources = (): CitationSource[] => [
  { source: YEAR_FIRST_SOURCE, needsKnownReporter: true },
  { source: REPORTER_FIRST_SOURCE, needsKnownReporter: true },
  { source: MANU_SOURCE, needsKnownReporter: false },
  { source: NEUTRAL_SOURCE, needsKnownReporter: false },
]

// The reporters and the court codes a citation may carry. A run that holds one of these is a citation even when its
// year is bare or in square brackets; a run without one is prose, whatever else it looks like. Supp counts only
// beside another token on this list ("Supp forms with one of these"), so a lone "Supp" is left alone. FIR, PW, DW,
// CW, SLP, GST, CBI, PIL, IPC, BNS, CrPC, CS, OS, WP, UP, PS and "No." are not on the list and never will be.
export const REPORTER_TOKENS: readonly string[] = [
  'SCC', 'SCC OnLine', 'SCR', 'AIR', 'AIRONLINE', 'ILR', 'JT', 'SCALE', 'INSC',
  'Cri LJ', 'CrLJ', 'AWC', 'ADJ', 'ALJ', 'ALL LR', 'UPLBEC', 'LCD', 'RD', 'ITR', 'GSTR', 'STC', 'ELT',
  'LLJ', 'LLR', 'FLR', 'SLR', 'SCT', 'RCR', 'MLJ', 'KLT', 'BomCR', 'DLT', 'CLT', 'GLR', 'PLR', 'Lab IC', 'CompCas',
  'ESC', 'JIC', 'LBESR', 'UPTC', 'PLJR', 'BLJR', 'DRJ', 'KarLJ', 'MPLJ', 'MhLJ', 'CTC', 'ALD', 'ALT', 'SCJ', 'SCW',
  'Supp',
]

// A token with its dots and spaces taken out, in capitals: "S.C.R." and "S. C. R." are both SCR, and "SCC OnLine",
// "SCC ONLINE" are one key. Supp is deliberately absent: it is accepted only beside another token.
const tokenKey = (words: string): string => words.replace(/[.\s]/g, '').toUpperCase()
const TOKEN_KEYS: ReadonlySet<string> = new Set(REPORTER_TOKENS.filter((token) => token !== 'Supp').map(tokenKey))

// True when the run holds a known reporter or court token in any dotted or spaced spelling. Only a window that
// carries a capital is read, so a lower-case word of prose never counts. Windows run to five words, which covers a
// fully dotted "S.C.C. OnLine".
export const hasReporterToken = (run: string): boolean => {
  if (typeof run !== 'string' || run.length === 0) return false
  const words = run.split(/[ \t\u00A0]+/).filter((word) => word.length > 0)
  for (let i = 0; i < words.length; i += 1) {
    let joined = ''
    let raw = ''
    for (let n = 0; n < 5 && i + n < words.length; n += 1) {
      const word = words[i + n] as string
      joined += tokenKey(word)
      raw += word
      if (/[A-Z]/.test(raw) && TOKEN_KEYS.has(joined)) return true
    }
  }
  return false
}

// The full classic shape on its own: a year in round brackets, a volume, a run of capitals and a page, all on one
// line. Only this shape, never a bare or a square-bracketed year, is a citation without a known token.
const CLASSIC_SHAPE = new RegExp('^\\(' + SPACE + '*' + YEAR_TOKEN + SPACE + '*\\)' + SPACE + '*'
  + '(?:\\(' + SPACE + '*\\d{1,4}' + SPACE + '*\\)|\\d{1,4})(?:' + SPACE + '+[A-Z][A-Za-z.&]{0,11}){1,5}' + SPACE + '+\\d{1,4}')

// The other common shape: a bare year, the volume in round brackets, one abbreviation in capitals and a page, as
// Allahabad reports are cited. Abbreviations of ordinary filing text are not reporters, so they are left out.
const BRACKET_VOLUME_SHAPE = new RegExp('^' + YEAR_TOKEN + SPACE + '*\\(' + SPACE + '*\\d{1,3}' + SPACE + '*\\)' + SPACE
  + '*([A-Z][A-Z.]{1,9})' + SPACE + '+\\d{1,4}')
const FILING_WORDS: ReadonlySet<string> = new Set(['FIR', 'PW', 'DW', 'CW', 'SLP', 'GST', 'CBI', 'PIL', 'IPC', 'BNS', 'BNSS',
  'CRPC', 'CPC', 'CS', 'OS', 'WP', 'CA', 'UP', 'PS', 'NO', 'RS', 'AM', 'PM', 'SDM', 'DM', 'CRL', 'CC', 'ST', 'SC', 'HC'])

const hasBracketVolumeShape = (run: string): boolean => {
  const word = BRACKET_VOLUME_SHAPE.exec(run)?.[1]
  return word !== undefined && !FILING_WORDS.has(tokenKey(word))
}

const isCitationRun = (run: string): boolean =>
  hasReporterToken(run) || CLASSIC_SHAPE.test(run) || hasBracketVolumeShape(run)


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
    const pattern = new RegExp(source.source, 'g')
    let match: RegExpExecArray | null = pattern.exec(text)
    while (match !== null) {
      if (match[0].length === 0) {
        pattern.lastIndex += 1
      } else {
        const span: RawSpan = { start: match.index, end: match.index + match[0].length }
        if (!overlapsAny(span, skip) && (!source.needsKnownReporter || isCitationRun(match[0]))) found.push(span)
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
// unlisted counts every citation that still blocks the download: the ones removed from the text and the listed ones
// that stand in plain text without a confirmed marker. A listed citation left as plain text is kept in the draft, so
// it blocks until the advocate replaces it with a confirmed marker or removes it.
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
  // A square-bracketed year is spaced the same way, so the same report written with or without a space after the
  // closing bracket is one citation.
  text = text.replace(/\[\s+/g, '[').replace(/(\s)\s*\[/g, '$1[')
  text = text.replace(/\]\s*(?=[^\s\]])/g, '] ')
  text = text.replace(/[\s,;:]+$/g, '')
  // A reporter abbreviation typed in lower case is the same reporter.
  text = text.replace(/(^|[\s(])([a-z]{2,6})(?=$|[\s),;:])/g, (_all, before: string, word: string) => `${before}${word.toUpperCase()}`)
  return text
}

// removed: unlisted citations replaced by [citation removed]. unmarked: listed citations left standing in plain text,
// which no confirmation can cover. blocking = removed + unmarked, and that total is what downloadGate takes as
// unlistedRemaining. An allow entry (an earlier proceeding reference) is neither removed nor counted.
export const stripUnlisted = (text: string, list: Authority[], allow: string[]): {
  text: string; removed: CitationMatch[]; unmarked: CitationMatch[]; blocking: number
} => {
  const source = typeof text === 'string' ? text : ''
  const exempt = new Set((Array.isArray(allow) ? allow : []).map((entry) => normalizeCitation(entry)))
  const resolved = resolveAuthorities(findCitations(source), list)
  const spans: RawSpan[] = []
  const unmarked: CitationMatch[] = []
  for (const entry of resolved) {
    if (exempt.has(normalizeCitation(entry.match.text))) continue
    if (entry.authorityId === null) {
      spans.push({ start: entry.match.start, end: entry.match.end })
    } else {
      unmarked.push(entry.match)
    }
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
    unmarked,
    blocking: merged.length + unmarked.length,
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
