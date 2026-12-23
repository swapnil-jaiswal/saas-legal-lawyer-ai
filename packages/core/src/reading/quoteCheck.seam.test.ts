// S1-FIX: the wrong quotation side. A name cut by the end of a page is hidden as its whole token on both pages, so a
// right quotation of that passage comes back with the full name, and the full name is on neither page alone. Such a
// quotation must not be shown to the advocate as a wrong one. Invented names and cases only.
import { describe, expect, it } from 'vitest'
import type { ReadDocument, ReadPage } from './contract'
import { quoteIsOnPage } from './quoteCheck'

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'judgment.pdf', source: 'pdf', pages })

// The seam of a court paper: page 1 ends inside the name, a page number follows it, and page 2 begins with the rest.
const SEAM = docOf(
  page(1, 'The respondent Harbans\nPage 1 of 2'),
  page(2, '- 2 -\nTolwalkar filed the written statement in the suit for rent.'),
)

describe('a quotation that runs over the end of a page', () => {
  it('is found when the name it holds is cut by the page end', () => {
    // The model read "[[PARTY_1]]" on both pages, so its quotation comes back with the full name and runs over the end.
    expect(quoteIsOnPage(SEAM, { kind: 'page', n: 1 }, 'the respondent Harbans Tolwalkar filed the written')).toBe(true)
  })

  it('is found with the page number and the running title left out of the seam', () => {
    expect(quoteIsOnPage(SEAM, { kind: 'page', n: 1 }, 'Harbans Tolwalkar filed the written statement')).toBe(true)
  })

  it('is not found on the page before the one it starts on', () => {
    // Nothing of this passage stands on a page of its own but page 2, and a passage there alone is no passage of page 1.
    const two = docOf(page(1, 'The respondent signed the vakalatnama in the year 2018.'),
      page(2, 'Tolwalkar filed the written statement in the suit for rent.'))
    expect(quoteIsOnPage(two, { kind: 'page', n: 1 }, 'Tolwalkar filed the written statement')).toBe(false)
  })

  it('leaves a quotation that is nowhere in the document not found', () => {
    expect(quoteIsOnPage(SEAM, { kind: 'page', n: 1 }, 'the suit is decreed with costs by consent')).toBe(false)
  })

  it('is not found when the page after the seam was never read', () => {
    const unread = docOf(page(1, 'The respondent Harbans\nPage 1 of 2'),
      { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' })
    expect(quoteIsOnPage(unread, { kind: 'page', n: 1 }, 'the respondent Harbans Tolwalkar filed')).toBe(false)
  })

  it('is still found plainly when the whole passage stands on one page', () => {
    const whole = docOf(page(1, 'The respondent Harbans Tolwalkar filed the written statement in the suit.'), page(2, ''))
    expect(quoteIsOnPage(whole, { kind: 'page', n: 1 }, 'Harbans Tolwalkar filed the written')).toBe(true)
  })

  it('is found across a page break after a line-end hyphen', () => {
    const doc = docOf(
      page(1, 'The witness gave his respon-'),
      page(2, 'dent in the matter before the court.'),
    )
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'gave his respondent in the matter')).toBe(true)
  })

  it('is found across a mid-word page break', () => {
    const doc = docOf(
      page(1, 'The respondent As'),
      page(2, 'ha Rao filed the written statement in the suit.'),
    )
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the respondent Asha Rao filed')).toBe(true)
  })

  it('is not found when two whole words are run together at the seam', () => {
    const doc = docOf(
      page(1, 'The petitioner challenged the transfer'),
      page(2, 'order was passed by the court today.'),
    )
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'transferorder was passed')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'the petitioner challenged the transfer order was passed')).toBe(true)
  })

  it('is not found on the page before the one it starts on after a line-end hyphen', () => {
    const doc = docOf(
      page(1, 'The witness gave his respon-'),
      page(2, 'dent in the matter before the court.'),
    )
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'dent in the matter')).toBe(false)
    expect(quoteIsOnPage(doc, { kind: 'page', n: 1 }, 'dent in the matter before the court')).toBe(false)
  })

  it.each([
    ['The question came before the High Court', 'held that the suit was barred.', 'before the High Court held that the suit'],
    ['The appeal was filed by the State', 'of Marwana against the order.', 'filed by the State of Marwana against'],
    ['The notice was served upon the Petitioner', 'and no reply was sent.', 'upon the Petitioner and no reply was sent'],
    ['The offence alleged is non-', 'bailable and grave in nature.', 'offence alleged is non-bailable and grave'],
  ])('finds a true quotation over the page end after a capital or a hyphen: %s', (first, second, quote) => {
    expect(quoteIsOnPage(docOf(page(1, first), page(2, second)), { kind: 'page', n: 1 }, quote)).toBe(true)
  })
})
