// My own attacks on S1-8 CLIENT: what a broken document, a hostile answer or a reader that throws does. Invented names
// and cases only; the transport is faked and nothing leaves this file.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import { READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Harbans Tolwalkar'
const HIDDEN = 'Chandpur'
const DOC_ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const map = buildMaskMap([NAME])
const FILLER = 'the rent was paid in cash each month and no receipt was given at any time '
// Two thirds of a part each, so no two pages share a part: 3 such pages are 3 parts.
const LONG = FILLER.repeat(Math.ceil(((READING_PART_MAX_CHARS * 2) / 3) / FILLER.length))

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'j.pdf', source: 'pdf', pages })

const reply = (b: ReadingRequest, output: unknown, truncated = false): ReadingResponse => ({
  task: b.task, requestId: b.requestId, output, truncated,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 2, limit: 15, remaining: 13 },
})

type Answer = { ok: true; body: ReadingResponse } | { ok: false; status: number; code: string; message: string }

// A transport that answers by call number, and records every body it was given.
function scripted(answer: (b: ReadingRequest, index: number) => Answer) {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = {
    post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b)
      return answer(b, sent.length - 1)
    }),
  }
  return { t, sent }
}

const ok = (output: unknown) => (b: ReadingRequest): Answer => ({ ok: true as const, body: reply(b, output) })
const empty = { points: [] }
let n = 0
const base = { docId: DOC_ID, map, docHidden: [], newRequestId: () => `r${++n}` }

describe('runReading, hard cases', () => {
  it('approves once with every page of every part, and sends nothing before that', async () => {
    const doc = docOf(page(1, LONG), page(2, LONG))
    const { t, sent } = scripted((b, index) => ok(index === 2 ? { points: [] } : empty)(b))
    const seen: { pages: number; sent: number }[] = []
    const approve = vi.fn(async (pages: { ref: { n: number } }[]) => {
      seen.push({ pages: pages.length, sent: sent.length })
      return true
    })
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve })
    expect(approve).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([{ pages: 2, sent: 0 }])
    expect(sent).toHaveLength(3)
    expect(sent.map((b) => b.part)).toEqual([
      { index: 0, count: 2 }, { index: 1, count: 2 }, { index: 0, count: 1 },
    ])
    expect(sent[0]?.pages.map((p) => p.n)).toEqual([1])
    expect(sent[1]?.pages.map((p) => p.n)).toEqual([2])
    expect(sent[2]).toMatchObject({ task: 'reading_join', pages: [], purpose: 'summary' })
    expect(sent[2]?.partResults).toEqual([empty, empty])
    expect(sent.every((b) => b.docId === DOC_ID)).toBe(true)
    expect(new Set(sent.map((b) => b.requestId)).size).toBe(3)
    expect(out).toMatchObject({ ok: true, followUps: { used: 2, limit: 15 } })
  })

  it('a second part cut at the output limit keeps the points of the first, marked not complete, and sends no more', async () => {
    const quote = FILLER.trim().split(' ').slice(0, 8).join(' ')
    const point = (text: string, at: number) => ({ heading: 'facts', text, page: at, quote })
    const doc = docOf(page(1, LONG), page(2, LONG), page(3, LONG))
    const { t, sent } = scripted((b, index) => ({ ok: true as const,
      body: reply(b, { points: [point(`Point of part ${index + 1}.`, index + 1)] }, index === 1) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(sent).toHaveLength(2)
    expect(out).toMatchObject({ ok: true, result: { points: [{ text: 'Point of part 1.' }, { text: 'Point of part 2.' }] } })
    expect(JSON.stringify(out)).toMatch(/"(?:incomplete|truncated|complete)"/)
  })

  it('a second part cut so that it can no longer be read keeps the points of the first', async () => {
    const quote = FILLER.trim().split(' ').slice(0, 8).join(' ')
    const doc = docOf(page(1, LONG), page(2, LONG))
    const { t, sent } = scripted((b, index) => ({ ok: true as const, body: index === 0
      ? reply(b, { points: [{ heading: 'facts', text: 'Point of part 1.', page: 1, quote }] })
      : reply(b, 'half an answer', true) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(sent).toHaveLength(2)
    expect(out).toMatchObject({ ok: true, result: { points: [{ text: 'Point of part 1.' }] } })
  })

  it('a parseable second-part cutoff keeps the points of the first and marks the result incomplete', async () => {
    const quote = FILLER.trim().split(' ').slice(0, 8).join(' ')
    const doc = docOf(page(1, LONG), page(2, LONG))
    const { t, sent } = scripted((b, index) => ({ ok: true as const, body: index === 0
      ? reply(b, { points: [{ heading: 'facts', text: 'Point of part 1.', page: 1, quote }] })
      : reply(b, { points: [{ heading: 'facts', text: 'Incomplete.', quote: 'Incomplete', page: 0 }] }, true) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(sent).toHaveLength(2)
    expect(out).toMatchObject({ ok: true, result: { incomplete: true, points: [{ text: 'Point of part 1.' }] } })
  })

  it('a cut answer with no readable output reaches the browser as cut off, not a general fault', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t } = scripted((b) => ({ ok: true as const, body: reply(b, null, true) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'truncated' })
  })

  it('an answer whose every point has an unusable place is never an empty good result', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const output = { points: [{ heading: 'facts', text: 'The notice was served.', page: 0,
      quote: 'filed the suit for recovery of rent' }] }
    const { t } = scripted(ok(output))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'bad_output' })
  })

  it('a join cut off with nothing readable keeps the parts already read, marked incomplete', async () => {
    const quote = FILLER.trim().split(' ').slice(0, 8).join(' ')
    const doc = docOf(page(1, LONG), page(2, LONG))
    const { t, sent } = scripted((b, index) => ({ ok: true as const, body: index < 2
      ? reply(b, { points: [{ heading: 'facts', text: `Point of part ${index + 1}.`, page: index + 1, quote }] })
      : reply(b, null, true) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(sent).toHaveLength(3)
    expect(out).toMatchObject({ ok: true, result: { incomplete: true,
      points: [{ text: 'Point of part 1.' }, { text: 'Point of part 2.' }] } })
  })

  it('a refusal in the third part is the whole answer: refused, and no join is made', async () => {
    const doc = docOf(page(1, LONG), page(2, LONG), page(3, LONG))
    const { t, sent } = scripted((b, index) => (index < 2
      ? ok(empty)(b)
      : { ok: false as const, status: 429, code: 'quota_exceeded', message: 'used up' }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    // Decision: parts 1 and 2 were answered, so the refusal carries partsCharged (the app says cannot tell).
    expect(out).toEqual({ ok: false, stage: 'refused', code: 'quota_exceeded', message: 'used up', asked: 'summary', partsCharged: true })
    expect(sent.map((b) => b.task)).toEqual(['reading_summary', 'reading_summary', 'reading_summary'])
  })

  it('a follow-up sends only the part that shares the question words, and says which pages it looked at', async () => {
    const doc = docOf(
      page(1, LONG),
      page(2, `${LONG} the encroachment stands on the boundary wall of the plot in question `),
      page(3, LONG),
    )
    const { t, sent } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'followup', doc, question: 'Where does the encroachment boundary wall stand?' },
      { transport: t, approve: async () => true })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ task: 'reading_followup', part: { index: 0, count: 1 } })
    expect(sent[0]?.pages.map((p) => p.n)).toEqual([2])
    expect(out).toMatchObject({
      ok: true,
      result: { task: 'followup', question: 'Where does the encroachment boundary wall stand?', lookedAt: [{ kind: 'page', n: 2 }] },
    })
  })

  it('a follow-up on a document of one part looked at nothing', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'followup', doc, question: 'When was the suit filed?' },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true, result: { lookedAt: null } })
  })

  it('the question is masked with the same map as the pages', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t, sent } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'followup', doc, docHidden: [HIDDEN], question: `Did ${NAME} pay rent at ${HIDDEN}?` },
      { transport: t, approve: async () => true })
    const asked = sent[0]?.question ?? ''
    expect(asked).not.toContain('Harbans')
    expect(asked).not.toContain(HIDDEN)
    expect(asked).toContain('[[PARTY_')
    // The advocate reads the question back as they typed it.
    expect(out).toMatchObject({ ok: true, result: { question: `Did ${NAME} pay rent at ${HIDDEN}?` } })
  })

  it('a name the whole-name masker cannot read across is hidden word by word before it is sent', async () => {
    // The register does not spell the name with a full stop, so the whole-name masker will not read across it. Each
    // word of the name is its own word of the question, so each is hidden with the party's token instead: no part of
    // the name leaves, and the question is sent.
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t, sent } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'followup', doc, question: 'Did Harbans. Tolwalkar pay the rent?' },
      { transport: t, approve: async () => true })
    expect(sent).toHaveLength(1)
    const asked = sent[0]?.question ?? ''
    expect(asked).not.toContain('Harbans')
    expect(asked).not.toContain('Tolwalkar')
    expect(asked).toContain('[[PARTY_1]]')
    expect(out).toMatchObject({ ok: true })
  })

  it('a surname alone is sent as the party token, which is the ordinary way an advocate asks', async () => {
    // "What did Tolwalkar say?" is how a follow-up is really typed. The surname is one word of one party's name, so it
    // is hidden with that party's token and the question goes out without it.
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t, sent } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'followup', doc, question: 'What did Tolwalkar say?' },
      { transport: t, approve: async () => true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.question).toBe('What did [[PARTY_1]] say?')
    expect(out).toMatchObject({ ok: true })
  })

  it('a page whose name the masker cannot hide is refused, never sent', async () => {
    // The name is cut by a page number line: mask() cannot join it, the guard reads it whole.
    const doc = docOf(page(1, 'Harbans\nPage 3\nTolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t, sent } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'unmasked' })
    expect(sent).toHaveLength(0)
  })

  it('a cut answer with readable points is kept as a result marked not complete, never a short silent one', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const output = { points: [{ heading: 'facts', text: '[[PARTY_1]] sued for rent.', page: 1,
      quote: 'filed the suit for recovery of rent' }] }
    const { t } = scripted((b) => ({ ok: true as const, body: reply(b, output, true) }))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true, result: { incomplete: true,
      points: [{ text: `${NAME} sued for rent.` }] } })
  })

  it('an approval that throws sends nothing', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t } = scripted(ok(empty))
    const out = await runReading({ ...base, task: 'review', doc },
      { transport: t, approve: async () => { throw new Error('closed') } })
    expect(out).toEqual({ ok: false, stage: 'not_approved' })
    expect(t.post).not.toHaveBeenCalled()
  })

  it('a transport that throws is a refusal with the code network', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const t: ReadingTransport = { post: vi.fn(async () => { throw new TypeError('offline') }) }
    expect(await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true }))
      .toMatchObject({ ok: false, stage: 'refused', code: 'network' })
  })

  it('a document with nothing readable is refused before approval is asked for', async () => {
    const doc = docOf({ ref: { kind: 'page', n: 1 }, status: 'scanned', text: '' })
    const { t, sent } = scripted(ok(empty))
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'nothing_readable' })
    expect(approve).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
  })

  it('one page longer than a part is too_long, with the reason, and nothing is sent', async () => {
    const doc = docOf(page(1, `${FILLER}${'x'.repeat(READING_PART_MAX_CHARS)}`))
    const { t, sent } = scripted(ok(empty))
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve })
    // M2: page_too_long names the real long page (page 1), not a count of pages before it.
    expect(out).toEqual({ ok: false, stage: 'too_long', code: 'page_too_long', longPage: 1 })
    expect(sent).toHaveLength(0)
  })

  it('a point whose quote is not on the page it names is kept apart, and the name comes back', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const output = { points: [
      { heading: 'facts', text: '[[PARTY_1]] sued for rent.', page: 1, quote: 'filed the suit for recovery of rent' },
      { heading: 'facts', text: 'The plot was sold.', page: 1, quote: 'a sentence that is nowhere in this page' },
    ] }
    const { t } = scripted(ok(output))
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true, result: {
      points: [{ text: `${NAME} sued for rent.` }],
      notFound: [{ text: 'The plot was sold.' }],
      unread: [],
    } })
  })

  it('a language is carried on every call and the pages hold no name', async () => {
    const doc = docOf(page(1, 'Harbans Tolwalkar filed the suit for recovery of rent in the year 2018.'))
    const { t, sent } = scripted(ok(empty))
    await runReading({ ...base, task: 'summary', doc, language: 'hi' }, { transport: t, approve: async () => true })
    expect(sent[0]?.language).toBe('hi')
    expect(JSON.stringify(sent)).not.toContain('Harbans')
  })
})
