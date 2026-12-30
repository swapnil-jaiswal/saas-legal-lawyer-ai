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

  it('sends the typed focus with its leading and trailing spaces exactly as typed', async () => {
    const { t, sent } = transport({ points: [] })
    const focus = '  Rent paid at the plot  '
    const out = await runReading({ ...base, task: 'summary', focus }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.focus).toBe(focus)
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

  it('masks both full names in a shared-surname focus and leaves the shared surname for the ticked preview', async () => {
    const sharedDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Ram Kumar and Sita Kumar disputed the land.' }] }
    const sharedMap = buildMaskMap(['Ram Kumar', 'Sita Kumar'])
    const { t, sent } = transport({ points: [] })
    const focus = 'Dispute between Ram Kumar and Sita Kumar over the Kumar land'
    const out = await runReading({ ...base, doc: sharedDoc, map: sharedMap, task: 'summary', focus },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    const sentFocus = sent[0]?.focus ?? ''
    expect(sentFocus).not.toContain('Ram Kumar')
    expect(sentFocus).not.toContain('Sita Kumar')
    expect(sentFocus).toContain('[[PARTY_1]]')
    expect(sentFocus).toContain('[[PARTY_2]]')
    // A word two parties share cannot be hidden by rule: the preview shows it and asks for a tick.
    expect(sentFocus).toContain('Kumar')
  })

  it('refuses a focus that fits 300 characters before masking but not after a short name is masked', async () => {
    const shortDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Notice to Ram Kumar was served.' }] }
    const shortMap = buildMaskMap(['Ram Kumar'])
    const focus = `Ram ${'f'.repeat(291)}`
    expect(focus.length).toBeLessThanOrEqual(300)
    expect(focus.replace('Ram', '[[PARTY_1]]').length).toBeGreaterThan(300)
    const { t } = transport({ points: [] })
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, doc: shortDoc, map: shortMap, task: 'summary', focus },
      { transport: t, approve })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'focus_too_long' })
    expect(approve).not.toHaveBeenCalled()
    expect(t.post).not.toHaveBeenCalled()
  })

  it('masks a word hidden for this document in the focus too', async () => {
    const docWithPlace: ReadDocument = { name: 'j.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} owned land at Chandpur.` }] }
    const { t, sent } = transport({ points: [] })
    const focus = 'The land at Chandpur was sold by the tenant'
    const out = await runReading({ ...base, doc: docWithPlace, docHidden: ['Chandpur'], task: 'summary', focus },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(sent[0]?.focus).toBeDefined()
    expect(sent[0]?.focus).not.toContain('Chandpur')
    expect(sent[0]?.focus).toContain('[[PARTY_')
  })

  it('masks a registered name in the focus with the party token', async () => {
    const map2 = buildMaskMap([NAME])
    const { t, sent } = transport({ points: [] })
    const out = await runReading({ ...base, map: map2, task: 'summary', focus: `Eviction against ${NAME}` },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(sent[0]?.focus).not.toContain(NAME)
  })
})
