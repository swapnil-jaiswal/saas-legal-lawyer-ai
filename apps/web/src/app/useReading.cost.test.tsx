// PLAN3 3b: the cost notice before a document of more than 50 pages is read. 50 pages go straight to reading; 51 ask
// the relay for an estimate and wait for the advocate's choice. A failed, unknown, damaged or slow estimate never
// stops a reading. Invented names, pages and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import { translate } from '@arzi/core/i18n'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import type { ReadingRequest } from '@arzi/core/apiReading'
import { UiLangProvider } from '../i18n/language'
import { CostNotice } from './CostNotice'
import { ESTIMATE_TIMEOUT_MS, readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const LINE = 'A page of the document about the rent and the notice that was served.'

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const docOf = (pages: number, name = 'long-document.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `${LINE} Page ${i + 1}.` })),
})

const answer = { task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points: [] } }

type EstimateSpec = { status?: number; json?: unknown } | 'hang' | 'throw'

const fakeRelay = (estimate: EstimateSpec = { json: { aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 } }) => {
  const calls: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    calls.push({ url, body })
    if (url.endsWith('/v1/reading/estimate')) {
      if (estimate === 'hang') return new Promise<Response>(() => undefined)
      if (estimate === 'throw') throw new Error('could not reach the estimate')
      const status = estimate.status ?? 200
      const parsed: unknown = estimate.json ?? {}
      return new Response(JSON.stringify(parsed), { status })
    }
    if (url.endsWith('/v1/reading')) return new Response(JSON.stringify(answer), { status: 200 })
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  const estimateCalls = () => calls.filter((call) => call.url.endsWith('/v1/reading/estimate'))
  const readingCalls = () => calls.filter((call) => call.url.endsWith('/v1/reading'))
  return { fetchImpl, estimateCalls, readingCalls }
}

const setup = (relay: ReturnType<typeof fakeRelay>) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
  })
  return { reading, readings }
})

const Host = ({ relay, doc }: { relay: ReturnType<typeof fakeRelay>; doc: ReadDocument }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
  })
  return (
    <>
      <button type="button" onClick={() => reading.onRun({ doc, docHidden: [], task: 'summary' })}>start-reading</button>
      {reading.costNotice === null ? null : <CostNotice {...reading.costNotice} />}
    </>
  )
}

beforeEach(() => {
  readingShared.reset()
})

describe('useReading cost notice', () => {
  it('50 pages: no estimate request, no notice, the reading is sent at once', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(50), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.estimateCalls()).toHaveLength(0)
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('51 pages: asks /v1/reading/estimate, shows the notice, and sends the reading only on Go on', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    expect(relay.estimateCalls()).toHaveLength(1)
    expect(relay.readingCalls()).toHaveLength(0)
    const request = JSON.parse(relay.estimateCalls()[0]?.body ?? '{}') as
      { pages: number; purpose: string; plannedParts?: number; totalBytes?: number }
    expect(relay.estimateCalls()[0]?.url).toContain('/v1/reading/estimate')
    // M3: the client sends the part count and total bytes it planned (this ASCII doc is one short part).
    const totalBytes = docOf(51).pages.reduce((sum, page) => sum + page.text.length, 0)
    expect(request).toEqual({ pages: 51, purpose: 'summary', plannedParts: 1, totalBytes })
    expect(h.result.current.reading.costNotice).toMatchObject({
      pages: 51, estimateMicroUsd: 2_500_000, leftMicroUsd: 9_000_000, fileName: 'long-document.pdf',
    })
    expect(h.result.current.reading.costNotice).not.toHaveProperty('allowanceMicroUsd')

    act(() => h.result.current.reading.costNotice?.onGoOn())
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('Go on twice starts one reading only', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    const goOn = h.result.current.reading.costNotice?.onGoOn
    act(() => {
      goOn?.()
      goOn?.()
    })
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.readingCalls()).toHaveLength(1)
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('Choose another sends nothing', async () => {
    const relay = fakeRelay()
    render(<Host relay={relay} doc={docOf(51)} />)
    await userEvent.click(screen.getByRole('button', { name: 'start-reading' }))
    await screen.findByText('This document has 51 pages')
    await userEvent.click(screen.getByRole('button', { name: 'Choose another' }))
    expect(relay.readingCalls()).toHaveLength(0)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape sends nothing', async () => {
    const relay = fakeRelay()
    render(<Host relay={relay} doc={docOf(51)} />)
    await userEvent.click(screen.getByRole('button', { name: 'start-reading' }))
    await screen.findByText('This document has 51 pages')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(relay.readingCalls()).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it.each<[string, EstimateSpec]>([
    ['failed with 500', { status: 500, json: { error: { code: 'internal', message: 'x' } } }],
    ['unknown (404)', { status: 404, json: { error: { code: 'not_found', message: 'x' } } }],
    ['damaged', { status: 200, json: { aboutMicroUsd: 'many', leftMicroUsd: 10 } }],
    ['with a negative left', { status: 200, json: { aboutMicroUsd: 10, leftMicroUsd: -1 } }],
    ['throwing', 'throw'],
  ])('an estimate %s goes on without a notice', async (_name, estimate) => {
    const relay = fakeRelay(estimate)
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.estimateCalls()).toHaveLength(1)
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('a slowed-down estimate times out and the reading goes on without a notice', async () => {
    vi.useFakeTimers()
    try {
      const relay = fakeRelay('hang')
      const h = setup(relay)
      act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
      expect(relay.estimateCalls()).toHaveLength(1)
      expect(relay.readingCalls()).toHaveLength(0)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESTIMATE_TIMEOUT_MS)
        for (let i = 0; i < 10; i += 1) await Promise.resolve()
      })
      expect(relay.readingCalls()).toHaveLength(1)
      expect(h.result.current.reading.costNotice).toBeNull()
      expect(h.result.current.readings).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a limit_reached refusal with no readable stop maps to the plain limit sentence, never a bare key', async () => {
    const relay = fakeRelay()
    const original = relay.fetchImpl
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/reading')) {
        return new Response(JSON.stringify({ error: { code: 'limit_reached', message: 'stopped' } }), { status: 429 })
      }
      return original(input, init)
    }) as typeof fetch
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc: docOf(1), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.limit_stopped_plain'))
    expect(h.result.current.reading.noticeParams).toBeNull()
    expect(h.result.current.reading.fault).toBeNull()
    expect(h.result.current.readings).toEqual([])
  })
})

// PLAN3 3b review fixes: Go on keeps the docId and only missing parts, one request replaces a cost question, a real
// limit on the only part is a refusal, an estimate without a dollar limit is worded, the timeout covers the body and
// the page count is the number of pages that will really be sent. Invented text only.
describe('useReading stopped-reading and cost review cases', () => {
  const UNTIL = 1_893_456_000_000
  const LONG_SENTENCE = 'the tenant denied the claim and the landlord proved the rent. '
  const longPage = (n: number): string => {
    let text = `Page ${n}. ${LONG_SENTENCE}`
    while (text.length < 65_000) text += LONG_SENTENCE
    return text.slice(0, 65_000)
  }
  const longDoc = (pages: number): ReadDocument => ({
    name: 'long-document.pdf', source: 'pdf',
    pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
      status: 'read' as const, text: longPage(i + 1) })),
  })
  const okBody = (b: ReadingRequest) => ({
    task: b.task, requestId: b.requestId, truncated: false,
    summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
    output: { points: [{ heading: 'facts', text: 'A point.', page: 1, quote: 'the tenant denied the claim' }] },
  })
  const uuidSeq = () => {
    let n = 0
    return () => { n += 1; return `0b6f8c2e-5d1a-4c3b-9e7f-${String(n).padStart(12, '0')}` }
  }
  const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  const setupWith = (fetchImpl: typeof fetch) => renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: uuidSeq(),
    })
    return { reading, readings }
  })

  it('Go on after a stopped 5-part reading keeps its docId and sends only parts 3-5', async () => {
    const sent: ReadingRequest[] = []
    const state = { phase: 'stop' }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading')) {
        sent.push(body)
        if (state.phase === 'stop' && body.task === 'reading_summary' && body.part.index === 2) {
          return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
            limit: 'day_drafts', untilMs: UNTIL }, 429)
        }
        return json(okBody(body))
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const doc = longDoc(5)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const first = h.result.current.readings[0]
    expect(first?.results[0]?.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 2, of: 5 })
    const firstCount = sent.length
    expect(sent.map((b) => b.part.index)).toEqual([0, 1, 2])

    state.phase = 'goon'
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings[0]?.results[0]?.stopped).toBeUndefined())
    const second = sent.slice(firstCount)
    const secondParts = second.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)
    expect(secondParts).toEqual([2, 3, 4])
    expect(second.every((b) => b.docId === first?.id)).toBe(true)
    expect(h.result.current.readings.map((r) => r.id)).toEqual([first?.id])
  })

  it('a stopped reading keeps its questions on Go on, and another task never overwrites it', async () => {
    const state = { stop: true }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (!url.endsWith('/v1/reading')) return json({}, 404)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (state.stop && body.part.index === 2) {
        return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
          limit: 'day_drafts', untilMs: UNTIL }, 429)
      }
      // The points of okBody fit a summary; a review with nothing to report is an empty list.
      return json(body.task === 'reading_summary' ? okBody(body) : { ...okBody(body), output: { points: [] } })
    }) as typeof fetch
    const newUuid = uuidSeq()
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid,
      })
      return { reading, readings, setReadings }
    })
    const doc = longDoc(5)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const first = h.result.current.readings[0] as ReadingRecord
    expect(first.results[0]?.stopped).toBeDefined()

    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // The same paper read for another purpose is a reading of its own: the stopped summary stays as it was.
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(2))
    expect(h.result.current.readings[0]).toEqual(first)
    expect(h.result.current.readings[1]?.id).not.toBe(first.id)

    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // A question asked of the stopped review stays beside the full result after Go on.
    const review = h.result.current.readings[1] as ReadingRecord
    const asked = { ...(review.results[0] as ReadingRecord['results'][number]), stopped: undefined, points: [] }
    act(() => h.result.current.setReadings((all) => all.map((one) => (one.id === review.id
      ? { ...one, results: [...one.results, asked], followUps: { used: 1, limit: 15 } } : one))))
    state.stop = false
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review' }))
    await waitFor(() => expect(h.result.current.readings[1]?.results[0]?.stopped).toBeUndefined())
    expect(h.result.current.readings).toHaveLength(2)
    expect(h.result.current.readings[1]?.id).toBe(review.id)
    expect(h.result.current.readings[1]?.results).toHaveLength(2)
    expect(h.result.current.readings[1]?.results[1]).toEqual(asked)
    expect(h.result.current.readings[1]?.followUps.used).toBe(1)
  })

  it('Go on after a stop at the join keeps its docId and sends only the join', async () => {
    const sent: ReadingRequest[] = []
    const state = { phase: 'join' }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading')) {
        sent.push(body)
        if (state.phase === 'join' && body.task === 'reading_join') {
          return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
            limit: 'day_drafts', untilMs: UNTIL }, 429)
        }
        return json(okBody(body))
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const doc = longDoc(3)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const first = h.result.current.readings[0]
    expect(first?.results[0]?.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 3, of: 3 })
    const firstCount = sent.length

    state.phase = 'goon'
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings[0]?.results[0]?.stopped).toBeUndefined())
    const second = sent.slice(firstCount)
    expect(second.map((b) => b.task)).toEqual(['reading_join'])
    expect(second.every((b) => b.docId === first?.id)).toBe(true)
  })

  it('a cost notice pending for one document does not swallow a later reading request', async () => {
    const estimateBodies: unknown[] = []
    const readingBodies: ReadingRequest[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) {
        estimateBodies.push(body)
        return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 })
      }
      if (url.endsWith('/v1/reading')) {
        readingBodies.push(body)
        return json(okBody(body))
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const docA: ReadDocument = { name: 'first-document.pdf', source: 'pdf',
      pages: Array.from({ length: 51 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
        status: 'read' as const, text: `Page ${i + 1}. ${LONG_SENTENCE}` })) }
    const docB: ReadDocument = { name: 'second-document.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: `Page 1. ${LONG_SENTENCE}` }] }
    act(() => h.result.current.reading.onRun({ doc: docA, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())

    act(() => h.result.current.reading.onRun({ doc: docB, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    // Decision: the old notice for A is replaced; 1-page B needs no estimate and is read straight away.
    expect(estimateBodies).toHaveLength(1)
    expect(readingBodies.some((b) => b.pages.length === 1)).toBe(true)
    expect(h.result.current.reading.costNotice).toBeNull()
  })

  it('closing the panel clears an unanswered cost question', async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 })
      if (url.endsWith('/v1/reading')) return json(okBody(body))
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: longDoc(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.costNotice).toBeNull())
  })

  it('a full 429 limit refusal on the only part names the limit and the date for a day limit', async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      void init
      if (url.endsWith('/v1/reading')) {
        return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
          limit: 'day_drafts', untilMs: UNTIL }, 429)
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const doc: ReadDocument = { name: 'one-page.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: `Page 1. ${LONG_SENTENCE}` }] }
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // Decision: a day limit names only the India date from which one can go on, as the drafting banner does.
    expect(h.result.current.reading.noticeKey).toBe('reading.limit_stopped_from')
    expect(h.result.current.reading.noticeKey).not.toBe('limit_reached')
    expect(h.result.current.reading.noticeParams).toEqual({
      limit: 'You have reached the limit for one day.', date: '1 January 2030' })
    expect(translate('en', 'reading.limit_stopped_from', h.result.current.reading.noticeParams ?? {}))
      .toBe('Stopped: You have reached the limit for one day. You can go on from 1 January 2030.')
    expect(h.result.current.readings).toHaveLength(0)
  })

  it('an hour limit refusal keeps its India time in the notice', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
          limit: 'hour_dollars', untilMs: UNTIL }, 429)
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const doc: ReadDocument = { name: 'one-page.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: `Page 1. ${LONG_SENTENCE}` }] }
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(h.result.current.reading.noticeKey).toBe('reading.limit_stopped_until')
    expect(h.result.current.reading.noticeParams).toEqual({
      limit: 'You have reached the limit for one hour.', time: '5:30 am' })
    expect(h.result.current.readings).toHaveLength(0)
  })

  it('a day limit refusal names the date in Hindi and an hour limit at midnight reads आधी रात को (भारतीय समय)', async () => {
    const midnight = Date.UTC(2030, 0, 1, 18, 30) // 2 January 2030, 12:00 am IST
    const fetchFor = (limit: 'day_drafts' | 'hour_dollars', untilMs: number) => (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' }, limit, untilMs }, 429)
      }
      return json({}, 404)
    }) as typeof fetch
    const setupHindi = (fetchImpl: typeof fetch) => renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: uuidSeq(),
      })
      return { reading, readings }
    }, { wrapper: ({ children }) => <UiLangProvider value="hi">{children}</UiLangProvider> })
    const doc: ReadDocument = { name: 'one-page.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: `Page 1. ${LONG_SENTENCE}` }] }

    const day = setupHindi(fetchFor('day_drafts', midnight))
    act(() => day.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(day.result.current.reading.busy).toBe(false))
    expect(day.result.current.reading.noticeKey).toBe('reading.limit_stopped_from')
    expect(day.result.current.reading.noticeParams).toEqual({
      limit: 'आप एक दिन की सीमा तक पहुँच गए हैं।', date: '2 जनवरी 2030' })
    expect(translate('hi', 'reading.limit_stopped_from', day.result.current.reading.noticeParams ?? {}))
      .toBe('रुक गया: आप एक दिन की सीमा तक पहुँच गए हैं। आप 2 जनवरी 2030 से आगे बढ़ सकते हैं।')

    const hour = setupHindi(fetchFor('hour_dollars', midnight))
    act(() => hour.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(hour.result.current.reading.busy).toBe(false))
    expect(hour.result.current.reading.noticeKey).toBe('reading.limit_stopped_until')
    expect(hour.result.current.reading.noticeParams).toEqual({
      limit: 'आप एक घंटे की सीमा तक पहुँच गए हैं।', time: 'आधी रात को' })
    // Decision: midnight reads आधी रात को (भारतीय समय), the wording of 1.16.0; other times carry no को.
    expect(translate('hi', 'reading.limit_stopped_until', hour.result.current.reading.noticeParams ?? {}))
      .toBe('रुक गया: आप एक घंटे की सीमा तक पहुँच गए हैं। आप आधी रात को (भारतीय समय) आगे बढ़ सकते हैं।')
  })

  it('a refused follow-up names the limit and its time in the notice', async () => {
    let calls = 0
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading')) {
        calls += 1
        if (calls === 1) return json(okBody(body))
        return json({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
          limit: 'period_dollars', untilMs: null }, 429)
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    const doc: ReadDocument = { name: 'one-page.pdf', source: 'pdf',
      pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: `Page 1. ${LONG_SENTENCE}` }] }
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    act(() => h.result.current.reading.onAsk('What did the order say?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.limit_stopped_admin'))
    expect(h.result.current.reading.noticeParams).toEqual({ limit: 'Your allowance is used up.' })
  })

  it('an estimate with no dollar limit shows the cost and nothing of an allowance', async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: null })
      if (url.endsWith('/v1/reading')) return json(okBody(body))
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    act(() => h.result.current.reading.onRun({ doc: longDoc(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    const notice = h.result.current.reading.costNotice
    if (notice === null) return
    render(<CostNotice {...notice} />)
    // Decision: with leftMicroUsd null no limit applies, so the cost is shown and no allowance is mentioned.
    expect(screen.getByText('This reading will cost about $2.50.')).toBeInTheDocument()
    expect(screen.getByRole('dialog').textContent).not.toContain('of your — left')
    expect(screen.getByRole('dialog').textContent).not.toMatch(/allowance/i)
  })

  it('the estimate timeout covers reading the answer body', async () => {
    vi.useFakeTimers()
    try {
      const readingBodies: ReadingRequest[] = []
      const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/v1/me')) return json(me)
        const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
        if (url.endsWith('/v1/reading/estimate')) {
          return new Response(new ReadableStream({ start() {} }), { status: 200 })
        }
        if (url.endsWith('/v1/reading')) {
          readingBodies.push(body)
          return json(okBody(body))
        }
        return json({}, 404)
      }) as typeof fetch
      const h = setupWith(fetchImpl)
      act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESTIMATE_TIMEOUT_MS)
        for (let i = 0; i < 20; i += 1) await Promise.resolve()
      })
      expect(readingBodies).toHaveLength(1)
      expect(h.result.current.reading.costNotice).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('every page of the document counts, also one that could not be read, so 51 pages ask the cost question', async () => {
    const estimateBodies: { pages: number; purpose: string; plannedParts?: number; totalBytes?: number }[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) {
        estimateBodies.push(body as unknown as { pages: number; purpose: string })
        return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 })
      }
      if (url.endsWith('/v1/reading')) return json(okBody(body))
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    // 51 pages, one of them a scan that cannot be read: the document is still 51 pages, so it asks the cost question
    // and the estimate names all 51.
    const doc: ReadDocument = { name: 'mixed-document.pdf', source: 'pdf',
      pages: Array.from({ length: 51 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
        status: (i === 7 ? 'scanned' : 'read') as 'scanned' | 'read',
        text: i === 7 ? '' : `Page ${i + 1}. ${LONG_SENTENCE}` })) }
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    // M3: the planned part count and total bytes of the pages that can be sent go with the estimate request.
    const totalBytes = doc.pages.reduce((sum, page) => sum + page.text.length, 0)
    expect(estimateBodies).toEqual([{ pages: 51, purpose: 'summary', plannedParts: 1, totalBytes }])
    expect(h.result.current.reading.costNotice?.pages).toBe(51)
  })

  it('closing the panel while the estimate is in flight cancels it: no dialog later and nothing is sent', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => { release = resolve })
    const readingBodies: ReadingRequest[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
      if (url.endsWith('/v1/reading/estimate')) {
        await held
        return json({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 })
      }
      if (url.endsWith('/v1/reading')) {
        readingBodies.push(body)
        return json(okBody(body))
      }
      return json({}, 404)
    }) as typeof fetch
    const h = setupWith(fetchImpl)
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: longDoc(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(true))
    act(() => h.result.current.reading.onToggle())
    release()
    await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve() })
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.reading.busy).toBe(false)
    expect(readingBodies).toHaveLength(0)
    expect(h.result.current.readings).toHaveLength(0)
  })
})
