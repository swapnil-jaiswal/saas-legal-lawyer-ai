// S1-3 QUOTE: must turn green. A point passes only when its quote is really on the page it names.
import { describe, expect, it } from 'vitest'
import { normaliseForMatch, quoteIsOnPage } from './quoteCheck'
import type { ReadDocument } from './contract'

const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'The appeal was filed on 3 March 2021 by the\nappellant Sunil Vermaji.' },
  { ref: { kind: 'page', n: 2 }, status: 'read', text: '“The delay is condoned” — and the matter is listed for hearing.' },
  { ref: { kind: 'page', n: 3 }, status: 'scanned', text: '' },
] }

describe('normaliseForMatch', () => {
  it('folds case, spaces, quotes, dashes and soft hyphens', () => {
    expect(normaliseForMatch('  The   “Delay”\n— is\u00ADcondoned ')).toBe('the "delay" - iscondoned')
    expect(normaliseForMatch('it’s ‘x’ – y')).toBe("it's 'x' - y")
  })
})

describe('quoteIsOnPage', () => {
  it('finds a quote across a line break and with other spaces', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'filed on 3 March 2021 by the appellant')).toBe(true)
  })
  it('finds a quote with straight quotes and a plain dash where the page has curly ones', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 2 }, '"The delay is condoned" - and the matter')).toBe(true)
  })
  it('refuses the quote on the wrong page', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 2 }, 'filed on 3 March 2021 by the appellant')).toBe(false)
  })
  it('refuses a page that does not exist, a para ref on a PDF and a page that was not read', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 9 }, 'filed on 3 March 2021')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'para', n: 1 }, 'filed on 3 March 2021')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 3 }, 'anything at all here')).toBe(false)
  })
  it('refuses a quote that is too short, empty or too long, even when it is on the page', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'appeal')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'x'.repeat(401))).toBe(false)
  })
  it('refuses a changed word, an added word and a quote that only matches after removing letters', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'filed on 4 March 2021 by the appellant')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'filed on 3 March 2021 by the learned appellant')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'filedon3March2021bytheappellant')).toBe(false)
  })
  it('treats hostile input as plain text: no pattern characters are special', () => {
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, '.* filed on .* March .*')).toBe(false)
  })
})
