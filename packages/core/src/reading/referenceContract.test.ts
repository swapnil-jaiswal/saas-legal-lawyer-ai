// P5 contract pin (decision 10, reading/contract.ts): the optional second paper of a review. Types and constants only;
// green from the contract commit on, and it must stay green. Invented text only.
import { describe, expect, it } from 'vitest'
import type { ReadingRequest } from '../apiReading'
import {
  MAX_QUOTE_CHARS, MIN_QUOTE_CHARS, READING_MAX_PARTS, READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS,
} from './contract'
import type { CheckPointsFn, ReadDocument, ReadingPoint, ReviewHeading } from './contract'
import { parseReadingOutput } from './readingResult'

const REVIEW: readonly ReviewHeading[] = ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document',
  'citation_to_check']

describe('decision 10: the second paper of a review', () => {
  it('pins the limits: the reference fits inside one part with room left for the paper', () => {
    expect(READING_REFERENCE_MAX_CHARS).toBe(60_000)
    expect(READING_PART_MAX_CHARS).toBe(120_000)
    expect(READING_MAX_PARTS).toBe(8)
    expect(READING_REFERENCE_MAX_CHARS).toBeLessThan(READING_PART_MAX_CHARS)
    expect([MIN_QUOTE_CHARS, MAX_QUOTE_CHARS]).toEqual([12, 400])
  })

  it('keeps the six review headings exactly as they were', () => {
    const raw = { points: REVIEW.map((heading, i) => ({ heading, text: `Point ${i + 1}.`, page: 1,
      quote: 'The respondent denies the notice.' })) }
    expect(parseReadingOutput('review', raw)?.map((point) => point.heading)).toEqual([...REVIEW])
  })

  it('a request and a point without the second paper are today\'s shapes, byte for byte', () => {
    const request: ReadingRequest = { task: 'reading_review', docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
      requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: 'The notice was served.' }] }
    expect(JSON.stringify(request)).toBe('{"task":"reading_review","docId":"0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f",'
      + '"requestId":"r1","part":{"index":0,"count":1},"pages":[{"ref":"page","n":1,"text":"The notice was served."}]}')
    const parsed = parseReadingOutput('review', { points: [{ heading: 'denied', text: 'Denied.', page: 1,
      quote: 'The notice was served.' }] })
    expect(parsed).toEqual([{ heading: 'denied', text: 'Denied.', ref: { kind: 'page', n: 1 },
      quote: 'The notice was served.' }])
    expect(Object.keys(parsed?.[0] ?? {})).toEqual(['heading', 'text', 'ref', 'quote'])
  })

  it('the new fields are optional: a point and the check args type with and without them', () => {
    const plain: ReadingPoint = { heading: 'denied', text: 't', ref: { kind: 'page', n: 1 }, quote: 'q' }
    const withRef: ReadingPoint = { ...plain, refAt: { kind: 'para', n: 3 }, refQuote: 'the notice dated 3 March' }
    const refDoc: ReadDocument = { name: 'second.docx', source: 'docx', pages: [] }
    const args: Parameters<CheckPointsFn>[0] = { task: 'review', question: null, points: [plain, withRef],
      doc: refDoc, map: { entries: [] }, lookedAt: null, refDoc }
    const withReference: ReadingRequest['reference'] = [{ ref: 'para', n: 3, text: 'x' }]
    expect(args.points).toHaveLength(2)
    expect(withReference).toHaveLength(1)
  })
})
