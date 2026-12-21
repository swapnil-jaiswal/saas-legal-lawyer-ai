// RF-3: a cut-off review must not read as a completed check in the copied and Word note. The note carries the
// incomplete warning and says a heading that was never reached was not assessed, never that nothing was found under
// it. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { readingResultWords } from '../i18n-areas/reading_result'
import { notAssessedHeadings, readingNoteText } from './readingResult'
import type { PointHeading, ReadingResult } from './contract'

const QUOTE = 'denies that any notice was received'
const REVIEW: readonly PointHeading[] = ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document',
  'citation_to_check']
const NOT_NAMED: readonly PointHeading[] = ['admitted', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check']
const word = (key: string, lang: 'en' | 'hi'): string => readingResultWords[key]?.[lang] ?? ''
const headingWord = (heading: PointHeading, lang: 'en' | 'hi'): string =>
  word(`reading_result.heading.${heading}`, lang)

const deniedPoint = { heading: 'denied' as const, text: 'The notice is denied.', ref: { kind: 'page' as const, n: 2 },
  quote: QUOTE }
const base = (over: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'review', question: null, unread: [],
  lookedAt: null, notFound: [], points: [deniedPoint], ...over })
const cutOff = (over: Partial<ReadingResult> = {}): ReadingResult =>
  ({ ...base(over), incomplete: true } as ReadingResult)
const lineAfter = (lines: readonly string[], heading: PointHeading, lang: 'en' | 'hi'): string =>
  lines[lines.indexOf(headingWord(heading, lang)) + 1] ?? ''

describe('readingNoteText: a cut-off review carries the incomplete warning', () => {
  it('writes the warning in English by default and in Hindi when Hindi is asked for', () => {
    const en = readingNoteText('reply.pdf', cutOff())
    const hi = readingNoteText('reply.pdf', cutOff(), 'hi')
    expect(en).toContain(word('reading_result.incomplete', 'en'))
    expect(hi).toContain(word('reading_result.incomplete', 'hi'))
    expect(hi).not.toContain(word('reading_result.incomplete', 'en'))
  })

  it('a complete review carries no warning', () => {
    expect(readingNoteText('reply.pdf', base())).not.toContain(word('reading_result.incomplete', 'en'))
  })

  it('never says a heading without a point was checked and empty', () => {
    const lines = readingNoteText('reply.pdf', cutOff()).split('\n')
    const empty = word('reading_result.heading_empty', 'en')
    const notAssessed = word('reading_result.heading_not_assessed', 'en')
    expect(notAssessed).not.toBe('')
    for (const heading of NOT_NAMED) expect(lineAfter(lines, heading, 'en'), heading).toBe(`  ${notAssessed}`)
    const note = lines.join('\n')
    expect(note).not.toContain(empty)
    expect(note.split(notAssessed)).toHaveLength(NOT_NAMED.length + 1)
  })

  it('writes the not-assessed line in Hindi too and never prints the English one', () => {
    const lines = readingNoteText('reply.pdf', cutOff(), 'hi').split('\n')
    const hiLine = word('reading_result.heading_not_assessed', 'hi')
    for (const heading of NOT_NAMED) expect(lineAfter(lines, heading, 'hi'), heading).toBe(`  ${hiLine}`)
    expect(lines.join('\n')).not.toContain(word('reading_result.heading_not_assessed', 'en'))
  })

  it('a cut-off review with no point at all marks all six headings not assessed', () => {
    const note = readingNoteText('reply.pdf', cutOff({ points: [] }))
    const empty = word('reading_result.heading_empty', 'en')
    const notAssessed = word('reading_result.heading_not_assessed', 'en')
    expect(note).not.toContain(empty)
    expect(note.split(notAssessed)).toHaveLength(REVIEW.length + 1)
  })

  it('a heading whose only point failed its quote check never reads as checked and empty', () => {
    const result = cutOff({ notFound: [{ ...deniedPoint, heading: 'contradiction', text: 'A failed point.' }] })
    const lines = readingNoteText('reply.pdf', result).split('\n')
    for (const heading of ['contradiction', 'missing_document', 'citation_to_check'] as const)
      expect(lineAfter(lines, heading, 'en')).toBe(`  ${word('reading_result.heading_not_assessed', 'en')}`)
  })

  it('a complete review keeps all six headings, five of them with the empty line', () => {
    const note = readingNoteText('reply.pdf', base())
    expect(note.split(word('reading_result.heading_empty', 'en'))).toHaveLength(6)
    expect(note).not.toContain(word('reading_result.heading_not_assessed', 'en'))
  })
})

describe('notAssessedHeadings', () => {
  it('names every heading no point of a cut-off review names, whatever order the points came in', () => {
    expect(notAssessedHeadings(cutOff())).toEqual([...NOT_NAMED])
    expect(notAssessedHeadings(cutOff({ points: [] }))).toEqual([...REVIEW])
    expect(notAssessedHeadings(cutOff({ points: [{ ...deniedPoint, heading: 'citation_to_check' }] })))
      .toEqual(REVIEW.slice(0, 5))
    expect(notAssessedHeadings(base())).toEqual([])
  })
})

describe('the new screen words', () => {
  it('has an English line and a Hindi line in Devanagari that is not the English one', () => {
    const entry = readingResultWords['reading_result.heading_not_assessed']
    expect(entry?.en ?? '').not.toBe('')
    expect(entry?.hi ?? '').toMatch(/[\u0900-\u097F]/)
    expect(entry?.hi ?? '').not.toBe(entry?.en ?? '')
  })
})
