// P11: tests for the two-paper review in the reading hook. Invented names and text only.
// What is proved here: a review sends the second paper as reference (masked, one token for the same name); a summary
// ignores a second paper; a follow-up uses the first paper only; the record kept on the draft never holds the second
// paper's text; and a later run without it (Cancel, or back to Summary) sends no reference key.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

const doc: ReadDocument = {
  name: 'statement.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} denies that any notice was received in March.` }],
}

const REF_TEXT_1 = 'The plaintiff runs a bakery on the main road.'
const REF_TEXT_2 = `A notice was served on ${NAME} on 3 March by hand.`
const refDoc: ReadDocument = {
  name: 'plaint.docx', source: 'docx',
  pages: [
    { ref: { kind: 'para', n: 1 }, status: 'read', text: REF_TEXT_1 },
    { ref: { kind: 'para', n: 2 }, status: 'read', text: REF_TEXT_2 },
  ],
}

// Built once: a fresh map or options object on every render can make the hook run again without end.
const MAP = buildMaskMap([NAME])

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 7, followUpsPerDocument: 4, followUpWarnRemaining: 1 },
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 4, remaining: 4 - used },
  output: { points },
})

const GOOD_REF_POINT = {
  heading: 'contradiction', text: 'The notice is disputed.', page: 1,
  quote: 'denies that any notice was received', refPara: 2, refQuote: 'A notice was served on [[PARTY_1]] on 3 March',
}
const PLAIN_POINT = {
  heading: 'contradiction', text: 'The notice is disputed.', page: 1,
  quote: 'denies that any notice was received',
}
const SUMMARY_POINT = {
  heading: 'facts', text: '[[PARTY_1]] denies the notice.', page: 1,
  quote: 'denies that any notice was received',
}

/** The relay, faked: /v1/me is answered once and every /v1/reading with the next answer in the queue. */
const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    posts.push({ url, body })
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    const next = answers.shift()
    const status = next?.status ?? 200
    return new Response(JSON.stringify(next?.json ?? {}), { status })
  }) as typeof fetch
  return { posts, fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

/** The hook with the readings it keeps, so a test sees exactly what the draft body would hold. */
const setup = (relay: ReturnType<typeof fakeRelay>, uuids: string[]) => {
  let next = 0
  const onRelayCall = vi.fn()
  const getIdToken = () => 'token-test'
  const now = () => NOW
  const newUuid = () => uuids[next++] ?? `00000000-0000-4000-8000-${String(1000 + next).padStart(12, '0')}`
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken,
      fetchImpl: relay.fetchImpl, maskMap: MAP, readings, onReadings: setReadings,
      onRelayCall, now, newUuid,
    })
    return { reading, readings, onRelayCall }
  })
}

const bodyOf = (post: { body: string } | undefined): Record<string, unknown> =>
  JSON.parse(post?.body ?? '{}') as Record<string, unknown>

describe('useReading: the optional second paper of a review', () => {
  it('sends the masked second paper as reference for a review and keeps no second-paper text in the record', async () => {
    const relay = fakeRelay([{ json: answer('reading_review', [PLAIN_POINT]) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(1)
    const body = bodyOf(posts[0]) as { task: string; reference?: { ref: string; n: number; text: string }[] }
    expect(body.task).toBe('reading_review')
    expect(body.reference).toHaveLength(2)
    expect(body.reference?.[0]).toEqual({ ref: 'para', n: 1, text: REF_TEXT_1 })
    // The same party in both papers is masked with the same token, and the name never leaves.
    expect(body.reference?.[1]?.text).toBe('A notice was served on [[PARTY_1]] on 3 March by hand.')
    expect(posts[0]?.body ?? '').not.toContain('Quillfeather')

    const record = h.result.current.readings[0]
    const saved = JSON.stringify(record)
    expect(saved).not.toContain('Quillfeather')
    expect(saved).not.toContain(REF_TEXT_1)
    expect(saved).not.toContain('3 March by hand')
    expect(record?.name).toBe('statement.pdf')
    expect(record === undefined ? true : 'refDoc' in record).toBe(false)
  })

  it('checks a review point against the original second paper and keeps refAt and the unmasked refQuote', async () => {
    const relay = fakeRelay([{ json: answer('reading_review', [GOOD_REF_POINT]) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    const result = h.result.current.readings[0]?.results[0]
    expect(result?.notFound).toHaveLength(0)
    expect(result?.points).toHaveLength(1)
    expect(result?.points[0]?.refAt).toEqual({ kind: 'para', n: 2 })
    expect(result?.points[0]?.refQuote).toBe(`A notice was served on ${NAME} on 3 March`)
  })

  it('a summary ignores a second paper and sends no reference key', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [SUMMARY_POINT]) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(1)
    const body = bodyOf(posts[0])
    expect(body.task).toBe('reading_summary')
    expect(Object.hasOwn(body, 'reference')).toBe(false)
    expect(posts[0]?.body ?? '').not.toContain(REF_TEXT_1)
  })

  it('a follow-up after a two-paper review uses the first paper only', async () => {
    const relay = fakeRelay([
      { json: answer('reading_review', [PLAIN_POINT]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] disputes the notice.', page: 1,
        quote: 'denies that any notice was received' }], 1) },
    ])
    const h = setup(relay, [UUID_A, UUID_B, UUID_C])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('what did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(2)
    const body = bodyOf(posts[1]) as { task: string; pages?: { text: string }[] }
    expect(body.task).toBe('reading_followup')
    expect(Object.hasOwn(body, 'reference')).toBe(false)
    expect(body.pages?.[0]?.text).toContain('[[PARTY_1]] denies that any notice was received')
    expect(posts[1]?.body ?? '').not.toContain('bakery')
    expect(posts[1]?.body ?? '').not.toContain('3 March by hand')
  })

  it('a later run with no second paper (Cancel or back to Summary) sends no reference key', async () => {
    const relay = fakeRelay([
      { json: answer('reading_review', [PLAIN_POINT]) },
      { json: answer('reading_summary', [SUMMARY_POINT]) },
      { json: answer('reading_review', [PLAIN_POINT]) },
    ])
    const h = setup(relay, [UUID_A, UUID_B, UUID_C, UUID_A])
    act(() => h.result.current.reading.onToggle())
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // Back to Summary: the second paper is ignored even if it were still passed along.
    act(() => h.result.current.reading.onRun({ doc: doc, docHidden: [], task: 'summary', refDoc }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(2))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    // Cancel cleared the second file: a review with no refDoc carries no reference key.
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'review' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(3))

    const posts = relay.readingPosts()
    expect(posts).toHaveLength(3)
    expect(Object.hasOwn(bodyOf(posts[0]), 'reference')).toBe(true)
    expect(Object.hasOwn(bodyOf(posts[1]), 'reference')).toBe(false)
    expect(Object.hasOwn(bodyOf(posts[2]), 'reference')).toBe(false)
  })

  it('previews the second paper from the first paper\'s masked map, so preview and send carry the same tokens', async () => {
    // The first paper adds a token for the spelling 2411012345; the second paper adds a new spelling २४११०१२३४५.
    // Masked from the register map alone, the second paper would number that token differently from the send.
    const numDoc: ReadDocument = { name: 'call.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} wrote 2411012345.` }] }
    const numRef: ReadDocument = { name: 'earlier.docx', source: 'docx', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'A call came from २४११०१२३४५.' }] }
    const hidden = ['24110 12345']
    const relay = fakeRelay([{ json: answer('reading_review', []) }])
    const h = setup(relay, [UUID_A, UUID_B])
    act(() => h.result.current.reading.onToggle())
    const main = h.result.current.reading.preview(numDoc, hidden)
    const ref = h.result.current.reading.preview(numRef, hidden, main.maskMap)
    expect(main.pages[0]?.text).toBe('[[PARTY_1]] wrote [[PARTY_3]].')
    expect(ref.pages[0]?.text).toBe('A call came from [[PARTY_4]].')

    act(() => h.result.current.reading.onRun({ doc: numDoc, docHidden: hidden, task: 'review', refDoc: numRef }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const body = bodyOf(relay.readingPosts()[0]) as { reference?: { text: string }[] }
    expect(body.reference?.[0]?.text).toBe(ref.pages[0]?.text)
  })
})
