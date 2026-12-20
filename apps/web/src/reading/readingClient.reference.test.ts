// P8 contract (decision 10, packages/core/src/reading/contract.ts): red until runReading sends and checks the optional
// second paper of a review. Invented names and text only; the transport is faked.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import { READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { MaskedPage, ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Zorvan Quillfeather'
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} denies that any notice was received in March.` },
] }
const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
  { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The plaintiff runs a bakery on the main road.' },
  { ref: { kind: 'para', n: 2 }, status: 'read', text: `A notice was served on ${NAME} on 3 March by hand.` },
] }
const map = buildMaskMap([NAME])
const GOOD = { heading: 'contradiction', text: 'The notice is disputed.', page: 1,
  quote: 'denies that any notice was received', refPara: 2, refQuote: 'A notice was served on [[PARTY_1]]' }

const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output,
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })
function transport(output: unknown) {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => { sent.push(b); return { ok: true as const, body: reply(b, output) } }) }
  return { t, sent }
}
let n = 0
const newRequestId = (): string => `r${++n}`
const base = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [], newRequestId }
const yes = async (): Promise<boolean> => true

describe('runReading with a second paper', () => {
  it('asks approval once for both papers, the second paper masked, as the second argument', async () => {
    const { t } = transport({ points: [] })
    const approve = vi.fn(async (_pages: MaskedPage[], _reference?: MaskedPage[]) => true)
    await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve })
    expect(approve).toHaveBeenCalledTimes(1)
    const reference = approve.mock.calls[0]?.[1]
    expect(reference?.map((page) => page.ref)).toEqual([{ kind: 'para', n: 1 }, { kind: 'para', n: 2 }])
    expect(JSON.stringify(reference)).not.toContain('Quillfeather')
  })

  it('sends the masked second paper as reference with the review, with the same token for the same name', async () => {
    const { t, sent } = transport({ points: [] })
    await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve: yes })
    expect(sent).toHaveLength(1)
    expect(JSON.stringify(sent)).not.toContain('Quillfeather')
    const token = /\[\[PARTY_\d+\]\]/.exec(sent[0]?.pages[0]?.text ?? '')?.[0]
    expect(token).toBeDefined()
    expect(sent[0]?.reference).toEqual([
      { ref: 'para', n: 1, text: 'The plaintiff runs a bakery on the main road.' },
      { ref: 'para', n: 2, text: `A notice was served on ${token ?? '?'} on 3 March by hand.` },
    ])
  })

  it('keeps a point whose reference quote is on the second paper, with refAt and the name put back', async () => {
    const { t } = transport({ points: [GOOD] })
    const out = await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve: yes })
    expect(out).toMatchObject({ ok: true, result: { notFound: [], points: [{ refAt: { kind: 'para', n: 2 },
      refQuote: `A notice was served on ${NAME}` }] } })
  })

  it('moves a point whose reference quote is not on the second paper to notFound', async () => {
    const { t } = transport({ points: [{ ...GOOD, refPara: 1 }] })
    const out = await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve: yes })
    expect(out).toMatchObject({ ok: true, result: { points: [], notFound: [{ refAt: { kind: 'para', n: 1 } }] } })
  })

  it('sends the reference with every part of a long paper, each body within the part cap', async () => {
    const page = (i: number) => ({ ref: { kind: 'page' as const, n: i }, status: 'read' as const,
      text: `Page ${i} of the statement. ` + 'w'.repeat(40_000) })
    const long: ReadDocument = { name: 'long.pdf', source: 'pdf', pages: [1, 2, 3, 4].map(page) }
    const { t, sent } = transport({ points: [] })
    await runReading({ ...base, doc: long, task: 'review', refDoc }, { transport: t, approve: yes })
    const parts = sent.filter((body) => body.task === 'reading_review')
    expect(parts.length).toBeGreaterThan(1)
    for (const body of parts) {
      expect(body.reference).toHaveLength(2)
      const chars = [...body.pages, ...(body.reference ?? [])].reduce((sum, p) => sum + p.text.length, 0)
      expect(chars).toBeLessThanOrEqual(READING_PART_MAX_CHARS)
    }
    expect(sent.find((body) => body.task === 'reading_join')?.reference).toBeUndefined()
  })

  it('keeps a second-paper place and quote from the joined answer of a 2-part review, with refAt', async () => {
    const refPages: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: `A notice was served on ${NAME} on 3 March by hand.` },
    ] }
    const part = (i: number) => ({ ref: { kind: 'page' as const, n: i }, status: 'read' as const,
      text: `Page ${i}: ${NAME} denies that any notice was received in March. ` + 'z'.repeat(70_000) })
    const twoPart: ReadDocument = { name: 'long.pdf', source: 'pdf', pages: [part(1), part(2)] }
    const joined = { heading: 'contradiction', text: 'The notice is disputed.', page: 1,
      quote: 'denies that any notice was received', refPage: 1, refQuote: 'A notice was served on [[PARTY_1]]' }
    const sent: ReadingRequest[] = []
    const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b)
      return { ok: true as const, body: reply(b, b.task === 'reading_join' ? { points: [joined] } : { points: [] }) }
    }) }
    const out = await runReading({ ...base, doc: twoPart, task: 'review', refDoc: refPages },
      { transport: t, approve: yes })
    expect(sent.filter((b) => b.task === 'reading_review')).toHaveLength(2)
    expect(sent.find((b) => b.task === 'reading_join')).toMatchObject({ purpose: 'review' })
    expect(sent.find((b) => b.task === 'reading_join')?.reference).toBeUndefined()
    expect(out).toMatchObject({ ok: true, result: { notFound: [], points: [{ refAt: { kind: 'page', n: 1 },
      refQuote: `A notice was served on ${NAME}` }] } })
  })

  it('refuses a second paper over READING_REFERENCE_MAX_CHARS before approval, sending nothing', async () => {
    const big: ReadDocument = { name: 'big.txt', source: 'text', pages: [{ ref: { kind: 'para', n: 1 }, status: 'read',
      text: 'b'.repeat(READING_REFERENCE_MAX_CHARS + 1) }] }
    const { t } = transport({ points: [] })
    const approve = vi.fn(yes)
    const out = await runReading({ ...base, task: 'review', refDoc: big }, { transport: t, approve })
    expect(out).toEqual({ ok: false, stage: 'too_long', code: 'reference_too_long' })
    expect(approve).not.toHaveBeenCalled()
    expect(t.post).not.toHaveBeenCalled()
  })
})

describe('runReading without a second paper, or not a review (pins: today\'s requests)', () => {
  it('a review with no second paper sends today\'s body and asks approval with one argument', async () => {
    const { t, sent } = transport({ points: [] })
    const approve = vi.fn(yes)
    await runReading({ ...base, task: 'review' }, { transport: t, approve })
    expect(Object.keys(sent[0] ?? {})).toEqual(['task', 'docId', 'requestId', 'part', 'pages'])
    expect(approve.mock.calls[0]).toHaveLength(1)
  })

  it.each(['summary', 'followup'] as const)('a %s ignores the second paper', async (task) => {
    const { t, sent } = transport({ points: [] })
    const approve = vi.fn(yes)
    await runReading({ ...base, task, refDoc, question: 'Was the notice served?' }, { transport: t, approve })
    expect(sent[0]?.reference).toBeUndefined()
    expect(approve.mock.calls[0]).toHaveLength(1)
  })
})
