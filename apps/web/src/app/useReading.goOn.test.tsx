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

const setup = (fetchImpl: typeof fetch, newUuid: () => string) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
    maskMap: MAP, readings, onReadings: setReadings, now: () => NOW, newUuid,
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
