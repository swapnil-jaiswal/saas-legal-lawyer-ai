// S1-11 WIRING: the hook that runs one reading of one document. What is proved here: one document is one docId and
// one call, the pages that leave are the masked ones, a follow-up joins the same record under the same docId, a
// refused call keeps nothing, and a document whose text is no longer in memory never sends a question.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const PAGE_TEXT = `${NAME} filed the suit for recovery of rent in the year 2018.`
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

const doc = (name = 'judgment.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT },
    { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
  ],
})

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 7, followUpsPerDocument: 4, followUpWarnRemaining: 1 },
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 4, remaining: 4 - used },
  output: { points },
})

const GOOD = { heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: 'filed the suit for recovery of rent' }
const BAD = { heading: 'order', text: 'The suit was decreed.', page: 1, quote: 'the suit is decreed with costs' }

/** The relay, faked: /v1/me is answered once and every /v1/reading with the next answer in the queue. */
const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    posts.push({ url, body })
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    const next = answers.shift()
    const status = next?.status ?? 200
    return new Response(JSON.stringify(next?.json ?? {}), { status })
  }) as typeof fetch
  return { posts, fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

/** The hook with the readings it keeps, so a test sees exactly what the draft body would hold. */
const setup = (relay: ReturnType<typeof fakeRelay>, uuids: string[]) => {
  let next = 0
  const onRelayCall = vi.fn()
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
      onRelayCall, now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
    })
    return { reading, readings, onRelayCall }
  })
}

describe('useReading, one document', () => {
  it('sends the masked page once, keeps the record and closes the panel', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD, BAD]) }])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onToggle())
    expect(h.result.current.reading.open).toBe(true)
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(7))
    expect(h.result.current.reading.warnAt).toBe(1)

    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: ['Secret Place'], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(1)
    const body = JSON.parse(posts[0]?.body ?? '{}') as { docId: string; task: string; pages: { text: string }[] }
    expect(body.task).toBe('reading_summary')
    expect(body.docId).toBe(UUID_A)
    expect(body.pages[0]?.text).toContain('[[PARTY_1]]')
    expect(posts[0]?.body ?? '').not.toContain('Quillfeather')

    const record = h.result.current.readings[0]
    expect(record?.id).toBe(UUID_A)
    expect(record?.name).toBe('judgment.pdf')
    expect(record?.docHidden).toEqual(['Secret Place'])
    expect(record?.createdAt).toBe(NOW)
    expect(record?.results[0]?.points).toHaveLength(1)
    expect(record?.results[0]?.notFound).toHaveLength(1)
    expect(record?.results[0]?.unread).toEqual([{ kind: 'page', n: 2 }])
    expect(record?.followUps).toEqual({ used: 0, limit: 4 })
    expect(h.result.current.reading.open).toBe(false)
    expect(h.result.current.onRelayCall).toHaveBeenCalled()
  })

  it('asks a follow-up on the same document under the same docId and adds it to the record', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] sued for rent.', page: 1,
        quote: 'filed the suit for recovery of rent' }], 1) },
    ])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('  what did the court order?  ', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(2)
    const body = JSON.parse(posts[1]?.body ?? '{}') as { task: string; docId: string; question: string }
    expect(body.task).toBe('reading_followup')
    expect(body.docId).toBe(UUID_A)
    expect(body.question).toBe('what did the court order?')
    expect(posts[1]?.body ?? '').not.toContain('Quillfeather')
    expect(h.result.current.readings[0]?.followUps).toEqual({ used: 1, limit: 4 })
  })

  it('gives each document its own docId, so two documents are two units and two records', async () => {
    // One uuid per document for its docId, one per request for its requestId.
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }, { json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay, [UUID_A, UUID_B, UUID_C])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc('one.pdf'), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onRun({ doc: doc('two.pdf'), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(2))

    const ids = relay.readingPosts().map((post) => (JSON.parse(post.body) as { docId: string }).docId)
    expect(ids).toEqual([UUID_A, UUID_C])
    expect(h.result.current.readings.map((record) => record.name)).toEqual(['one.pdf', 'two.pdf'])
  })

  it('keeps nothing when the relay refuses, and says why from the code', async () => {
    const relay = fakeRelay([{ status: 429, json: { error: { code: 'quota_exceeded', message: 'used up' } } }])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('quota_exceeded'))
    // A used-up allowance is not worth pressing again, and no generic line is shown as well.
    expect(h.result.current.reading.fault?.retryable).toBe(false)
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(h.result.current.readings).toEqual([])
    expect(h.result.current.reading.busy).toBe(false)
  })

  it('sends the last run once more only when Try again is pressed, on the same document id', async () => {
    // A busy service: worth pressing again. Nothing is sent until the press, and the retry keeps the document's id
    // so the month is still charged one unit for it.
    const busy = { status: 503, json: { error: { code: 'upstream_unavailable', message: 'busy', retryable: true } } }
    const relay = fakeRelay([busy, { json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('upstream_unavailable'))
    expect(h.result.current.reading.fault?.retryable).toBe(true)
    // Nothing repeats by itself, however long the notice stays.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(relay.readingPosts()).toHaveLength(1)
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const posts = relay.readingPosts()
    expect(posts).toHaveLength(2)
    const ids = posts.map((post) => (JSON.parse(post.body) as { docId: string }).docId)
    expect(ids).toEqual([UUID_A, UUID_A])
    expect(h.result.current.reading.fault).toBeNull()
  })

  it('never asks a question about a document whose text is no longer in memory', () => {
    const relay = fakeRelay([])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onAsk('what did the court order?', h.result.current.readings[0]?.id ?? ''))
    expect(h.result.current.reading.noticeKey).toBe('reading.run_no_document')
    expect(relay.readingPosts()).toEqual([])
  })
})

describe('useReading: a reading cut at the output limit', () => {
  it('keeps the result it got and marks it not complete', async () => {
    const cut = { ...answer('reading_summary', [GOOD]), truncated: true }
    const relay = fakeRelay([{ json: cut }])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const result = h.result.current.readings[0]?.results[0] as
      { incomplete?: boolean; points: { text: string }[] } | undefined
    expect(result?.incomplete).toBe(true)
    expect(result?.points).toHaveLength(1)
    expect(h.result.current.reading.fault).toBeNull()
    expect(h.result.current.reading.noticeKey).toBeNull()
  })
})

describe('useReading: a failed reading that says Try again', () => {
  it('keeps its last run so retryNotice sends that run again only when pressed', async () => {
    const bad = { ...answer('reading_summary', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(h.result.current.readings).toHaveLength(0)
    expect(relay.readingPosts()).toHaveLength(1)
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(relay.readingPosts()).toHaveLength(2)
    expect(h.result.current.reading.noticeKey).toBeNull()
  })
})
