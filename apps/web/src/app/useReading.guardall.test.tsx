// Every text of a reading request (first paper, second paper, focus, question) goes through the case guard before
// the mask map is used: sendRun, retryNotice, runSnapshot and the preview all see the same texts, so what is sent is
// exactly what was previewed, also when a case name was added between two presses. Invented names only.
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { ReadingPanel } from '../features/reading/ReadingPanel'
import { askFlow } from '../features/reading/askFlow'
import { readingShared, useReading } from './useReading'

const NOW = '2026-01-02T03:04:05.000Z'
const VISIBLE = 'Zorvan Quillfeather'
const CASE_NAME = 'Mirel Tandakar'
const UUID_A = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const UUID_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UUID_C = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const t = (key: string) => key

const MAIN_TEXT = 'The main paper speaks of the shop.'
const REF_TEXT = 'Notice to Mirel Tandakar was served.'

const mainDoc: ReadDocument = {
  name: 'main.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: MAIN_TEXT }],
}
const refDoc: ReadDocument = {
  name: 'plaint.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: REF_TEXT }],
}

const answer = (task: string, points: unknown[]) => ({
  task, requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
  output: { points },
})
const BAD = { ...answer('reading_review', []), output: { points: 'not a list' } }

const fakeRelay = (answers: { status?: number; json: unknown }[]) => {
  const posts: { url: string; body: string }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? init.body : ''
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify({}), { status: 200 })
    if (url.endsWith('/v1/reading')) posts.push({ url, body })
    const next = url.endsWith('/v1/reading') ? answers.shift() : undefined
    return new Response(JSON.stringify(next?.json ?? {}), { status: next?.status ?? 200 })
  }) as typeof fetch
  return { fetchImpl, readingPosts: () => posts }
}

/** A guard like the workspace's: it hides the case names it finds in the texts given and records the texts it saw. */
const makeGuard = (names: () => readonly string[]) => {
  const calls: string[][] = []
  const guardTexts = (texts: readonly string[]): MaskMap => {
    calls.push([...texts])
    const found = names().filter((name) => texts.some((text) => text.includes(name)))
    return found.length === 0 ? { entries: [] } : buildMaskMap(found)
  }
  return { guardTexts, calls }
}

const Host = ({ maskMap, relay, guardTexts }: { maskMap: MaskMap;
  relay: ReturnType<typeof fakeRelay>; guardTexts?: (texts: readonly string[]) => MaskMap | null }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const uuids = [UUID_A, UUID_B, UUID_C]
  let next = 0
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
    maskMap, readings, onReadings: setReadings, now: () => NOW, newUuid: () => uuids[next++] ?? UUID_C,
    ...(guardTexts === undefined ? {} : { guardTexts }),
    readFile: async (file) => ({ ok: true as const, doc: file.name === 'plaint.pdf' ? refDoc : mainDoc }),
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

describe('every text of a reading request goes through the case guard before the map is used', () => {
  it('guards the second paper on a direct review send and masks it in the posted reference', async () => {
    const guard = makeGuard(() => [CASE_NAME])
    const relay = fakeRelay([{ json: answer('reading_review', []) }])
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
        maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, guardTexts: guard.guardTexts,
        now: () => NOW, newUuid: () => UUID_A,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc: mainDoc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(relay.readingPosts().length).toBeGreaterThanOrEqual(1))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    const body = relay.readingPosts()[0]?.body ?? ''
    expect(body).not.toContain(CASE_NAME)
    expect(JSON.parse(body)).toMatchObject({ reference: [{ text: expect.stringContaining('[[PARTY_') }] })
    expect(guard.calls.some((call) => call.some((text) => text.includes(CASE_NAME)))).toBe(true)
  })

  it('sends nothing on Try again after a failed review when the second paper gained a case name', async () => {
    let names: string[] = []
    const guard = makeGuard(() => names)
    const relay = fakeRelay([{ json: BAD }, { json: answer('reading_review', []) }])
    const h = renderHook(() => {
      const [readings, setReadings] = useState<ReadingRecord[]>([])
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relay.fetchImpl,
        maskMap: buildMaskMap([VISIBLE]), readings, onReadings: setReadings, guardTexts: guard.guardTexts,
        now: () => NOW, newUuid: () => UUID_A,
      })
      return { reading, readings }
    })
    act(() => h.result.current.reading.onRun({ doc: mainDoc, docHidden: [], task: 'review', refDoc }))
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('invalid_output'))
    await waitFor(() => expect(h.result.current.reading.busy).toBe(false))
    expect(relay.readingPosts()).toHaveLength(1)

    names = [CASE_NAME]
    const before = readingShared.get().repreview
    act(() => h.result.current.reading.retryNotice())
    await waitFor(() => expect(readingShared.get().repreview).toBe(before + 1))
    expect(relay.readingPosts()).toHaveLength(1)
    expect(h.result.current.reading.open).toBe(true)
  })

  it('guards the focus in the preview so the focus shown equals the focus sent', async () => {
    const guard = makeGuard(() => [CASE_NAME])
    const relay = fakeRelay([{ json: answer('reading_summary', []) }])
    render(<Host maskMap={buildMaskMap([VISIBLE])} relay={relay} guardTexts={guard.guardTexts} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.open' }))
    await userEvent.upload(screen.getByLabelText('reading.file'),
      new File(['x'], 'main.pdf', { type: 'application/pdf' }))
    await screen.findByText('main.pdf')
    await userEvent.type(screen.getByLabelText('reading.focus_label'), `About ${CASE_NAME}`)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).not.toContain(CASE_NAME)
    expect(region.textContent).toContain('[[PARTY_')
    expect(guard.calls.some((call) => call.some((text) => text.includes(CASE_NAME)))).toBe(true)
  })
})
