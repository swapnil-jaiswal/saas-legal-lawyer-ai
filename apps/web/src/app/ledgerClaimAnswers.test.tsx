// What the advocate sees when the ledger claim fails on each paid route. The relay answers are the exact ones pinned
// on the relay side: 502 upstream_error with fixed words. Invented data only.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import { translate } from '@arzi/core/i18n'
import { relayFault } from '@arzi/core/relayFaults'
import type { MeResponse } from '@arzi/core/api'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { OutgoingBody } from '../contract'
import { createModelClient } from '../drafting/modelClient'
import { createIkClient } from '../authorities/ikClient'
import { useReading } from './useReading'

const MODEL_BODY = { error: { code: 'upstream_error', message: 'The model could not answer this request.' } }
const LOOKUP_BODY = { error: { code: 'upstream_error', message: 'The lookup service could not answer this request.' } }
const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const PAGE_TEXT = `${NAME} filed the suit for recovery of rent in the year 2018.`
const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}
const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

const doc = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
})

describe('a failed ledger claim, as the browser shows it', () => {
  it('drafting: the 502 from the model route is mapped to the drafting bad-answer words in English and Hindi', async () => {
    const client = createModelClient({ baseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: vi.fn(async () => res(502, MODEL_BODY)) as unknown as typeof fetch })
    const body = { op: 'model', json: '{"task":"extract"}' } as unknown as OutgoingBody<'model'>
    const answer = await client.call(body)
    expect(answer).toMatchObject({ ok: false, status: 502, code: 'upstream_error' })
    const fault = relayFault('model', answer.ok ? null : answer.code)
    expect(fault.code).toBe('upstream_error')
    expect(translate('en', fault.keys.happened))
      .toBe('The answer that came back could not be used, so nothing was added to your draft.')
    expect(translate('en', fault.keys.now)).toBe('Press Try again. If it happens again on a section, ask for a shorter section.')
    expect(translate('en', fault.keys.counted))
      .toBe('The app cannot tell whether this call used part of a monthly draft. Check the usage meter.')
    expect(translate('hi', fault.keys.happened))
      .toBe('जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए आपके मसौदे में कुछ नहीं जोड़ा गया।')
    expect(translate('hi', fault.keys.now)).toBe('"फिर कोशिश करें" दबाएँ। किसी भाग पर यह दोबारा हो, तो छोटा भाग माँगें।')
    expect(translate('hi', fault.keys.counted))
      .toBe('ऐप नहीं बता सकता कि इस कॉल से इस महीने के मसौदे का कोई हिस्सा गया या नहीं। उपयोग मीटर देखें।')
    // The relay's own English is never what the advocate reads.
    for (const lang of ['en', 'hi'] as const) {
      for (const key of [fault.keys.happened, fault.keys.now, fault.keys.counted]) {
        expect(translate(lang, key)).not.toContain('The model could not answer this request.')
      }
    }
  })

  it('reading: the 502 from the reading route becomes a bad-answer fault with the reading words in English and Hindi', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/v1/me')) return res(200, me)
      return res(502, MODEL_BODY)
    }) as typeof fetch
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({ relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
        fetchImpl, maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(h.result.current.reading.maxPages).toBe(40))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('upstream_error'))
    const fault = h.result.current.reading.fault
    if (fault === null) throw new Error('expected a fault')
    expect(fault.route).toBe('reading')
    expect(translate('en', fault.keys.happened))
      .toBe('The answer that came back could not be used, so no summary was kept.')
    expect(translate('en', fault.keys.now)).toBe('Press Try again, or read a shorter part of the document.')
    expect(translate('hi', fault.keys.happened))
      .toBe('जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए कोई सारांश नहीं रखा गया।')
    expect(translate('hi', fault.keys.now)).toBe('"फिर कोशिश करें" दबाएँ, या दस्तावेज़ का छोटा हिस्सा पढ़ें।')
    expect(translate('en', fault.keys.counted))
      .toBe('The app cannot tell whether this used part of a monthly summary or review. Check the usage meter.')
    expect(translate('hi', fault.keys.counted))
      .toBe('ऐप नहीं बता सकता कि इससे इस महीने के किसी सारांश या समीक्षा का कोई हिस्सा गया या नहीं। उपयोग मीटर देखें।')
  })

  it('research: the 502 from a lookup route becomes a bad-answer fault with the lookup words in English and Hindi', async () => {
    const client = createIkClient({ baseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: vi.fn(async () => res(502, LOOKUP_BODY)) as unknown as typeof fetch })
    const body = { op: 'search', json: '{"query":"eviction notice","page":0}' } as unknown as OutgoingBody<'search'>
    const answer = await client.search(body)
    expect(answer).toMatchObject({ ok: false, status: 502, code: 'upstream_error' })
    const fault = relayFault('ik', answer.ok ? null : answer.code)
    expect(fault.code).toBe('upstream_error')
    expect(translate('en', fault.keys.happened))
      .toBe('The answer that came back could not be used, so nothing was added to your list.')
    expect(translate('en', fault.keys.now)).toBe('Press Try again, or search with other words.')
    expect(translate('hi', fault.keys.happened))
      .toBe('जो जवाब आया वह इस्तेमाल नहीं हो सका, इसलिए आपकी सूची में कुछ नहीं जोड़ा गया।')
    expect(translate('hi', fault.keys.now)).toBe('"फिर कोशिश करें" दबाएँ, या दूसरे शब्दों से खोजें।')
    expect(translate('en', fault.keys.counted)).toBe('The app cannot tell whether this used one of your research searches.')
    expect(translate('hi', fault.keys.counted)).toBe('ऐप नहीं बता सकता कि इससे आपकी कोई खोज गई या नहीं।')
  })

})
