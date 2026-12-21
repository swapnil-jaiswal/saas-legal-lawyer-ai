// P7 RESULT VIEW: a summary's "Ratio for your point" prints first when present. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ReadingRecord } from '@arzi/core/reading/contract'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const record: ReadingRecord = { id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'summary', question: null, lookedAt: null, unread: [], notFound: [],
    points: [
      { heading: 'facts', text: 'The tenant did not pay rent.', ref: { kind: 'page', n: 2 }, quote: 'the tenant did not pay rent' },
      { heading: 'ratio', text: 'Para 12 holds that notice is mandatory.', ref: { kind: 'page', n: 4 }, quote: 'notice is mandatory' },
    ] }] }
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record, warnAt: 3,
  busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('ReadingResultView: the ratio for the advocate\'s point', () => {
  it('prints Ratio for your point before the facts when a ratio point is present', () => {
    render(<ReadingResultView {...props()} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    const text = good.textContent ?? ''
    expect(within(good).getByText('reading_result.heading.ratio')).toBeTruthy()
    expect(text).toContain('Para 12 holds that notice is mandatory.')
    expect(text.indexOf('reading_result.heading.ratio')).toBeGreaterThan(-1)
    expect(text.indexOf('reading_result.heading.ratio')).toBeLessThan(text.indexOf('reading_result.heading.facts'))
  })

  it('shows no ratio heading when the summary has no ratio point', () => {
    const plain: ReadingRecord = { ...record, results: [{ ...record.results[0]!, points: [record.results[0]!.points[0]!] }] }
    render(<ReadingResultView {...props({ record: plain })} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    expect(within(good).queryByText('reading_result.heading.ratio')).toBeNull()
  })

  it('names the heading in English and Hindi', () => {
    expect(readingResultWords['reading_result.heading.ratio']?.en).toBe('Ratio for your point')
    expect(readingResultWords['reading_result.heading.ratio']?.hi?.length ?? 0).toBeGreaterThan(0)
  })
})
