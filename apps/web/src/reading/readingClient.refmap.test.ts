// FX-B: the second paper's own mask map is a superset of the first paper's. A token the second paper adds for a
// spelling found only there (a hidden number written another way) must unmask, or a correct reference point falls to
// notFound. Invented text and numbers only; the transport is faked.
import { describe, expect, it, vi } from 'vitest'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const HIDDEN = ['24110 12345']
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'The petitioner denies any call from 24110 12345.' },
] }
const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
  { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The petitioner called from 2411012345.' },
] }
const map: MaskMap = { entries: [] }
// The wire shape of a review point: page and refPara, not the stored ref/refAt.
const POINT = {
  heading: 'contradiction', text: 'The call is denied.', page: 1,
  quote: 'denies any call from [[PARTY_1]]', refPara: 1, refQuote: 'The petitioner called from [[PARTY_2]]',
}

const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output,
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })

const transport = (output: unknown) => {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => { sent.push(b); return { ok: true as const, body: reply(b, output) } }) }
  return { t, sent }
}

let n = 0
const newRequestId = (): string => `r${++n}`
const base = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: HIDDEN, newRequestId }
const yes = async (): Promise<boolean> => true

describe('runReading: the second paper adds its own tokens', () => {
  it('unmasks a reference quote with the second paper\'s extended map instead of sending the point to notFound', async () => {
    const { t, sent } = transport({ points: [POINT] })
    const out = await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve: yes })
    expect(sent[0]?.reference?.[0]?.text).toBe('The petitioner called from [[PARTY_2]].')
    expect(out).toMatchObject({ ok: true, result: { notFound: [], points: [{ refAt: { kind: 'para', n: 1 },
      refQuote: 'The petitioner called from 2411012345' }] } })
  })
})
