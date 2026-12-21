// PLAN3 3b/3c wiring of the reading stop notice and the cost notice: a reading stopped at a limit says what was read
// is kept, offers Go on only once the time given has come, and offers Request more. The cost notice is shown from
// the real hook before a reading of more than 50 pages. Invented data only.
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import { translate } from '@arzi/core/i18n'
import type { MeResponse } from '@arzi/core/api'
import type { ReadDocument, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { CostNotice } from '../../app/CostNotice'
import { readingShared, useReading } from '../../app/useReading'
import { UiLangProvider } from '../../i18n/language'
import { ReadingResultView } from './ReadingResultView'

const NOW = '2026-01-02T03:04:05.000Z'
const NAME = 'Zorvan Quillfeather'
const UNTIL = Date.UTC(2026, 0, 2, 12, 0, 0)
const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`

const resultOf = (stopped: ReadingResult['stopped']): ReadingResult =>
  ({ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [],
    incomplete: true, ...(stopped === undefined ? {} : { stopped }) }) as ReadingResult

const recordOf = (stopped: ReadingResult['stopped']): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'long-document.pdf', createdAt: NOW, docHidden: [],
  followUps: { used: 0, limit: 15 }, results: [resultOf(stopped)],
})

const props = (record: ReadingRecord, extra: Record<string, unknown> = {}) => ({
  t, record, warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...extra,
})

describe('ReadingResultView: stopped at a limit', () => {
  it('says what was read is kept and offers Go on once the time has come', async () => {
    const onGoOn = vi.fn()
    const rec = recordOf({ limit: 'hour_dollars', untilMs: UNTIL, partsDone: 2, of: 5 })
    const { rerender } = render(<ReadingResultView {...props(rec, { onGoOn, nowMs: UNTIL - 60_000 })} />)
    expect(screen.getByText(/reading\.stopped \{/)).toBeTruthy()
    expect(screen.getByText(/reading\.stopped_until/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'reading.stopped_go_on' })).toBeNull()
    rerender(<ReadingResultView {...props(rec, { onGoOn, nowMs: UNTIL })} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.stopped_go_on' }))
    expect(onGoOn).toHaveBeenCalledWith(rec.results[0])
  })

  it('once the time has come, without a run the hook still holds, it says to choose the document again', () => {
    const rec = recordOf({ limit: 'hour_dollars', untilMs: UNTIL, partsDone: 2, of: 5 })
    render(<ReadingResultView {...props(rec, { nowMs: UNTIL })} />)
    expect(screen.queryByRole('button', { name: 'reading.stopped_go_on' })).toBeNull()
    expect(screen.getByText('reading.stopped_again')).toBeTruthy()
  })

  it('a day limit names only the India date from which one can go on, in English and Hindi', () => {
    const rec = recordOf({ limit: 'day_drafts', untilMs: UNTIL, partsDone: 1, of: 5 })
    const { rerender } = render(<ReadingResultView {...props(rec, { nowMs: UNTIL - 60_000 })} />)
    // Decision: the day limit names the India date alone, as the drafting banner does.
    expect(screen.getByText(/reading\.stopped_from/).textContent).toContain('"date":"2 January 2026"')
    rerender(
      <UiLangProvider value="hi">
        <ReadingResultView {...props(rec, { nowMs: UNTIL - 60_000 })} />
      </UiLangProvider>,
    )
    expect(screen.getByText(/reading\.stopped_from/).textContent).toContain('"date":"2 जनवरी 2026"')
  })

  it('an hour limit keeps its India time in the reading stop', () => {
    const rec = recordOf({ limit: 'hour_dollars', untilMs: UNTIL, partsDone: 1, of: 5 })
    render(<ReadingResultView {...props(rec, { nowMs: UNTIL - 60_000 })} />)
    expect(screen.getByText(/reading\.stopped_until/).textContent).toContain('"time":"5:30 pm"')
  })

  it('without a time, while the hook holds the run, offers Go on under the administrator line', async () => {
    const onGoOn = vi.fn()
    const rec = recordOf({ limit: 'period_drafts', untilMs: null, partsDone: 1, of: 3 })
    render(<ReadingResultView {...props(rec, { onGoOn })} />)
    expect(screen.getByText('reading.stopped_ask_admin')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'reading.stopped_go_on_admin' }))
    expect(onGoOn).toHaveBeenCalledWith(rec.results[0])
  })

  it('without a time and without the run, offers the administrator line and no Go on', () => {
    const rec = recordOf({ limit: 'period_drafts', untilMs: null, partsDone: 1, of: 3 })
    render(<ReadingResultView {...props(rec)} />)
    expect(screen.getByText('reading.stopped_ask_admin')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'reading.stopped_go_on_admin' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'reading.stopped_go_on' })).toBeNull()
  })

  it('Request more asks for a note as the banner does and calls back with it', async () => {
    const onRequestMore = vi.fn()
    const rec = recordOf({ limit: 'day_dollars', untilMs: null, partsDone: 1, of: 2 })
    render(<ReadingResultView {...props(rec, { onRequestMore })} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading.stopped_request_more' }))
    expect(onRequestMore).not.toHaveBeenCalled()
    expect(screen.getByText('reading.stopped_note_hint')).toBeTruthy()
    await userEvent.type(screen.getByLabelText('reading.stopped_note_label'), 'Please raise the limit')
    await userEvent.click(screen.getByRole('button', { name: 'reading.stopped_more_send' }))
    expect(onRequestMore).toHaveBeenCalledWith({ limit: 'day_dollars', untilMs: null, partsDone: 1, of: 2 },
      'Please raise the limit')
  })

  it('a failed Request more says it could not be sent', () => {
    const rec = recordOf({ limit: 'paper_dollars', untilMs: null, partsDone: 1, of: 2 })
    render(<ReadingResultView {...props(rec, { onRequestMore: vi.fn(), moreRequest: 'failed' })} />)
    expect(screen.getByRole('alert').textContent).toBe('reading.stopped_more_failed')
  })

  it('a stop that ends by itself within the hour offers no Request more', () => {
    const rec = recordOf({ limit: 'hour_dollars', untilMs: UNTIL, partsDone: 1, of: 2 })
    render(<ReadingResultView {...props(rec, { onRequestMore: vi.fn(), nowMs: UNTIL - 60_000 })} />)
    expect(screen.queryByRole('button', { name: 'reading.stopped_request_more' })).toBeNull()
  })

  it('a day stop still offers Request more', () => {
    const rec = recordOf({ limit: 'day_dollars', untilMs: null, partsDone: 1, of: 2 })
    render(<ReadingResultView {...props(rec, { onRequestMore: vi.fn() })} />)
    expect(screen.getByRole('button', { name: 'reading.stopped_request_more' })).toBeTruthy()
  })

  it('a complete result shows no stopped block', () => {
    render(<ReadingResultView {...props(recordOf(undefined))} />)
    expect(screen.queryByText(/reading\.stopped\b/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'reading.stopped_request_more' })).toBeNull()
  })
})

describe('reading stop words in both languages', () => {
  it('Hindi puts the whole before the part: "({of} में से {done} भाग)"', () => {
    expect(translate('hi', 'reading.stopped', { limit: 'सीमा', done: 1, of: 2 })).toContain('(2 में से 1 भाग)')
  })
  it('the limit notice names the limit and the time in English and Hindi', () => {
    expect(translate('en', 'reading.limit_stopped_until',
      { limit: translate('en', 'reading.limit.day_drafts'), time: '11:59 pm' }))
      .toBe('Stopped: You have reached the limit for one day. You can go on at 11:59 pm India time.')
    const hindi = translate('hi', 'reading.limit_stopped_until',
      { limit: translate('hi', 'reading.limit.day_drafts'), time: 'रात 11:59 बजे' })
    expect(hindi).toContain(translate('hi', 'reading.limit.day_drafts'))
    expect(hindi).toContain('रात 11:59 बजे')
  })
})

const me: MeResponse = {
  email: 'advocate' + '@' + 'example.com', month: '2026-01',
  usage: { month: '2026-01', drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

const docOf = (pages: number): ReadDocument => ({
  name: 'long-document.pdf', source: 'pdf',
  pages: Array.from({ length: pages }, (_, i) => ({ ref: { kind: 'page' as const, n: i + 1 },
    status: 'read' as const, text: `Page ${i + 1} about the rent.` })),
})

const relay = () => {
  const estimateCalls: string[] = []
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(me), { status: 200 })
    if (url.endsWith('/v1/reading/estimate')) {
      estimateCalls.push(url)
      return new Response(JSON.stringify({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  return { fetchImpl, estimateCalls }
}

// The wiring as MatterWorkspace draws it: the real hook, the CostNotice it holds, and nothing else.
const Wiring = ({ doc }: { doc: ReadDocument }) => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  const reading = useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: fake.fetchImpl,
    maskMap: buildMaskMap([NAME]), readings, onReadings: setReadings, now: () => NOW,
    newUuid: () => '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
  })
  return (
    <>
      <button type="button" onClick={() => reading.onRun({ doc, docHidden: [], task: 'summary' })}>start</button>
      {reading.costNotice === null ? null : <CostNotice {...reading.costNotice} />}
    </>
  )
}

const fake = relay()

beforeEach(() => {
  readingShared.reset()
  fake.estimateCalls.length = 0
})

describe('cost notice wiring with the real hook', () => {
  it('51 pages: the cost notice renders before anything is sent, and Go on sends the reading', async () => {
    render(<Wiring doc={docOf(51)} />)
    await userEvent.click(screen.getByRole('button', { name: 'start' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('51')
    expect(fake.estimateCalls).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Read the document' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('50 pages: no notice', async () => {
    render(<Wiring doc={docOf(50)} />)
    act(() => { screen.getByRole('button', { name: 'start' }).click() })
    await waitFor(() => expect(fake.estimateCalls).toHaveLength(0))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
