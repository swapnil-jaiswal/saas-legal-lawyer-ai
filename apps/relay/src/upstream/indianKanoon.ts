import { MAX_IK_QUERY_CHARS } from '@arzi/core/api'
import type { IkAttribution, IkDocMeta, IkOperation, IkSearchHit } from '@arzi/core/api'
import type { CreateIkApi, HtmlToText, IkApi, IkConfig, IkUpstream, ParseIkConfig } from '../signatures'

/**
 * Indian Kanoon, behind an adapter. The token, the request shapes and every reply body stay in this file: a
 * caller gets contract types, one of the contract's fixed failure reasons, and never a line of upstream text.
 *
 * The API documentation is thin about some fields (the exact date and citation fields, the signal for a document
 * that does not exist) and about what a failed call costs. Nothing here guesses them. An unreadable reply is
 * `bad_response`, a missing unverified field is null or empty, and no failure is ever reported as free unless no
 * request was sent at all. A definite miss is kept apart from every failure: for a search the empty result list
 * is the miss, and the route turns it into `found: false`; for one document there is no verified miss signal, so
 * an unreadable document reply is a failure and never `not_found`.
 */

/** Every operation the config names a path for, in the order of IkOperation. */
const OPERATIONS: readonly IkOperation[] = ['search', 'meta', 'doc', 'fragment']

/** Operations that address one document, so their path has to place the id. */
const DOCUMENT_OPERATIONS: ReadonlySet<IkOperation> = new Set<IkOperation>(['meta', 'doc', 'fragment'])

const DOC_ID_SLOT = '{docId}'

/** The document id shape the contract accepts: 1 to 12 digits. Anything else never reaches the network. */
const DOC_ID_PATTERN = /^[0-9]{1,12}$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

const IS_ISO_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/

// ---------------------------------------------------------------------------------------------------------------
// htmlToText: upstream HTML in, plain text paragraphs out.

/** Marks a block boundary until the paragraphs are joined, so text can never be mistaken for one. */
const BLOCK = '\u0000'

/** Tags that end a paragraph. Every other tag is markup inside one. */
const BLOCK_TAGS: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'br', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure', 'footer',
  'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
])

/** The common named entities a judgment carries; an unknown one is left as written, never dropped. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', apos: "'", copy: '\u00a9', deg: '\u00b0', gt: '>', hellip: '\u2026', ldquo: '\u201c',
  lsquo: '\u2018', lt: '<', mdash: '\u2014', middot: '\u00b7', nbsp: ' ', ndash: '\u2013', quot: '"',
  rdquo: '\u201d', reg: '\u00ae', rsquo: '\u2019', sect: '\u00a7', times: '\u00d7',
}

const TAG_NAME = /^<\s*\/?\s*([a-zA-Z][a-zA-Z0-9]*)/

const tagName = (tag: string): string => {
  const match = TAG_NAME.exec(tag)
  return match?.[1]?.toLowerCase() ?? ''
}

/** One code point, when the reference names a valid scalar value. */
const numericEntity = (body: string): string | null => {
  const code = body.startsWith('#x') || body.startsWith('#X') ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
  if (!Number.isSafeInteger(code) || code <= 0 || code > 0x10ffff) return null
  if (code >= 0xd800 && code <= 0xdfff) return null
  return String.fromCodePoint(code)
}

const decodeEntities = (text: string): string =>
  text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body: string) => {
    if (body.startsWith('#')) return numericEntity(body) ?? whole
    return ENTITIES[body.toLowerCase()] ?? whole
  })

/** One paragraph: runs of any whitespace, the decoded nbsp included, read as one space. */
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

export const htmlToText: HtmlToText = (html: string): string => {
  const withoutHidden = html
    .replace(/<!--[\s\S]*?-->/g, BLOCK)
    .replace(/<\s*(script|style|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, BLOCK)
  // Tags are read and dropped before entities are decoded, so an escaped "<b>" stays text.
  const withBlocks = withoutHidden.replace(/<[^>]*>/g, (tag) => (BLOCK_TAGS.has(tagName(tag)) ? BLOCK : ''))
  return decodeEntities(withBlocks)
    .split(BLOCK)
    .map(collapse)
    .filter((paragraph) => paragraph !== '')
    .join('\n\n')
}

// ---------------------------------------------------------------------------------------------------------------
// parseIkConfig: the deployment's IK_CONFIG_JSON, checked field by field.

const httpsUrl = (value: unknown): string | null => {
  if (!isNonEmptyString(value) || !value.startsWith('https://')) return null
  try {
    const url = new URL(value)
    return url.hostname === '' ? null : value
  } catch {
    return null
  }
}

const parseAttribution = (value: unknown): IkAttribution | null => {
  if (!isRecord(value) || !isNonEmptyString(value.text) || !isNonEmptyString(value.url)) return null
  try {
    const url = new URL(value.url)
    return url.protocol === 'https:' || url.protocol === 'http:' ? { text: value.text, url: value.url } : null
  } catch {
    return null
  }
}

const parsePaths = (value: unknown): Record<IkOperation, string> | null => {
  if (!isRecord(value)) return null
  const paths = {} as Record<IkOperation, string>
  for (const op of OPERATIONS) {
    const path = value[op]
    if (!isNonEmptyString(path) || !path.startsWith('/')) return null
    const slots = path.split(DOC_ID_SLOT).length - 1
    if (DOCUMENT_OPERATIONS.has(op) ? slots !== 1 : slots !== 0) return null
    paths[op] = path
  }
  return paths
}

const parseTerms = (value: unknown): IkConfig['terms'] | null => {
  if (!isRecord(value)) return null
  const { approved, allowModelTransfer, allowSessionCache } = value
  if (typeof approved !== 'boolean') return null
  if (typeof allowModelTransfer !== 'boolean') return null
  if (typeof allowSessionCache !== 'boolean') return null
  return { approved, allowModelTransfer, allowSessionCache }
}

export const parseIkConfig: ParseIkConfig = (raw: string | undefined): IkConfig | null => {
  if (!isNonEmptyString(raw)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  const baseUrl = httpsUrl(parsed.baseUrl)
  const paths = parsePaths(parsed.paths)
  const attribution = parseAttribution(parsed.attribution)
  const terms = parseTerms(parsed.terms)
  const timeoutMs = parsed.timeoutMs
  if (baseUrl === null || paths === null || attribution === null || terms === null) return null
  if (typeof timeoutMs !== 'number' || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) return null
  return { baseUrl, paths, timeoutMs, attribution, terms }
}

// ---------------------------------------------------------------------------------------------------------------
// createIkApi: one POST per operation, and an outcome that says what really happened.

type Failure = Extract<IkUpstream<unknown>, { kind: 'failed' }>
type Parsed = { ok: true; body: Record<string, unknown> } | { ok: false; failure: Failure }

const failed = (reason: Failure['reason'], charged: Failure['charged']): Failure => ({ kind: 'failed', reason, charged })

/** No request was sent, so nothing can have been billed. */
const rejectedBeforeRequest = (): Failure => failed('bad_response', false)

/** A reply arrived but could not be read: it may have been billed, so it is never called free. */
const unreadableReply = (): Failure => failed('bad_response', 'unknown')

/** A document id that is not the contract's shape stops here, before any fetch. */
const documentIdOf = (value: unknown): string | null => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : null
  return typeof value === 'string' && DOC_ID_PATTERN.test(value) ? value : null
}

/** A single-line field of a reply: markup dropped, paragraphs joined by one space. */
const oneLine = (value: unknown): string | null =>
  typeof value === 'string' ? collapse(htmlToText(value).split('\n\n').join(' ')) : null

const isoDateOrNull = (value: unknown): string | null => {
  if (typeof value !== 'string' || !IS_ISO_DATE.test(value.trim())) return null
  const date = value.trim()
  const time = Date.parse(date + 'T00:00:00Z')
  return Number.isNaN(time) ? null : date
}

const citationList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
}

/**
 * One hit. tid, title and docsource are the fields the documentation names, so all three are required;
 * the headline only becomes the snippet. The date and citation fields are unverified, so they are read when
 * they match and left empty otherwise, never guessed.
 */
const mapHit = (entry: unknown): IkSearchHit | null => {
  if (!isRecord(entry)) return null
  const docId = documentIdOf(entry.tid)
  const title = oneLine(entry.title)
  const court = oneLine(entry.docsource)
  const snippet = entry.headline === undefined ? '' : oneLine(entry.headline)
  if (docId === null || title === null || title === '' || court === null || snippet === null) return null
  return { docId, title, court, date: isoDateOrNull(entry.publishdate), citation: null, snippet }
}

/** The hit list, or null when any entry is unreadable: a partial list would hide a broken reply. */
const mapHits = (body: Record<string, unknown>): IkSearchHit[] | null => {
  if (!Array.isArray(body.docs)) return null
  const hits: IkSearchHit[] = []
  for (const entry of body.docs) {
    const hit = mapHit(entry)
    if (hit === null) return null
    hits.push(hit)
  }
  return hits
}

/**
 * The metadata of one document. The id is the one that was asked for, because the reply's own id field is not
 * documented; title and docsource are required, and the unverified fields stay null or empty when they do not match.
 */
const mapMeta = (docId: string, body: Record<string, unknown>): IkDocMeta | null => {
  const title = oneLine(body.title)
  const court = oneLine(body.docsource)
  if (title === null || title === '' || court === null) return null
  return { docId, title, court, date: isoDateOrNull(body.publishdate), citations: citationList(body.citations) }
}

/** The fragment headlines the reply carries, as plain text, or null when the reply carries none. */
const mapFragments = (body: Record<string, unknown>): string[] | null => {
  const raw = body.headline
  const entries = typeof raw === 'string' ? [raw] : Array.isArray(raw) ? raw : null
  if (entries === null) return null
  const fragments: string[] = []
  for (const entry of entries) {
    if (typeof entry !== 'string') return null
    const text = htmlToText(entry)
    if (text !== '') fragments.push(text)
  }
  return fragments.length === 0 ? null : fragments
}

export const createIkApi: CreateIkApi = ({ token, config, fetchImpl }): IkApi => {
  const urlFor = (op: IkOperation, docId: string | null): string => {
    const base = config.baseUrl.replace(/\/+$/, '')
    const path = config.paths[op]
    return base + (docId === null ? path : path.replace(DOC_ID_SLOT, encodeURIComponent(docId)))
  }

  /**
   * One POST with token auth and a bounded wait. The reply body is read here and parsed here; only its shape
   * leaves. A non-200 status is a failure whatever it says, so an auth error or a missing document can never be
   * read as a miss, and upstream error text never leaves this file.
   */
  const post = async (url: string, form: Record<string, string> | null): Promise<Parsed> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), config.timeoutMs)
    try {
      const headers: Record<string, string> = { authorization: 'Token ' + token, accept: 'application/json' }
      let body: string | undefined
      if (form !== null) {
        headers['content-type'] = 'application/x-www-form-urlencoded'
        body = new URLSearchParams(form).toString()
      }
      const response = await fetchImpl(url, { method: 'POST', headers, body, redirect: 'manual', signal: controller.signal })
      if (response.status !== 200) return { ok: false, failure: failed('http_error', 'unknown') }
      const text = await response.text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        return { ok: false, failure: unreadableReply() }
      }
      if (!isRecord(parsed)) return { ok: false, failure: unreadableReply() }
      return { ok: true, body: parsed }
    } catch {
      // A timeout and a broken socket land here; only the abort this call caused is a timeout.
      return { ok: false, failure: failed(controller.signal.aborted ? 'timeout' : 'network', 'unknown') }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async search(q: string, page: number): Promise<IkUpstream<IkSearchHit[]>> {
      if (!isNonEmptyString(q) || q.length > MAX_IK_QUERY_CHARS) return rejectedBeforeRequest()
      if (!Number.isSafeInteger(page) || page < 0) return rejectedBeforeRequest()
      const reply = await post(urlFor('search', null), { formInput: q, pagenum: String(page) })
      if (!reply.ok) return reply.failure
      const hits = mapHits(reply.body)
      // An empty list is the definite miss; the route answers found:false and the adapter says found with no hits.
      return hits === null ? unreadableReply() : { kind: 'found', value: hits }
    },

    async meta(docId: string): Promise<IkUpstream<IkDocMeta>> {
      if (!DOC_ID_PATTERN.test(docId)) return rejectedBeforeRequest()
      const reply = await post(urlFor('meta', docId), null)
      if (!reply.ok) return reply.failure
      const meta = mapMeta(docId, reply.body)
      return meta === null ? unreadableReply() : { kind: 'found', value: meta }
    },

    async doc(docId: string): Promise<IkUpstream<{ meta: IkDocMeta; text: string }>> {
      if (!DOC_ID_PATTERN.test(docId)) return rejectedBeforeRequest()
      const reply = await post(urlFor('doc', docId), null)
      if (!reply.ok) return reply.failure
      const meta = mapMeta(docId, reply.body)
      const html = reply.body.doc
      if (meta === null || typeof html !== 'string') return unreadableReply()
      const text = htmlToText(html)
      // A document with no readable text is unreadable, not empty: the route never quotes from nothing.
      return text === '' ? unreadableReply() : { kind: 'found', value: { meta, text } }
    },

    async fragment(docId: string, q: string): Promise<IkUpstream<string[]>> {
      if (!DOC_ID_PATTERN.test(docId)) return rejectedBeforeRequest()
      if (!isNonEmptyString(q) || q.length > MAX_IK_QUERY_CHARS) return rejectedBeforeRequest()
      const reply = await post(urlFor('fragment', docId), { formInput: q })
      if (!reply.ok) return reply.failure
      const fragments = mapFragments(reply.body)
      return fragments === null ? unreadableReply() : { kind: 'found', value: fragments }
    },
  }
}
