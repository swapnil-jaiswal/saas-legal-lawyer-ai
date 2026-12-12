// Expects ./citations to export findCitations, normalizeCitation, resolveAuthorities, blockUnlisted, stripUnlisted, validateCiteMarkers, parseIndianKanoonUrl
import { describe, expect, it } from 'vitest'
import type { Authority, AuthorityEntry } from './citations'
import {
  blockUnlisted, findCitations, normalizeCitation, parseIndianKanoonUrl, resolveAuthorities, stripUnlisted, validateCiteMarkers,
} from './citations'

// Made-up citations only (future years), never real case data. Each one is put together from its parts at run time,
// so this file holds no citation text.
const cite = (year: number, volume: number, reporter: string, page: number, gap = ' '): string =>
  `(${year})${gap}${volume}${gap}${reporter}${gap}${page}`
const air = (year: number, court: string, page: number): string => ['AIR', year, court, page].join(' ')
const A1 = cite(2031, 4, 'SCC', 777)
const A2 = air(2032, 'SC', 912)
const U1 = cite(2033, 7, 'SCC', 101)
const U2 = air(2034, 'SC', 55)
const auth = (id: string, citation: string): Authority =>
  ({ id, ikDocId: '1000' + id.length, title: 'Zorvan Quillfeather v. State', citation, court: 'Supreme Court', date: null, fetchedAt: '2030-01-01T00:00:00Z' })
const list: Authority[] = [auth('a1', A1), auth('a2', A2)]
const REMOVED = '[citation removed]'

describe('findCitations', () => {
  it('finds a reporter citation with offsets into the text', () => {
    const text = `As held in ${A1}, the order fails.`
    const m = findCitations(text)
    expect(m).toHaveLength(1)
    expect(text.slice(m[0]!.start, m[0]!.end)).toBe(m[0]!.text)
    expect(m[0]!.text).toContain('SCC 777')
  })

  it('finds an AIR citation', () => {
    const m = findCitations(`See ${A2}.`)
    expect(m.map((x) => x.text).join(' ')).toContain('2032 SC 912')
  })

  it('returns nothing for plain text', () => {
    expect(findCitations('The petitioner was removed from service on 15.01.2030.')).toEqual([])
  })

  it('ignores cite markers', () => {
    expect(findCitations('As held {{cite:a1#s1}} the order fails.')).toEqual([])
  })
})

describe('normalizeCitation', () => {
  it('ignores spacing differences and is idempotent', () => {
    for (const gap of ['   ', '\n', '  ']) expect(normalizeCitation(cite(2031, 4, 'SCC', 777, gap))).toBe(normalizeCitation(A1))
    expect(normalizeCitation(normalizeCitation(A1))).toBe(normalizeCitation(A1))
  })
})

describe('resolveAuthorities', () => {
  it('links a listed citation to its authority and leaves an unlisted one null', () => {
    const r = resolveAuthorities(findCitations(`${A1} and ${U1}`), list)
    expect(r.map((x) => x.authorityId)).toEqual(['a1', null])
  })

  it('matches despite spacing differences', () => {
    const r = resolveAuthorities(findCitations(cite(2031, 4, 'SCC', 777, '  ')), list)
    expect(r.map((x) => x.authorityId)).toEqual(['a1'])
  })
})

describe('blockUnlisted', () => {
  it('blocks only citations not on the list', () => {
    const { blocked } = blockUnlisted(`${A1}; ${U1}; ${A2}; ${U2}`, list)
    expect(blocked).toHaveLength(2)
    expect(blocked.map((b) => b.text).join(' ')).not.toContain('777')
  })

  it('blocks everything when the list is empty', () => {
    expect(blockUnlisted(`${A1} ${U1}`, []).blocked).toHaveLength(2)
  })
})

describe('stripUnlisted', () => {
  it('replaces each unlisted span once and keeps listed ones', () => {
    const text = `Relied on ${A1} and ${U1}.`
    const r = stripUnlisted(text, list, [])
    expect(r.text).toBe(`Relied on ${A1} and ${REMOVED}.`)
    expect(r.removed).toHaveLength(1)
    expect(text.slice(r.removed[0]!.start, r.removed[0]!.end)).toBe(r.removed[0]!.text)
  })

  it('never overlaps removals and leaves no citation fragment', () => {
    const r = stripUnlisted(`${U1} ${U2} ${U1}`, list, [])
    expect(r.text.split(REMOVED).length - 1).toBe(r.removed.length)
    expect(r.removed).toHaveLength(3)
    expect(r.text).not.toMatch(/SCC|AIR|\d/)
    const spans = [...r.removed].sort((a, b) => a.start - b.start)
    for (let i = 1; i < spans.length; i++) expect(spans[i]!.start).toBeGreaterThanOrEqual(spans[i - 1]!.end)
  })

  it('exempts an explicit allow entry only', () => {
    const r = stripUnlisted(`Earlier ${U1}; also ${U2}.`, list, [U1])
    expect(r.text).toContain(U1)
    expect(r.text).not.toContain('2034')
    expect(r.removed.map((m) => m.text).join(' ')).toContain('2034')
  })

  it('does not exempt a citation merely similar to an allow entry', () => {
    const r = stripUnlisted(`Earlier ${U1}.`, list, [cite(2033, 7, 'SCC', 102)])
    expect(r.text).toBe(`Earlier ${REMOVED}.`)
  })
})

describe('validateCiteMarkers', () => {
  const entries: AuthorityEntry[] = [{ authority: list[0]!, source: 'search', addedAt: '2030-01-01T00:00:00Z', identity: 'found',
    passages: [{ id: 's1', start: 0, end: 10, sha256: 'a'.repeat(64) }] }]

  it('keeps a valid marker', () => {
    const r = validateCiteMarkers('held {{cite:a1#s1}} here', entries)
    expect(r).toEqual({ text: 'held {{cite:a1#s1}} here', removed: [] })
  })

  it('removes and reports unknown authority and passage ids', () => {
    const r = validateCiteMarkers('x {{cite:a9#s1}} y {{cite:a1#s9}} z {{cite:a1#s1}}', entries)
    expect(r.removed).toHaveLength(2)
    expect(r.text).toContain('{{cite:a1#s1}}')
    expect(r.text).not.toContain('a9')
    expect(r.text).not.toContain('s9')
  })

  it('removes and reports malformed markers', () => {
    const r = validateCiteMarkers('x {{cite:a1}} y {{cite:a1#s1} z {{cite:a1#s1}}', entries)
    expect(r.removed).toHaveLength(2)
    expect(r.text.match(/\{\{cite:/g)).toHaveLength(1)
  })
})

describe('parseIndianKanoonUrl', () => {
  it('reads the document id', () => {
    expect(parseIndianKanoonUrl('https://indiankanoon.org/doc/123456/')).toEqual({ docId: '123456' })
    expect(parseIndianKanoonUrl('https://www.indiankanoon.org/doc/42/')).toEqual({ docId: '42' })
  })

  it('returns null for another host, a lookalike host or a non-numeric id', () => {
    expect(parseIndianKanoonUrl('https://example.com/doc/123/')).toBeNull()
    expect(parseIndianKanoonUrl('https://indiankanoon.org.example.com/doc/123/')).toBeNull()
    expect(parseIndianKanoonUrl('https://indiankanoon.org/doc/abc/')).toBeNull()
    expect(parseIndianKanoonUrl('not a url')).toBeNull()
  })
})
