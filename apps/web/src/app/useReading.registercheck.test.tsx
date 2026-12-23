// The reading path passes the same last check as the other senders: just before every post to /v1/reading the words
// typed here are written and the stored register is read. A name the text was not masked with stops the post; nothing
// is sent, the fresh preview opens and a new tick is needed. Invented names and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const NAME = 'Harbans Tolwalkar'
const PAGE_TEXT = 'Notice to Harbans Tolwalkar was served at his house.'

const doc: ReadDocument = {
  name: 'notice.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})
const GOOD = { heading: 'facts', text: '[[PARTY_1]] was served.', page: 1, quote: 'Notice to [[PARTY_1]] was served' }

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
    posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

const setup = (relay: ReturnType<typeof fakeRelay>, registerIsCurrent: (names: ReadonlySet<string>) => Promise<boolean>,
  maskMap: MaskMap = buildMaskMap([NAME])) => renderHook(({ map }: { map: MaskMap }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
    fetchImpl: relay.fetchImpl, maskMap: map, readings, onReadings: setReadings,
    registerIsCurrent, now: () => NOW, newUuid: () => UUID_A,
  })
  return { reading, readings }
}, { initialProps: { map: maskMap } })

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('the reading last check before every post', () => {
  it('stops a follow-up when the stored register added a name, opens a fresh preview and sends nothing', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }])
    let current = true
    const check = vi.fn(async (_names: ReadonlySet<string>): Promise<boolean> => current)
    const h = setup(relay, check)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(check).toHaveBeenCalledTimes(1)
    expect(check.mock.calls[0]?.[0].size).toBe(1)

    current = false
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('workspace.msg.register_moved'))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(h.result.current.reading.fault).toBeNull()
    const pending = askFlow.get().pending
    expect(pending).not.toBeNull()
    expect(pending?.forceTick).toBe(true)
  })

  it('stops the join of a long document after its parts, and asks for a fresh tick', async () => {
    const page = 'word '.repeat(16000)
    const longDoc: ReadDocument = {
      name: 'long.txt', source: 'text',
      pages: [
        { ref: { kind: 'para', n: 1 }, status: 'read', text: page },
        { ref: { kind: 'para', n: 2 }, status: 'read', text: page },
      ],
    }
    const relay = fakeRelay([
      { json: answer('reading_summary', []) },
      { json: answer('reading_summary', []) },
      { json: answer('reading_join', []) },
    ])
    let checks = 0
    const check = vi.fn(async (): Promise<boolean> => {
      checks += 1
      return checks <= 2
    })
    const h = setup(relay, check)
    const before = readingShared.get().repreview
    act(() => h.result.current.reading.onRun({ doc: longDoc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('workspace.msg.register_moved'))
    // One check before every post: two parts went, the join was stopped at its own check.
    expect(check).toHaveBeenCalledTimes(3)
    expect(relay.readingPosts()).toHaveLength(2)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(before + 1)
  })

  it('stops Try again when the stored register added a name, opens the fresh preview and sends nothing', async () => {
    const bad = { ...answer('reading_summary', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }])
    let current = true
    const check = vi.fn(async (_names: ReadonlySet<string>): Promise<boolean> => current)
    const h = setup(relay, check)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(relay.readingPosts()).toHaveLength(1)

    current = false
    const before = readingShared.get().repreview
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('workspace.msg.register_moved'))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(before + 1)
  })
})
