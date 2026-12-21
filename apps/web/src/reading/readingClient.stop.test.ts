// PLAN3 3b: a limit stops a long reading after some parts. The parts already read are kept, the result says where it
// stopped, and Go on sends only the missing parts with the same docId before the join. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadingTransport } from '../contractReading'
import { maskDocument, planParts } from '@arzi/core/reading/docMask'
import { runReading } from './readingClient'

const NAME = 'Harbans Tolwalkar'
const DOC_ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61'
const DOC_ID_2 = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e62'
const DOC_ID_3 = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e63'
const UNTIL = 1_893_456_000_000
const QUOTE = 'the tenant denied the claim'
const PAGE_CHARS = 65_000
const SENTENCE = 'The tenant denied the claim and the landlord proved the rent. '

const pageText = (n: number): string => {
  let text = `Page ${n}. ${SENTENCE}`
  while (text.length < PAGE_CHARS) text += SENTENCE
  return text.slice(0, PAGE_CHARS)
}

const docOf = (pages: number): ReadDocument => ({
  name: 'long-document.pdf', source: 'pdf',
  pages: Array.from({ length: pages }, (_, i): ReadPage =>
    ({ ref: { kind: 'page', n: i + 1 }, status: 'read', text: pageText(i + 1) })),
})
const map = buildMaskMap([NAME])
const base = (docId = DOC_ID) => ({
  task: 'summary' as const,
  docId,
  map,
  docHidden: [],
  newRequestId: (() => { let n = 0; return () => `req-${++n}` })(),
})

const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({
  task: b.task, requestId: b.requestId, output, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 },
})

const pointFor = (page: number) => ({
  points: [{ heading: 'facts', text: `Point of part ${page}.`, page, quote: QUOTE }],
})

const limitRefusal = {
  ok: false as const, status: 429, code: 'limit_reached', message: 'A limit stopped this call.',
  body: { error: { code: 'limit_reached', message: 'A limit stopped this call.' }, limit: 'day_drafts' as const,
    untilMs: UNTIL },
}

const scripted = (answer: (b: ReadingRequest, index: number) =>
  { ok: true; body: ReadingResponse } | { ok: false; status: number; code: string; message: string;
    body?: unknown }) => {
  const sent: ReadingRequest[] = []
  const post = vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    return answer(b, sent.length - 1)
  })
  return { t: { post } as unknown as ReadingTransport, sent }
}

describe('runReading stopped by a limit on a part', () => {
  it('keeps parts 1-2, marks the result not complete, and records partsDone 2 of 5', async () => {
    const doc = docOf(5)
    const planned = planParts(maskDocument(doc, map, []).pages, READING_PART_MAX_CHARS)
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    expect(planned.parts).toHaveLength(5)
    // The third part is refused by a limit; the first two answered.
    const { t, sent } = scripted((b, index) =>
      index === 2 ? limitRefusal : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const out = await runReading({ ...base(), doc }, { transport: t, approve: async () => true })

    expect(out.ok).toBe(true)
    if (!out.ok) return
    const result = out.result as typeof out.result & { incomplete?: boolean }
    expect(result.incomplete).toBe(true)
    expect(out.result.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 2, of: 5 })
    expect(out.result.points.map((p) => p.text)).toEqual(['Point of part 1.', 'Point of part 2.'])
    expect(sent.map((b) => b.task)).toEqual(['reading_summary', 'reading_summary', 'reading_summary'])
    expect(sent.map((b) => b.part.index)).toEqual([0, 1, 2])
    expect(sent.every((b) => b.docId === DOC_ID)).toBe(true)
  })

  it('Go on sends parts 3-5 with the same docId, then the join of all five parts', async () => {
    const doc = docOf(5)
    const planned = planParts(maskDocument(doc, map, []).pages, READING_PART_MAX_CHARS)
    expect(planned.ok).toBe(true)
    if (!planned.ok) return

    // First run: stopped at part 3 of 5.
    const first = scripted((b, index) =>
      index === 2 ? limitRefusal : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const stopped = await runReading({ ...base(DOC_ID_2), doc }, { transport: first.t, approve: async () => true })
    expect(stopped).toMatchObject({ ok: true, result: { stopped: { partsDone: 2, of: 5 } } })

    // Go on: parts 3, 4 and 5 only, with the same docId, then one join carrying all five part replies.
    const joinedOutput = { points: [{ heading: 'facts', text: 'Joined point.', page: 1, quote: QUOTE }] }
    const second = scripted((b) => ({ ok: true as const, body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(1)) }))
    const out = await runReading({ ...base(DOC_ID_2), doc }, { transport: second.t, approve: async () => true })

    expect(out.ok).toBe(true)
    if (!out.ok) return
    const result = out.result as typeof out.result & { incomplete?: boolean }
    expect(result.incomplete).toBeUndefined()
    expect(out.result.stopped).toBeUndefined()
    const parts = second.sent.filter((b) => b.task === 'reading_summary')
    const joins = second.sent.filter((b) => b.task === 'reading_join')
    expect(parts.map((b) => b.part)).toEqual([
      { index: 2, count: 5 }, { index: 3, count: 5 }, { index: 4, count: 5 },
    ])
    expect(parts.map((b) => b.pages.map((p) => p.n))).toEqual([
      planned.parts[2]?.map((p) => p.ref.n), planned.parts[3]?.map((p) => p.ref.n),
      planned.parts[4]?.map((p) => p.ref.n),
    ])
    expect(second.sent.every((b) => b.docId === DOC_ID_2)).toBe(true)
    expect(joins).toHaveLength(1)
    expect(joins[0]?.docId).toBe(DOC_ID_2)
    expect(joins[0]?.partResults).toHaveLength(5)
  })

  it('a limit refusal with damaged fields behaves as before: a refusal, no stopped result', async () => {
    const doc = docOf(5)
    const damaged = { ok: false as const, status: 429, code: 'limit_reached', message: 'stopped',
      body: { error: { code: 'limit_reached', message: 'stopped' }, limit: 'day_drafts', untilMs: 'soon' } }
    const { t } = scripted((b, index) =>
      index === 2 ? damaged : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const out = await runReading({ ...base(DOC_ID_3), doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'limit_reached' })
  })
})
