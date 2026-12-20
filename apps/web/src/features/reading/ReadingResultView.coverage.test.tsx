// P1: a review names every heading it promises to answer. All six review headings print in the fixed order in a
// review result, and a heading with no point says so in one muted line. A summary and a follow-up answer render
// exactly as before: only the headings that hold a point. Invented words and places only.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { PointHeading, ReadingPoint, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const noop = (): void => {}

const REVIEW_HEADINGS: readonly PointHeading[] = ['admitted', 'denied', 'unanswered', 'contradiction',
  'missing_document', 'citation_to_check']

const point = (heading: PointHeading, text: string, n = 2): ReadingPoint =>
  ({ heading, text, ref: { kind: 'page', n }, quote: 'The suit is decreed with costs' })

const review = (o: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'review', question: null, lookedAt: null,
  unread: [], points: [point('admitted', 'They admit the loan.')], notFound: [], ...o })
const summary = (o: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'summary', question: null, lookedAt: null,
  unread: [], points: [point('order', 'Suit decreed.')], notFound: [], ...o })
const followUp = (o: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'followup', question: 'Was rent paid?',
  lookedAt: null, unread: [], points: [point('answer', 'Rent was paid.')], notFound: [], ...o })

const recordOf = (results: readonly ReadingResult[]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'written-statement.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 }, results: [...results] })

const propsOf = (results: readonly ReadingResult[]): ReadingResultViewProps => ({ t, record: recordOf(results), warnAt: 3,
  busy: false, onAsk: noop, onCopy: noop, onDownload: noop })

const pointsRegion = (): HTMLElement => screen.getByRole('region', { name: 'reading_result.points' })

describe('a review result names every heading it promises', () => {
  it('shows all six review headings in the fixed order even when only one has a point', () => {
    render(<ReadingResultView {...propsOf([review()])} />)
    const region = pointsRegion()
    for (const heading of REVIEW_HEADINGS)
      expect(within(region).getByText(`reading_result.heading.${heading}`), heading).toBeTruthy()
    const text = region.textContent ?? ''
    const places = REVIEW_HEADINGS.map((heading) => text.indexOf(`reading_result.heading.${heading}`))
    const sorted = [...places].sort((a, b) => a - b)
    expect(places).toEqual(sorted)
    expect(new Set(places).size).toBe(REVIEW_HEADINGS.length)
  })

  it('puts one muted line under each heading with no point, and none under the heading that has one', () => {
    render(<ReadingResultView {...propsOf([review()])} />)
    const region = pointsRegion()
    const lines = within(region).getAllByText('reading_result.heading_empty')
    expect(lines).toHaveLength(REVIEW_HEADINGS.length - 1)
    for (const line of lines) expect(line.className).toContain('muted')
    const boxes = within(region).getAllByRole('heading', { level: 4 })
      .map((heading) => heading.parentElement as HTMLElement)
    expect(boxes).toHaveLength(REVIEW_HEADINGS.length)
    const byHeading = new Map(boxes.map((box) => [box.querySelector('h4')?.textContent ?? '', box]))
    expect(within(byHeading.get('reading_result.heading.admitted') as HTMLElement)
      .queryByText('reading_result.heading_empty')).toBeNull()
    for (const heading of REVIEW_HEADINGS.filter((h) => h !== 'admitted'))
      expect(within(byHeading.get(`reading_result.heading.${heading}`) as HTMLElement)
        .getByText('reading_result.heading_empty'), heading).toBeTruthy()
  })

  it('puts no muted line when every review heading has a point', () => {
    const points = REVIEW_HEADINGS.map((heading, index) => point(heading, `Point ${index}.`, index + 1))
    render(<ReadingResultView {...propsOf([review({ points })])} />)
    const region = pointsRegion()
    expect(within(region).queryAllByText('reading_result.heading_empty')).toHaveLength(0)
    for (const heading of REVIEW_HEADINGS)
      expect(within(region).getByText(`reading_result.heading.${heading}`), heading).toBeTruthy()
  })

  it('still shows the six headings, each with its muted line, when a review found no point', () => {
    render(<ReadingResultView {...propsOf([review({ points: [] })])} />)
    const region = pointsRegion()
    for (const heading of REVIEW_HEADINGS)
      expect(within(region).getByText(`reading_result.heading.${heading}`), heading).toBeTruthy()
    expect(within(region).getAllByText('reading_result.heading_empty')).toHaveLength(REVIEW_HEADINGS.length)
  })
})

describe('a summary and a follow-up answer render as before', () => {
  it('shows only the summary heading that holds a point and no muted line', () => {
    render(<ReadingResultView {...propsOf([summary()])} />)
    const region = pointsRegion()
    expect(within(region).getByText('reading_result.heading.order')).toBeTruthy()
    expect(within(region).queryByText('reading_result.heading.facts')).toBeNull()
    expect(within(region).queryByText('reading_result.heading.admitted')).toBeNull()
    expect(within(region).queryByText('reading_result.heading_empty')).toBeNull()
  })

  it('keeps the empty summary state when a summary has no point', () => {
    render(<ReadingResultView {...propsOf([summary({ points: [] })])} />)
    expect(pointsRegion().textContent).toContain('reading_result.no_points')
    expect(within(pointsRegion()).queryByText('reading_result.heading_empty')).toBeNull()
  })

  it('shows only the answer heading of a follow-up and no muted line', () => {
    render(<ReadingResultView {...propsOf([summary(), followUp()])} />)
    const region = screen.getAllByRole('region', { name: 'reading_result.points' })[1] as HTMLElement
    expect(within(region).getByText('reading_result.heading.answer')).toBeTruthy()
    expect(within(region).queryByText('reading_result.heading.admitted')).toBeNull()
    expect(within(region).queryByText('reading_result.heading_empty')).toBeNull()
  })
})

describe('the review words in the catalogue', () => {
  it('names the Review choice and the review result with the same words, and Missing documents', () => {
    expect(readingWords['reading.task.review']?.en).toBe("Review of the other side's draft")
    expect(readingResultWords['reading_result.kind.review']?.en).toBe("Review of the other side's draft")
    expect(readingResultWords['reading_result.heading.missing_document']?.en).toBe('Missing documents')
    expect(readingResultWords['reading_result.heading_empty']?.en).toBe('Nothing was found under this heading.')
  })

  it('has a Hindi line for every new word, in Devanagari', () => {
    for (const key of ['reading.task.review', 'reading_result.kind.review',
      'reading_result.heading.missing_document', 'reading_result.heading_empty']) {
      const word = key.startsWith('reading_result.')
        ? readingResultWords[key]
        : readingWords[key]
      expect(word, key).toBeDefined()
      expect(word?.hi ?? '', key).toMatch(/[\u0900-\u097F]/)
      expect(word?.hi ?? '', key).not.toBe(word?.en ?? '')
    }
  })
})
