// P1-5 LIST PANEL. The refusal of a paper over the page limit names its count and the limit, when the count is known.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@arzi/core/i18n'
import { entry, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { PaperNotice, ReferencePapersView, TranslateFn2 } from '../../contractReferencePapers'
import { renderHindi } from '../../i18n/testing'
import { PapersPanel } from './PapersPanel'

const t: TranslateFn2 = (key, params) => translate('en', key, params)
const hi: TranslateFn2 = (key, params) => translate('hi', key, params)
const a = paper({ name: 'a.pdf' })
const b = paper({ id: uuid(2), name: 'b.pdf', fingerprint: print('b') })
const view = (notices: PaperNotice[]): ReferencePapersView => ({
  entries: [entry(a), entry(b)], loaded: new Set([a.id, b.id]), reading: [], notices, add: vi.fn(async () => {}), remove: vi.fn(),
  move: vi.fn(), replace: vi.fn(async () => {}), chooseAgain: vi.fn(async () => {}), acceptNewReading: vi.fn(), change: vi.fn(() => null),
  clearNotices: vi.fn() })
const over: PaperNotice = { kind: 'refused', name: 'over.pdf', reason: 'too_many_pages', pageCount: 151 }
const unknown: PaperNotice = { kind: 'refused', name: 'long.pdf', reason: 'too_many_pages' }

describe('PapersPanel page count', () => {
  it('says the count and the limit of a paper over the page limit', () => {
    render(<PapersPanel t={t} view={view([over])} />)
    expect(screen.getByText('over.pdf was not added. This paper has 151 pages; the limit is 150.')).toBeInTheDocument()
  })

  it('says the count and the limit in Hindi', () => {
    const { container } = renderHindi(<PapersPanel t={hi} view={view([over])} />)
    expect(screen.getByText(translate('hi', 'reference_papers.not_added', {
      name: 'over.pdf', reason: translate('hi', 'reference_papers.too_many_pages', { n: 151, limit: 150 }),
    }))).toBeInTheDocument()
    expect(container.textContent).toContain('151')
    expect(container.textContent).toContain('150')
  })

  it('keeps the words without a count when the count is not known', () => {
    render(<PapersPanel t={t} view={view([unknown])} />)
    expect(screen.getByText('long.pdf was not added. This document has more pages than the limit. Nothing was sent.'))
      .toBeInTheDocument()
  })
})
