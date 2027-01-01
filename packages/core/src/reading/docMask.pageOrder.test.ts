// A long order whose pages arrive out of order: masking and the part plan put them back in page order before any
// page can be sent. Invented text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
import type { ReadDocument, ReadPage } from './contract'
import { maskDocument, planParts } from './docMask'
import { unreadRefs } from './pageText'

const NAME = 'Zorvan Quillfeather'
const page = (n: number, status: ReadPage['status'] = 'read'): ReadPage => ({
  ref: { kind: 'page', n }, status,
  text: status === 'read' ? `Page ${n} records order ${n} against ${NAME} on 1 January 2031.` : '',
})
const shuffled = (): ReadDocument => ({
  name: 'long-order.pdf', source: 'pdf',
  pages: [page(3), page(1), page(2), page(5, 'scanned'), page(4, 'unreadable'), page(6)],
})

describe('a long order whose pages arrive out of order', () => {
  it('masks and plans the readable pages in page order, never in the order they arrived', () => {
    const masked = maskDocument(shuffled(), buildMaskMap([NAME]), [])
    expect(masked.pages.map((p) => p.ref.n)).toEqual([1, 2, 3, 6])
    expect(masked.pages.map((p) => p.text.slice(0, 6))).toEqual(['Page 1', 'Page 2', 'Page 3', 'Page 6'])
    const plan = planParts(masked.pages, 100_000)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.parts.flat().map((p) => p.ref.n)).toEqual([1, 2, 3, 6])
  })

  it('names the unread pages in page order too', () => {
    expect(unreadRefs(shuffled()).map((ref) => ref.n)).toEqual([4, 5])
  })
})
