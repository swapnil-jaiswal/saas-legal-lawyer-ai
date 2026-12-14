// FX5: the screen's own words for a document whose calls are used up. The relay answers the code, and the panel shows
// the document's own sentence, not "the reading could not be made this time" (a failed run) and not the words of a
// spent month. The relay is faked with a fetch that answers one fixed refusal. Invented names and cases only.
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import { messageIn } from '@arzi/core/messages'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const PAGE_TEXT = `${NAME} filed the suit for recovery of rent in the year 2018.`
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'

const doc = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
})

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 1, limit: 15, remaining: 14 } },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

/** The relay, faked: /v1/me answers the limits and /v1/reading answers one refusal, with the code it was given. */
const fakeRelay = (status: number, code: string, message: string) => {
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    return new Response(JSON.stringify({ error: { code, message } }), { status })
  }) as typeof fetch
  return { fetchImpl }
}

const setup = (relay: ReturnType<typeof fakeRelay>) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
    fetchImpl: relay.fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings,
    now: () => NOW, newUuid: () => UUID_A,
  })
  return { reading, readings }
})

describe('a document whose own calls are used up', () => {
  it('shows its own sentence, not the words of a failed run', async () => {
    const h = setup(fakeRelay(429, 'document_used_up', 'relay words that must never show'))
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(40))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.run_document_used_up'))
    expect(h.result.current.reading.noticeKey).not.toBe('reading.run_failed')
  })

  it('says the same thing in the catalogue as the relay does, in both languages', () => {
    const words = readingWords['reading.run_document_used_up']
    expect(words?.en).toBe(messageIn('en', 'document_used_up'))
    expect(words?.hi).toBe(messageIn('hi', 'document_used_up'))
  })

  // The joined rule (piece N5): a refusal that names a code this build knows is shown in the advocate's own words for
  // that code, and the screen keeps no sentence of its own beside it. A refusal that names no code the build knows has
  // no such words, so the generic sentence of a failed run is what stands. Neither is the used-up sentence.
  it('still shows a failed run as a failed run, and never as a spent month', async () => {
    const h = setup(fakeRelay(500, 'internal', 'x'))
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(40))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('internal'))
    // The fault of that code speaks for itself, so the screen adds no sentence of its own, and never the spent one.
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(h.result.current.reading.noticeKey).not.toBe('reading.run_document_used_up')
    expect(h.result.current.reading.fault?.keys.happened).not.toBe('')
  })

  // The sentence of a failed run is for a run the browser could not send at all: here every page of the picked file
  // came back with no text to send (a scan of a page with nothing Word or the PDF reader could read). No relay code is
  // named, so there is no fault to show, and the plain sentence of a failed run stands. Neither is the spent sentence.
  it('shows the plain failed sentence for a file with nothing readable in it, and no fault of a code', async () => {
    const h = setup(fakeRelay(500, 'internal', 'x'))
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(40))
    const blank: ReadDocument = { name: 'scan.pdf', source: 'pdf', pages: [] }
    act(() => h.result.current.reading.onRun({ doc: blank, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).toBe('reading.run_failed'))
    expect(h.result.current.reading.fault).toBeNull()
    expect(h.result.current.reading.noticeKey).not.toBe('reading.run_document_used_up')
  })
})

describe('the last unit of the month', () => {
  it('lets a document that failed be tried again, and refuses another document', async () => {
    const spent = { ...me, usage: { ...me.usage, summaryReview: { used: 15, limit: 15, remaining: 0 } } }
    let calls = 0
    let month: MeResponse = me
    const fetchImpl = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/v1/me')) return new Response(JSON.stringify(month), { status: 200 })
      calls += 1
      month = spent
      return new Response(JSON.stringify({ error: { code: 'internal', message: 'x' } }), { status: 500 })
    }) as typeof fetch
    const h = setup({ fetchImpl })
    const same = doc()
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(40))
    act(() => h.result.current.reading.onRun({ doc: same, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('internal'))
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.remaining).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    expect(calls).toBe(1)
    act(() => h.result.current.reading.onRun({ doc: same, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(calls).toBe(2))
  })
})
