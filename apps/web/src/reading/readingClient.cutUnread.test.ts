// An answer cut at the output limit stops the reading there: the pages of the parts after it were never sent, and the
// result says they were not read. Invented data only; the transport is faked.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import { readingNoteText } from '@arzi/core/reading/readingResult'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const FILLER = 'the rent was paid in cash each month and no receipt was given at any time '
const LONG = FILLER.repeat(Math.ceil(((READING_PART_MAX_CHARS * 2) / 3) / FILLER.length))
const page = (n: number): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text: LONG })
const doc: ReadDocument = { name: 'j.pdf', source: 'pdf',
  pages: [page(1), page(2), { ref: { kind: 'page', n: 3 }, status: 'scanned', text: '' }, page(4), page(5)] }

const run = async (cutAt: number, readable = true) => {
  let calls = 0
  const transport: ReadingTransport = { post: async (b) => {
    calls += 1
    const cutNow = calls === cutAt
    return { ok: true, body: { task: b.task, requestId: b.requestId, truncated: cutNow,
      output: cutNow && !readable ? 'half' : { points: [] },
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 5, remaining: 5 } } }
  } }
  const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', map: buildMaskMap(['Zorvan Quill']),
    docHidden: [], newRequestId: () => `r${String(calls)}`, task: 'summary', doc },
  { transport, approve: async () => true })
  if (!out.ok) throw new Error(out.code)
  return out.result
}

describe('a reading cut off before its last part', () => {
  it.each([[true], [false]])('names the pages that were never sent (cut answer readable: %s)', async (readable) => {
    const result = await run(2, readable)
    expect(result.unread.map((ref) => ref.n)).toEqual(readable ? [3, 4, 5] : [2, 3, 4, 5])
    expect(readingNoteText('j.pdf', result)).toMatch(/Not read: pages .*4 and 5/)
  })

  it('adds nothing when the answer cut is that of the last part', async () => {
    expect((await run(4)).unread.map((ref) => ref.n)).toEqual([3])
  })
})
