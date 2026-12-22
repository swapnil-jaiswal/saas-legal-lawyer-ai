// Nothing leaves the browser in a form the advocate has not approved: an edited register re-opens the preview of the
// pages and the question before a follow-up is sent or tried again, and a changed failed reading can still be retried
// on the same document at the month's limit. Invented names and numbers only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import type { MeResponse } from '@arzi/core/api'
import { ReadingPanel } from '../features/reading/ReadingPanel'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Harbans Tolwalkar'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const PAGE_TEXT = 'Notice to Harbans Tolwalkar was served at his house in Chandpur.'
const PHONE = ['98', '765', '43210'].join(' ')
const t = (key: string) => key

const doc: ReadDocument = {
  name: 'notice.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
}

const answer = (task: string, points: unknown[], used = 0) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used, limit: 15, remaining: 15 - used },
  output: { points },
})
const GOOD = { heading: 'facts', text: '[[PARTY_1]] was served.', page: 1, quote: 'Notice to [[PARTY_1]] was served' }

const meWith = (used: number, limit = 15): MeResponse => ({
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used, limit, remaining: Math.max(0, limit - used) } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
})

const fakeRelay = (answers: { status?: number; json: unknown }[], me: () => MeResponse = () => meWith(0)) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me()), { status: 200 })
    posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts.filter((post) => post.url.endsWith('/v1/reading')) }
}

const setup = (relay: ReturnType<typeof fakeRelay>, initial: string[] = [NAME]) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const [parties, setParties] = useState<string[]>(initial)
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
    fetchImpl: relay.fetchImpl, maskMap: buildMaskMap(parties), readings, onReadings: setReadings,
    now: () => NOW, newUuid: () => UUID_A,
  })
  return { reading, readings, setParties }
})

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('a follow-up after the register changed', () => {
  it('sends nothing and previews the changed pages when a name is unregistered', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.setParties(['Harbans Tolwalker']))
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    expect(relay.readingPosts()).toHaveLength(1)
    const pending = askFlow.get().pending as { masked: string; pages?: { text: string }[] } | null
    expect(pending).not.toBeNull()
    expect(pending?.masked).toBe('When was notice served?')
    expect(pending?.pages?.map((page) => page.text).join(' ')).toContain('Harbans Tolwalkar')
  })

  it('previews the changed pages when a failed follow-up is tried again', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { status: 500, json: { error: { code: 'internal', message: 'x' } } },
    ])
    const h = setup(relay)
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))

    act(() => h.result.current.setParties(['Harbans Tolwalker']))
    act(() => h.result.current.reading.retryNotice())
    expect(relay.readingPosts()).toHaveLength(2)
    const pending = askFlow.get().pending as { masked: string; pages?: { text: string }[] } | null
    expect(pending).not.toBeNull()
    expect(pending?.pages?.map((page) => page.text).join(' ')).toContain('Harbans Tolwalkar')
  })
})

describe('a pending follow-up when a name is added to the register', () => {
  it('replaces the preview and sends nothing until it is ticked again', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }], () => meWith(0))
    const h = setup(relay, ['Balmir Qoshelle'])
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    const question = `Did Zorvan Quillfeather call ${PHONE}?`
    act(() => h.result.current.reading.onAsk(question, h.result.current.readings[0]?.id ?? ''))
    expect(relay.readingPosts()).toHaveLength(1)
    const first = askFlow.get()
    expect(first.pendingFor).toBe(UUID_A)
    expect(first.pending?.masked).toBe(question)

    act(() => h.result.current.setParties(['Balmir Qoshelle', 'Zorvan Quillfeather']))
    act(() => askFlow.choose('send'))
    expect(relay.readingPosts()).toHaveLength(1)
    const second = askFlow.get()
    expect(second.seq).toBeGreaterThan(first.seq)
    expect(second.pending?.masked).not.toContain('Zorvan')
    expect(second.pending?.masked).not.toContain('Quillfeather')
    expect(second.pending?.masked).toContain('[[PARTY_')
  })
})

describe('a new surname warning on unchanged pages', () => {
  const surnameDoc: ReadDocument = {
    name: 'notice.pdf', source: 'pdf',
    pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: 'Qoshelle received the notice.' }],
  }

  it('holds the follow-up and previews the pages again when the register adds a warning', async () => {
    const relay = fakeRelay([{ json: answer('reading_summary', [GOOD]) }])
    const h = setup(relay, [])
    act(() => h.result.current.reading.onRun({ doc: surnameDoc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))

    act(() => h.result.current.setParties(['Balmir Qoshelle']))
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    expect(relay.readingPosts()).toHaveLength(1)
    const pending = askFlow.get().pending as { pages?: { text: string }[] } | null
    expect(pending).not.toBeNull()
    expect(pending?.pages?.map((page) => page.text).join(' ')).toContain('Qoshelle')
  })

  it('sends an unchanged later follow-up in one press after the fresh preview was ticked', async () => {
    const relay = fakeRelay([
      { json: answer('reading_summary', [GOOD]) },
      { json: answer('reading_followup', [], 1) },
      { json: answer('reading_followup', [], 2) },
    ])
    const h = setup(relay, [])
    act(() => h.result.current.reading.onRun({ doc: surnameDoc, docHidden: [], task: 'summary' }))
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    act(() => h.result.current.setParties(['Balmir Qoshelle']))
    act(() => h.result.current.reading.onAsk('When was notice served?', h.result.current.readings[0]?.id ?? ''))
    expect(askFlow.get().pending).not.toBeNull()
    act(() => askFlow.choose('send'))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(2))
    expect(relay.readingPosts()).toHaveLength(2)

    act(() => h.result.current.reading.onAsk('Who received it?', h.result.current.readings[0]?.id ?? ''))
    await waitFor(() => expect(h.result.current.readings[0]?.results).toHaveLength(3))
    expect(askFlow.get().pending).toBeNull()
    expect(relay.readingPosts()).toHaveLength(3)
  })

  it('holds Try again and asks for a fresh preview when the register adds a warning', async () => {
    const bad = { ...answer('reading_summary', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }])
    const h = setup(relay, [])
    act(() => h.result.current.reading.onRun({ doc: surnameDoc, docHidden: [], task: 'summary' }))
    // Decision: a sent 200 whose answer could not be used shows the cannot-tell fault, not the plain line.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    const before = readingShared.get().repreview

    act(() => h.result.current.setParties(['Balmir Qoshelle']))
    act(() => h.result.current.reading.retryNotice())
    expect(relay.readingPosts()).toHaveLength(1)
    expect(h.result.current.reading.open).toBe(true)
    expect(readingShared.get().repreview).toBe(before + 1)
  })
})

describe('a changed failed reading at the month limit', () => {
  const Host = ({ maskMap, relay }: { maskMap: MaskMap; relay: ReturnType<typeof fakeRelay> }) => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
      maskMap, readings, onReadings: setReadings, now: () => NOW, newUuid: () => UUID_A,
      readFile: async () => ({ ok: true as const, doc }),
    })
    return (
      <>
        <ReadingPanel t={t} open={reading.open} onToggle={reading.onToggle} maxPages={reading.maxPages}
          readFile={reading.readFile} preview={reading.preview} onRun={reading.onRun} busy={reading.busy} />
        {(reading.noticeKey === 'reading.run_failed' || reading.fault !== null)
          ? <button type="button" onClick={reading.retryNotice}>try-again</button>
          : null}
      </>
    )
  }

  it('shows a fresh preview whose tick lets the same failed document be tried again', async () => {
    let used = 14
    const bad = { ...answer('reading_summary', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer('reading_summary', [GOOD]) }], () => meWith(used))
    const originalFetch = relay.fetchImpl
    ;(relay as { fetchImpl: typeof fetch }).fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/v1/reading') && used === 14) used = 15
      return originalFetch(input, init)
    }) as typeof fetch
    const view = render(<Host maskMap={buildMaskMap([NAME])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    await waitFor(() => expect(readingShared.get().summaryReview?.remaining).toBe(0))
    await screen.findByRole('button', { name: 'try-again' })

    view.rerender(<Host maskMap={buildMaskMap(['Harbans Tolwalker'])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent)
      .toContain('Harbans Tolwalkar'))
    expect(relay.readingPosts()).toHaveLength(1)
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(box)
    const confirm = screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    await userEvent.click(confirm)
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
  })
})
