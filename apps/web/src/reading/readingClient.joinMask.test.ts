// RF-2: a join must never re-post a registered name that came back raw in a part reply. Every forwarded text field of
// every part result is masked with the effective map (first paper chained with the second) before the join, and a name
// the masker cannot hide stops the join, keeping the parts already read. Invented names and text only; the transport is faked.
import { describe, expect, it, vi } from 'vitest'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Zorvan Quillfeather'
const DOC_ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const map = buildMap([NAME])
function buildMap(names: string[]): MaskMap {
  return { entries: names.map((original, index) => ({ original, token: `[[PARTY_${String(index + 1)}]]` })) }
}

// Two long pages so a review of the statement is sent in two parts followed by one join.
const longPage = (n: number) => ({ ref: { kind: 'page' as const, n }, status: 'read' as const,
  text: `Page ${n}: ${NAME} denies that any notice was received in March. ` + 'z'.repeat(70_000) })
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [longPage(1), longPage(2)] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `A notice was served on ${NAME} on 3 March by hand.` },
] }

const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output,
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })

// Every part reply supplies the registered name raw, in the quote, the reference quote and a nested text field.
function scripted(partOutput: (index: number) => unknown, joinOutput: unknown) {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    if (b.task === 'reading_join') return { ok: true as const, body: reply(b, joinOutput) }
    return { ok: true as const, body: reply(b, partOutput(sent.length - 1)) }
  }) }
  return { t, sent }
}

let n = 0
const newRequestId = (): string => `r${++n}`
const base = { docId: DOC_ID, doc, map, docHidden: [], newRequestId }
const yes = async (): Promise<boolean> => true

const rawPoint = (page: number) => ({
  heading: 'contradiction',
  text: `The notice served on ${NAME} is disputed.`,
  page,
  quote: `denies that any notice was received`,
  refPage: 1,
  refQuote: `A notice was served on ${NAME}`,
  note: { served: [`hand delivery to ${NAME}`] },
})

describe('runReading: the join re-posts only masked part replies', () => {
  it('masks every forwarded text field of every part result before the join', async () => {
    // Before the fix, the join body's partResults carried the raw name from the mocked part replies.
    const { t, sent } = scripted(
      (index) => ({ points: [rawPoint(index + 1)] }),
      { points: [{ heading: 'contradiction', text: 'The notice is disputed.', page: 1,
        quote: 'denies that any notice was received', refPage: 1, refQuote: 'A notice was served on [[PARTY_1]]' }] },
    )
    const out = await runReading({ ...base, task: 'review', refDoc }, { transport: t, approve: yes })
    expect(out).toMatchObject({ ok: true })
    const join = sent.find((b) => b.task === 'reading_join')
    expect(join).toBeDefined()
    expect(JSON.stringify(sent)).not.toContain('Quillfeather')
    const partResults = JSON.stringify(join?.partResults)
    expect(partResults).toContain('[[PARTY_1]]')
    expect(partResults).not.toContain(NAME)
    expect(partResults).not.toContain('Zorvan')
    expect(partResults).toContain((rawPoint(1).text).replace(NAME, '[[PARTY_1]]'))
  })

  it('uses the second paper\'s extended map for a spelling only it registered', async () => {
    const hidden = ['24110 12345']
    const hiddenDoc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'The petitioner denies any call from 24110 12345. ' + 'q'.repeat(70_000) },
      { ref: { kind: 'page', n: 2 }, status: 'read', text: 'The petitioner again denies any call from 24110 12345. ' + 'q'.repeat(70_000) },
    ] }
    const hiddenRef: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The petitioner called from 2411012345.' },
    ] }
    const raw = (page: number) => ({ heading: 'contradiction', text: 'The call is denied.', page,
      quote: 'denies any call from [[PARTY_1]]', refPara: 1, refQuote: 'The petitioner called from 2411012345' })
    const { t, sent } = scripted((index) => ({ points: [raw(index + 1)] }), { points: [] })
    const out = await runReading({ ...base, doc: hiddenDoc, map: { entries: [] }, docHidden: hidden,
      task: 'review', refDoc: hiddenRef }, { transport: t, approve: yes })
    expect(out).toMatchObject({ ok: true })
    const join = sent.find((b) => b.task === 'reading_join')
    expect(join).toBeDefined()
    const partResults = JSON.stringify(join?.partResults)
    expect(partResults).not.toContain('2411012345')
    expect(partResults).toContain('[[PARTY_2]]')
  })

  it('sends no join when a registered name still remains after masking, and keeps the parts as not complete', async () => {
    // The masker cannot read across the page number line; the guard still reads the name whole, so nothing is sent.
    const broken = 'Harbans\nPage 3\nTolwalkar'
    const brokenMap = buildMap(['Harbans Tolwalkar'])
    const brokenDoc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Harbans Tolwalkar filed the suit. ' + 'z'.repeat(70_000) },
      { ref: { kind: 'page', n: 2 }, status: 'read', text: 'Harbans Tolwalkar denies the claim. ' + 'z'.repeat(70_000) },
    ] }
    const { t, sent } = scripted(
      (index) => ({ points: [{ heading: 'facts', text: 'The suit is denied.', page: index + 1,
        quote: 'denies the claim', extra: `served on ${broken}` }] }),
      { points: [] },
    )
    const out = await runReading({ ...base, doc: brokenDoc, map: brokenMap, task: 'summary' },
      { transport: t, approve: yes })
    expect(out).toMatchObject({ ok: true, result: { incomplete: true, joinHeld: true } })
    expect(sent.map((b) => b.task)).toEqual(['reading_summary', 'reading_summary'])
  })
})
