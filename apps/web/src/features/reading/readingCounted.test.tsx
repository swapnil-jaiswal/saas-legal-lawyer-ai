// The reading allowance notice: a call refused before sending did not count, and a call sent whose answer was lost or
// unreadable says the app cannot tell, in English and Hindi. Invented text only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import { translate } from '@arzi/core/i18n'
import { relayFault } from '@arzi/core/relayFaults'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { runReading } from '../../reading/readingClient'
import { readingShared, useReading } from '../../app/useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'

const doc = (): ReadDocument => ({
  name: 'invented-order.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read',
    text: `${NAME} filed an invented suit for recovery of invented rent.` }],
})

const setup = (options: { getIdToken: () => string | null; fetchImpl: typeof fetch }) =>
  renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: options.getIdToken, fetchImpl: options.fetchImpl,
      maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => UUID,
    })
    return { reading, readings }
  })

beforeEach(() => {
  readingShared.reset()
})

describe('reading counted notice', () => {
  it('says a refused call did not count when the token is missing before anything is sent, in English and Hindi', async () => {
    const urls: string[] = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return new Response('{}', { status: 200 })
    }) as unknown as typeof fetch
    const h = setup({ getIdToken: () => null, fetchImpl })
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    const fault = h.result.current.reading.fault
    expect(fault?.code).toBe('unauthenticated')
    expect(fault?.counted).toBe('not_counted')
    expect(urls.some((url) => url.endsWith('/v1/reading'))).toBe(false)
    expect(translate('en', fault?.keys.counted ?? '')).toContain('did not use up one of your monthly summaries')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('कोई सारांश या समीक्षा नहीं गई')
  })

  it('says it cannot tell when the connection drops after the reading request is sent, in English and Hindi', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    const h = setup({ getIdToken: () => 'token-test', fetchImpl })
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    const fault = h.result.current.reading.fault
    expect(fault?.code).toBe('network')
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('Check the usage meter.')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('उपयोग मीटर देखें')
  })

  it('says it cannot tell when the answer that comes back is unreadable, in English and Hindi', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>not json</html>', { status: 200 })) as unknown as typeof fetch
    const h = setup({ getIdToken: () => 'token-test', fetchImpl })
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    const fault = h.result.current.reading.fault
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
  })

  it('says it cannot tell when the reading transport throws after the request was handed to it', async () => {
    const out = await runReading(
      { task: 'summary', docId: UUID, doc: doc(), map: buildMaskMap([NAME]), docHidden: [], newRequestId: () => 'r1' },
      { transport: { post: async () => { throw new Error('socket closed') } }, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'network' })
    if (out.ok) return
    const fault = relayFault('reading', out.code)
    expect(fault.counted).toBe('unknown')
    expect(translate('en', fault.keys.counted)).toContain('cannot tell')
    expect(translate('hi', fault.keys.counted)).toContain('नहीं बता सकता')
  })

  it('says it cannot tell when a 200 carries an unusable output, in English and Hindi', async () => {
    // Decision: the call was sent and charged, so a malformed 200 must not leave the advocate with no counted line.
    const body = { task: 'reading_summary', requestId: 'r1', output: { points: 'not-a-list' }, truncated: false,
      followUps: { used: 0, limit: 5, remaining: 5 } }
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
    const h = setup({ getIdToken: () => 'token-test', fetchImpl })
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    const fault = h.result.current.reading.fault
    expect(fault?.code).toBe('invalid_output')
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
  })

  it('says it cannot tell, not did not use up, when a later part fails after an earlier part was answered', async () => {
    // Decision: the relay already took the document's unit on part 1, so a sign-out on part 2 cannot say nothing counted.
    const long = 'a'.repeat(70_000)
    const twoPages: ReadDocument = {
      name: 'invented-long.pdf', source: 'pdf',
      pages: [
        { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} filed an invented suit. ${long}` },
        { ref: { kind: 'page', n: 2 }, status: 'read', text: long },
      ],
    }
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        const ok = { task: 'reading_summary', requestId: 'r1', output: { points: [] }, truncated: false,
          followUps: { used: 0, limit: 5, remaining: 5 } }
        return new Response(JSON.stringify(ok), { status: 200 })
      }
      return new Response(JSON.stringify({ error: { code: 'unauthenticated', message: 'Sign in again.' } }), { status: 401 })
    }) as unknown as typeof fetch
    const h = setup({ getIdToken: () => 'token-test', fetchImpl })
    act(() => h.result.current.reading.onRun({ doc: twoPages, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    const fault = h.result.current.reading.fault
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('en', fault?.keys.counted ?? '')).not.toContain('did not use up')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
  })
})
