// The case guard's refusal and its left-out words on every request the reading hook sends: null sends nothing and
// shows the blocked sentence; a skip list rides on the chained map into masking. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const VISIBLE = 'Zorvan Quillfeather'
const CASE_NAME = 'Mirel Tandakar'
const SKIP_WORD = 'Marlowe'
const BLOCKED = 'The register of this case is still loading, so nothing was sent.'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const PAGE_TEXT = `The paper names ${CASE_NAME} and calls the shop ${SKIP_WORD}.`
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

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
    if (url.endsWith('/v1/reading')) posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts }
}

const setup = (relay: ReturnType<typeof fakeRelay>, guardTexts: (texts: readonly string[]) => MaskMap | null,
  blocked: string | null = null) => {
  let next = 0
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
      maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, now: () => NOW,
      newUuid: () => [UUID_A, UUID_B][next++] ?? UUID_B,
      guardTexts, ...(blocked === null ? {} : { caseBlockedMessage: blocked }),
    })
    return { reading, readings }
  })
}

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('the case guard on the reading hook requests', () => {
  it('sends nothing and shows the blocked sentence while the linked case record is not ready', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', []) }])
    const h = setup(relay, () => null, BLOCKED)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe(BLOCKED))
    expect(relay.readingPosts()).toHaveLength(0)
    expect(h.result.current.reading.busy).toBe(false)
  })

  it('sends nothing when the guard says null on a run', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', []) }])
    const h = setup(relay, () => null)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(0))
    expect(h.result.current.reading.busy).toBe(false)
  })

  it('sends nothing when the guard says null on a question', async () => {
    let refuse = false
    const relay = fakeRelay([{ json: answer('reading_summary', []) }, { json: answer('reading_followup', [], 1) }])
    const h = setup(relay, (texts) => {
      if (refuse) return null
      return texts.some((text) => text.includes(CASE_NAME)) ? buildMaskMap([CASE_NAME]) : { entries: [] }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(relay.readingPosts()).toHaveLength(1)

    refuse = true
    let taken = true
    act(() => { taken = h.result.current.reading.onAsk(`What did ${CASE_NAME} say?`, UUID_A) })
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    expect(taken).toBe(false)
    expect(relay.readingPosts()).toHaveLength(1)
  })

  it('sends nothing when the guard says null on Try again', async () => {
    let refuse = false
    const relay = fakeRelay([{ status: 500, json: { error: { code: 'internal', message: 'invented' } } },
      { json: answer('reading_summary', []) }])
    const h = setup(relay, () => (refuse ? null : { entries: [] }))
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(relay.readingPosts()).toHaveLength(1)

    refuse = true
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(relay.readingPosts()).toHaveLength(1)
  })

  it('hides the case name in the posted pages and keeps the guard left-out word as typed', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', []) }])
    const maps: MaskMap[] = []
    const h = setup(relay, () => {
      const map: MaskMap = { ...buildMaskMap([CASE_NAME]), skip: [SKIP_WORD] }
      maps.push(map)
      return map
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    const body = relay.readingPosts()[0]?.body ?? ''
    expect(body).not.toContain(CASE_NAME)
    expect(body).toContain('[[PARTY_')
    expect(body).toContain(SKIP_WORD)
    expect(maps.length).toBeGreaterThan(0)
  })

  it('posts the same request as today when no case guard is handed over', async () => {
    const relayA = fakeRelay([{ json: answer('reading_summary', []) }])
    const relayB = fakeRelay([{ json: answer('reading_summary', []) }])
    let aNext = 0
    const noGuard = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({ relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl: relayA.fetchImpl, maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings,
        now: () => NOW, newUuid: () => [UUID_A, UUID_B][aNext++] ?? UUID_B })
      return { reading }
    })
    const emptyGuard = setup(relayB, () => ({ entries: [] }))
    act(() => noGuard.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    act(() => emptyGuard.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relayA.readingPosts()).toHaveLength(1))
    await waitFor(() => expect(relayB.readingPosts()).toHaveLength(1))
    expect(relayA.readingPosts()[0]?.body).toBe(relayB.readingPosts()[0]?.body)
  })
})
