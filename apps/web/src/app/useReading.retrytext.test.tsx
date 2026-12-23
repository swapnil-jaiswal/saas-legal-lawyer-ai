// Try again after a failed reading sends only the text that was previewed and ticked. When the register has changed
// since, it sends nothing and shows the new preview instead. Real hook, real panel, fake relay. Invented names only.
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

describe('Try again after a failed reading', () => {
  it('shows the new preview and sends nothing when the register changed since the preview', async () => {
    const bad = { ...answer([]), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer([GOOD]) }])
    const view = render(<Host maskMap={buildMaskMap(['Harbans Tolwalkar'])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('[[PARTY_1]]')
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    await screen.findByRole('button', { name: 'try-again' })

    // The register spelling is corrected after the failed run.
    view.rerender(<Host maskMap={buildMaskMap(['Harbans Tolwalker'])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))

    // Nothing was sent, and the panel now shows the text that would leave now, with the name still in it.
    expect(relay.readingPosts()).toHaveLength(1)
    await waitFor(() => expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent)
      .toContain('Harbans Tolwalkar'))
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sends the same masked text again when the register change leaves it unchanged', async () => {
    const bad = { ...answer([]), output: { points: 'not a list' } }
    const relay = fakeRelay([{ json: bad }, { json: answer([GOOD]) }])
    const view = render(<Host maskMap={buildMaskMap(['Harbans Tolwalkar'])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(1))
    await screen.findByRole('button', { name: 'try-again' })

    // Another party is added to the register: this document's masked text does not change.
    view.rerender(<Host maskMap={buildMaskMap(['Harbans Tolwalkar', 'Meera Quillfeather'])} relay={relay} />)
    await userEvent.click(screen.getByRole('button', { name: 'try-again' }))
    await waitFor(() => expect(relay.readingPosts()).toHaveLength(2))
  })
})
