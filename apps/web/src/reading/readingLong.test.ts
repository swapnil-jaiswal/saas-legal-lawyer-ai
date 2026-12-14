// S1-FIN: a 150 page judgment of 400,000 characters. The page stays usable (the work of masking and planning is one
// pass over the text, timed here), the pages go out in the parts the plan made, in order, each within the contract's
// cap, and a part that fails can be sent again on its own without sending the others. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { READING_MAX_PARTS, READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingRequest } from '@arzi/core/apiReading'
import { maskDocument, planParts } from '@arzi/core/reading/docMask'
import { runReading } from './readingClient'
import type { ReadingTransport } from '../contractReading'

// 150 pages, 400000 characters in all: a little under 2700 characters a page, the density of a printed judgment.
const PAGES = 150
const TOTAL_CHARS = 400_000
const PER_PAGE = Math.ceil(TOTAL_CHARS / PAGES)
const NAME = 'Zorvan Quillfeather'
const SENTENCE = 'The defendant denied every averment of the plaint and put the plaintiff to proof of the rent. '

const textFor = (page: number): string => {
  let text = `Page ${page}. `
  while (text.length < PER_PAGE) text += SENTENCE
  return text.slice(0, PER_PAGE)
}

const judgment = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: Array.from({ length: PAGES }, (_, i): ReadPage =>
    ({ ref: { kind: 'page', n: i + 1 }, status: 'read', text: textFor(i + 1) })),
})

const now = (): number => performance.now()

const empty = (b: ReadingRequest) => ({ task: b.task, requestId: b.requestId, output: { points: [] }, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })

const scripted = (answer: (b: ReadingRequest, index: number) =>
  { ok: true; body: ReturnType<typeof empty> } | { ok: false; status: number; code: string; message: string }) => {
  const sent: ReadingRequest[] = []
  const post = vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    return answer(b, sent.length - 1)
  })
  return { t: { post } as ReadingTransport, sent }
}

const base = {
  task: 'summary' as const,
  docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
  map: buildMaskMap([NAME]),
  docHidden: [],
  newRequestId: (() => { let n = 0; return () => `req-${++n}` })(),
}

describe('a 150 page judgment of 400000 characters', () => {
  it('masks and plans the whole document in one quick pass, inside the contract cap', () => {
    const doc = judgment()
    expect(doc.pages.reduce((sum, page) => sum + page.text.length, 0)).toBe(PAGES * PER_PAGE)
    expect(doc.pages.length).toBe(150)

    const before = now()
    const masked = maskDocument(doc, base.map, base.docHidden)
    const maskMs = now() - before

    const planAt = now()
    const plan = planParts(masked.pages, READING_PART_MAX_CHARS)
    const planMs = now() - planAt

    expect(masked.pages).toHaveLength(PAGES)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    // The parts are as planned: in page order, never splitting a page, each within the cap, at most eight of them.
    expect(plan.parts.length).toBeLessThanOrEqual(READING_MAX_PARTS)
    expect(plan.parts.length).toBe(Math.ceil((PAGES * PER_PAGE) / READING_PART_MAX_CHARS))
    const order = plan.parts.flat().map((page) => page.ref.n)
    expect(order).toEqual(Array.from({ length: PAGES }, (_, i) => i + 1))
    for (const part of plan.parts) {
      const chars = part.reduce((sum, page) => sum + page.text.length, 0)
      expect(chars).toBeLessThanOrEqual(READING_PART_MAX_CHARS)
    }
    // "Usable" on a phone: one pass over 400000 characters stays far below the second a tap may take.
    expect(maskMs, `masking took ${maskMs.toFixed(1)} ms`).toBeLessThan(1000)
    expect(planMs, `planning took ${planMs.toFixed(1)} ms`).toBeLessThan(250)
  })

  it('sends the parts as planned, in order, and joins them once', async () => {
    const doc = judgment()
    const { t, sent } = scripted((b) => ({ ok: true as const, body: empty(b) }))
    const before = now()
    const out = await runReading({ ...base, doc }, { transport: t, approve: async () => true })
    const totalMs = now() - before

    expect(out.ok).toBe(true)
    const reads = sent.slice(0, -1)
    const join = sent.at(-1)
    const planned = planParts(maskDocument(doc, base.map, base.docHidden).pages, READING_PART_MAX_CHARS)
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    // One call per planned part, in page order, with the part's own slice and nothing else.
    expect(reads).toHaveLength(planned.parts.length)
    reads.forEach((body, index) => {
      expect(body.part).toEqual({ index, count: planned.parts.length })
      expect(body.pages.map((page) => page.n)).toEqual(planned.parts[index]?.map((page) => page.ref.n))
    })
    expect(join?.task).toBe('reading_join')
    expect(join?.partResults).toHaveLength(planned.parts.length)
    // The whole run, with the fake relay answering instantly, stays well inside a wait the advocate would accept.
    expect(totalMs, `the run took ${totalMs.toFixed(1)} ms`).toBeLessThan(2000)
  })

  it('one part that fails can be sent again on its own, without the others', async () => {
    const doc = judgment()
    const planned = planParts(maskDocument(doc, base.map, base.docHidden).pages, READING_PART_MAX_CHARS)
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    const count = planned.parts.length
    // The second part is refused once; every other part answers.
    const failing = planned.parts[1]?.map((page) => page.ref.n)
    const { t, sent } = scripted((b, index) => (index === 1
      ? { ok: false as const, status: 502, code: 'upstream_error', message: 'The model could not answer this request.' }
      : { ok: true as const, body: empty(b) }))
    const out = await runReading({ ...base, doc }, { transport: t, approve: async () => true })
    // The run stops at that part: two calls, and no join, because a broken part is never joined into a result.
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'upstream_error' })
    expect(sent.map((b) => b.task)).toEqual(['reading_summary', 'reading_summary'])

    // The same part again, alone: the body is exactly the failed one, its own pages under the same docId.
    const alone = scripted(() => ({ ok: true as const, body: empty(sent[1] ?? sent[0] as ReadingRequest) }))
    const again = now()
    const one = await runReading({ ...base, task: 'summary', doc: {
      ...doc, pages: doc.pages.filter((page) => failing?.includes(page.ref.n) === true) },
    }, { transport: alone.t, approve: async () => true })
    const againMs = now() - again
    expect(one.ok).toBe(true)
    expect(alone.sent).toHaveLength(1)
    expect(alone.sent[0]?.pages.map((page) => page.n)).toEqual(failing)
    expect(alone.sent[0]?.docId).toBe(base.docId)
    expect(count).toBeGreaterThan(1)
    // A single part is read in a fraction of the whole: the repeat costs one part's worth of work.
    expect(againMs, `the repeat of one part took ${againMs.toFixed(1)} ms`).toBeLessThan(1000)
  })
})
