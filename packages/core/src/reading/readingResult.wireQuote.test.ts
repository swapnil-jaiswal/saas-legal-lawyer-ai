// Review finding (Sol #14): the length rule of a quote is measured once, on the NORMALISED UNMASKED original, for
// both wire quotes. The wire only has a generous raw cap, so a quote padded with white space, or one whose token
// sits at the old 400-character cut, is not dropped or cut before it is checked. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { MAX_QUOTE_CHARS } from './contract'
import type { ReadDocument, ReadingPoint } from './contract'
import { normaliseForMatch } from './quoteCheck'
import { checkPoints, parseReadingOutput, sanitizeReadings } from './readingResult'

const NAME = 'Zorvan Quillfeather'
const map = buildMaskMap([NAME])
const GAP = ' \n\t '.repeat(30) // 120 raw characters that normalise to one space
const PHRASE = 'the notice was never delivered to the respondent'
const PADDED = `${PHRASE}${GAP}${PHRASE}${GAP}${PHRASE}${GAP}${PHRASE}` // raw over 400, normalised under 400
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${PADDED} and ${NAME} says so.` }] }
const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
  { ref: { kind: 'para', n: 1 }, status: 'read', text: PADDED }] }

const wire = (extra: Record<string, unknown>) => ({ points: [{ heading: 'contradiction',
  text: 'The notice is disputed.', page: 1, quote: PHRASE, ...extra }] })
const check = (points: ReadingPoint[]) =>
  checkPoints({ task: 'review', question: null, points, doc, map, lookedAt: null, refDoc })

describe('white space is normalised before the length is measured', () => {
  it('has the sizes of the case: raw over the old cap, normalised inside the rule', () => {
    expect(PADDED.length).toBeGreaterThan(MAX_QUOTE_CHARS)
    expect(normaliseForMatch(PADDED).length).toBeLessThanOrEqual(MAX_QUOTE_CHARS)
  })

  it('keeps a tokenless second-paper quote that is long only by its white space, and it passes the live check', () => {
    const parsed = parseReadingOutput('review', wire({ refPara: 1, refQuote: PADDED })) ?? []
    expect(parsed[0]?.refQuote).toBe(PADDED)
    const result = check(parsed)
    expect(result.notFound).toEqual([])
    expect(result.points[0]?.refQuote).toBe(PADDED)
  })

  it('keeps a main quote that is long only by its white space whole, and it passes the live check', () => {
    const parsed = parseReadingOutput('review', wire({ quote: PADDED })) ?? []
    expect(parsed[0]?.quote).toBe(PADDED)
    const result = check(parsed)
    expect(result.notFound).toEqual([])
    expect(result.points[0]?.quote).toBe(PADDED)
  })

  it('does not cut a main quote through a token at the old 400-character mark', () => {
    // The token starts at character 395 of the masked quote, so a cut at 400 would leave half of it.
    const lead = 'a'.repeat(395 - 1)
    const masked = `${lead} ${mask(NAME, map)} says so`
    expect(masked.indexOf('[[')).toBe(395)
    const parsed = parseReadingOutput('review', wire({ quote: masked })) ?? []
    expect(parsed[0]?.quote).toBe(masked)
  })

  it('a quote still over the rule after normalising is never accepted, and a short one neither', () => {
    const long = parseReadingOutput('review', wire({ quote: 'x'.repeat(MAX_QUOTE_CHARS + 1) })) ?? []
    expect(check(long).points).toEqual([])
    expect(check(long).notFound).toHaveLength(1)
    const shortRef = parseReadingOutput('review', wire({ refPara: 1, refQuote: `   served${GAP}` })) ?? []
    expect(check(shortRef).points).toEqual([])
    expect(check(shortRef).notFound).toHaveLength(1)
  })

  it('drops a second-paper quote over the generous raw cap, not one inside it', () => {
    const cap = MAX_QUOTE_CHARS * 5
    expect(parseReadingOutput('review', wire({ refPara: 1, refQuote: 'x'.repeat(cap + 1) }))?.[0]?.refQuote)
      .toBeUndefined()
    expect(parseReadingOutput('review', wire({ refPara: 1, refQuote: PADDED }))?.[0]?.refQuote).toBe(PADDED)
  })

  it('keeps the padded quotes through a save and reopen', () => {
    const parsed = parseReadingOutput('review', wire({ quote: PADDED, refPara: 1, refQuote: PADDED })) ?? []
    const live = check(parsed).points[0] as ReadingPoint
    const saved = [{ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'statement.pdf',
      createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
      results: [{ task: 'review', question: null, points: [live], notFound: [], unread: [], lookedAt: null }] }]
    const reopened = sanitizeReadings(JSON.parse(JSON.stringify(saved)))[0]?.results[0]?.points[0]
    expect(reopened).toEqual(live)
  })
})
