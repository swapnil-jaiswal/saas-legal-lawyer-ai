// A question goes with the id of the reading it was typed under. Two readings of one draft: a question under the
// first never goes out with the second document. The real hook, the real masker and a fake relay. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Harbans Tolwalkar'
const FIRST_TEXT = 'The first paper says the notice was served in June.'
const SECOND_TEXT = 'The second paper says the rent was paid in March.'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const UUID_D = 'e1d2c3b4-a5f6-4e7d-8c9b-0a1f2e3d4c5b'
const GOOD = { heading: 'facts', text: 'The notice was served.', page: 1, quote: 'the notice was served' }
const GOOD_SECOND = { heading: 'facts', text: 'The rent was paid.', page: 1, quote: 'the rent was paid in March' }

const doc = (name: string, text: string): ReadDocument => ({
  name, source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }],
})

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})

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

const setup = (relay: ReturnType<typeof fakeRelay>, uuids: string[]) => {
  let next = 0
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
    })
    return { reading, readings }
  })
}

/** Two readings of one draft: the first paper, then the second, so the second document is the one in memory. */
const twoReadings = async (relay: ReturnType<typeof fakeRelay>) => {
  const h = setup(relay, [UUID_A, UUID_B, UUID_C])
  act(() => h.result.current.reading.onRun({ doc: doc('first.pdf', FIRST_TEXT), docHidden: [], task: 'summary' }))
  await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
  act(() => h.result.current.reading.onRun({ doc: doc('second.pdf', SECOND_TEXT), docHidden: [], task: 'summary' }))
  await waitFor(() => expect(h.result.current.readings[1]?.results).toHaveLength(1))
  await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
  return h
}

describe('a question goes with the reading it was typed under', () => {
  beforeEach(() => {
    askFlow.clear()
  })

  it('a question under the first reading sends nothing with the second document and shows the notice', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_summary', [GOOD]) }])
    const h = await twoReadings(relay)
    expect(h.result.current.readings[0]?.id).toBe(UUID_A)
    expect(h.result.current.readings[1]?.id).toBe(UUID_C)

    act(() => h.result.current.reading.onAsk('When was the rent paid?', UUID_A))
    expect(relay.readingPosts()).toHaveLength(2)
    expect(h.result.current.reading.noticeKey).toBe('reading.run_no_document')
    expect(askFlow.get().pendingFor).toBeNull()
    expect(h.result.current.readings[0]?.results).toHaveLength(1)
    expect(h.result.current.readings[1]?.results).toHaveLength(1)
  })

  it('a question under the second reading is sent with the second document', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_summary', [GOOD_SECOND]) }, { json: answer('reading_followup', [{ ...GOOD_SECOND, heading: 'answer' }], 1) }])
    const h = await twoReadings(relay)

    act(() => h.result.current.reading.onAsk('When was the rent paid?', UUID_C))
    await waitFor(() => expect(h.result.current.readings[1]?.results).toHaveLength(2))
    expect(relay.readingPosts()).toHaveLength(3)
    const body = relay.readingPosts()[2]?.body ?? ''
    expect(body).toContain(SECOND_TEXT)
    expect(body).not.toContain(FIRST_TEXT)
    expect(h.result.current.readings[0]?.results).toHaveLength(1)
  })

  it('a question under an id the draft does not hold sends nothing and shows the notice', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_summary', [GOOD]) }])
    const h = await twoReadings(relay)

    act(() => h.result.current.reading.onAsk('When was the rent paid?', UUID_D))
    expect(relay.readingPosts()).toHaveLength(2)
    expect(h.result.current.reading.noticeKey).toBe('reading.run_no_document')
  })
})
