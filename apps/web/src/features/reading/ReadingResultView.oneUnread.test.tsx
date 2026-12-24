// One page not read is named in the singular at the top of a result, in both languages.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { ReadingRecord } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

afterEach(cleanup)

const record = (unread: { kind: 'page' | 'para'; n: number }[]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf', createdAt: '2026-01-02T03:04:05.000Z', docHidden: [],
  followUps: { used: 0, limit: 15 },
  results: [{ task: 'summary', question: null, lookedAt: null, unread, points: [], notFound: [] }],
})

const show = (lang: 'en' | 'hi', unread: { kind: 'page' | 'para'; n: number }[]) => {
  const t: ReadingResultViewProps['t'] = (key, params) => translate(lang, key as Parameters<typeof translate>[1], params)
  render(<ReadingResultView t={t} record={record(unread)} warnAt={3} busy={false}
    onAsk={vi.fn()} onCopy={vi.fn()} onDownload={vi.fn()} />)
}

describe('ReadingResultView: one place not read', () => {
  it('says one page was not read', () => {
    show('en', [{ kind: 'page', n: 2 }])
    expect(screen.getByText('Page 2 was not read')).toBeTruthy()
  })
  it('says it in the Hindi singular', () => {
    show('hi', [{ kind: 'page', n: 2 }])
    expect(screen.getByText('पृष्ठ 2 नहीं पढ़ा गया')).toBeTruthy()
  })
  it('says one paragraph was not read', () => {
    show('en', [{ kind: 'para', n: 7 }])
    expect(screen.getByText('Paragraph 7 was not read')).toBeTruthy()
  })
})
