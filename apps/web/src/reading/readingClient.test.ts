// S1-8 CLIENT: must turn green. Invented names only; the transport is faked.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Harbans Tolwalkar'
const doc: ReadDocument = { name: 'j.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} filed the suit for recovery of rent in the year 2018.` },
  { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
] }
const map = buildMaskMap([NAME])
const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })

function transport(output: unknown) {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => { sent.push(b); return { ok: true as const, body: reply(b, output) } }) }
  return { t, sent }
}
let n = 0
const base = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [], newRequestId: () => `r${++n}` }

describe('runReading', () => {
  it('sends masked pages only after approval, never the name, and returns checked points', async () => {
    const { t, sent } = transport({ points: [{ heading: 'facts', text: '[[PARTY_1]] sued.', page: 1, quote: 'filed the suit for recovery of rent' }] })
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, task: 'summary' }, { transport: t, approve })
    expect(approve).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(sent)).not.toContain('Harbans')
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ task: 'reading_summary', part: { index: 0, count: 1 } })
    expect(sent[0]?.pages.map((p) => p.n)).toEqual([1])
    expect(out).toMatchObject({ ok: true, result: { points: [{ text: `${NAME} sued.` }], notFound: [], unread: [{ kind: 'page', n: 2 }] } })
  })
  it('sends nothing when the advocate does not approve', async () => {
    const { t } = transport({ points: [] })
    expect(await runReading({ ...base, task: 'review' }, { transport: t, approve: async () => false }))
      .toEqual({ ok: false, stage: 'not_approved' })
    expect(t.post).not.toHaveBeenCalled()
  })
  it('stops at a refusal and passes its code on', async () => {
    const t: ReadingTransport = { post: vi.fn(async () => ({ ok: false as const, status: 429, code: 'quota_exceeded', message: 'm' })) }
    expect(await runReading({ ...base, task: 'summary' }, { transport: t, approve: async () => true }))
      .toEqual({ ok: false, stage: 'refused', code: 'quota_exceeded', message: 'm', asked: 'summary' })
  })
  it('marks a refused follow-up with what was asked, so the screen can tell it from a spent month', async () => {
    const t: ReadingTransport = { post: vi.fn(async () => ({ ok: false as const, status: 429, code: 'quota_exceeded', message: 'm' })) }
    expect(await runReading({ ...base, task: 'followup', question: `Did ${NAME} pay?` }, { transport: t, approve: async () => true }))
      .toMatchObject({ ok: false, stage: 'refused', code: 'quota_exceeded', asked: 'followup' })
  })
  it('a follow-up sends the question masked and the same docId', async () => {
    const { t, sent } = transport({ points: [] })
    await runReading({ ...base, task: 'followup', question: `Did ${NAME} pay?` }, { transport: t, approve: async () => true })
    expect(sent[0]?.task).toBe('reading_followup')
    expect(sent[0]?.docId).toBe(base.docId)
    expect(sent[0]?.question).not.toContain('Harbans')
  })
  it('sends the typed follow-up question with its leading and trailing spaces exactly as typed', async () => {
    const { t, sent } = transport({ points: [] })
    const question = '  What was paid?  '
    const out = await runReading({ ...base, task: 'followup', question }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(sent[0]?.question).toBe(question)
  })

  it('refuses a question that hiding the names makes longer than the server takes, before anything is sent', async () => {
    const short = 'Bo Li'
    const names = buildMaskMap([short])
    const { t } = transport({ points: [] })
    const approve = vi.fn(async () => true)
    const question = `${`${short} paid. `.repeat(80)}`.trim()
    expect(question.length).toBeLessThan(1_000)
    expect(await runReading({ ...base, map: names, task: 'followup', question }, { transport: t, approve }))
      .toMatchObject({ ok: false, stage: 'refused', code: 'question_too_long' })
    expect(t.post).not.toHaveBeenCalled()
    expect(approve).not.toHaveBeenCalled()
  })
  it('output that is not the shape is bad_output, never an empty good result', async () => {
    const { t } = transport('free text')
    expect(await runReading({ ...base, task: 'summary' }, { transport: t, approve: async () => true }))
      .toMatchObject({ ok: false, stage: 'bad_output' })
  })
})
