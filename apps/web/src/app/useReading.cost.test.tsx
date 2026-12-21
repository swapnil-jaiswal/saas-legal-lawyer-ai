// PLAN3 3b: the cost notice before a document of more than 50 pages is read. 50 pages go straight to reading; 51 ask
// the relay for an estimate and wait for the advocate's choice. A failed, unknown, damaged or slow estimate never
// stops a reading. Invented names, pages and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { CostNotice } from './CostNotice'
import { ESTIMATE_TIMEOUT_MS, readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const LINE = 'A page of the document about the rent and the notice that was served.'

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const docOf = (pages: number, name = 'long-document.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `${LINE} Page ${i + 1}.` })),
})

const answer = { task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points: [] } }

type EstimateSpec = { status?: number; json?: unknown } | 'hang' | 'throw'

const fakeRelay = (estimate: EstimateSpec = { json: { aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 } }) => {
  const calls: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    calls.push({ url, body })
    if (url.endsWith('/v1/reading/estimate')) {
      if (estimate === 'hang') return new Promise<Response>(() => undefined)
      if (estimate === 'throw') throw new Error('could not reach the estimate')
      const status = estimate.status ?? 200
      const parsed: unknown = estimate.json ?? {}
      return new Response(JSON.stringify(parsed), { status })
    }
    if (url.endsWith('/v1/reading')) return new Response(JSON.stringify(answer), { status: 200 })
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  const estimateCalls = () => calls.filter((call) => call.url.endsWith('/v1/reading/estimate'))
  const readingCalls = () => calls.filter((call) => call.url.endsWith('/v1/reading'))
  return { fetchImpl, estimateCalls, readingCalls }
}

const setup = (relay: ReturnType<typeof fakeRelay>) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
  })
  return { reading, readings }
})

const Host = ({ relay, doc }: { relay: ReturnType<typeof fakeRelay>; doc: ReadDocument }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
  })
  return (
    <>
      <button type="button" onClick={() => reading.onRun({ doc, docHidden: [], task: 'summary' })}>start-reading</button>
      {reading.costNotice === null ? null : <CostNotice {...reading.costNotice} />}
    </>
  )
}

beforeEach(() => {
  readingShared.reset()
})

describe('useReading cost notice', () => {
  it('50 pages: no estimate request, no notice, the reading is sent at once', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(50), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.estimateCalls()).toHaveLength(0)
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('51 pages: asks /v1/reading/estimate, shows the notice, and sends the reading only on Go on', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    expect(relay.estimateCalls()).toHaveLength(1)
    expect(relay.readingCalls()).toHaveLength(0)
    const request = JSON.parse(relay.estimateCalls()[0]?.body ?? '{}') as { pages: number; purpose: string }
    expect(relay.estimateCalls()[0]?.url).toContain('/v1/reading/estimate')
    expect(request).toEqual({ pages: 51, purpose: 'summary' })
    expect(h.result.current.reading.costNotice).toMatchObject({
      pages: 51, estimateMicroUsd: 2_500_000, leftMicroUsd: 9_000_000, fileName: 'long-document.pdf',
    })

    act(() => h.result.current.reading.costNotice?.onGoOn())
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('Go on twice starts one reading only', async () => {
    const relay = fakeRelay()
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.costNotice).not.toBeNull())
    const goOn = h.result.current.reading.costNotice?.onGoOn
    act(() => {
      goOn?.()
      goOn?.()
    })
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.readingCalls()).toHaveLength(1)
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('Choose another sends nothing', async () => {
    const relay = fakeRelay()
    render(<Host relay={relay} doc={docOf(51)} />)
    await userEvent.click(screen.getByRole('button', { name: 'start-reading' }))
    await screen.findByText('This document has 51 pages')
    await userEvent.click(screen.getByRole('button', { name: 'Choose another' }))
    expect(relay.readingCalls()).toHaveLength(0)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape sends nothing', async () => {
    const relay = fakeRelay()
    render(<Host relay={relay} doc={docOf(51)} />)
    await userEvent.click(screen.getByRole('button', { name: 'start-reading' }))
    await screen.findByText('This document has 51 pages')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(relay.readingCalls()).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it.each<[string, EstimateSpec]>([
    ['failed with 500', { status: 500, json: { error: { code: 'internal', message: 'x' } } }],
    ['unknown (404)', { status: 404, json: { error: { code: 'not_found', message: 'x' } } }],
    ['damaged', { status: 200, json: { aboutMicroUsd: 'many', leftMicroUsd: 10 } }],
    ['with a negative left', { status: 200, json: { aboutMicroUsd: 10, leftMicroUsd: -1 } }],
    ['throwing', 'throw'],
  ])('an estimate %s goes on without a notice', async (_name, estimate) => {
    const relay = fakeRelay(estimate)
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(relay.readingCalls()).toHaveLength(1))
    expect(relay.estimateCalls()).toHaveLength(1)
    expect(h.result.current.reading.costNotice).toBeNull()
    expect(h.result.current.readings).toHaveLength(1)
  })

  it('a slowed-down estimate times out and the reading goes on without a notice', async () => {
    vi.useFakeTimers()
    try {
      const relay = fakeRelay('hang')
      const h = setup(relay)
      act(() => h.result.current.reading.onRun({ doc: docOf(51), docHidden: [], task: 'summary' }))
      expect(relay.estimateCalls()).toHaveLength(1)
      expect(relay.readingCalls()).toHaveLength(0)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESTIMATE_TIMEOUT_MS)
        for (let i = 0; i < 10; i += 1) await Promise.resolve()
      })
      expect(relay.readingCalls()).toHaveLength(1)
      expect(h.result.current.reading.costNotice).toBeNull()
      expect(h.result.current.readings).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a limit_reached refusal maps to the catalogue key limit_reached', async () => {
    const relay = fakeRelay()
    const original = relay.fetchImpl
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/reading')) {
        return new Response(JSON.stringify({ error: { code: 'limit_reached', message: 'stopped' } }), { status: 429 })
      }
      return original(input, init)
    }) as typeof fetch
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc: docOf(1), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('limit_reached'))
    expect(h.result.current.reading.fault).toBeNull()
    expect(h.result.current.readings).toEqual([])
  })
})
