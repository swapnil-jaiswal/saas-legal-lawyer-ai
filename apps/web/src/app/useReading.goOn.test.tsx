// Go on with a stopped reading: no second cost question, and never parts of two languages in one result. Invented text.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadingTransport } from '../contractReading'
import { createReadingPendingStore, runReading } from '../reading/readingClient'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UNTIL = 1_893_456_000_000
const PAGE_CHARS = 65_000
const SENTENCE = 'the tenant denied the claim and the landlord proved the rent. '
const MAP = buildMaskMap([NAME])

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const longText = (n: number): string => {
  let text = `Page ${n}. ${SENTENCE}`
  while (text.length < PAGE_CHARS) text += SENTENCE
  return text.slice(0, PAGE_CHARS)
}

const docOf = (pages: number, long: boolean, name = 'document.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: long ? longText(i + 1) : `Page ${i + 1}. ${SENTENCE}` })),
})

const okAnswer = (b: ReadingRequest) => ({
  task: b.task, requestId: b.requestId, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points: [{ heading: 'facts', text: 'A point.', page: 1, quote: 'the tenant denied the claim' }] },
})

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status })

const uuidGen = () => {
  let n = 0
  return () => { n += 1; return `0b6f8c2e-5d1a-4c3b-9e7f-${String(n).padStart(12, '0')}` }
}

const setup = (fetchImpl: typeof fetch, newUuid: () => string,
  pending?: ReturnType<typeof createReadingPendingStore>) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
    maskMap: MAP, readings, onReadings: setReadings, now: () => NOW, newUuid,
    ...(pending === undefined ? {} : { pending }),
  })
  return { reading, readings }
})

beforeEach(() => {
  readingShared.reset()
})

describe('Go on after a stopped long (over 50 pages) reading', () => {
  it('resumes the reading instead of asking for the estimate and the cost notice again', async () => {
    const sent: ReadingRequest[] = []
    const estimates: unknown[] = []
    const state = { phase: 'stop' }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) {
        estimates.push(body)
        return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 })
      }
      if (url.endsWith('/v1/reading')) {
        sent.push(body)
        if (state.phase === 'stop' && body.task === 'reading_summary' && body.part.index === 2) {
          return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
            limit: 'day_drafts', untilMs: UNTIL }, 429)
        }
        return json(okAnswer(body))
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setup(fetchImpl, uuidGen())
    const doc: ReadDocument = { name: 'long-document.pdf', source: 'pdf',
      pages: Array.from({ length: 51 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
        status: 'read' as const, text: `Page ${i + 1}. ${SENTENCE.repeat(120)}` })) }
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    const notice = h.result.current.reading.costNotice
    act(() => notice?.onGoOn())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(h.result.current.readings[0]?.results[0]?.stopped?.partsDone).toBe(2)
    const sentBefore = sent.length
    const estimatesBefore = estimates.length

    state.phase = 'goon'
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings[0]?.results[0]?.stopped).toBeUndefined())
    // A Go on is not a new document: it must not ask for the estimate or a cost confirmation again.
    expect(estimates.length).toBe(estimatesBefore)
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(sent.slice(sentBefore).some((b) => b.task === 'reading_summary' && b.part.index === 3)).toBe(true)
  })
})

describe('Go on in another language', () => {
  const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({
    task: b.task, requestId: b.requestId, output, truncated: false,
    summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
  })
  const pointFor = (page: number, label: string) => ({
    points: [{ heading: 'facts', text: `Point of part ${page} (${label}).`, page: 1,
      quote: 'the tenant denied the claim' }],
  })
  it('Go on in Hindi after an English stop must not mix English part replies into the Hindi join', async () => {
    const doc = docOf(5, true)
    const store = createReadingPendingStore()
    const sent: ReadingRequest[] = []
    const first: ReadingTransport = { post: async (b) => {
      sent.push(b)
      if (b.task === 'reading_summary' && b.part.index === 2) {
        return { ok: false, status: 429, code: 'limit_reached', message: 'A limit stopped this call.',
          body: { error: { code: 'limit_reached', message: 'A limit stopped this call.' }, limit: 'day_drafts',
            untilMs: UNTIL } }
      }
      return { ok: true, body: reply(b, pointFor(b.part.index + 1, 'EN')) }
    } }
    await runReading({ task: 'summary', docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61', doc, map: MAP, docHidden: [],
      newRequestId: (() => { let n = 0; return () => `req-${++n}` })() },
    { transport: first, approve: async () => true, pending: store })
    const secondSent: ReadingRequest[] = []
    const second: ReadingTransport = { post: async (b) => {
      secondSent.push(b)
      return { ok: true, body: reply(b, pointFor(1, 'HI')) }
    } }
    await runReading({ task: 'summary', docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61', doc, map: MAP, docHidden: [],
      language: 'hi', newRequestId: (() => { let n = 0; return () => `req2-${++n}` })() },
    { transport: second, approve: async () => true, pending: store })
    const parts = secondSent.filter((b) => b.task === 'reading_summary')
    // A Hindi reading must send its own parts; reusing English part replies in a Hindi join mixes the two.
    expect(parts.map((b) => b.part.index)).toEqual([0, 1, 2, 3, 4])
    expect(parts.every((b) => b.language === 'hi')).toBe(true)
  })
})

// Decision: finished parts of a failed reading are kept for Try again on the same document only. A new document or a
// sign-out clears them, so no part of one document ever rides into another.
describe('kept parts never carry over to another document or past sign-out', () => {
  const pageB = (n: number): string => {
    let text = `Page ${n} of B. ${SENTENCE}`
    while (text.length < PAGE_CHARS) text += SENTENCE
    return text.slice(0, PAGE_CHARS)
  }
  const docB: ReadDocument = {
    name: 'b.pdf', source: 'pdf',
    pages: Array.from({ length: 7 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
      status: 'read' as const, text: pageB(i + 1) })),
  }

  const makeRelay = () => {
    const sent: ReadingRequest[] = []
    const state = { failLast: true, marker: 'A' }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
        sent.push(body)
        if (state.failLast && body.task === 'reading_summary' && body.part.index === 6) {
          return json({ error: { code: 'upstream_error', message: 'The reading service did not answer.' } }, 502)
        }
        const answer = okAnswer(body)
        const partText = body.task === 'reading_join' ? `Joined ${state.marker}.` : `Point ${state.marker} ${body.part.index + 1}.`
        return json({ ...answer,
          output: { points: [{ heading: 'facts', text: partText, page: 1, quote: 'the tenant denied the claim' }] } })
      }
      return json({}, 404)
    }) as typeof fetch
    return { fetchImpl, sent, state }
  }

  it('a new document clears the kept parts and sends all of its own parts', async () => {
    const relay = makeRelay()
    const store = createReadingPendingStore()
    const h = setup(relay.fetchImpl, uuidGen(), store)
    const docA = docOf(7, true, 'a.pdf')
    act(() => h.result.current.reading.onRun({ doc: docA, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(relay.sent.filter((b) => b.task === 'reading_summary')).toHaveLength(7)
    const docIdA = relay.sent[0]?.docId
    // The failed document's kept parts are in the same store before the new document is read.
    expect(store.pending.size).toBe(1)
    expect([...store.pending.values()][0]?.docId).toBe(docIdA)

    relay.state.failLast = false
    relay.state.marker = 'B'
    act(() => h.result.current.reading.onRun({ doc: docB, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    // The clear line in useReading removes every old entry: without it the old signature entry would still be here.
    expect(store.pending.size).toBe(0)
    const after = relay.sent.slice(7)
    expect(after.every((b) => b.docId !== docIdA)).toBe(true)
    expect(after.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([0, 1, 2, 3, 4, 5, 6])
    const joins = after.filter((b) => b.task === 'reading_join')
    expect(joins).toHaveLength(1)
    const forwarded = JSON.stringify(joins[0]?.partResults ?? null)
    expect(joins[0]?.partResults).toHaveLength(7)
    expect(forwarded).not.toContain('Point A')
    expect(forwarded).toContain('Point B')
  })

  it('sign-out (unmount) clears the kept parts: the same store is empty and a new session sends every part again',
    async () => {
    const relay = makeRelay()
    const doc = docOf(7, true, 'a.pdf')
    // The one store is observed across the unmount, so the clear itself is tested and not a fresh hook's empty store.
    const store = createReadingPendingStore()
    const first = setup(relay.fetchImpl, uuidGen(), store)
    act(() => first.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(first.result.current.reading.busy).toBe(false))
    expect(relay.sent.filter((b) => b.task === 'reading_summary')).toHaveLength(7)
    const docId = relay.sent[0]?.docId
    expect(store.pending.size).toBe(1)
    first.unmount()
    expect(store.pending.size).toBe(0)

    relay.state.failLast = false
    relay.state.marker = 'C'
    // A new hook over the same store with the same document and the same docId, as if the same advocate signed in.
    const second = setup(relay.fetchImpl, uuidGen(), store)
    act(() => second.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(second.result.current.readings).toHaveLength(1))
    const after = relay.sent.slice(7)
    expect(after.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(after.filter((b) => b.task === 'reading_join')).toHaveLength(1)
    expect(after.every((b) => b.docId === docId)).toBe(true)
  })
})

// M1: pressing Run while signed out must refuse before the kept store is touched, so signing in and pressing Retry
// sends only the parts still missing and the join, never a finished part again. Invented text only.
describe('Run while signed out keeps finished parts for Retry after sign-in', () => {
  it('nothing is deleted or sent signed out; after sign-in Retry sends only the missing parts and the join', async () => {
    const sent: ReadingRequest[] = []
    const state = { signedIn: true, fail: true }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
        sent.push(body)
        if (state.fail && body.task === 'reading_summary' && body.part?.index === 3) {
          return json({ error: { code: 'unauthenticated', message: 'Sign in again.' } }, 401)
        }
        const answer = okAnswer(body)
        const partText = body.task === 'reading_join' ? 'Joined A.' : `Point A ${body.part?.index ?? 0}.`
        return json({ ...answer,
          output: { points: [{ heading: 'facts', text: partText, page: 1, quote: 'the tenant denied the claim' }] } })
      }
      return json({}, 404)
    }) as typeof fetch
    const store = createReadingPendingStore()
    let token: string | null = 'token-test'
    const doc = docOf(7, true, 'a.pdf')
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => token, fetchImpl,
        maskMap: MAP, readings, onReadings: setReadings, now: () => NOW, newUuid: uuidGen(), pending: store,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // Parts 1-3 finished and are kept; part 4 failed with unauthenticated.
    expect(sent.filter((b) => b.task === 'reading_summary').map((b) => b.part?.index)).toEqual([0, 1, 2, 3])
    expect(store.pending.size).toBe(1)
    const docId = sent[0]?.docId
    const before = sent.length

    token = null
    state.signedIn = false
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // Signed out: nothing was sent and the kept parts are still in the store.
    expect(sent.length).toBe(before)
    expect(store.pending.size).toBe(1)

    token = 'token-test'
    state.signedIn = true
    state.fail = false
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const after = sent.slice(before)
    expect(after.filter((b) => b.task === 'reading_summary').map((b) => b.part?.index)).toEqual([3, 4, 5, 6])
    expect(after.filter((b) => b.task === 'reading_join')).toHaveLength(1)
    expect(after.every((b) => b.docId === docId)).toBe(true)
  })
})
