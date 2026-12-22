// PLAN3 3b: a limit stops a long reading after some parts. The parts already read are kept, the result says where it
// stopped, and Go on sends only the missing parts with the same docId before the join. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadingTransport } from '../contractReading'
import { maskDocument, planParts } from '@arzi/core/reading/docMask'
import { createReadingPendingStore, hasPendingForDoc, runReading } from './readingClient'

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
  it('keeps parts 1-2, and records partsDone 2 of 5', async () => {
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

// PLAN3 3b review fixes: kept parts belong to one owner, are compared before reuse, a join stop keeps every part, and
// two Go on calls send once. Invented text only.
describe('runReading stopped-reading review cases', () => {
  const labelledPage = (n: number, label: string): string => {
    let text = `Page ${n} of ${label}. ${SENTENCE}`
    while (text.length < PAGE_CHARS) text += SENTENCE
    return text.slice(0, PAGE_CHARS)
  }
  const labelledDoc = (pages: number, label: string): ReadDocument => ({
    name: `${label}-document.pdf`, source: 'pdf',
    pages: Array.from({ length: pages }, (_, i): ReadPage =>
      ({ ref: { kind: 'page', n: i + 1 }, status: 'read', text: labelledPage(i + 1, label) })),
  })
  const pointOf = (page: number, label = 'A') => ({
    points: [{ heading: 'facts', text: `Point of part ${page} (${label}).`, page: 1, quote: QUOTE }],
  })

  it('join limit refusal keeps every part and Go on sends only the join', async () => {
    const doc = docOf(5)
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 5 ? limitRefusal : { ok: true as const, body: reply(b, pointOf(index + 1)) })
    const out = await runReading({ ...base(), doc },
      { transport: first.t, approve: async () => true, pending: store })
    const result = out.ok ? out.result as typeof out.result & { stopped?: unknown } : null
    expect(out.ok).toBe(true)
    expect(result?.stopped).toEqual({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 5, of: 5 })
    const second = scripted((b) => ({ ok: true as const, body: reply(b, pointOf(1)) }))
    await runReading({ ...base(), doc }, { transport: second.t, approve: async () => true, pending: store })
    expect(second.sent.filter((b) => b.task === 'reading_summary')).toEqual([])
    expect(second.sent.filter((b) => b.task === 'reading_join')).toHaveLength(1)
  })

  it('same docId, changed document (same part count): kept parts dropped, every part sent', async () => {
    const docA = labelledDoc(5, 'A')
    const docB = labelledDoc(5, 'B')
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 2 ? limitRefusal : { ok: true as const, body: reply(b, pointOf(index + 1, 'A')) })
    const stopped = await runReading({ ...base(), doc: docA },
      { transport: first.t, approve: async () => true, pending: store })
    expect(stopped).toMatchObject({ ok: true, result: { stopped: { partsDone: 2, of: 5 } } })
    const second = scripted((b) => ({ ok: true as const, body: reply(b, pointOf(1, 'B')) }))
    await runReading({ ...base(), doc: docB }, { transport: second.t, approve: async () => true, pending: store })
    const parts = second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)
    const join = second.sent.find((b) => b.task === 'reading_join')
    const firstJoined = JSON.stringify(join?.partResults?.[0] ?? null)
    // The document changed, so the kept replies of A are dropped and never joined with B's parts.
    expect(parts).toEqual([0, 1, 2, 3, 4])
    expect(firstJoined).not.toContain('(A)')
  })

  it('same docId, changed document (different part count): kept parts dropped, its own parts sent', async () => {
    const docA = labelledDoc(5, 'A')
    const docC = labelledDoc(6, 'C')
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 2 ? limitRefusal : { ok: true as const, body: reply(b, pointOf(index + 1, 'A')) })
    await runReading({ ...base(), doc: docA }, { transport: first.t, approve: async () => true, pending: store })
    const second = scripted((b) => ({ ok: true as const, body: reply(b, pointOf(1, 'C')) }))
    await runReading({ ...base(), doc: docC }, { transport: second.t, approve: async () => true, pending: store })
    const parts = second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)
    const joined = JSON.stringify(second.sent.find((b) => b.task === 'reading_join')?.partResults ?? null)
    // Decision: kept parts are dropped when the document changes (not trusted by docId alone), so C's six parts are
    // sent and A's replies are never reused or joined.
    expect(parts).toEqual([0, 1, 2, 3, 4, 5])
    expect(joined).not.toContain('(A)')
  })

  it('two Go on calls at the same time send parts 3-5 and the join once', async () => {
    const doc = labelledDoc(5, 'A')
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 2 ? limitRefusal : { ok: true as const, body: reply(b, pointOf(index + 1, 'A')) })
    await runReading({ ...base(), doc }, { transport: first.t, approve: async () => true, pending: store })
    const all: ReadingRequest[] = []
    const transport: ReadingTransport = {
      post: async (b) => {
        await Promise.resolve()
        all.push(b)
        return { ok: true as const, body: reply(b, pointOf(1, 'A')) }
      },
    }
    await Promise.all([
      runReading({ ...base(), doc }, { transport, approve: async () => true, pending: store }),
      runReading({ ...base(), doc }, { transport, approve: async () => true, pending: store }),
    ])
    const parts = all.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)
    const joins = all.filter((b) => b.task === 'reading_join')
    expect(parts).toEqual([2, 3, 4])
    expect(joins).toHaveLength(1)
  })
})

// A part that failed after earlier parts finished keeps those finished parts, so Try again sends only what is missing.
// Decision: a part that finished was paid for and must never be sent again; the retry then joins every part once.
describe('runReading retry after a late failure keeps the finished parts', () => {
  const busy = { ok: false as const, status: 502, code: 'upstream_error', message: 'The reading service did not answer.' }
  const joinedOutput = { points: [{ heading: 'facts', text: 'Joined point of seven parts.', page: 1, quote: QUOTE }] }
  const sevenParts = (): ReadDocument => docOf(7)

  it('the last part fails: Retry sends only part 7 and the join, and the answer is complete', async () => {
    const doc = sevenParts()
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 6 ? busy : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const failed = await runReading({ ...base(), doc },
      { transport: first.t, approve: async () => true, pending: store })
    expect(failed).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })
    expect(first.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([0, 1, 2, 3, 4, 5, 6])

    const second = scripted((b) => ({ ok: true as const,
      body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(7)) }))
    const out = await runReading({ ...base(), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    const result = out.result as typeof out.result & { incomplete?: boolean }
    expect(result.incomplete).toBeUndefined()
    expect(out.result.points.map((p) => p.text)).toEqual(['Joined point of seven parts.'])
    expect(second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)).toEqual([6])
    const joins = second.sent.filter((b) => b.task === 'reading_join')
    expect(joins).toHaveLength(1)
    expect(joins[0]?.partResults).toHaveLength(7)
    expect(second.sent.every((b) => b.docId === DOC_ID)).toBe(true)
  })

  it('a middle part fails: Retry sends only that part and the later unsent ones, then the join', async () => {
    const doc = sevenParts()
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 3 ? busy : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const failed = await runReading({ ...base(DOC_ID_2), doc },
      { transport: first.t, approve: async () => true, pending: store })
    expect(failed).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })

    const second = scripted((b) => ({ ok: true as const,
      body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(4)) }))
    const out = await runReading({ ...base(DOC_ID_2), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect((out.result as typeof out.result & { incomplete?: boolean }).incomplete).toBeUndefined()
    expect(second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([3, 4, 5, 6])
    const joins = second.sent.filter((b) => b.task === 'reading_join')
    expect(joins).toHaveLength(1)
    expect(joins[0]?.partResults).toHaveLength(7)
  })

  it('the first part fails: nothing finished, so Retry sends every part and the join', async () => {
    const doc = sevenParts()
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 0 ? busy : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const failed = await runReading({ ...base(DOC_ID_3), doc },
      { transport: first.t, approve: async () => true, pending: store })
    expect(failed).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })

    const second = scripted((b) => ({ ok: true as const,
      body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(1)) }))
    const out = await runReading({ ...base(DOC_ID_3), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(second.sent.filter((b) => b.task === 'reading_join')).toHaveLength(1)
  })

  it('the join fails after all seven parts: Retry sends only the join and never a part again', async () => {
    const doc = sevenParts()
    const store = createReadingPendingStore()
    const first = scripted((b) => b.task === 'reading_join'
      ? busy
      : { ok: true as const, body: reply(b, pointFor(1)) })
    const failed = await runReading({ ...base(), doc },
      { transport: first.t, approve: async () => true, pending: store })
    expect(failed).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })

    const second = scripted((b) => ({ ok: true as const, body: reply(b, joinedOutput) }))
    const out = await runReading({ ...base(), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect((out.result as typeof out.result & { incomplete?: boolean }).incomplete).toBeUndefined()
    expect(second.sent.map((b) => b.task)).toEqual(['reading_join'])
    expect(second.sent[0]?.partResults).toHaveLength(7)
  })
})


// L1: kept parts are keyed by document, task and signature, so a summary and a review of one paper each keep their own
// paid parts. Invented text only.
describe('runReading keeps summary and review parts of one document apart', () => {
  const busy = { ok: false as const, status: 502, code: 'upstream_error', message: 'The reading service did not answer.' }
  const joinedOutput = { points: [{ heading: 'facts', text: 'Joined point.', page: 1, quote: QUOTE }] }
  const reviewPoint = { points: [{ heading: 'admitted', text: 'Review point.', page: 1, quote: QUOTE }] }
  it('summary fails after parts, review runs, then summary Retry sends only the missing summary parts', async () => {
    const doc = docOf(5)
    const store = createReadingPendingStore()
    const first = scripted((b, index) =>
      index === 4 ? busy : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const failed = await runReading({ ...base(), doc },
      { transport: first.t, approve: async () => true, pending: store })
    expect(failed).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })
    expect(store.pending.size).toBe(1)

    const review = scripted((b) => ({ ok: true as const,
      body: reply(b, reviewPoint) }))
    const reviewed = await runReading({ ...base(), doc, task: 'review' },
      { transport: review.t, approve: async () => true, pending: store })
    expect(reviewed.ok).toBe(true)
    // Summary's kept entry survived the review of the same paper.
    expect(store.pending.size).toBe(1)

    const second = scripted((b) => ({ ok: true as const,
      body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(5)) }))
    const out = await runReading({ ...base(), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    expect(second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index)).toEqual([4])
    const joins = second.sent.filter((b) => b.task === 'reading_join')
    expect(joins).toHaveLength(1)
    expect(joins[0]?.partResults).toHaveLength(5)
  })

  it('a throw after part 3 keeps the three finished parts for the next run', async () => {
    const doc = docOf(7)
    const store = createReadingPendingStore()
    let ids = 0
    const args = {
      ...base(),
      doc,
      newRequestId: () => {
        ids += 1
        if (ids === 4) throw new Error('id generator failed')
        return `req-${ids}`
      },
    }
    const first = scripted((b, index) => ({ ok: true as const, body: reply(b, pointFor(index + 1)) }))
    await expect(runReading(args, { transport: first.t, approve: async () => true, pending: store }))
      .rejects.toThrow('id generator failed')
    expect(first.sent).toHaveLength(3)
    expect(store.pending.size).toBe(1)

    const second = scripted((b) => ({ ok: true as const,
      body: reply(b, b.task === 'reading_join' ? joinedOutput : pointFor(4)) }))
    const out = await runReading({ ...base(), doc },
      { transport: second.t, approve: async () => true, pending: store })
    expect(out.ok).toBe(true)
    expect(second.sent.filter((b) => b.task === 'reading_summary').map((b) => b.part.index))
      .toEqual([3, 4, 5, 6])
    const joins = second.sent.filter((b) => b.task === 'reading_join')
    expect(joins).toHaveLength(1)
    expect(joins[0]?.partResults).toHaveLength(7)
  })
})


// Fix round 2: hasPendingForDoc matches the task and signature when given, and keeps the doc-only check for callers
// in useReading.ts that pass no task or signature. Invented text only.
describe('hasPendingForDoc matches the asked task and signature', () => {
  it('tells a summary from a review of the same document, and matches a given signature', async () => {
    const doc = docOf(2) // two 65,000 character pages: two parts
    const store = createReadingPendingStore()
    const two = scripted((b, index) => index === 1
      ? { ok: false as const, status: 502, code: 'upstream_error', message: 'failed' }
      : { ok: true as const, body: reply(b, pointFor(index + 1)) })
    const out = await runReading({ ...base(), doc }, { transport: two.t, approve: async () => true, pending: store })
    expect(out).toMatchObject({ ok: false, stage: 'refused' })
    expect(store.pending.size).toBe(1)
    const entry = [...store.pending.values()][0]
    expect(entry).toBeDefined()
    if (entry === undefined) return
    expect(entry.task).toBe('summary')
    expect(hasPendingForDoc(store, DOC_ID)).toBe(true)
    expect(hasPendingForDoc(store, DOC_ID, 'summary')).toBe(true)
    expect(hasPendingForDoc(store, DOC_ID, 'review')).toBe(false)
    expect(hasPendingForDoc(store, DOC_ID, 'summary', entry.signature)).toBe(true)
    expect(hasPendingForDoc(store, DOC_ID, 'summary', 'other-signature')).toBe(false)
  })
})
