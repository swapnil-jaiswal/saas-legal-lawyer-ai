// The join of a long reading must never lose what the parts already found. Invented text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const QUOTE = 'the tenant denied the claim'
const LONG = 'The tenant denied the claim and the landlord proved the rent. '
  .repeat(Math.ceil((READING_PART_MAX_CHARS * 0.6) / 62))
const page = (n: number): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text: LONG })
const doc: ReadDocument = { name: 'j.pdf', source: 'pdf', pages: [page(1), page(2)] }
const point = (n: number) => ({ heading: 'facts', text: `Point of part ${n}.`, page: n, quote: QUOTE })

const run = async (join: { output: unknown; truncated: boolean }) => {
  let calls = 0
  const transport = { post: async (b: ReadingRequest) => {
    calls += 1
    const answer = b.task === 'reading_join' ? join : { output: { points: [point(calls)] }, truncated: false }
    return { ok: true as const, body: { task: b.task, requestId: b.requestId, ...answer,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } } }
  } } as unknown as ReadingTransport
  let id = 0
  return runReading({ task: 'summary', doc, docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e71', map: buildMaskMap([]),
    docHidden: [], newRequestId: () => `r${++id}` }, { transport, approve: async () => true })
}
const texts = ['Point of part 1.', 'Point of part 2.']

describe('a join that gives less than the parts did', () => {
  it('an empty join keeps the points of the parts', async () => {
    const out = await run({ output: { points: [] }, truncated: false })
    expect(out.ok && out.result.points.map((p) => p.text)).toEqual(texts)
    expect(out.ok && 'incomplete' in out.result).toBe(false)
  })

  it('a join cut after its first point keeps every point of the parts, marked incomplete', async () => {
    const out = await run({ output: { points: [point(1)] }, truncated: true })
    expect(out.ok && out.result.points.map((p) => p.text)).toEqual(texts)
    expect(out).toMatchObject({ ok: true, result: { incomplete: true } })
  })
})
