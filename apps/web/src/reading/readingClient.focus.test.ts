// P7 CLIENT: the optional focus is masked with the register map before it leaves, and sent only for a summary.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Harbans Tolwalkar'
const doc: ReadDocument = { name: 'j.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} filed the suit for recovery of rent in the year 2018.` }] }
const map = buildMaskMap([NAME])
const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId,
  output, truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 } })
function transport(output: unknown) {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => { sent.push(b)
    return { ok: true as const, body: reply(b, output) } }) }
  return { t, sent }
}
let n = 0
const base = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [], newRequestId: () => `r${++n}` }

describe('runReading: the optional focus of a summary', () => {
  it('masks the focus with the register map and sends it with the summary request', async () => {
    const { t, sent } = transport({ points: [] })
    const out = await runReading({ ...base, task: 'summary', focus: `Eviction against ${NAME} for unpaid rent` },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.focus).toBeDefined()
    expect(sent[0]?.focus).not.toContain('Harbans')
    expect(sent[0]?.focus).not.toContain('Tolwalkar')
    expect(sent[0]?.focus).toContain('Eviction against')
  })

  it('without a focus the request carries no focus field', async () => {
    const { t, sent } = transport({ points: [] })
    await runReading({ ...base, task: 'summary' }, { transport: t, approve: async () => true })
    expect('focus' in (sent[0] ?? {})).toBe(false)
  })

  it('refuses a focus over 300 characters before approval or any send', async () => {
    const { t } = transport({ points: [] })
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, task: 'summary', focus: 'f'.repeat(301) },
      { transport: t, approve })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'focus_too_long' })
    expect(approve).not.toHaveBeenCalled()
    expect(t.post).not.toHaveBeenCalled()
  })
})
