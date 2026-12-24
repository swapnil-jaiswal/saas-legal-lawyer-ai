// A refusal from the case guard with no sentence from the caller still shows a plain message, in English and Hindi.
// Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const VISIBLE = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e1f9a8b7c6d'
const SENTENCE_EN = 'Nothing was sent. Answer the questions about the names in this paper first.'

const PAGE_TEXT = `The paper names ${VISIBLE} and nobody else.`
const doc: ReadDocument = {
  name: 'plaint.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
}

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('the reading hook when the guard refuses without a sentence', () => {
  it('shows a plain message in English and Hindi and sends nothing', async () => {
    const posts: string[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
      if (url.endsWith('/v1/reading') && typeof init?.body === 'string') posts.push(init.body)
      return new Response(JSON.stringify({}), { status: 200 })
    }) as typeof fetch
    let next = 0
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl,
        maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, now: () => NOW,
        newUuid: () => [UUID_A, UUID_B][next++] ?? UUID_B,
        guardTexts: () => null,
      })
      return { reading }
    })
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.noticeKey).not.toBeNull())
    const key = h.result.current.reading.noticeKey ?? ''
    expect(translate('en', key)).toBe(SENTENCE_EN)
    const hi = translate('hi', key)
    expect(hi).not.toBe(SENTENCE_EN)
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(posts).toHaveLength(0)
    expect(h.result.current.reading.busy).toBe(false)
  })
})
