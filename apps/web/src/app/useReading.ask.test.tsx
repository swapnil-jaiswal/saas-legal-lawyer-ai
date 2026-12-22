// S1-FIX: what a follow-up question carries out of the browser, and what a retry costs.
// The real hook, the real masker and a fake relay that records every body. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Harbans Tolwalkar'
const OFFICE = 'Ramesh State'
const PAGE_TEXT = 'Notice to Harbans Tolwalkar was served, and the State was told of it.'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

const doc = (name = 'judgment.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
})

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})

const GOOD = { heading: 'facts', text: '[[PARTY_1]] was served.', page: 1, quote: 'Notice to [[PARTY_1]] was served' }

/** The relay, faked: every /v1/reading answers with the next item of the queue, and every body is kept. */
const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (!url.endsWith('/v1/me')) posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    const status = next?.status ?? 200
    return new Response(JSON.stringify(next?.json ?? {}), { status })
  }) as typeof fetch
  return { posts, fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

const setup = (relay: ReturnType<typeof fakeRelay>, uuids: string[], names = [NAME]) => {
  let next = 0
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap(names), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
    })
    return { reading, readings }
  })
}

describe('a follow-up question leaves the browser masked', () => {
  beforeEach(() => {
    askFlow.clear()
  })

  it('sends a surname alone as the party token, never as the name', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] was served.', page: 1,
        quote: 'Notice to [[PARTY_1]] was served' }], 1) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('What did Tolwalkar say?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    const body = JSON.parse(relay.readingPosts()[1]?.body ?? '{}') as { question?: string }
    expect(body.question).toBe('What did [[PARTY_1]] say?')
    expect(relay.readingPosts()[1]?.body ?? '').not.toContain('Tolwalkar')
    // And the answer the advocate reads has the name put back.
    expect(h.result.current.readings[0]?.results[1]?.question).toBe('What did Tolwalkar say?')
  })

  it('shows a doubtful word as it would go out, then hides it and sends on the advocate choice', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [], 1) }])
    const h = setup(relay, [UUID_A, UUID_B], [NAME, OFFICE])
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('Did the State pay the rent?', h.result.current.readings[0]?.id ?? ''))
    // Nothing was sent: the question waits, shown as it would go out, with the doubtful word marked.
    expect(relay.readingPosts()).toHaveLength(1)
    expect(askFlow.get().pendingFor).toBe(UUID_A)
    expect(askFlow.get().pending?.doubtful).toEqual(['State'])
    expect(askFlow.get().pending?.masked).toBe('Did the State pay the rent?')

    act(() => askFlow.choose('hide'))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    const body = JSON.parse(relay.readingPosts()[1]?.body ?? '{}') as { question?: string }
    expect(body.question).toContain('pay the rent?')
    expect(body.question).not.toContain('State')
    expect(body.question).toContain('[[PARTY_')
    expect(relay.readingPosts()[1]?.body ?? '').not.toContain('State')
    // The word the advocate hid is kept with the reading, so a later question hides it too.
    expect(h.result.current.readings[0]?.docHidden).toEqual(['State'])
    // The screen shows the question as it went out.
    expect(askFlow.get().sentFor).toBe(UUID_A)
    expect(askFlow.get().sent).toContain('pay the rent?')
    expect(askFlow.get().sent).not.toContain('State')
  })

  it('sends the question as it is when the advocate says so', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [], 1) }])
    const h = setup(relay, [UUID_A, UUID_B], [NAME, OFFICE])
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onAsk('Did the State pay the rent?', h.result.current.readings[0]?.id ?? ''))
    expect(askFlow.get().pendingFor).toBe(UUID_A)
    act(() => askFlow.choose('send'))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    const body = JSON.parse(relay.readingPosts()[1]?.body ?? '{}') as { question?: string }
    expect(body.question).toBe('Did the State pay the rent?')
    // Nothing was replaced, so the screen does not pretend the question was changed.
    expect(askFlow.get().sent).toBeNull()
    expect(h.result.current.readings[0]?.docHidden).toEqual([])
  })
})

describe('a run that failed costs one unit when it is started again', () => {
  it('keeps the document id of the failed run for the same document in the same sitting', async () => {
    const relay = fakeRelay([
      { status: 502, json: { error: { code: 'upstream_error', message: 'x' } } },
      { json: answer('reading_summary', [GOOD]) },
    ])
    const h = setup(relay, [UUID_A, UUID_B])
    const one = doc()
    act(() => h.result.current.reading.onRun({ doc: one, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))

    act(() => h.result.current.reading.onRun({ doc: one, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const bodies = relay.readingPosts().map((post) => JSON.parse(post.body) as { docId: string })
    expect(bodies).toHaveLength(2)
    expect(bodies[0]?.docId).toBe(UUID_A)
    // One document, one unit: the retry carries the same id, so the ledger counts it once.
    expect(bodies[1]?.docId).toBe(UUID_A)
  })

  it('gives a fresh document its own id, whether or not the last run worked', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_summary', [GOOD]) },
    ])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onRun({ doc: doc('one.pdf'), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onRun({ doc: doc('two.pdf'), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(2))
    const bodies = relay.readingPosts().map((post) => JSON.parse(post.body) as { docId: string })
    // Each run takes one id for the document and one for the request, so the second document is the third id.
    expect(bodies.map((body) => body.docId)).toEqual([UUID_A, UUID_C])
  })
})
