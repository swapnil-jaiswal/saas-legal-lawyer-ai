// P6 contract (decision 10, reading/contract.ts): red until readingResult.ts reads, checks, keeps and prints the place
// and quote in the second paper. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { checkPoints, parseReadingOutput, readingNoteText, sanitizeReadings } from './readingResult'
import type { ReadDocument, ReadingPoint, ReadingResult } from './contract'

const NAME = 'Zorvan Quillfeather'
const map = buildMaskMap([NAME])
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} denies that any notice was received in March.` },
] }
const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
  { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The plaintiff runs a bakery on the main road.' },
  { ref: { kind: 'para', n: 2 }, status: 'read', text: `A notice was served on ${NAME} on 3 March by hand 📮.` },
] }
const PAPER_QUOTE = 'denies that any notice was received'
const REF_QUOTE = 'A notice was served on'

const wire = (extra: Record<string, unknown>) => ({ points: [{ heading: 'contradiction', text: 'The notice is disputed.',
  page: 1, quote: PAPER_QUOTE, ...extra }] })
const point = (extra: Partial<ReadingPoint> = {}): ReadingPoint => ({ heading: 'contradiction',
  text: 'The notice is disputed.', ref: { kind: 'page', n: 1 }, quote: PAPER_QUOTE, ...extra })
const check = (points: ReadingPoint[], withRef = true) => checkPoints({ task: 'review', question: null, points, doc,
  map, lookedAt: null, ...(withRef ? { refDoc } : {}) })

describe('parseReadingOutput: the place in the second paper', () => {
  it('keeps refPage or refPara with refQuote as refAt and refQuote on a review point', () => {
    expect(parseReadingOutput('review', wire({ refPara: 2, refQuote: REF_QUOTE }))).toEqual([
      point({ refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE })])
    expect(parseReadingOutput('review', wire({ refPage: 4, refQuote: REF_QUOTE }))?.[0]?.refAt)
      .toEqual({ kind: 'page', n: 4 })
  })

  it('keeps a reference quote with an emoji whole', () => {
    const quote = 'served on 3 March by hand 📮'
    expect(parseReadingOutput('review', wire({ refPara: 2, refQuote: quote }))?.[0]?.refQuote).toBe(quote)
  })

  it.each([
    ['a place with no quote', { refPara: 2 }],
    ['a quote with no place', { refQuote: REF_QUOTE }],
    ['both places', { refPara: 2, refPage: 2, refQuote: REF_QUOTE }],
    ['a place below 1', { refPara: 0, refQuote: REF_QUOTE }],
    ['a place that is not whole', { refPara: 1.5, refQuote: REF_QUOTE }],
    // Decision (Sol #14): only the raw wire cap is enforced here; MIN..MAX is measured on the normalised unmasked
    // original in checkPoints (see readingResult.wireQuote.test.ts).
    ['a quote over the raw wire cap', { refPara: 2, refQuote: 'x'.repeat(2001) }],
  ])('drops the reference but keeps the point for %s', (_name, extra) => {
    expect(parseReadingOutput('review', wire(extra))).toEqual([point()])
  })

  it('a summary point never carries a reference', () => {
    const raw = { points: [{ heading: 'facts', text: 'Notice.', page: 1, quote: PAPER_QUOTE, refPara: 2,
      refQuote: REF_QUOTE }] }
    expect(Object.keys(parseReadingOutput('summary', raw)?.[0] ?? {})).toEqual(['heading', 'text', 'ref', 'quote'])
  })
})

describe('checkPoints: the reference quote is checked on the ORIGINAL second paper', () => {
  it('a point whose reference quote is on the place it names stays good, refAt and refQuote unmasked', () => {
    const masked = point({ text: `${mask(NAME, map)} denies the notice.`, refAt: { kind: 'para', n: 2 },
      refQuote: mask(`A notice was served on ${NAME}`, map) })
    const result = check([masked])
    expect(result.notFound).toEqual([])
    expect(result.points).toEqual([point({ text: `${NAME} denies the notice.`, refAt: { kind: 'para', n: 2 },
      refQuote: `A notice was served on ${NAME}` })])
  })

  it('a reference quote that is not on that place moves the whole point to notFound', () => {
    const result = check([point({ refAt: { kind: 'para', n: 1 }, refQuote: REF_QUOTE })])
    expect(result.points).toEqual([])
    expect(result.notFound).toEqual([point({ refAt: { kind: 'para', n: 1 }, refQuote: REF_QUOTE })])
  })

  it('a reference quote with an unknown token moves the point to notFound', () => {
    const result = check([point({ refAt: { kind: 'para', n: 2 }, refQuote: 'A notice was served on [[PARTY_9]]' })])
    expect(result.points).toEqual([])
    expect(result.notFound).toHaveLength(1)
  })

  it('a point naming a reference when no second paper was read goes to notFound', () => {
    const result = check([point({ refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE })], false)
    expect(result.points).toEqual([])
    expect(result.notFound).toHaveLength(1)
  })

  it('a point without a reference is checked exactly as before, with or without a second paper', () => {
    expect(check([point()]).points).toEqual([point()])
    expect(Object.keys(check([point()], false).points[0] ?? {})).toEqual(['heading', 'text', 'ref', 'quote'])
  })
})

const stored = (p: ReadingPoint): unknown => [{ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'statement.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'review', question: null, points: [p], notFound: [], unread: [], lookedAt: null }] }]

describe('sanitizeReadings and readingNoteText', () => {
  it('keeps refAt and refQuote through a save and a load', () => {
    const p = point({ refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE })
    expect(sanitizeReadings(JSON.parse(JSON.stringify(stored(p))))[0]?.results[0]?.points).toEqual([p])
  })

  it('drops a damaged reference and keeps the point', () => {
    const damaged = { ...point(), refAt: { kind: 'para', n: 0 }, refQuote: REF_QUOTE }
    expect(sanitizeReadings(stored(damaged as ReadingPoint))[0]?.results[0]?.points).toEqual([point()])
  })

  it('prints the place and quote in the second paper under the point', () => {
    const result: ReadingResult = { task: 'review', question: null, unread: [], lookedAt: null, notFound: [],
      points: [point({ refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE })] }
    const lines = readingNoteText('statement.pdf', result).split('\n')
    const at = lines.indexOf(`  page 1, quote: ${PAPER_QUOTE}`)
    expect(at).toBeGreaterThan(0)
    expect(lines[at + 1]).toBe(`  In the second paper: para 2, quote: ${REF_QUOTE}`)
  })
})
