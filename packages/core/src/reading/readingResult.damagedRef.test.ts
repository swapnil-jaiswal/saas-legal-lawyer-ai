// Decision 10: a review point that carries a reference field that is not a valid reference is a damaged point, not a
// plain one: it goes to notFound, never among the points shown as checked. The note line for the second paper is in
// the interface language too. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
import { readingResultWords } from '../i18n-areas/reading_result'
import { checkPoints, parseReadingOutput, readingNoteText } from './readingResult'
import type { ReadDocument, ReadingPoint, ReadingResult } from './contract'

const NAME = 'Zorvan Quillfeather'
const map = buildMaskMap([NAME])
const PAPER_QUOTE = 'denies that any notice was received'
const REF_QUOTE = 'A notice was served on'
const doc: ReadDocument = { name: 'statement.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: `${NAME} ${PAPER_QUOTE} in March.` },
] }
const refDoc: ReadDocument = { name: 'plaint.docx', source: 'docx', pages: [
  { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The plaintiff runs a bakery on the main road.' },
  { ref: { kind: 'para', n: 2 }, status: 'read', text: `${REF_QUOTE} ${NAME} on 3 March by hand.` },
] }

const plain = (): ReadingPoint => ({ heading: 'contradiction', text: 'The notice is disputed.',
  ref: { kind: 'page', n: 1 }, quote: PAPER_QUOTE })
const wire = (extra: Record<string, unknown>) => ({ points: [{ heading: 'contradiction',
  text: 'The notice is disputed.', page: 1, quote: PAPER_QUOTE, ...extra }] })
const checkWire = (extra: Record<string, unknown>) => checkPoints({ task: 'review', question: null,
  points: parseReadingOutput('review', wire(extra)) ?? [], doc, map, lookedAt: null, refDoc })

describe('parseReadingOutput and checkPoints: a damaged reference sends the whole point to notFound', () => {
  it.each([
    ['a page below 1', { refPage: 0, refQuote: REF_QUOTE }],
    ['both refPage and refPara', { refPage: 1, refPara: 2, refQuote: REF_QUOTE }],
    ['refPage without refQuote', { refPage: 2 }],
    ['refQuote without a place', { refQuote: REF_QUOTE }],
    ['a para that is not whole', { refPara: 1.5, refQuote: REF_QUOTE }],
  ])('a damaged reference (%s) keeps the point out of the checked list', (_name, extra) => {
    const parsed = parseReadingOutput('review', wire(extra))
    expect(parsed).toEqual([plain()])
    const result = checkWire(extra)
    expect(result.points).toEqual([])
    expect(result.notFound).toEqual([plain()])
  })

  // Decision (Sol #14): a short or long plain quote is kept by the parse and judged on the normalised original in
  // checkPoints, where it still sends the whole point to notFound.
  it('a reference quote under MIN_QUOTE_CHARS is kept by the parse and fails the check', () => {
    const extra = { refPara: 2, refQuote: 'served' }
    expect(parseReadingOutput('review', wire(extra))).toEqual([{ ...plain(), refAt: { kind: 'para', n: 2 }, refQuote: 'served' }])
    const result = checkWire(extra)
    expect(result.points).toEqual([])
    // Without its reference, as the saved result reads after a reopen.
    expect(result.notFound).toEqual([plain()])
  })

  it('a good reference stays on its point and is checked on the second paper', () => {
    const result = checkWire({ refPara: 2, refQuote: REF_QUOTE })
    expect(result.notFound).toEqual([])
    expect(result.points).toEqual([{ ...plain(), refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE }])
  })

  it('a point with no reference field at all is unchanged', () => {
    const result = checkWire({})
    expect(result.notFound).toEqual([])
    expect(result.points).toEqual([plain()])
    expect(Object.keys(result.points[0] ?? {})).toEqual(['heading', 'text', 'ref', 'quote'])
  })
})

describe('readingNoteText: the line in the second paper in the interface language', () => {
  const review = (): ReadingResult => ({ task: 'review', question: null, unread: [], lookedAt: null,
    notFound: [], points: [{ ...plain(), refAt: { kind: 'para', n: 2 }, refQuote: REF_QUOTE }] })
  const referenceKey = 'reading_result.reference_place'

  it('writes the line in English for the default language', () => {
    const en = readingResultWords[referenceKey]?.en ?? ''
    expect(en).toContain('{places}')
    expect(readingNoteText('statement.pdf', review())).toContain(
      `  ${en.replace('{places}', 'para 2')}, quote: ${REF_QUOTE}`)
  })

  it('writes the line in Hindi when Hindi is asked for', () => {
    const hi = readingResultWords[referenceKey]?.hi ?? ''
    expect(hi).toContain('{places}')
    const note = readingNoteText('statement.pdf', review(), 'hi')
    expect(note).toContain(`  ${hi.replace('{places}', 'para 2')}, quote: ${REF_QUOTE}`)
    expect(note).not.toContain('In the second paper:')
  })
})
