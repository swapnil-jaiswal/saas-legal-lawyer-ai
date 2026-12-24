import { describe, expect, it } from 'vitest'
import { citationKey, findCitations, resolveAuthorities, stripUnlisted } from './citations'
import type { Authority } from './citations'

// Text pasted from a web page, a PDF or a Word file carries signs nobody sees. A citation holding one still reads as a
// citation to the lawyer and still prints, so the app has to find it too.
const join = (...parts: string[]): string => parts.join(' ')
const PLAIN = join('(2031)', '4', 'SCC', '912')
const HINDI = join('(2031)', '4', 'एस.सी.सी.', '912')
const INVISIBLE: readonly [string, string][] = [
  ['soft hyphen', join('(2031)', '4', 'S\u00ADCC', '912')],
  ['zero width space', join('(2031)', '4', 'SCC\u200B', '912')],
  ['word joiner', join('(2031)', '4', '\u2060SCC', '912')],
  ['left to right mark', join('(2031)\u200E', '4', 'SCC', '912')],
  ['byte order mark', join('(2031)', '4', 'SCC', '9\uFEFF12')],
  ['zero width joiner', join('(2031)', '4', 'एस.\u200Dसी.सी.', '912')],
  ['zero width non-joiner', join('(2031)', '4', 'एस.सी.\u200Cसी.', '912')],
]
const listed: Authority = { id: 'a1', ikDocId: '1', title: 'Invented v Invented', citation: PLAIN, court: '',
  date: null, fetchedAt: '2031-01-01T00:00:00Z' }

describe('a citation that holds an invisible sign', () => {
  it.each(INVISIBLE)('is found with a %s in it, at its own place in the text', (_name, citation) => {
    const text = `As held in ${citation}, the order fails.`
    expect(findCitations(text)).toEqual([{ text: citation, start: 11, end: 11 + citation.length }])
  })

  it.each(INVISIBLE)('is removed as unlisted with a %s in it', (_name, citation) => {
    const out = stripUnlisted(`Seen ${citation} here.`, [], [])
    expect(out.text).toBe('Seen [citation removed] here.')
    expect(out.blocking).toBe(1)
  })

  it('is the same citation as the one typed cleanly', () => {
    for (const [, citation] of INVISIBLE) {
      const plain = /[\u0900-\u097F]/.test(citation) ? HINDI : PLAIN
      expect(citationKey(citation)).toBe(citationKey(plain))
      expect(resolveAuthorities(findCitations(citation), [listed])[0]?.authorityId).toBe('a1')
    }
  })

  it('leaves the signs outside a citation where they were', () => {
    const text = `\u200Bक\u200Dष \u00AD${PLAIN}\u200B.`
    const [found] = findCitations(text)
    expect(found?.text).toBe(PLAIN)
    expect(text.slice(found?.start, found?.end)).toBe(PLAIN)
  })

  // The sign may be all that stands between the citation and the next word.
  it.each([
    ['As held in\u200B', PLAIN, ', the order fails.'],
    ['', join('AIR', '1987', 'SC', '123'), '\u200BThe order fails.'],
    ['', PLAIN, '\uFEFFheld'],
    ['', PLAIN, '\u200B13 more'],
    ['', join('MANU/SC', '0123', '2031').replace(/ /g, '/'), '\u200Band the rest'],
    ['', join('MANU/SC', '0123', '20\u200D31').replace(/ /g, '/'), '\u200Eheld'],
    ['देखें\u200B', join('ए.आई.आर.', '1987', 'एस.सी.', '123'), ''],
  ])('is found alone when a sign stands in place of a space: %j', (before, citation, after) => {
    expect(findCitations(before + citation + after)).toEqual([{ text: citation, start: before.length, end: before.length + citation.length }])
    expect(stripUnlisted(before + citation + after, [], []).text).toBe(`${before}[citation removed]${after}`)
  })

  it('finds two citations with only a sign between them, and one more that holds a sign', () => {
    const first = join('AIR', '1987', 'SC', '123')
    const second = join('AIR', '1988', 'SC', '44')
    const third = join('AIR', '19\u00AD89', 'SC', '5')
    expect(findCitations(`${first}\u200B${second} and ${third}.`).map((found) => found.text)).toEqual([first, second, third])
  })
})
