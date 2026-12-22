// Fix round 2 piece U: an unfinished run is remembered per document, task, second paper and focus, so another task
// read in between never makes a retry or Go on pay for the finished parts again. Hook level with a fake relay.
// Invented names, invented paragraphs and sample-only data.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { createReadingPendingStore } from '../reading/readingClient'
import { readingShared, useReading } from './useReading'

const NAME = 'Harbans Tolwalkar'
const UNTIL = Date.UTC(2026, 0, 2, 12, 0, 0)
const QUOTE = 'the tenant denied the claim'
const SENTENCE = 'The tenant denied the claim and the landlord proved the rent. '
const PAGE_CHARS = 65_000
let clock = '2026-01-02T03:04:05.000Z'

const pageText = (n: number, tag: string): string => {
  let text = `Page ${n}. ${SENTENCE}`
  while (text.length < PAGE_CHARS) text += SENTENCE
  return `${text.slice(0, PAGE_CHARS - tag.length)}${tag}`
}

// 5 pages of one part each: parts 1..5.
const docOf = (tag = 'a'): ReadDocument => ({
  name: `long-document-${tag}.pdf`, source: 'pdf',
  pages: Array.from({ length: 5 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: pageText(i + 1, tag) })),
})

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const reply = (task: string, output: unknown) => ({
  task, requestId: 'req', truncated: false, followUps: { used: 0, limit: 15, remaining: 15 }, output,
})
const limitRefusal = () => ({
  status: 429,
  json: { error: { code: 'limit_reached', message: 'A limit stopped this call.' },
    limit: 'day_drafts', untilMs: UNTIL },
})

type Body = { task: string; docId: string; part?: { index: number; count: number }; pages?: { text: string }[];
  purpose?: string }
type Step = { status: number; json: unknown }

const fakeRelay = (onReading: (body: Body, index: number) => Step) => {
  const sent: Body[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Body
    const step = onReading(body, sent.length)
    sent.push(body)
    return new Response(JSON.stringify(step.json), { status: step.status })
  }) as typeof fetch
  return { fetchImpl, sent }
}

const setup = (fetchImpl: typeof fetch, newUuid: () => string, token: () => string | null) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: token, fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => clock,
    newUuid, pending: createReadingPendingStore(),
  })
  return { reading, readings }
})

const uuidGen = () => {
  let n = 0
  return () => { n += 1; return `0b6f8c2e-5d1a-4c3b-9e7f-${String(n).padStart(12, '0')}` }
}
const signedIn = () => 'token-test'
const okOnReading = (body: Body, tag = 'a'): Step => {
  const isReview = body.task === 'reading_review' || (body.task === 'reading_join' && body.purpose === 'review')
  const heading = isReview ? 'admitted' : 'facts'
  const page = body.task === 'reading_join' ? 1 : (body.part?.index ?? 0) + 1
  return { status: 200, json: reply(body.task,
    { points: [{ heading, text: `Point ${tag} of page ${page}.`, page, quote: QUOTE }] }) }
}
const partIndexes = (sent: Body[], task: string) =>
  sent.filter((b) => b.task === task).map((b) => b.part?.index)
const joins = (sent: Body[]) => sent.filter((b) => b.task === 'reading_join')

beforeEach(() => {
  readingShared.reset()
  clock = '2026-01-02T03:04:05.000Z'
})

describe('an unfinished run is remembered per document, task, second paper and focus', () => {
  it('summary stopped by a limit, then review, then summary Go on reuses the summary docId and sends only missing parts',
    async () => {
      const doc = docOf()
      let stoppedOnce = false
      const relay = fakeRelay((body) => {
        if (body.task === 'reading_summary' && body.part?.index === 2 && !stoppedOnce) {
          stoppedOnce = true
          return limitRefusal()
        }
        return okOnReading(body)
      })
      const h = setup(relay.fetchImpl, uuidGen(), signedIn)
      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
      const rec = h.result.current.readings[0]!
      const summaryId = rec.id
      expect(partIndexes(relay.sent, 'reading_summary')).toEqual([0, 1, 2])
      expect(joins(relay.sent)).toHaveLength(0)

      // Review of the same paper runs in between and succeeds.
      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review' }))
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
      const reviewIds = new Set(relay.sent.filter((b) => b.task === 'reading_review').map((b) => b.docId))
      expect(reviewIds.size).toBeGreaterThan(0)
      expect([...reviewIds].every((id) => id !== summaryId)).toBe(true)
      expect(partIndexes(relay.sent, 'reading_review')).toEqual([0, 1, 2, 3, 4])

      // Once the stop time has come, the summary's Go on is still offered and goes on with its own docId.
      clock = new Date(UNTIL).toISOString()
      expect(h.result.current.reading.canGoOn(summaryId)).toBe(true)
      const beforeSummary = relay.sent.filter((b) => b.task === 'reading_summary').length
      const beforeJoin = joins(relay.sent).length
      act(() => h.result.current.reading.goOn(summaryId))
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(beforeJoin + 1))
      const after = relay.sent.filter((b) => b.task === 'reading_summary').slice(beforeSummary)
      expect(after.map((b) => b.part?.index)).toEqual([2, 3, 4])
      expect(after.every((b) => b.docId === summaryId)).toBe(true)
    })

  it('summary failed, then review ok, then summary again reuses the summary docId and sends only missing parts',
    async () => {
      const doc = docOf()
      let failedOnce = false
      const relay = fakeRelay((body) => {
        if (body.task === 'reading_summary' && body.part?.index === 2 && !failedOnce) {
          failedOnce = true
          return { status: 502, json: { error: { code: 'upstream_error', message: 'The reading service failed.' } } }
        }
        return okOnReading(body)
      })
      const h = setup(relay.fetchImpl, uuidGen(), signedIn)
      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
      await waitFor(() => expect(h.result.current.reading.fault !== null
        || h.result.current.reading.noticeKey !== null).toBe(true))
      const summaryId = relay.sent[0]!.docId
      expect(partIndexes(relay.sent, 'reading_summary')).toEqual([0, 1, 2])

      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review' }))
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))

      const before = relay.sent.filter((b) => b.task === 'reading_summary').length
      const joinsBefore = joins(relay.sent).length
      // Summary again: the failed summary still owns its docId and its finished parts.
      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(joinsBefore + 1))
      const after = relay.sent.filter((b) => b.task === 'reading_summary').slice(before)
      expect(after.map((b) => b.part?.index)).toEqual([2, 3, 4])
      expect(after.every((b) => b.docId === summaryId)).toBe(true)
    })

  it('a throw after part 2 marks the run failed under its docId: Try again reuses it and sends only missing parts',
    async () => {
      const doc = docOf()
      const relay = fakeRelay((body) => okOnReading(body))
      let calls = 0
      const uuid = uuidGen()
      const throwingUuid = () => {
        calls += 1
        // Call 1 is the docId, calls 2 and 3 are parts 0 and 1; the call for part 2 throws once.
        if (calls === 4) throw new Error('stopped while making a request id')
        return uuid()
      }
      const h = setup(relay.fetchImpl, throwingUuid, signedIn)
      act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
      await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.run_failed'))
      const docId = relay.sent[0]!.docId
      expect(partIndexes(relay.sent, 'reading_summary')).toEqual([0, 1])

      const before = relay.sent.length
      act(() => h.result.current.reading.retryNotice())
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
      const after = relay.sent.slice(before)
      expect(partIndexes(after, 'reading_summary')).toEqual([2, 3, 4])
      expect(after.every((b) => b.docId === docId)).toBe(true)
    })

  it('signed-out Run on another paper shows the sign-in notice and leaves the first paper Go on in place',
    async () => {
      const docA = docOf('a')
      const docB = docOf('b')
      let stoppedA = false
      const relay = fakeRelay((body) => {
        if (body.task === 'reading_summary' && body.part?.index === 2 && !stoppedA) {
          stoppedA = true
          return limitRefusal()
        }
        return okOnReading(body)
      })
      let token: string | null = 'token-test'
      const h = setup(relay.fetchImpl, uuidGen(), () => token)
      act(() => h.result.current.reading.onRun({ doc: docA, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
      await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
      const rec = h.result.current.readings[0]!
      expect(rec.results[0]?.stopped).toBeDefined()
      const sentBefore = relay.sent.length

      token = null
      act(() => h.result.current.reading.onRun({ doc: docB, docHidden: [], task: 'summary' }))
      await waitFor(() => expect(h.result.current.reading.noticeKey).not.toBeNull())
      expect(h.result.current.reading.noticeKey).toBe('s2cite.support.refused.signed_out')
      expect(h.result.current.reading.busy).toBe(false)
      expect(relay.sent.length).toBe(sentBefore)
      // No docId was made for the signed-out attempt.
      expect(relay.sent.filter((b) => b.docId !== rec.id)).toHaveLength(0)

      token = 'token-test'
      clock = new Date(UNTIL).toISOString()
      expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)
      const beforeGoOn = relay.sent.filter((b) => b.task === 'reading_summary').length
      act(() => h.result.current.reading.goOn(rec.id))
      await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
      const after = relay.sent.filter((b) => b.task === 'reading_summary').slice(beforeGoOn)
      expect(after.map((b) => b.part?.index)).toEqual([2, 3, 4])
      expect(after.every((b) => b.docId === rec.id)).toBe(true)
    })

  it('a new document still clears every remembered run and kept part', async () => {
    const docA = docOf('a')
    const docB = docOf('b')
    let stoppedA = false
    const relay = fakeRelay((body) => {
      if (body.task === 'reading_summary' && body.part?.index === 2 && !stoppedA) {
        stoppedA = true
        return limitRefusal()
      }
      return okOnReading(body)
    })
    const h = setup(relay.fetchImpl, uuidGen(), signedIn)
    act(() => h.result.current.reading.onRun({ doc: docA, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    const recA = h.result.current.readings[0]!
    expect(recA.results[0]?.stopped).toBeDefined()

    const beforeB = relay.sent.length
    act(() => h.result.current.reading.onRun({ doc: docB, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.sent.slice(beforeB).filter((b) => b.task === 'reading_join')).toHaveLength(1))
    const afterB = relay.sent.slice(beforeB)
    expect(partIndexes(afterB, 'reading_summary')).toEqual([0, 1, 2, 3, 4])
    expect(afterB.every((b) => b.docId !== recA.id)).toBe(true)
    clock = new Date(UNTIL).toISOString()
    expect(h.result.current.reading.canGoOn(recA.id)).toBe(false)

    // Reading the first paper again after another document is a new run: new docId, every part sent again.
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    const beforeA2 = relay.sent.length
    act(() => h.result.current.reading.onRun({ doc: docA, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.sent.slice(beforeA2).filter((b) => b.task === 'reading_join')).toHaveLength(1))
    const afterA2 = relay.sent.slice(beforeA2)
    expect(partIndexes(afterA2, 'reading_summary')).toEqual([0, 1, 2, 3, 4])
    expect(afterA2.every((b) => b.docId !== recA.id)).toBe(true)
  })
})
