// M1: a throw in the reading client before the first post keeps the plain run_failed notice and shows no
// cannot-tell fault. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const PAGE_TEXT = `${NAME} filed the suit for recovery of rent in the year 2018.`
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const doc = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
})

const me = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})

const GOOD = { heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1,
  quote: 'filed the suit for recovery of rent' }

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: string[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    posts.push(typeof init?.body === 'string' ? init.body : '')
    const next = answers.shift()
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { posts, fetchImpl }
}

const setup = (relay: ReturnType<typeof fakeRelay>, uuids: string[]) => {
  const queue = [...uuids]
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => {
        const next = queue.shift()
        if (next === undefined) throw new Error('no id')
        return next
      },
    })
    return { reading, readings }
  })
}

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('M1: a throw before the first post is a plain failure, not cannot-tell', () => {
  it('a run whose request id throws before any post shows run_failed and no fault', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay, [UUID_A])
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.run_failed'))
    expect(relay.posts).toHaveLength(0)
    expect(h.result.current.reading.fault).toBeNull()
  })

  it('a follow-up whose request id throws before any post shows run_failed and no fault', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [GOOD], 1) },
    ])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(relay.posts).toHaveLength(1)
    act(() => h.result.current.reading.onAsk('What did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.run_failed'))
    expect(relay.posts).toHaveLength(1)
    expect(h.result.current.reading.fault).toBeNull()
  })
})
