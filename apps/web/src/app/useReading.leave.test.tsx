// Leaving a draft while it reads: the hook goes away.
// The real hook and client, a fake relay. Invented names and pages only.
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { ESTIMATE_TIMEOUT_MS, readingShared, useReading } from './useReading'

const LINE = 'A page of the document about the rent and the notice that was served. '

const docOf = (pages: number, repeat = 1, name = 'long-document.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `${LINE.repeat(repeat)} Page ${i + 1}.` })),
})

const fakeRelay = () => {
  const calls: { url: string; body: string }[] = []
  let answerReading: (response: Response) => void = () => undefined
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, body: typeof init?.body === 'string' ? init.body : '' })
    if (url.endsWith('/v1/reading/estimate')) return new Promise<Response>(() => undefined)
    if (url.endsWith('/v1/reading')) return new Promise<Response>((resolve) => { answerReading = resolve })
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  return {
    fetchImpl,
    fail: () => answerReading(new Response(JSON.stringify({ error: { code: 'internal', message: 'x' } }), { status: 500 })),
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
afterEach(() => vi.useRealTimers())

describe('useReading: the draft is left while it reads', () => {
  it('sends nothing when the estimate is still on its way and then times out', async () => {
    vi.useFakeTimers()
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    expect(relay.estimateCalls()).toHaveLength(1)
    h.unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(ESTIMATE_TIMEOUT_MS + 1000) })
    expect(relay.readingCalls()).toHaveLength(0)
  })

  it('a failure that arrives afterwards does not mark the next draft', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.onRun({ doc: docOf(2), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    h.unmount()
    await act(async () => { relay.fail(); await new Promise((done) => setTimeout(done, 20)) })
    expect(readingShared.get().failed).toBe(false)
    expect(readingShared.get().retryDoc).toBeNull()
  })
})
