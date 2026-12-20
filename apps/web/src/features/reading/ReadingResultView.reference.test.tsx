// P10 contract (decision 10, packages/core/src/reading/contract.ts): red until the result view shows the place and
// quote a point names in the second paper. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ReadingPoint, ReadingRecord } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  (params === undefined ? key : `${key} ${Object.values(params).join(' ')}`)
const REF_QUOTE = 'A notice was served on 3 March by hand'
const plain: ReadingPoint = { heading: 'contradiction', text: 'The notice is disputed.', ref: { kind: 'page', n: 1 },
  quote: 'denies that any notice was received' }
const withRef: ReadingPoint = { ...plain, text: 'The date of the notice is disputed.', refAt: { kind: 'para', n: 2 },
  refQuote: REF_QUOTE }
const record = (points: ReadingPoint[], notFound: ReadingPoint[]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'statement.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'review', question: null, lookedAt: null, unread: [], points, notFound }],
})
const onAsk = vi.fn()
const onCopy = vi.fn()
const onDownload = vi.fn()
const props = (r: ReadingRecord): ReadingResultViewProps => ({ t, record: r, warnAt: 3, busy: false, onAsk, onCopy,
  onDownload })

describe('the place in the second paper', () => {
  it('shows the second paper\'s place and its quote in a block quote under the point', () => {
    const { container } = render(<ReadingResultView {...props(record([withRef], []))} />)
    expect(screen.getByText(/^reading_result\.reference_place\b/)).toBeTruthy()
    const quotes = [...container.querySelectorAll('blockquote')].map((node) => node.textContent)
    expect(quotes).toContain(REF_QUOTE)
  })

  it('a point without a reference renders as today: one block quote, no reference line', () => {
    const { container } = render(<ReadingResultView {...props(record([plain], []))} />)
    expect(screen.queryByText(/reading_result\.reference_place/)).toBeNull()
    expect(container.querySelectorAll('blockquote')).toHaveLength(1)
  })

  it('a point not found keeps its reference quote inside the not-found region only', () => {
    render(<ReadingResultView {...props(record([plain], [withRef]))} />)
    const region = screen.getByRole('region', { name: 'reading_result.not_found' })
    expect(within(region).getByText(REF_QUOTE)).toBeTruthy()
    expect(screen.getAllByText(REF_QUOTE)).toHaveLength(1)
  })
})
