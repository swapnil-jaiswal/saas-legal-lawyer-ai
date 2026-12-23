// Try again after a failed two-paper review rebuilds the request from what the panel holds now. When the advocate
// hid a surname in the preview, removed a paper (Cancel) or changed the task since Confirm, nothing is sent and the
// panel shows a fresh preview instead. Real hook, real panel, fake relay. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { ReadingPanel } from '../features/reading/ReadingPanel'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const t = (key: string) => key

const doc: ReadDocument = {
  name: 'statement.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} filed the suit for recovery of rent.` }],
}
const refDoc: ReadDocument = {
  name: 'plaint.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: 'A notice was served on Quillfeather on 3 March by hand.' }],
}

const answer = (task: string, points: unknown[]) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points },
})
const PLAIN_POINT = {
  heading: 'contradiction', text: 'The notice is disputed.', page: 1,
  quote: 'filed the suit for recovery of rent',
}
const summaryPoint = {
  heading: 'facts', text: '[[PARTY_1]] filed the suit.', page: 1, quote: 'filed the suit for recovery of rent',
}

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/reading')) posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts }
}

const Host = ({ maskMap, relay }: { maskMap: MaskMap; relay: ReturnType<typeof fakeRelay> }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const uuids = [UUID_A, UUID_B, UUID_C]
  let next = 0
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap, readings, onReadings: setReadings, now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
    readFile: async (file) => file.name === 'slow.pdf' ? new Promise(() => undefined) : (file.name === 'locked.pdf' ? { ok: false as const, reason: 'password' as const }
      : { ok: true as const, doc: file.name === 'plaint.pdf' ? refDoc : doc }),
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

const MAP = buildMaskMap([NAME])

/** Opens the panel, picks both papers, sees the preview, ticks it and confirms a review that fails. */
const failOneReview = async (relay: ReturnType<typeof fakeRelay>): Promise<void> => {
  render(<Host maskMap={MAP} relay={relay} />)
  await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'statement.pdf', { type: 'application/pdf' }))
  await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
  await userEvent.upload(screen.getByLabelText('reading.reference_label'),
    new File(['y'], 'plaint.pdf', { type: 'application/pdf' }))
  await screen.findByText('plaint.pdf')
  await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
  const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
  expect(region.textContent).toContain('Quillfeather')
  expect(region.textContent).toContain('[[PARTY_1]]')
  await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
  await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
  await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
  await screen.findByRole('button', { name: 'try-again' })
}

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('Try again after a failed two-paper review', () => {
  it('sends nothing and previews the new masked papers after Hide all in the preview', async () => {
    const bad = { ...answer('reading_review', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer('reading_review', [PLAIN_POINT]) }])
    await failOneReview(relay)

    await userEvent.click(screen.getByRole('button', { name: 'reading.surname_hide_all' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).toContain('[[PARTY_2]]')
    expect(region.textContent).not.toContain('Quillfeather')

    const before = readingShared.get().repreview
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    // The old approval no longer covers the masked pages: nothing is sent, a fresh preview is shown instead.
    expect(readingShared.get().repreview).toBe(before + 1)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).not.toContain('Quillfeather')

    // A fresh Confirm sends the newly masked second paper, never the surname.
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    const body = relay.readingPosts()[1]?.body ?? ''
    expect(body).not.toContain('Quillfeather')
    const parsed = JSON.parse(body) as { task: string; reference?: { text: string }[] }
    expect(parsed.task).toBe('reading_review')
    expect(parsed.reference?.[0]?.text).toContain('[[PARTY_2]]')
  })

  it('sends nothing when a selected second paper failed to read (Sol #8)', async () => {
    const bad = { ...answer('reading_review', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }])
    render(<Host maskMap={MAP} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'statement.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    // A one-paper review that fails, as the release allowed.
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const tick = screen.queryByRole('checkbox', { name: 'masking.checked' })
    if (tick !== null) await userEvent.click(tick)
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    await screen.findByRole('button', { name: 'try-again' })

    // Now the advocate picks an unreadable second paper: Try again must not send the one-paper review again.
    await userEvent.upload(screen.getByLabelText('reading.reference_label'),
      new File(['z'], 'locked.pdf', { type: 'application/pdf' }))
    await screen.findByText('reading.error.password')
    expect(screen.getByText('reading.reference_failed_block')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(relay.readingPosts()).toHaveLength(1)
  })

  it('sends nothing after Cancel removed the papers', async () => {
    const bad = { ...answer('reading_review', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }])
    await failOneReview(relay)

    await userEvent.click(screen.getByRole('button', { name: 'reading.cancel' }))
    const before = readingShared.get().repreview
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    expect(readingShared.get().repreview).toBe(before + 1)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(relay.readingPosts()).toHaveLength(1)
  })

  it('sends nothing and previews the summary when the task changed to Summary', async () => {
    const bad = { ...answer('reading_review', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer('reading_summary', [summaryPoint]) }])
    await failOneReview(relay)

    await userEvent.click(screen.getByRole('button', { name: 'reading.task.summary' }))
    const before = readingShared.get().repreview
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    expect(readingShared.get().repreview).toBe(before + 1)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(relay.readingPosts()).toHaveLength(1)
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).not.toContain('Quillfeather')

    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    const parsed = JSON.parse(relay.readingPosts()[1]?.body ?? '{}') as Record<string, unknown>
    expect(parsed.task).toBe('reading_summary')
    expect(Object.hasOwn(parsed, 'reference')).toBe(false)
  })

  it.each([['could not be read', 'locked.pdf'], ['is still being read', 'slow.pdf']])(
    'sends nothing when a second paper picked after a failed one-paper review %s', async (_state, name) => {
    const bad = { ...answer('reading_review', []), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer('reading_review', [PLAIN_POINT]) }])
    render(<Host maskMap={MAP} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'statement.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    await screen.findByRole('button', { name: 'try-again' })

    await userEvent.upload(screen.getByLabelText('reading.reference_label'),
      new File(['y'], name, { type: 'application/pdf' }))
    if (name === 'locked.pdf') await screen.findByText('reading.reference_failed_block')
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(relay.readingPosts()).toHaveLength(1)
  })
})
