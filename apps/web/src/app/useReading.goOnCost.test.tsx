// Words hidden after a limit stopped a long reading send every part again: Go on shows the cost first.
// Real hook and real client. Invented names and paragraphs only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { readingShared, useReading } from './useReading'
import { askFlow } from '../features/reading/askFlow'

const NAME = 'Prem Gupta'
const IDS = ['0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c62']
const UNTIL = Date.UTC(2026, 0, 2, 12, 0, 0)
const QUOTE = 'the tenant denied the claim'
const SENTENCE = `${NAME} says the tenant denied the claim. `

let clock = '2026-01-02T03:04:05.000Z'

// Three pages, more than one part.
const doc: ReadDocument = {
  name: 'long-document.pdf', source: 'pdf',
  pages: Array.from({ length: 60 }, (_, i) => i + 1).map((n) => ({ ref: { kind: 'page' as const, n }, status: 'read' as const,
    text: `Page ${n}. ${SENTENCE.repeat(60)}` })),
}

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

type Body = { task: string; docId: string; part?: { index: number } }
const fakeRelay = (...stopAt: number[]) => {
  const sent: Body[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Body
    if (String(input).endsWith('/v1/reading/estimate')) {
      return new Response(JSON.stringify({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 }), { status: 200 })
    }
    sent.push(body)
    if (stopAt.includes(sent.length)) {
      return new Response(JSON.stringify({ error: { code: 'limit_reached', message: 'A limit stopped this call.' },
        limit: 'day_drafts', untilMs: UNTIL }), { status: 429 })
    }
    return new Response(JSON.stringify({ task: body.task, requestId: 'req', truncated: false,
      followUps: { used: 0, limit: 15, remaining: 15 },
      output: { points: [{ heading: body.task === 'reading_followup' ? 'answer' : 'facts', text: 'A point.', page: 1, quote: QUOTE }] } }), { status: 200 })
  }) as typeof fetch
  return { fetchImpl, sent }
}

const setup = (fetchImpl: typeof fetch, guard?: (retry?: () => void) => boolean) => {
  let next = 0
  return renderHook(({ names }: { names: string[] }) => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
      maskMap: buildMaskMap([...names, 'Mohan Gupta']), readings, onReadings: setReadings, now: () => clock,
      newUuid: () => IDS[next++] ?? `${next}`,
      ...(guard === undefined ? {} : { guardTexts: (_: readonly string[], retry?: () => void) =>
        guard(retry) ? null : buildMaskMap([...names, 'Mohan Gupta']) }),
    })
    return { reading, readings, setReadings }
  }, { initialProps: { names: [NAME] } })
}

beforeEach(() => {
  readingShared.reset()
  clock = '2026-01-02T03:04:05.000Z'
})

describe('Go on after a word was hidden', () => {
  const stopped = async (alsoStop: number[] = [], guard?: (retry?: () => void) => boolean) => {
    const relay = fakeRelay(2, ...alsoStop)
    const h = setup(relay.fetchImpl, guard)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    act(() => h.result.current.reading.costNotice!.onGoOn())
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    return { relay, h, id: h.result.current.readings[0]!.id }
  }

  it('shows the cost of a long document before anything is sent again', async () => {
    const { relay, h, id } = await stopped()
    act(() => { h.result.current.reading.onAsk('What did gupta say?', id) })
    act(() => askFlow.choose('hide'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(h.result.current.readings[0]!.docHidden).toEqual(['gupta'])
    clock = new Date(UNTIL).toISOString()
    const before = relay.sent.length
    act(() => h.result.current.reading.goOn(id))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    expect(relay.sent).toHaveLength(before)
    act(() => h.result.current.reading.costNotice!.onGoOn())
    await waitFor(() => expect(h.result.current.readings[0]!.results[0]?.stopped).toBeUndefined())
    expect(new Set(relay.sent.map((body) => body.docId))).toEqual(new Set([IDS[0]]))
    expect(h.result.current.readings[0]!.results).toHaveLength(2)
  })

  it('keeps the choice when the question after it was not answered', async () => {
    const { relay, h, id } = await stopped([3])
    act(() => { h.result.current.reading.onAsk('What did gupta say?', id) })
    act(() => askFlow.choose('hide'))
    await waitFor(() => expect(relay.sent).toHaveLength(3))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(h.result.current.readings[0]!.docHidden).toEqual(['gupta'])
    clock = new Date(UNTIL).toISOString()
    act(() => h.result.current.reading.goOn(id))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    act(() => h.result.current.reading.costNotice!.onGoOn())
    await waitFor(() => expect(h.result.current.readings[0]!.results[0]?.stopped).toBeUndefined())
    expect(h.result.current.readings[0]!.docHidden).toEqual(['gupta'])
    expect(JSON.stringify(relay.sent.slice(3))).not.toMatch(/gupta/i)
  })

  it('goes on at once when nothing new was hidden', async () => {
    const { relay, h, id } = await stopped()
    clock = new Date(UNTIL).toISOString()
    const before = relay.sent.length
    act(() => h.result.current.reading.goOn(id))
    await waitFor(() => expect(h.result.current.readings[0]!.results[0]?.stopped).toBeUndefined())
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(relay.sent.slice(before).filter((body) => body.task === 'reading_summary').map((body) => body.part?.index))
      .not.toContain(0)
  })

  it('sends by the register and the choices of the moment the cost is accepted', async () => {
    const { relay, h, id } = await stopped()
    act(() => { h.result.current.reading.onAsk('What did gupta say?', id) })
    act(() => askFlow.choose('hide'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    clock = new Date(UNTIL).toISOString()
    act(() => h.result.current.reading.goOn(id))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    const before = relay.sent.length
    // The other device corrects the register, and a further choice reaches the record, while the question is open.
    h.rerender({ names: ['Someone Else'] })
    act(() => h.result.current.setReadings((all) => all.map((entry) => ({ ...entry, docHidden: [...entry.docHidden, 'denied'] }))))
    act(() => h.result.current.reading.costNotice!.onGoOn())
    await waitFor(() => expect(h.result.current.readings[0]!.results[0]?.stopped).toBeUndefined())
    const later = JSON.stringify(relay.sent.slice(before))
    expect(later).not.toMatch(/prem|gupta|denied/i)
    expect(h.result.current.readings[0]!.docHidden).toEqual(['gupta', 'denied'])
  })

  it('works the request out again when a question about names held it', async () => {
    let held = false
    let answer: (() => void) | undefined
    const { relay, h, id } = await stopped([], (retry) => { if (held) answer = retry; return held })
    clock = new Date(UNTIL).toISOString()
    held = true
    act(() => h.result.current.reading.goOn(id))
    expect(answer).toBeDefined()
    const before = relay.sent.length
    h.rerender({ names: ['Someone Else'] })
    act(() => h.result.current.setReadings((all) => all.map((entry) => ({ ...entry, docHidden: ['denied'] }))))
    held = false
    act(() => answer!())
    await waitFor(() => expect(h.result.current.readings[0]!.results[0]?.stopped).toBeUndefined())
    expect(relay.sent.length).toBeGreaterThan(before)
    expect(JSON.stringify(relay.sent.slice(before))).not.toMatch(/prem|denied/i)
    expect(h.result.current.readings[0]!.docHidden).toEqual(['denied'])
    // A second answer finds the reading finished and sends nothing.
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    const all = relay.sent.length
    act(() => answer!())
    expect(h.result.current.reading.busy).toBe(false)
    expect(relay.sent).toHaveLength(all)
  })
})
