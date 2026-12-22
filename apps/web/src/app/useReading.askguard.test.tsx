// A follow-up question with a visible name part, a phone number or an Aadhaar-like number is held before anything is
// sent, and names what is visible. Invented names and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Balmir Qoshelle'
const PAGE_TEXT = 'Balmir Qoshelle filed the suit for recovery of rent.'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const PHONE = ['98', '765', '43210'].join(' ')
const AADHAAR = ['2345', '6789', '0123'].join(' ')

const doc: ReadDocument = {
  name: 'plaint.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})
const GOOD = { heading: 'facts', text: '[[PARTY_1]] filed the suit.', page: 1, quote: 'filed the suit for recovery of rent' }

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/reading')) posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts }
}

const setup = (relay: ReturnType<typeof fakeRelay>, names: string[] = [NAME]) => {
  let next = 0
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap(names), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => [UUID_A, UUID_B][next++] ?? UUID_B,
    })
    return { reading, readings }
  })
}

beforeEach(() => {
  askFlow.clear()
})

describe('a follow-up question that carries a number is held', () => {
  it('holds the phone and Aadhaar question, names both kinds and sends nothing yet', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [], 1) }])
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    const question = `Is ${PHONE} his number and ${AADHAAR} his Aadhaar?`
    act(() => h.result.current.reading.onAsk(question, h.result.current.readings[0]?.id ?? ''))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(askFlow.get().pendingFor).toBe(UUID_A)
    expect(askFlow.get().pending?.masked).toBe(question)
    expect(askFlow.get().pending?.doubtful).toEqual([])
    expect([...(askFlow.get().pending?.warnings ?? [])].sort()).toEqual(['aadhaar_like', 'phone'])

    act(() => askFlow.choose('send'))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    const body = JSON.parse(relay.readingPosts()[1]?.body ?? '{}') as { question?: string }
    expect(body.question).toBe(question)
  })

  it('still masks a surname alone before the question leaves', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [], 1) }])
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('What did Qoshelle say?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    const body = relay.readingPosts()[1]?.body ?? ''
    expect(body).not.toContain('Qoshelle')
    expect(body).toContain('[[PARTY_1]]')
  })
})
