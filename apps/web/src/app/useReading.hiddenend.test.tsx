// The hidden-landline warning is part of what the tick belongs to: when the register gains a hidden landline whose
// bare end stands in the pages, Try again sees a changed snapshot, opens the fresh preview and sends nothing.
// Invented names and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const NAME = 'Harbans Tolwalkar'

const doc: ReadDocument = {
  name: 'notice.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read',
    text: 'Notice to Harbans Tolwalkar was served. The line was 345678.' }],
}

const hiddenLandlineMap = (): MaskMap => ({
  entries: [
    ...buildMaskMap([NAME]).entries,
    { original: '05222345678', token: '[[PARTY_2]]', hidden: true as const },
  ],
})

beforeEach(() => {
  readingShared.reset()
})

describe('the hidden-landline warning in the reading snapshot', () => {
  it('makes Try again open a fresh preview instead of sending when the map gains the hidden landline', async () => {
    let posts = 0
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      posts += 1
      return new Response(JSON.stringify({ task: 'reading_summary', requestId: 'req-1', truncated: false,
        followUps: { used: 0, limit: 10, remaining: 10 }, output: { points: 'not a list' } }), { status: 200 })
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
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(posts).toBe(1)

    h.rerender({ map: hiddenLandlineMap() })
    const before = readingShared.get().repreview
    act(() => h.result.current.reading.retryNotice())
    expect(posts).toBe(1)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(before + 1)
  })
})
