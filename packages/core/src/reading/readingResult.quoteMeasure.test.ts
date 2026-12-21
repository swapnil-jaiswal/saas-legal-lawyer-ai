// RF-3: the quote length rule is measured once, on the unmasked original, at every stage (wire parse, live check,
// save and reopen): a quote that passed live passes again on reopen and a short name-only quote is judged on the
// original. Reproduces the two cases from the review. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { normaliseForMatch } from './quoteCheck'
import { checkPoints, parseReadingOutput, sanitizeReadings } from './readingResult'
import { MAX_QUOTE_CHARS, MIN_QUOTE_CHARS } from './contract'
import type { ReadDocument, ReadingPoint } from './contract'

const NAME = 'Zorvan Quillfeather'
const map = buildMaskMap([NAME])
const TOKEN = mask(NAME, map)
const PAPER_QUOTE = 'denies that any notice was received'

const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} ${PAPER_QUOTE} in March.` },
] }

const wirePoint = (extra: Record<string, unknown>) => ({ points: [{ heading: 'contradiction',
  text: 'The notice is disputed.', page: 1, quote: PAPER_QUOTE, ...extra }] })
const check = (points: ReadingPoint[], refDoc: ReadDocument) =>
  checkPoints({ task: 'review', question: null, points, doc, map, lookedAt: null, refDoc })
const stored = (p: ReadingPoint): unknown => [{ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'statement.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'review', question: null, points: [p], notFound: [], unread: [], lookedAt: null }] }]

describe('case 1: a short name-only reference quote is judged on the original', () => {
  const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
    { ref: { kind: 'para', n: 1 }, status: 'read', text: NAME },
  ] }

  it('has the sizes of the reproduced case: a 19-character name as an 11-character placeholder', () => {
    expect(NAME).toHaveLength(19)
    expect(TOKEN).toHaveLength(11)
    expect(TOKEN.length).toBeLessThan(MIN_QUOTE_CHARS)
  })

  it('keeps the reference through the wire parse, though the placeholder is under MIN_QUOTE_CHARS', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: TOKEN }))
    expect(parsed?.[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(parsed?.[0]?.refQuote).toBe(TOKEN)
  })

  it('unmasks to the 19-character original and passes the live check on the second paper', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: TOKEN })) ?? []
    const result = check(parsed, refDoc)
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(result.points[0]?.refQuote).toBe(NAME)
  })

  // Decision (Sol #14): the wire keeps only a raw cap; a short or over-long plain quote is judged on the normalised
  // original in checkPoints and goes to notFound there.
  it('sends a plain short quote with no token, and a plain one over the limit, to notFound at the check', () => {
    for (const refQuote of ['served', 'x'.repeat(MAX_QUOTE_CHARS + 1)]) {
      const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote })) ?? []
      expect(parsed[0]?.refQuote).toBe(refQuote)
      const result = check(parsed, refDoc)
      expect(result.points).toEqual([])
      expect(result.notFound).toHaveLength(1)
    }
  })
})

describe('case 2: a masked quote that grows on unmask passes live and survives save and reopen', () => {
  // 408 raw characters that normalise to 399: a 19-character name and a run of ten spaces.
  const RAW = `${NAME} ${'a'.repeat(368)}${' '.repeat(10)}${'z'.repeat(10)}`
  const MASKED = mask(RAW, map)
  const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
    { ref: { kind: 'para', n: 1 }, status: 'read', text: RAW },
  ] }

  it('has the sizes of the reproduced case: 400 masked, 408 raw, 399 normalised', () => {
    expect(MASKED).toHaveLength(MAX_QUOTE_CHARS)
    expect(RAW).toHaveLength(408)
    expect(normaliseForMatch(RAW)).toHaveLength(399)
  })

  it('keeps the reference through the wire parse and passes the live check', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: MASKED })) ?? []
    expect(parsed[0]?.refQuote).toBe(MASKED)
    const result = check(parsed, refDoc)
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(result.points[0]?.refQuote).toBe(RAW)
  })

  it('keeps the second-paper place and quote whole through a save and reopen', () => {
    const parsed = parseReadingOutput('review', wirePoint({ refPara: 1, refQuote: MASKED })) ?? []
    const live = check(parsed, refDoc).points[0] as ReadingPoint
    const reopened = sanitizeReadings(JSON.parse(JSON.stringify(stored(live))))[0]?.results[0]?.points[0]
    expect(reopened).toEqual(live)
    expect(reopened?.refAt).toEqual({ kind: 'para', n: 1 })
    expect(reopened?.refQuote).toBe(RAW)
  })
})
