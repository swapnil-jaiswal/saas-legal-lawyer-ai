// Hindi is not broken by a hyphen at a line end: a hyphen there is the word's own, so a quotation written with it is on
// the page. Invented words only.
import { describe, expect, it } from 'vitest'
import { orderPageText } from './pageText'
import { quoteIsOnPage } from './quoteCheck'

const line = (str: string, y: number) => ({ str, x: 50, y, height: 12, width: 200 })
const doc = { name: 'order.pdf', source: 'pdf' as const, pages: [{ ref: { kind: 'page' as const, n: 1 },
  status: 'read' as const, text: orderPageText([line('वादी के माता-', 700), line('पिता गाँव में रहते हैं', 686)]) }] }
const at = { kind: 'page' as const, n: 1 }

describe('a Hindi compound word broken at its own hyphen', () => {
  it('is found whether the quotation keeps the hyphen or joins the word', () => {
    expect(quoteIsOnPage(doc, at, 'वादी के माता-पिता गाँव में')).toBe(true)
    expect(quoteIsOnPage(doc, at, 'वादी के मातापिता गाँव में')).toBe(true)
    expect(quoteIsOnPage(doc, at, 'वादी के माता पिता गाँव में')).toBe(false)
  })
})
