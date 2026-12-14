// S2-1: a mock Indian Kanoon server for tests ONLY. It lives under apps/relay/src/test/ and only *.test.ts files import
// it, so it is never part of the released relay (wrangler bundles from src/index.ts) and never in the web app. It speaks the documented answer shapes:
//   POST /search/            form formInput, pagenum  -> { docs: [{ tid, title, headline, docsource, publishdate }], found }
//   POST /docmeta/{docId}/                            -> { tid, title, docsource, publishdate, citations }
//   POST /doc/{docId}/                                -> { tid, title, docsource, publishdate, doc: '<html>' }
//   POST /docfragment/{docId}/ form formInput         -> { tid, title, headline: ['<html>', ...] }
// Every request must carry `authorization: Token <MOCK_IK_TOKEN>`; anything else is 401.
// All names and texts are invented. No real judgment, citation or logo is ever placed here.
import type { IkConfig, LedgerOp, UsageLedger } from '../signatures'
import { applyLedgerOp, ledgerKeys } from '../ledger'
import type { MonthKey, UsageRecord } from '@arzi/core/types'

export const MOCK_IK_TOKEN = 'mock-ik-token-not-real'
export const MOCK_IK_BASE = 'https://ik-mock.invalid'

/** A config the relay's parseIkConfig accepts, pointing at the mock. Terms approved; transfer off; session cache on. */
export const MOCK_IK_CONFIG: IkConfig = {
  baseUrl: MOCK_IK_BASE, timeoutMs: 500,
  paths: { search: '/search/', meta: '/docmeta/{docId}/', doc: '/doc/{docId}/', fragment: '/docfragment/{docId}/' },
  attribution: { text: 'Powered by Indian Kanoon', url: 'https://indiankanoon.org/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true },
}

/** The documents the mock holds. ids are digits. */
export const MOCK_DOCS = {
  plain: '1001',        // short judgment, numbered paragraphs
  unnumbered: '1002',   // a judgment with no paragraph numbers
  long: '1003',         // over 400000 characters of text
  hindi: '1004',        // Devanagari text
  scripted: '1005',     // HTML with <script>, <style>, inline handlers and a javascript: link
} as const

/** How the mock answers. 'ok' is the documented shape; the rest are the hard cases. */
export type MockIkScenario = 'ok' | 'slow' | 'cut_off' | 'status_401' | 'status_403' | 'status_404' | 'status_429'
  | 'status_500' | 'wrong_json' | 'not_json' | 'empty_search'

export interface MockIk {
  /** A fetch the relay's createIkApi takes as fetchImpl. */
  fetch: typeof fetch
  /** Sets the scenario for every later request (or only for one operation path prefix, e.g. '/doc/'). */
  set(scenario: MockIkScenario, onlyPath?: string): void
  /** Every request seen, without bodies: method, path, whether the token was right. */
  readonly calls: readonly { method: string; path: string; authorised: boolean }[]
  /** The plain text the mock's documents hold, for assertions. */
  textOf(docId: string): string
}

// ---------------------------------------------------------------------------------------------------------------
// The invented documents. Every text is written here as paragraphs and turned into HTML at call time, so the long
// document is never a 400000 character literal and `textOf` is an independent answer, not a second run of the
// adapter's own HTML reader.

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const plainParagraphs = (): string[] => [
  '1. This is an invented judgment about the tenancy of a house at Quillmere Fields. No person or case here is real.',
  '2. The tenant served a notice to quit on the first day of the month and the landlord accepted it the next day.',
  '3. The tribunal held that the notice was valid and allowed the claim for possession.',
  '4. The written record of the hearing was signed by both sides and kept with the file.',
]

const unnumberedParagraphs = (): string[] => [
  'This invented appeal concerns a boundary wall at Quillmere Fields and the notice that ended the tenancy.',
  'The parties agreed that the wall stood where the old plan showed it.',
  'The tribunal allowed the appeal in part and left the parties to settle the cost of the repair.',
]

/**
 * The long judgment: over 400000 characters, built from a loop at call time. Single spaces only, because the
 * adapter collapses runs of whitespace inside a paragraph.
 */
const LONG_TARGET = 420_000
const longParagraphs = (): string[] => {
  const paragraphs: string[] = []
  let length = 0
  for (let n = 1; length < LONG_TARGET; n += 1) {
    const paragraph = `Paragraph ${n} of an invented record: the tenancy at Quillmere Fields continued and the ` +
      `parties argued about the boundary wall, the notice to quit and the cost of the repair.`
    paragraphs.push(paragraph)
    length += paragraph.length + 2
  }
  return paragraphs
}

/** Devanagari, with Devanagari digits, and nothing that looks like a real case. */
const hindiParagraphs = (): string[] => [
  '१. यह एक काल्पनिक निर्णय है। यहाँ कोई वास्तविक व्यक्ति या मुकदमा नहीं है।',
  '२. किरायेदार ने महीने के पहले दिन नोटिस दिया था।',
  '३. अधिकरण ने नोटिस को वैध माना और दावा स्वीकार कर लिया।',
]

/** Visible text of the scripted page, written by hand so it does not depend on the adapter's reader. */
const SCRIPTED_TEXT = [
  'This invented page carries markup that the relay must not pass on.',
  'The only real content of the page is this sentence and the one before it.',
].join('\n\n')

const SCRIPTED_HTML = [
  '<html><head><style>body { color: red; background: #fff; }</style>',
  '<script>alert("this must never be shown");</script></head>',
  '<body onload="alert(1)">',
  '<!-- a hidden comment that must never be shown -->',
  '<p>This invented page carries markup that the relay must not pass on.</p>',
  '<p><img src="x.png" onerror="alert(2)"> The only real content of the page is this sentence and the one before it.</p>',
  '<p><a href="javascript:alert(3)">a link that must not survive</a></p>',
  '</body></html>',
].join('')

interface MockDoc {
  tid: string
  title: string
  court: string
  date: string
  citations: string[]
  paragraphs: () => string[]
  html: () => string
  text: () => string
}

const fromParagraphs = (doc: Omit<MockDoc, 'html' | 'text'>): MockDoc => ({
  ...doc,
  html: () => doc.paragraphs().map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join(''),
  text: () => doc.paragraphs().join('\n\n'),
})

const INVENTED_COURT = 'Quillmere Tribunal (invented)'

const DOCS: Record<string, MockDoc> = {
  [MOCK_DOCS.plain]: fromParagraphs({
    tid: MOCK_DOCS.plain, title: 'Merrow v Quillmere Housing Board (invented)', court: INVENTED_COURT,
    date: '2024-05-06', citations: ['(invented) 2024 QIL 41'], paragraphs: plainParagraphs,
  }),
  [MOCK_DOCS.unnumbered]: fromParagraphs({
    tid: MOCK_DOCS.unnumbered, title: 'Quillmere Fields Residents v Merrow (invented)', court: INVENTED_COURT,
    date: '2023-11-02', citations: [], paragraphs: unnumberedParagraphs,
  }),
  [MOCK_DOCS.long]: fromParagraphs({
    tid: MOCK_DOCS.long, title: 'The long invented record of Quillmere Fields', court: INVENTED_COURT,
    date: '2022-01-17', citations: [], paragraphs: longParagraphs,
  }),
  [MOCK_DOCS.hindi]: fromParagraphs({
    tid: MOCK_DOCS.hindi, title: 'क्विलमियर काल्पनिक निर्णय', court: INVENTED_COURT,
    date: '2021-08-09', citations: [], paragraphs: hindiParagraphs,
  }),
  [MOCK_DOCS.scripted]: {
    tid: MOCK_DOCS.scripted, title: 'The invented page with markup', court: INVENTED_COURT,
    date: '2020-03-30', citations: [], paragraphs: () => [...SCRIPTED_TEXT.split('\n\n')],
    html: () => SCRIPTED_HTML, text: () => SCRIPTED_TEXT,
  },
}

/** The documents the search answers with, in the documented field names. */
const searchHits = () => [
  { tid: MOCK_DOCS.plain, title: DOCS[MOCK_DOCS.plain]!.title, docsource: INVENTED_COURT,
    publishdate: DOCS[MOCK_DOCS.plain]!.date, headline: 'The tenant served a <b>notice</b> to quit.' },
  { tid: MOCK_DOCS.unnumbered, title: DOCS[MOCK_DOCS.unnumbered]!.title, docsource: INVENTED_COURT,
    publishdate: DOCS[MOCK_DOCS.unnumbered]!.date, headline: 'The boundary wall at Quillmere Fields.' },
]

/** The paragraphs of a document that carry the query, as HTML; empty when none does, never a made up passage. */
const fragmentsFor = (doc: MockDoc, query: string): string[] => {
  const needle = query.trim().toLowerCase()
  if (needle === '') return []
  return doc.paragraphs()
    .filter((paragraph) => paragraph.toLowerCase().includes(needle))
    .map((paragraph) => `<b>${escapeHtml(needle)}</b> ${escapeHtml(paragraph)}`)
}

// ---------------------------------------------------------------------------------------------------------------
// The fetch handler.

type Op = 'search' | 'meta' | 'doc' | 'fragment'

/** The operation a request path addresses, by the documented path of MOCK_IK_CONFIG. */
const operationOf = (path: string): Op | null => {
  if (path.startsWith(MOCK_IK_CONFIG.paths.search)) return 'search'
  if (path.startsWith('/docmeta/')) return 'meta'
  if (path.startsWith('/docfragment/')) return 'fragment'
  if (path.startsWith('/doc/')) return 'doc'
  return null
}

/** The document id a document path carries, as the mock stored it. */
const docIdOf = (path: string): string | null => {
  const match = /\/([0-9]{1,12})\/?$/.exec(path.split('?')[0] ?? path)
  return match?.[1] ?? null
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const abortError = (): Error => new DOMException('The mock was aborted.', 'AbortError')

/** Waits, but lets go at once when the caller's AbortSignal fires, so no timer outlives the test. */
const wait = (ms: number, signal: AbortSignal | null | undefined): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    if (signal === null || signal === undefined) return
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })

/** slowMs: how long 'slow' waits before answering (longer than MOCK_IK_CONFIG.timeoutMs by default). */
export const createMockIk = (o: { slowMs?: number } = {}): MockIk => {
  const slowMs = o.slowMs ?? MOCK_IK_CONFIG.timeoutMs * 4
  const calls: { method: string; path: string; authorised: boolean }[] = []
  let everywhere: MockIkScenario = 'ok'
  const byPath = new Map<string, MockIkScenario>()

  const scenarioFor = (path: string): MockIkScenario => {
    for (const [prefix, scenario] of byPath) if (path.startsWith(prefix)) return scenario
    return everywhere
  }

  const answer = (op: Op, path: string, form: URLSearchParams): Response => {
    if (op === 'search') {
      const hits = searchHits()
      return json({ docs: hits, found: hits.length })
    }
    const docId = docIdOf(path)
    const doc: MockDoc | undefined = docId === null ? undefined : DOCS[docId]
    // An unknown id answers 404, as the service does: the adapter must call that a failure, never a miss.
    if (doc === undefined) return new Response('Not found', { status: 404 })

    if (op === 'meta') {
      return json({ tid: doc.tid, title: doc.title, docsource: doc.court, publishdate: doc.date, citations: doc.citations })
    }
    if (op === 'doc') {
      return json({ tid: doc.tid, title: doc.title, docsource: doc.court, publishdate: doc.date, doc: doc.html() })
    }
    const query = form.get('formInput') ?? ''
    return json({ tid: doc.tid, title: doc.title, headline: fragmentsFor(doc, query) })
  }

  /** The hard cases that are not a plain answer. Returns null for 'ok', where the documented shape is sent. */
  const hardCase = async (scenario: MockIkScenario, op: Op, path: string, form: URLSearchParams,
    signal: AbortSignal | null | undefined): Promise<Response | null> => {
    if (scenario === 'ok') return null
    if (scenario === 'slow') {
      // The adapter bounds the call with its own AbortSignal; the wait honours it and leaves no timer behind.
      await wait(slowMs, signal)
      return null
    }
    if (scenario === 'empty_search') {
      if (op !== 'search') return null
      return json({ docs: [], found: 0 })
    }
    if (scenario === 'not_json') return new Response('<html>not json at all</html>', { status: 200 })
    if (scenario === 'wrong_json') {
      // Valid JSON of the wrong shape: the document list is not an array, and no title is there to read.
      return json({ docs: 'not an array', tid: path, title: 7, doc: { html: true } })
    }
    if (scenario === 'cut_off') {
      // A 200 whose JSON stops halfway, byte for byte, as a broken upstream connection leaves it.
      const whole = JSON.stringify({ tid: MOCK_DOCS.plain, title: DOCS[MOCK_DOCS.plain]!.title,
        docsource: INVENTED_COURT, doc: DOCS[MOCK_DOCS.plain]!.html() })
      void op
      void form
      return new Response(whole.slice(0, Math.max(1, Math.floor(whole.length / 2))), { status: 200 })
    }
    const status = Number(scenario.slice('status_'.length))
    return new Response('Upstream refused', { status })
  }

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url)
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const authorised = headers.get('authorization') === 'Token ' + MOCK_IK_TOKEN
    // Only the method, the path and whether the token was right are kept: no body is ever read or logged.
    calls.push({ method, path: url.pathname, authorised })
    if (!authorised) return new Response('Unauthorised', { status: 401 })

    const op = operationOf(url.pathname)
    if (op === null) return new Response('Not found', { status: 404 })

    // The only body the mock reads is the documented form, field by field.
    const raw = typeof init?.body === 'string' ? init.body : ''
    const form = new URLSearchParams(raw)

    const hard = await hardCase(scenarioFor(url.pathname), op, url.pathname, form, init?.signal)
    if (hard !== null) return hard
    return answer(op, url.pathname, form)
  }

  return {
    fetch: fetchImpl as typeof fetch,
    set(scenario, onlyPath) {
      if (onlyPath === undefined) everywhere = scenario
      else byPath.set(onlyPath, scenario)
    },
    calls,
    textOf(docId: string): string {
      const doc = DOCS[docId]
      // An id the mock does not hold has no text: refusing is the only honest answer here.
      if (doc === undefined) throw new RangeError('the mock holds no document with that id')
      return doc.text()
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The ledger.

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A ledger with the Durable Object's semantics for tests: every operation runs through applyLedgerOp over an in-memory
 * store, one at a time in arrival order, so concurrent claims are serialised exactly as the DO serialises them.
 */
export const createMemoryLedger = (): UsageLedger & { reservationsOpen(): number } => {
  const store = new Map<string, unknown>()
  /** The same promise chain the Durable Object keeps: each op waits for the one before it, success or failure. */
  let tail: Promise<unknown> = Promise.resolve()

  /** Reads the op's keys, applies, then writes, with nothing awaited in between: one atomic step. */
  const step = async <T>(op: LedgerOp): Promise<T> => {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (store.has(key)) values.set(key, store.get(key))
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) store.delete(key)
      else store.set(key, value)
    }
    return result as T
  }

  /** The caller never chooses a reservation id, as with the Durable Object: the ledger makes one. */
  const run = <T>(op: LedgerOp): Promise<T> => {
    const next = tail.then(() => step<T>(op), () => step<T>(op))
    tail = next.then(() => undefined, () => undefined)
    return next
  }

  return {
    getUsage: (account: string, month: MonthKey): Promise<UsageRecord> => run({ op: 'getUsage', account, month }),
    claim: (account, month, need, limits) =>
      run({ op: 'claim', account, month, need, limits, reservationId: crypto.randomUUID() }),
    claimIk: (account, month, microUsd, limits) =>
      run({ op: 'claimIk', account, month, microUsd, limits, reservationId: crypto.randomUUID() }),
    settle: (reservation, actualMicroUsd) =>
      run<null>({ op: 'settle', reservation, actualMicroUsd }).then(() => undefined),
    release: (reservation) => run<null>({ op: 'release', reservation }).then(() => undefined),
    totalSpend: (month) => run({ op: 'totalSpend', month }),
    /** Reservations still live: reserved and neither settled nor released. A test's check that nothing was left open. */
    reservationsOpen(): number {
      let open = 0
      for (const value of store.values()) if (isRecord(value) && value.state === 'reserved') open += 1
      return open
    },
  }
}
