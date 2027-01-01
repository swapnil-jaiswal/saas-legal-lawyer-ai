// RF-3: on screen a cut-off review keeps its incomplete warning and says a heading it never reached was not
// assessed, never that nothing was found under it. Invented words and places only.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { PointHeading, ReadingPoint, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const noop = (): void => {}

const AFTER_DENIED: readonly PointHeading[] = ['unanswered', 'contradiction', 'missing_document', 'citation_to_check']
const denied: ReadingPoint = { heading: 'denied', text: 'The notice is denied.', ref: { kind: 'page', n: 2 },
  quote: 'denies that any notice was received' }
const review = (over: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'review', question: null, lookedAt: null,
  unread: [], points: [denied], notFound: [], ...over })
const recordOf = (results: readonly ReadingResult[]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'written-statement.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [...results] })
const propsOf = (result: ReadingResult): ReadingResultViewProps => ({ t, record: recordOf([result]), warnAt: 3,
  busy: false, onAsk: noop, onCopy: noop, onDownload: noop })
const pointsRegion = (): HTMLElement => screen.getByRole('region', { name: 'reading_result.points' })
const boxOf = (region: HTMLElement, heading: PointHeading): HTMLElement => {
  const title = within(region).getByText(`reading_result.heading.${heading}`)
  return title.parentElement as HTMLElement
}

describe('a cut-off review on screen', () => {
  const cutOff = { ...review(), incomplete: true } as ReadingResult

  it('keeps the incomplete warning', () => {
    render(<ReadingResultView {...propsOf(cutOff)} />)
    expect(screen.getByText('reading_result.incomplete')).toBeTruthy()
  })

  it('never says a heading without a point was checked and empty, also one before the last point', () => {
    render(<ReadingResultView {...propsOf(cutOff)} />)
    const region = pointsRegion()
    expect(within(region).getAllByText('reading_result.heading_not_assessed')).toHaveLength(AFTER_DENIED.length + 1)
    expect(within(region).queryAllByText('reading_result.heading_empty')).toHaveLength(0)
    expect(within(boxOf(region, 'admitted')).getByText('reading_result.heading_not_assessed')).toBeTruthy()
    for (const heading of AFTER_DENIED)
      expect(within(boxOf(region, heading)).getByText('reading_result.heading_not_assessed'), heading).toBeTruthy()
    expect(within(boxOf(region, 'denied')).queryByText('reading_result.heading_empty')).toBeNull()
  })

  it('a cut-off review with no point at all marks all six headings not assessed', () => {
    render(<ReadingResultView {...propsOf({ ...review({ points: [] }), incomplete: true } as ReadingResult)} />)
    const region = pointsRegion()
    expect(within(region).getAllByText('reading_result.heading_not_assessed')).toHaveLength(6)
    expect(within(region).queryAllByText('reading_result.heading_empty')).toHaveLength(0)
  })

  it('a complete review is unchanged: five empty lines and none not assessed', () => {
    render(<ReadingResultView {...propsOf(review())} />)
    const region = pointsRegion()
    expect(within(region).getAllByText('reading_result.heading_empty')).toHaveLength(5)
    expect(within(region).queryAllByText('reading_result.heading_not_assessed')).toHaveLength(0)
  })
})

describe('a join held back by the hidden-name guard on screen', () => {
  const held = { ...review(), incomplete: true, joinHeld: true } as ReadingResult

  it('says the join was held back and why, never that the answer was cut off', () => {
    render(<ReadingResultView {...propsOf(held)} />)
    expect(screen.getByText('reading_result.join_held')).toBeTruthy()
    expect(screen.queryByText('reading_result.incomplete')).toBeNull()
  })
})

describe('a page whose damaged Hindi part was left out on screen', () => {
  const withLeftOut = { ...review(), leftOut: [{ kind: 'page', n: 1 }] } as ReadingResult

  it('says which page left out its Hindi part, in the catalogue words', () => {
    render(<ReadingResultView {...propsOf(withLeftOut)} />)
    expect(screen.getByText(/reading_result\.hindi_left_out/)).toBeTruthy()
  })
})
