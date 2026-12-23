// Go on sends text the advocate approved; a send stopped by a moved register keeps the document's one id.
// Real hook and real client. Invented names and paragraphs only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { readingShared, useReading } from './useReading'

const NAME = 'Harbans Tolwalkar'
const IDS = ['0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c62']
const UNTIL = Date.UTC(2026, 0, 2, 12, 0, 0)
const QUOTE = 'the tenant denied the claim'
const SENTENCE = `${NAME} says the tenant denied the claim. `

let clock = '2026-01-02T03:04:05.000Z'

// Three pages, more than one part.
const doc: ReadDocument = {
  name: 'long-document.pdf', source: 'pdf',
  pages: [1, 2, 3].map((n) => ({ ref: { kind: 'page' as const, n }, status: 'read' as const,
    text: `Page ${n}. ${SENTENCE.repeat(1200)}`.slice(0, 65_000) })),
}

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

type Body = { task: string; docId: string; part?: { index: number } }
const fakeRelay = (stopAt: number | null) => {
  const sent: Body[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Body
    sent.push(body)
    if (sent.length === stopAt) {
      return new Response(JSON.stringify({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
        limit: 'day_drafts', untilMs: UNTIL }), { status: 429 })
    }
    return new Response(JSON.stringify({ task: body.task, requestId: 'req', truncated: false,
      followUps: { used: 0, limit: 15, remaining: 15 },
      output: { points: [{ heading: 'facts', text: 'A point.', page: 1, quote: QUOTE }] } }), { status: 200 })
  }) as typeof fetch
  return { fetchImpl, sent }
}

const setup = (fetchImpl: typeof fetch, registerIsCurrent?: () => Promise<boolean>) => {
  let next = 0
  return renderHook(({ names }: { names: string[] }) => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap(names), readings, onReadings: setReadings, now: () => clock,
      newUuid: () => IDS[next++] ?? `${next}`,
      ...(registerIsCurrent === undefined ? {} : { registerIsCurrent }),
    })
    return { reading, readings }
  }, { initialProps: { names: [NAME] } })
}

beforeEach(() => {
  readingShared.reset()
  clock = '2026-01-02T03:04:05.000Z'
})

describe('Go on after a name left the register', () => {
  it('sends nothing without a fresh preview: the name was hidden in what was approved', async () => {
    const relay = fakeRelay(2)
    const h = setup(relay.fetchImpl)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const before = relay.sent.length
    expect(JSON.stringify(relay.sent)).not.toContain('Harbans')

    h.rerender({ names: [] })
    clock = new Date(UNTIL).toISOString()
    act(() => h.result.current.reading.goOn(h.result.current.readings[0]!.id))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })

    expect(relay.sent.slice(before)).toEqual([])
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(1)
  })
})

describe('a send stopped by a register that moved', () => {
  it('keeps the same docId on the next Confirm, so one document is not counted twice', async () => {
    const relay = fakeRelay(null)
    let checks = 0
    // Part 1 passes the check; the register has moved before part 2; later it is current again.
    const h = setup(relay.fetchImpl, async () => ++checks !== 2)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(readingShared.get().repreview).toBe(1))
    expect(relay.sent).toHaveLength(1)
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(readingShared.get().retryDoc).toBe(doc)

    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    expect(new Set(relay.sent.map((body) => body.docId))).toEqual(new Set([IDS[0]]))
    // The part already paid for is not sent again.
    expect(relay.sent.filter((body) => body.task === 'reading_summary').map((body) => body.part?.index))
      .toEqual([0, 1])
  })
})
