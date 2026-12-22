// Review finding (Opus #6, Sol #10): Try again after a failed focused summary uses the CURRENT focus of the panel.
// When the advocate edited or removed the focus, nothing is sent and the fresh preview is shown: the old focus text
// must never go to the relay again. Consent and privacy: every test reads the bodies the relay actually received.
// Real hook, real panel, fake relay. Invented names only.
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
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const PAGE_TEXT = 'Notice to Harbans Tolwalkar was served at his house in Chandpur.'
const t = (key: string) => key

const doc: ReadDocument = {
  name: 'notice.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }],
}

const answer = (points: unknown[]) => ({
  task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points },
})
const GOOD = { heading: 'facts', text: '[[PARTY_1]] was served.', page: 1, quote: 'Notice to [[PARTY_1]] was served' }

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
  let next = 0
  const uuids = [UUID_A, UUID_B, UUID_C]
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap, readings, onReadings: setReadings, now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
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

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

const OLD_FOCUS = 'Eviction against Harbans for unpaid rent'
const NEW_FOCUS = 'Notice served at Chandpur'

const failFirstRun = async () => {
  const bad = { ...answer([]), output: { points: 'not a list' } }
  const relay = fakeRelay([{ json: bad }, { json: answer([GOOD]) }])
  render(<Host maskMap={buildMaskMap(['Harbans Tolwalkar'])} relay={relay} />)
  await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
  await userEvent.type(screen.getByLabelText('reading.focus_label'), OLD_FOCUS)
  await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
  await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
  await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
  await screen.findByRole('button', { name: 'try-again' })
  return relay
}

const focusOf = (body: string | undefined): string | undefined => (JSON.parse(body ?? '{}') as { focus?: string }).focus

describe('Try again after a failed focused summary', () => {
  it('sent the old focus the first time, masked', async () => {
    const relay = await failFirstRun()
    expect(focusOf(relay.readingPosts()[0]?.body)).toBe('Eviction against [[PARTY_1]] for unpaid rent')
  })

  it('sends nothing and shows the current focus when the focus was edited', async () => {
    const relay = await failFirstRun()
    const field = screen.getByLabelText('reading.focus_label')
    await userEvent.clear(field)
    await userEvent.type(field, NEW_FOCUS)
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))

    // The spy on the relay request: no second request, so the old text did not leave again.
    expect(relay.readingPosts()).toHaveLength(1)
    await waitFor(() => expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent)
      .toContain(NEW_FOCUS))
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).not.toContain('unpaid rent')

    // After the fresh preview is confirmed, the request carries the current focus and never the old one.
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    expect(focusOf(relay.readingPosts()[1]?.body)).toBe(NEW_FOCUS)
    expect(relay.readingPosts()[1]?.body).not.toContain('unpaid rent')
  })

  it('never resends the old focus when the focus was removed', async () => {
    const relay = await failFirstRun()
    await userEvent.clear(screen.getByLabelText('reading.focus_label'))
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))

    expect(relay.readingPosts()).toHaveLength(1)
    await waitFor(() => expect(screen.getByRole('region', { name: 'reading.what_is_sent' })).toBeTruthy())
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    expect(focusOf(relay.readingPosts()[1]?.body)).toBeUndefined()
    expect(relay.readingPosts()[1]?.body).not.toContain('unpaid rent')
  })

  it('sends the same focus again when nothing changed', async () => {
    const relay = await failFirstRun()
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
    expect(focusOf(relay.readingPosts()[1]?.body)).toBe('Eviction against [[PARTY_1]] for unpaid rent')
  })
})
