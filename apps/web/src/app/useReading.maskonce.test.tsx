// One press masks the document once: a signed-out press masks nothing and still refuses as today, and a page
// changed between the approval and the send is still noticed. Invented names and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import type { ReadingRequest } from '@arzi/core/apiReading'
import { maskDocument } from '@arzi/core/reading/docMask'
import { createReadingPendingStore } from '../reading/readingClient'
import { readingShared, useReading } from './useReading'

vi.mock('@arzi/core/reading/docMask', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/reading/docMask')>()
  return { ...actual, maskDocument: vi.fn(actual.maskDocument) }
})

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const PAGE_CHARS = 65_000
const SENTENCE = 'the tenant denied the claim and the landlord proved the rent. '
const MAP = buildMaskMap([NAME])
const masks = vi.mocked(maskDocument)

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

const longDoc = (): ReadDocument => ({
  name: 'a.pdf', source: 'pdf',
  pages: Array.from({ length: 7 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: longText(i + 1) })),
})

const shortDoc = (): ReadDocument => ({
  name: 'notice.pdf', source: 'pdf',
  pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read',
      text: 'Notice to Zorvan Quillfeather was served at his house in Chandpur.' },
    { ref: { kind: 'page', n: 2 }, status: 'read', text: 'The tenant denied the claim in the written statement.' },
  ],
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

beforeEach(() => {
  masks.mockClear()
  readingShared.reset()
})

describe('a press masks the document once', () => {
  it('a signed-out press does no masking, refuses as signed out and keeps the finished parts', async () => {
    const sent: ReadingRequest[] = []
    const relay = { fail: true }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
        sent.push(body)
        if (relay.fail && body.task === 'reading_summary' && body.part?.index === 3) {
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
    const doc = longDoc()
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
    expect(sent.filter((b) => b.task === 'reading_summary').map((b) => b.part?.index)).toEqual([0, 1, 2, 3])
    expect(store.pending.size).toBe(1)
    const docId = sent[0]?.docId
    const before = sent.length
    // The signed-in press masked the document once, for approval, the ticked snapshot and the send together.
    expect(masks).toHaveBeenCalledTimes(1)

    masks.mockClear()
    token = null
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('unauthenticated'))
    expect(masks).not.toHaveBeenCalled()
    expect(sent.length).toBe(before)
    expect(store.pending.size).toBe(1)
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(readingShared.get().failed).toBe(true)
    expect(readingShared.get().retryDoc).toBe(doc)

    masks.mockClear()
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('unauthenticated'))
    expect(masks).not.toHaveBeenCalled()
    expect(sent.length).toBe(before)
    expect(store.pending.size).toBe(1)
    expect(h.result.current.reading.noticeKey).toBeNull()

    masks.mockClear()
    token = 'token-test'
    relay.fail = false
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const after = sent.slice(before)
    expect(after.filter((b) => b.task === 'reading_summary').map((b) => b.part?.index)).toEqual([3, 4, 5, 6])
    expect(after.filter((b) => b.task === 'reading_join')).toHaveLength(1)
    expect(after.every((b) => b.docId === docId)).toBe(true)
    expect(masks).toHaveBeenCalledTimes(1)
  })

  it('a page changed between the approval and the send is still caught', async () => {
    const sent: ReadingRequest[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return json(me)
      if (url.endsWith('/v1/reading')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as ReadingRequest
        sent.push(body)
        return json({ error: { code: 'internal', message: 'The reading service did not answer.' } }, 500)
      }
      return json({}, 404)
    }) as typeof fetch
    const doc = shortDoc()
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: MAP, readings, onReadings: setReadings, now: () => NOW, newUuid: uuidGen(),
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('internal'))
    expect(sent).toHaveLength(1)
    expect(masks).toHaveBeenCalledTimes(1)

    // The page changes after the preview was approved: Try again must not send it without a fresh tick.
    doc.pages[0]!.text = 'Notice to Zorvan Quillfeather was served at another house in Chandpur.'
    const repreview = readingShared.get().repreview
    masks.mockClear()
    act(() => h.result.current.reading.retryNotice())
    expect(sent).toHaveLength(1)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(repreview + 1)
    expect(h.result.current.reading.fault).toBeNull()
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(masks).toHaveBeenCalledTimes(1)
  })
})
