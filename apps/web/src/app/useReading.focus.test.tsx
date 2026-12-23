// P7: the focus of a summary belongs to the ticked snapshot of a run. Try again after a failed run sends it only
// when its masked text and warnings are still the ones that were previewed. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const NAME = 'Harbans Tolwalkar'

const doc: ReadDocument = {
  name: 'notice.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: `Notice to ${NAME} was served.` }],
}

const bad = () => ({
  task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points: 'not a list' },
})
const good = () => ({
  task: 'reading_summary', requestId: 'req-2', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points: [] },
})

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('the focus of a summary in the reading snapshot', () => {
  it('makes Try again open a fresh preview instead of sending when the masked focus changes', async () => {
    const bodies: string[] = []
    const answers = [bad(), good()]
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return new Response(JSON.stringify(answers.shift() ?? good()), { status: 200 })
    }) as typeof fetch
    const h = renderHook(({ map }: { map: MaskMap }) => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl, maskMap: map, readings, onReadings: setReadings,
        now: () => NOW, newUuid: () => UUID_A,
      })
      return { reading, readings }
    }, { initialProps: { map: buildMaskMap([NAME]) } })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary',
      focus: 'Eviction against Harbans for rent' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(bodies).toHaveLength(1)
    const first = JSON.parse(bodies[0] ?? '{}') as { focus?: string }
    expect(first.focus).toBe('Eviction against [[PARTY_1]] for rent')

    // A second party with the same first name makes the word doubtful: the masked focus is no longer the ticked one.
    h.rerender({ map: buildMaskMap([NAME, 'Harbans']) })
    const before = readingShared.get().repreview
    act(() => h.result.current.reading.retryNotice())
    expect(bodies).toHaveLength(1)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(before + 1)
  })

  it('sends the same focus again on Try again when nothing changed', async () => {
    const bodies: string[] = []
    const answers = [bad(), good()]
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return new Response(JSON.stringify(answers.shift() ?? good()), { status: 200 })
    }) as typeof fetch
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
        now: () => NOW, newUuid: () => UUID_B,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary',
      focus: 'Eviction against Harbans for rent' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(bodies).toHaveLength(2))
    const second = JSON.parse(bodies[1] ?? '{}') as { focus?: string }
    expect(second.focus).toBe('Eviction against [[PARTY_1]] for rent')
  })

  it('sends a follow-up in one press after an unchanged focused summary without a fresh preview', async () => {
    const bodies: string[] = []
    const answers = [
      { ...good(), task: 'reading_summary' },
      { ...good(), task: 'reading_followup', followUps: { used: 1, limit: 15, remaining: 14 } },
    ]
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return new Response(JSON.stringify(answers.shift() ?? good()), { status: 200 })
    }) as typeof fetch
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
        now: () => NOW, newUuid: () => UUID_B,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary',
      focus: 'Eviction against Harbans for rent' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(bodies).toHaveLength(1)

    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    expect(askFlow.get().pending).toBeNull()
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(JSON.parse(bodies[1] ?? '{}')).toMatchObject({ task: 'reading_followup', question: 'When was notice served?' })
  })

  it('forces a fresh preview for a follow-up when the register changes the pages after a focused summary', async () => {
    const bodies: string[] = []
    const answers = [good(), { ...good(), task: 'reading_followup' }]
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return new Response(JSON.stringify(answers.shift() ?? good()), { status: 200 })
    }) as typeof fetch
    const h = renderHook(({ map }: { map: MaskMap }) => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl, maskMap: map, readings, onReadings: setReadings,
        now: () => NOW, newUuid: () => UUID_B,
      })
      return { reading, readings }
    }, { initialProps: { map: buildMaskMap([NAME]) } })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary',
      focus: 'Eviction against Harbans for rent' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))

    // The register loses the name, so the masked pages and warnings differ from the approved ones.
    h.rerender({ map: buildMaskMap([]) })
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    expect(bodies).toHaveLength(1)
    const pending = askFlow.get().pending as { pages?: { text: string }[] } | null
    expect(pending).not.toBeNull()
    expect(pending?.pages?.map((page) => page.text).join(' ')).toContain(NAME)
  })
})
