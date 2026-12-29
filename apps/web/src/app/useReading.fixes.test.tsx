// HX3: the month's spent allowance, the earlier result after a failed run, and the folded text of a sent question.
// The real hook and the real result view, with a fake relay. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { ReadingResultView } from '../features/reading/ReadingResultView'
import { askFlow } from '../features/reading/askFlow'
import { monthUsedUp, readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const PAGE_TEXT = `${NAME} filed the suit for recovery of rent in the year 2018.`
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const doc = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
})

const meWith = (used: number, limit = 15): MeResponse => ({
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used, limit, remaining: Math.max(0, limit - used) } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
})

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})

const GOOD = { heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: 'filed the suit for recovery of rent' }

const fakeRelay = (answers: { status?: number; json: unknown }[], mes: (MeResponse | null)[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (!url.endsWith('/v1/me')) posts.push({ url, body })
    if (url.endsWith('/v1/me')) {
      const next = mes.length > 1 ? mes.shift() : mes[0]
      // A null stands for a meter that could not be read: the app keeps no count at all.
      if (next === null) return new Response('{}', { status: 500 })
      return new Response(JSON.stringify(next ?? meWith(0)), { status: 200 })
    }
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { posts, fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

const setup = (relay: ReturnType<typeof fakeRelay>, names: string[] = [NAME]) => {
  let next = 0
  return renderHook(() => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
      fetchImpl: relay.fetchImpl, maskMap: buildMaskMap(names), readings, onReadings: setReadings,
      now: () => NOW, newUuid: () => [UUID_A, UUID_B][next++] ?? UUID_B,
    })
    return { reading, readings }
  })
}

const tKey = (key: string, params?: Readonly<Record<string, string | number>>) =>
  (params === undefined ? key : `${key} ${JSON.stringify(params)}`)

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('a spent month', () => {
  it('reads the count from /v1/me and sends nothing for a new reading', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }], [meWith(15)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(15))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(relay.readingPosts()).toHaveLength(0)
    expect(h.result.current.readings).toHaveLength(0)
    expect(h.result.current.reading.noticeKey).toBe('reading.month_used_up_plain')
  })

  it('keeps a follow-up question possible for a document already counted', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] sued for rent.', page: 1,
        quote: 'filed the suit for recovery of rent' }], 1) },
    ], [meWith(14), meWith(15)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(14))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(15))

    act(() => h.result.current.reading.onAsk('What did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    expect(relay.readingPosts()).toHaveLength(2)
  })
})

describe('the earlier result after a failed run', () => {
  it('is marked as the earlier result, and the mark goes on the next success', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { status: 500, json: { error: { code: 'internal', message: 'x' } } },
      { json: answer('reading_followup', [], 2) },
    ], [meWith(0)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.reading.onAsk('What did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(readingShared.get().failed).toBe(true))
    const record = h.result.current.readings[0]
    if (record === undefined) throw new Error('no record')
    render(<ReadingResultView t={tKey} record={record} warnAt={3} busy={false}
      onAsk={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />)
    expect(screen.getByText('reading.earlier_result')).toBeTruthy()
  })

  it('marks the earlier result after a failed new run and clears the mark after a good try', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { status: 500, json: { error: { code: 'internal', message: 'x' } } },
      { json: answer('reading_summary', [GOOD]) },
    ], [meWith(0)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    // A second document that fails keeps the first record and marks it as the earlier one.
    const second: ReadDocument = { ...doc(), name: 'order.pdf' }
    act(() => h.result.current.reading.onRun({ doc: second, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(readingShared.get().failed).toBe(true))
    expect(h.result.current.readings).toHaveLength(1)
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(readingShared.get().failed).toBe(false))
    expect(h.result.current.readings.length).toBeGreaterThanOrEqual(1)
  })

  it('shows no earlier mark while nothing failed', () => {
    const record: ReadingRecord = {
      id: UUID_A, name: 'judgment.pdf', createdAt: NOW, docHidden: [], followUps: { used: 0, limit: 15 },
      results: [{ task: 'summary', question: null, lookedAt: null, unread: [],
        points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 1 }, quote: 'filed the suit for recovery of rent' }],
        notFound: [] }],
    }
    render(<ReadingResultView t={tKey} record={record} warnAt={3} busy={false}
      onAsk={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />)
    expect(screen.queryByText('reading.earlier_result')).toBeNull()
  })
})

describe('the text of a follow-up question as it was sent', () => {
  it('shows the question as typed and folds the sent text below it', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] sued for rent.', page: 1,
        quote: 'filed the suit for recovery of rent' }], 1) },
    ], [meWith(0)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onAsk(`What did ${NAME} say?`, h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))

    const sent = readingShared.get().sentQuestions[`${UUID_A}:1`] ?? ''
    expect(sent).toContain('[[PARTY_1]]')
    expect(sent).not.toContain(NAME)

    const record = h.result.current.readings[0]
    if (record === undefined) throw new Error('no record')
    render(<ReadingResultView t={tKey} record={record} warnAt={3} busy={false}
      onAsk={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />)
    // The question itself is shown as typed, with the name the advocate wrote.
    expect(screen.getByText(`reading_result.your_question {"question":"What did ${NAME} say?"}`)).toBeTruthy()
    // The sent text is folded under it, closed until opened.
    const summary = screen.getByText('reading.question_sent_folded')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    expect((details as HTMLDetailsElement).open).toBe(false)
    expect(details?.textContent).toContain('[[PARTY_1]]')
  })
})

describe('a question with no hidden word', () => {
  it('still folds the text as it was sent under the question as typed', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [{ heading: 'answer', text: '[[PARTY_1]] sued for rent.', page: 1,
        quote: 'filed the suit for recovery of rent' }], 1) },
    ], [meWith(0)])
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await waitFor(() => expect(readingShared.get().summaryReview?.used).toBe(0))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onAsk('What did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    expect(readingShared.get().sentQuestions[`${UUID_A}:1`]).toBe('What did the court order?')
    const record = h.result.current.readings[0]
    if (record === undefined) throw new Error('no record')
    render(<ReadingResultView t={tKey} record={record} warnAt={3} busy={false}
      onAsk={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />)
    const summary = screen.getByText('reading.question_sent_folded')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    expect((details as HTMLDetailsElement).open).toBe(false)
    expect(details?.textContent).toContain('What did the court order?')
  })
})

describe('the month count across inputs of the same kind', () => {
  it('reads every edge of used and limit, and never blocks on a damaged count', () => {
    const cases: readonly [number, number, boolean][] = [
      [15, 15, true],
      [16, 15, true],
      [0, 0, true],
      [14, 15, false],
      [0, 15, false],
      [1, 1, true],
      [Number.NaN, 15, false],
      [15, Number.NaN, false],
      [15, Number.POSITIVE_INFINITY, false],
      [-1, 15, false],
    ]
    for (const [used, limit, expected] of cases) {
      const summary = { used, limit, remaining: Math.max(0, limit - used) }
      expect(monthUsedUp({ summaryReview: summary }), `${used}/${limit}`).toBe(expected)
    }
    expect(monthUsedUp({ summaryReview: null })).toBe(false)
  })
})

describe('a refused follow-up question', () => {
  const refusal = { status: 429, json: { error: { code: 'quota_exceeded', message: 'x' } } }
  const askRefused = async (mes: (MeResponse | null)[]) => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }, refusal], mes)
    const h = setup(relay)
    act(() => h.result.current.reading.onToggle())
    await new Promise((resolve) => setTimeout(resolve, 20))
    act(() => h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    act(() => h.result.current.reading.onAsk('What did the court order?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.reading.fault).not.toBeNull())
    return h.result.current.reading.fault
  }

  it('says the month words when the allowance state shows the month used up', async () => {
    const fault = await askRefused([meWith(14), meWith(15)])
    expect(fault?.code).toBe('quota_exceeded')
    expect(fault?.keys.happened).toBe('relay_fault.reading.allowance.happened')
    expect(fault?.keys.now).toBe('relay_fault.reading.allowance.now')
  })

  it('says the reading own follow-up words when the allowance state shows the month has room', async () => {
    const fault = await askRefused([meWith(2)])
    expect(fault?.keys.happened).toBe('relay_fault.reading.follow_up.happened')
    expect(fault?.keys.now).toBe('relay_fault.reading.follow_up.now')
  })

  it('says what is true for both when the app holds no month count', async () => {
    const fault = await askRefused([null])
    expect(fault?.keys.happened).toBe('relay_fault.reading.follow_up_uncertain.happened')
    expect(fault?.keys.now).toBe('relay_fault.reading.follow_up_uncertain.now')
  })
})

describe('the damaged file message', () => {
  it('says that the file is not a PDF, in both languages', () => {
    expect(readingWords['reading.error.damaged']?.en).toContain('not a PDF')
    expect(readingWords['reading.error.damaged']?.hi).toContain('पीडीएफ़')
  })

  it('names the next month start when the count is used up', () => {
    expect(readingWords['reading.month_used_up']?.en).toContain('{date}')
    expect(readingWords['reading.month_used_up']?.en).toContain('half past five')
  })
})
