// PLAN3 3c: Go on after a reading was stopped at a limit, with the real hook and the real client. Go on goes on with
// the SAME run: the same document, task, second paper and focus, the same docId, and only the missing parts are sent.
// Invented names, invented paragraphs and sample-only data.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { readingShared, useReading } from './useReading'

const NAME = 'Harbans Tolwalkar'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c62'
const UNTIL = Date.UTC(2026, 0, 2, 12, 0, 0)
const QUOTE = 'the tenant denied the claim'
const SENTENCE = 'The tenant denied the claim and the landlord proved the rent. '
const PAGE_CHARS = 65_000

let clock = '2026-01-02T03:04:05.000Z'

const pageText = (n: number): string => {
  let text = `Page ${n}. ${SENTENCE}`
  while (text.length < PAGE_CHARS) text += SENTENCE
  return text.slice(0, PAGE_CHARS)
}

// 5 pages of one part each: parts 1..5.
const docOf = (tag = 'a'): ReadDocument => ({
  name: `long-document-${tag}.pdf`, source: 'pdf',
  pages: Array.from({ length: 5 }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `${pageText(i + 1)} ${tag}` })),
})

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const reply = (task: string, output: unknown, followUps = { used: 0, limit: 15, remaining: 15 }) => ({
  task, requestId: 'req', truncated: false, followUps, output,
})
const pointFor = (page: number) => ({
  points: [{ heading: 'facts', text: `Point of page ${page}.`, page, quote: QUOTE }],
})
const limitRefusal = () => ({
  status: 429,
  json: { error: { code: 'limit_reached', message: 'A limit stopped this call.' },
    limit: 'day_drafts', untilMs: UNTIL },
})

type Body = { task: string; docId: string; part?: { index: number; count: number }; pages?: { n: number }[] }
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

const setup = (fetchImpl: typeof fetch, initial: ReadingRecord[] = []) => {
  let next = 0
  return renderHook(({ start }: { start: ReadingRecord[] }) => {
    const [readings, setReadings] = useState<ReadingRecord[]>(start)
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => clock,
      newUuid: () => [UUID_A, UUID_B][next++] ?? UUID_B,
    })
    return { reading, readings }
  }, { initialProps: { start: initial } })
}

const parts = (sent: Body[]) => sent.filter((b) => b.task === 'reading_summary')
const joins = (sent: Body[]) => sent.filter((b) => b.task === 'reading_join')
const partIndexes = (sent: Body[]) => parts(sent).map((b) => b.part?.index)

beforeEach(() => {
  readingShared.reset()
  clock = '2026-01-02T03:04:05.000Z'
})

describe('useReading Go on after a stop at a limit', () => {
  it('5 parts, stop after 3: Go on sends parts 4 and 5 only, once, with the same docId, then one join', async () => {
    const doc = docOf()
    const relay = fakeRelay((body, i) => {
      if (body.task === 'reading_summary') {
        // 5 parts: 1, 2, 3 answered; part 4 (index 3, the 4th call) refused by the limit. On Go on it answers.
        if (body.part?.index === 3 && i === 3) return limitRefusal()
        return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
      }
      return { status: 200, json: reply(body.task, pointFor(1)) }
    })
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    const first = rec.results[0] as typeof rec.results[0] & { stopped?: unknown }
    expect(first.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 3, of: 5 })
    expect(partIndexes(relay.sent)).toEqual([0, 1, 2, 3])
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(false) // the time has not come

    clock = new Date(UNTIL).toISOString()
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)

    const before = relay.sent.length
    act(() => h.result.current.reading.goOn(rec.id))
    await waitFor(() => expect(relay.sent.length).toBeGreaterThan(before))
    await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
    const after = relay.sent.slice(before)
    // Parts 4 and 5 only (indices 3 and 4), once each, same docId, then one join of all five.
    expect(partIndexes(after)).toEqual([3, 4])
    expect(after.every((b) => b.docId === rec.id)).toBe(true)
    expect(joins(after)).toHaveLength(1)
    // The stopped result was replaced; nothing is stopped any more.
    await waitFor(() => {
      const done = h.result.current.readings[0]!.results[0] as typeof rec.results[0] & { stopped?: unknown }
      expect(done.stopped).toBeUndefined()
    })
  })

  it('stop at the join: Go on sends the join only and pays no part again', async () => {
    const doc = docOf()
    const stoppedOnce = { value: false }
    const relay = fakeRelay((body) => {
      if (body.task === 'reading_join' && !stoppedOnce.value) {
        stoppedOnce.value = true
        return limitRefusal()
      }
      if (body.task === 'reading_join') return { status: 200, json: reply(body.task, pointFor(1)) }
      return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
    })
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    const first = rec.results[0] as typeof rec.results[0] & { stopped?: unknown }
    expect(first.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 5, of: 5 })
    expect(partIndexes(relay.sent)).toEqual([0, 1, 2, 3, 4])

    clock = new Date(UNTIL).toISOString()
    const before = relay.sent.length
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)
    act(() => h.result.current.reading.goOn(rec.id))
    await waitFor(() => expect(joins(relay.sent)).toHaveLength(2))
    const after = relay.sent.slice(before)
    expect(parts(after)).toEqual([])
    expect(joins(after)).toHaveLength(1)
    expect(after.every((b) => b.docId === rec.id)).toBe(true)
  })

  it('Go on twice quickly sends one run only', async () => {
    const doc = docOf()
    const gateCtl = { release: (): void => undefined }
    const gate = new Promise<void>((resolve) => { gateCtl.release = resolve })
    const relay = fakeRelay((body, i) => {
      if (body.task === 'reading_summary') {
        if (body.part?.index === 3 && i === 3) return limitRefusal()
        return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
      }
      return { status: 200, json: reply(body.task, pointFor(1)) }
    })
    const gatedFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/reading') && relay.sent.length >= 4) await gate
      return relay.fetchImpl(input, init)
    }) as typeof fetch
    const h = setup(gatedFetch)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    clock = new Date(UNTIL).toISOString()
    const before = relay.sent.length
    act(() => {
      h.result.current.reading.goOn(rec.id)
      h.result.current.reading.goOn(rec.id)
    })
    gateCtl.release()
    await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
    const after = relay.sent.slice(before)
    expect(partIndexes(after)).toEqual([3, 4])
    expect(joins(after)).toHaveLength(1)
  })

  it('questions already asked stay after Go on, with their count', async () => {
    const doc = docOf()
    let refused = false
    const relay = fakeRelay((body) => {
      if (body.task === 'reading_followup') {
        return { status: 200, json: reply(body.task, {
          points: [{ heading: 'answer', text: 'The tenant denied it.', page: 1, quote: QUOTE }],
        }, { used: 3, limit: 15, remaining: 12 }) }
      }
      if (body.task === 'reading_summary') {
        if (body.part?.index === 3 && !refused) {
          refused = true
          return limitRefusal()
        }
        return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
      }
      return { status: 200, json: reply(body.task, pointFor(1)) }
    })
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    act(() => h.result.current.reading.onAsk('Was the rent paid in cash?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))

    clock = new Date(UNTIL).toISOString()
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)
    act(() => h.result.current.reading.goOn(rec.id))
    await waitFor(() => expect(h.result.current.readings[0]?.results[0]?.stopped).toBeUndefined())
    const now = h.result.current.readings[0]!
    expect(now.results).toHaveLength(2)
    expect(now.results[1]?.task).toBe('followup')
    expect(now.results[1]?.question).toBe('Was the rent paid in cash?')
    expect(now.followUps.used).toBe(3)
  })

  it('a stop with no time offers Go on while the hook holds the run, and a refusal again keeps the stop and its parts', async () => {
    const doc = docOf()
    let refusal = 0
    const noTimeRefusal = () => ({
      status: 429,
      json: { error: { code: 'limit_reached', message: 'A limit stopped this call.' },
        limit: 'paper_dollars', untilMs: null },
    })
    const relay = fakeRelay((body, i) => {
      if (body.task === 'reading_summary') {
        if (body.part?.index === 1 && (i === 1 || refusal > 0)) {
          if (i === 1) refusal = 1
          return noTimeRefusal()
        }
        return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
      }
      return { status: 200, json: reply(body.task, pointFor(1)) }
    })
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    expect(rec.results[0]?.stopped).toEqual({ limit: 'paper_dollars', untilMs: null, partsDone: 1, of: 5 })
    // No clock is moved: the stop gives no time, and the hook still holds the run.
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)

    // The relay still refuses: the stop stays with the kept part and Go on is still offered.
    const before = relay.sent.length
    act(() => h.result.current.reading.goOn(rec.id))
    await waitFor(() => expect(relay.sent.length).toBeGreaterThan(before))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    const after = relay.sent.slice(before)
    expect(partIndexes(after)).toEqual([1])
    expect(h.result.current.readings[0]?.results[0]?.stopped)
      .toEqual({ limit: 'paper_dollars', untilMs: null, partsDone: 1, of: 5 })
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)

    // Once the relay allows it, Go on sends only the missing parts and the join.
    refusal = 0
    const baseline = relay.sent.length
    act(() => h.result.current.reading.goOn(rec.id))
    await waitFor(() => expect(joins(relay.sent)).toHaveLength(1))
    const done = relay.sent.slice(baseline)
    expect(partIndexes(done)).toEqual([1, 2, 3, 4])
    expect(done.every((b) => b.docId === rec.id)).toBe(true)
  })

  it('no Go on after a reload, after another document was read, or with another matter opened', async () => {
    const doc = docOf()
    const relay = fakeRelay((body) => {
      if (body.task === 'reading_summary' && body.part?.index === 3) return limitRefusal()
      return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
    })
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const rec = h.result.current.readings[0]!
    clock = new Date(UNTIL).toISOString()
    expect(h.result.current.reading.canGoOn(rec.id)).toBe(true)

    // Reload: a fresh hook holds the same stored record but none of the kept parts.
    const fresh = setup(relay.fetchImpl, [rec])
    expect(fresh.result.current.reading.canGoOn(rec.id)).toBe(false)
    const before = relay.sent.length
    act(() => fresh.result.current.reading.goOn(rec.id))
    expect(relay.sent.length).toBe(before)

    // Another document read since: the stopped run is no longer the last run.
    const other = docOf('b')
    const relay2 = fakeRelay((body) => {
      if (body.task === 'reading_summary' && body.part?.index === 3) return limitRefusal()
      return { status: 200, json: reply(body.task, pointFor((body.part?.index ?? 0) + 1)) }
    })
    const h2 = setup(relay2.fetchImpl)
    act(() => h2.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h2.result.current.readings).toHaveLength(1))
    const stoppedId = h2.result.current.readings[0]!.id
    clock = new Date(UNTIL).toISOString()
    expect(h2.result.current.reading.canGoOn(stoppedId)).toBe(true)
    act(() => h2.result.current.reading.onRun({ doc: other, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h2.result.current.readings).toHaveLength(2))
    expect(h2.result.current.reading.canGoOn(stoppedId)).toBe(false)
  })
})
