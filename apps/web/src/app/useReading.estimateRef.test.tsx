// What the cost notice is told about a second paper of a long review.
// The real hook and client, a fake relay. Invented names and pages only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { readingShared, useReading } from './useReading'

const LINE = 'A page of the document about the rent and the notice that was served. '

const docOf = (pages: number, repeat = 1, name = 'long-document.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `${LINE.repeat(repeat)} Page ${i + 1}.` })),
})

const fakeRelay = () => {
  const calls: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, body: typeof init?.body === 'string' ? init.body : '' })
    if (url.endsWith('/v1/reading/estimate')) return new Promise<Response>(() => undefined)
    if (url.endsWith('/v1/reading')) return new Promise<Response>(() => undefined)
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  return {
    fetchImpl,
    estimateCalls: () => calls.filter((call) => call.url.endsWith('/v1/reading/estimate')),
    readingCalls: () => calls.filter((call) => call.url.endsWith('/v1/reading')),
  }
}

const setup = (relay: ReturnType<typeof fakeRelay>) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  return useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap: buildMaskMap(['Zorvan Quillfeather']), readings, onReadings: setReadings,
  })
})

beforeEach(() => readingShared.reset())

describe('useReading: the cost notice with a second paper', () => {
  it('asks the estimate for the parts that will really be sent, the second paper riding on each', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    const main = docOf(60, 60)
    const refDoc = docOf(10, 75, 'second.pdf')
    act(() => h.result.current.onRun({ doc: main, docHidden: [], task: 'review', refDoc }))
    const asked = JSON.parse(relay.estimateCalls()[0]!.body) as { plannedParts: number; totalBytes: number }
    h.unmount()

    // What the client really sends for the same request.
    const sent: { pages: { text: string }[]; reference?: { text: string }[]; task: string; part: { count: number } }[] = []
    const { runReading } = await import('../reading/readingClient')
    await runReading({ task: 'review', docId: 'd1', doc: main, refDoc, map: buildMaskMap(['Zorvan Quillfeather']),
      docHidden: [], newRequestId: () => 'r' }, {
      approve: async () => true,
      transport: { post: async (body) => {
        sent.push(body as never)
        return { ok: true, body: { output: { points: [] }, truncated: false } as never }
      } },
    })
    const parts = sent.filter((body) => body.task === 'reading_review')
    const bytes = parts.reduce((sum, body) => sum
      + [...body.pages, ...(body.reference ?? [])].reduce((n, page) => n + page.text.length, 0), 0)
    expect({ plannedParts: asked.plannedParts, totalBytes: asked.totalBytes })
      .toEqual({ plannedParts: parts.length, totalBytes: bytes })
  })
})
