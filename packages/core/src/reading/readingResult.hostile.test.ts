// S1-5 RESULT, the hard cases beyond the planner's test. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { checkPoints, parseReadingOutput, readingNoteText, sanitizeReadings } from './readingResult'
import { MAX_QUOTE_CHARS, READING_NOTE_MARK } from './contract'
import type { PlaceRef, ReadDocument, ReadingPoint, ReadingRecord, ReadingResult } from './contract'

const page1 = 'Meera Dasgupt filed the suit for recovery of rent in 2018. The suit is decreed with costs.'
const doc: ReadDocument = { name: 'judgment.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: page1 },
  { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
  { ref: { kind: 'page', n: 3 }, status: 'unreadable', text: '' },
] }
const map = buildMaskMap(['Meera Dasgupt'])
const QUOTE = 'filed the suit for recovery'

const point = (over: Partial<ReadingPoint> = {}): ReadingPoint =>
  ({ heading: 'facts', text: 'A suit was filed.', ref: { kind: 'page', n: 1 }, quote: QUOTE, ...over })

describe('parseReadingOutput, limits and hostile input', () => {
  // Decision (Sol #14): the wire quote has a generous raw cap, 5 x MAX_QUOTE_CHARS; the length rule is measured later,
  // on the normalised unmasked original, so the raw cut no longer happens at MAX_QUOTE_CHARS.
  it('caps the text at 2000 characters and the quote at the raw wire cap', () => {
    const [kept] = parseReadingOutput('summary', { points: [
      { heading: 'facts', text: 'x'.repeat(5000), page: 1, quote: 'q'.repeat(5000) }] }) ?? []
    expect(kept?.text).toHaveLength(2000)
    expect(kept?.quote).toHaveLength(MAX_QUOTE_CHARS * 5)
  })

  it('keeps the first 200 points of a longer list and no more', () => {
    const points = Array.from({ length: 250 }, (_, i) => ({ heading: 'facts', text: `point ${i}`, page: 1, quote: QUOTE }))
    const kept = parseReadingOutput('summary', { points })
    expect(kept).toHaveLength(200)
    expect(kept?.[0]?.text).toBe('point 0')
    expect(kept?.[199]?.text).toBe('point 199')
  })

  it('returns a point with only the five fields, so a proto key or an extra field never reaches the screen', () => {
    const raw = JSON.parse('{"points":[{"heading":"facts","text":"t","page":1,"quote":"q","__proto__":{"polluted":true},"more":1}]}')
    const [kept] = parseReadingOutput('summary', raw) ?? []
    expect(Object.keys(kept ?? {}).sort()).toEqual(['heading', 'quote', 'ref', 'text'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('treats a throwing getter as a missing field and never throws', () => {
    const hostile = { get points(): unknown { throw new Error('boom') } }
    expect(parseReadingOutput('summary', hostile)).toBeNull()
    const half = { points: [
      { get heading(): string { throw new Error('boom') }, text: 't', page: 1, quote: 'q' },
      { heading: 'facts', text: 'kept', page: 1, quote: 'q' },
    ] }
    expect(parseReadingOutput('summary', half)?.map((p) => p.text)).toEqual(['kept'])
  })

  it('drops an entry that is not an object and a place that is not a whole number from 1', () => {
    const kept = parseReadingOutput('summary', { points: [null, 'x', [], { heading: 'facts', text: 't', page: -1, quote: 'q' },
      { heading: 'facts', text: 't', page: 1e21, quote: 'q' }, { heading: 'facts', text: 't', para: 2, quote: 'q' }] })
    expect(kept).toEqual([{ heading: 'facts', text: 't', ref: { kind: 'para', n: 2 }, quote: 'q' }])
  })

  it('accepts every heading of its own task and none of another', () => {
    for (const heading of ['facts', 'issues', 'findings', 'order']) {
      expect(parseReadingOutput('summary', { points: [{ heading, text: 't', page: 1, quote: 'q' }] })).toHaveLength(1)
    }
    for (const heading of ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check']) {
      expect(parseReadingOutput('review', { points: [{ heading, text: 't', page: 1, quote: 'q' }] })).toHaveLength(1)
      expect(parseReadingOutput('summary', { points: [{ heading, text: 't', page: 1, quote: 'q' }] })).toHaveLength(0)
    }
    expect(parseReadingOutput('followup', { points: [{ heading: 'answer', text: 't', para: 1, quote: 'q' }] })).toHaveLength(1)
    expect(parseReadingOutput('summary', { points: [{ heading: 'answer', text: 't', page: 1, quote: 'q' }] })).toHaveLength(0)
  })
})

describe('checkPoints, the quote and the token', () => {
  const base = { doc, map, lookedAt: null }

  it('unmasks a token that names a party on the page and keeps the point', () => {
    const r = checkPoints({ ...base, task: 'summary', question: null, points: [
      point({ text: mask('Meera Dasgupt sued.', map), quote: mask(QUOTE, map) })] })
    expect(r.points).toEqual([point({ text: 'Meera Dasgupt sued.' })])
  })

  it('puts apart a point whose unmasked quote is not on the page: the place is never widened', () => {
    const elsewhere = 'Meera Dasgupt signed the sale deed'
    const r = checkPoints({ ...base, task: 'summary', question: null, points: [point({ quote: mask(elsewhere, map) })] })
    expect(r.points).toEqual([])
    expect(r.notFound).toEqual([point({ quote: elsewhere })])
  })

  it('puts apart every point of a page that was not read, and names those pages as unread', () => {
    for (const n of [2, 3]) {
      const r = checkPoints({ ...base, task: 'summary', question: null, points: [point({ ref: { kind: 'page', n } })] })
      expect(r.points).toHaveLength(0)
      expect(r.notFound).toHaveLength(1)
    }
    expect(checkPoints({ ...base, task: 'summary', question: null, points: [] }).unread)
      .toEqual([{ kind: 'page', n: 2 }, { kind: 'page', n: 3 }])
  })

  it('keeps a para point on a pdf document as not found, never as a page', () => {
    const r = checkPoints({ ...base, task: 'summary', question: null,
      points: [point({ ref: { kind: 'para' as const, n: 1 } })] })
    expect(r.notFound.map((p) => p.ref)).toEqual([{ kind: 'para', n: 1 }])
  })

  it('puts apart a point whose quote still holds an unknown token after the unmask', () => {
    const r = checkPoints({ ...base, task: 'summary', question: null, points: [point({ quote: `[[PARTY_9]] ${QUOTE}` })] })
    expect(r.points).toEqual([])
    expect(r.notFound).toHaveLength(1)
  })

  it('drops a heading of another task and a quote under the minimum length', () => {
    const r = checkPoints({ ...base, task: 'followup', question: null, points: [point({ heading: 'facts' })] })
    expect(r.points).toEqual([])
    expect(r.notFound).toEqual([])
    expect(checkPoints({ ...base, task: 'summary', question: null, points: [point({ quote: 'suit' })] }).notFound)
      .toHaveLength(1)
  })

  it('carries the question only for a follow-up and passes the pages looked at through', () => {
    const lookedAt: PlaceRef[] = [{ kind: 'page', n: 1 }]
    const answer = checkPoints({ ...base, task: 'followup', question: 'What did the court order?', points: [], lookedAt })
    expect(answer.question).toBe('What did the court order?')
    expect(answer.lookedAt).toEqual(lookedAt)
    const summary = checkPoints({ ...base, task: 'summary', question: 'What did the court order?', points: [] })
    expect(summary.question).toBeNull()
    expect(summary.lookedAt).toBeNull()
  })
})

describe('sanitizeReadings, a damaged body', () => {
  const good: ReadingRecord = { id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf',
    createdAt: '2026-01-02T03:04:05.000Z', docHidden: ['Gupta'], followUps: { used: 1, limit: 15 },
    results: [{ task: 'summary', question: null, points: [point({ quote: QUOTE })], notFound: [],
      unread: [{ kind: 'page', n: 2 }], lookedAt: null }] }

  it('keeps a whole good record', () => {
    expect(sanitizeReadings([good])).toEqual([good])
  })

  it('drops a record whose id is not a UUID, whose time is not a string or whose counter is not a whole number', () => {
    for (const id of ['3', '0b6f8c2e-5d1a-4c3b-9e7f', '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6g', 7]) {
      expect(sanitizeReadings([{ ...good, id }])).toEqual([])
    }
    expect(sanitizeReadings([{ ...good, createdAt: 5 }])).toEqual([])
    for (const followUps of [null, { used: 1.5, limit: 15 }, { used: -1, limit: 15 }, { used: 1, limit: '15' },
      { used: Number.NaN, limit: 15 }]) {
      expect(sanitizeReadings([{ ...good, followUps }])).toEqual([])
    }
  })

  it('keeps the record without follow-ups when a counter is whole but the counter is absent', () => {
    expect(sanitizeReadings([{ ...good, followUps: { used: 0 } }])).toEqual([])
  })

  it('keeps a damaged result out but the record in, and drops a point with a bad place', () => {
    const bad = { ...good, results: [{ ...good.results[0], task: 'outcome' },
      { ...good.results[0], points: [{ heading: 'facts', text: 't', page: 0, quote: QUOTE }, point()] }] }
    const kept = sanitizeReadings([bad])
    expect(kept[0]?.results).toHaveLength(1)
    expect(kept[0]?.results[0]?.points).toEqual([point()])
  })

  it('drops the words of docHidden that are not strings and keeps the rest', () => {
    expect(sanitizeReadings([{ ...good, docHidden: ['Gupta', 7, '', null, 'Das'] }])[0]?.docHidden).toEqual(['Gupta', 'Das'])
  })

  it('never throws on a getter, a huge list or a proto key', () => {
    const hostile = [{ get id(): string { throw new Error('boom') } }, null, 3,
      JSON.parse('{"__proto__":{"id":"0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f"}}')]
    expect(sanitizeReadings(hostile)).toEqual([])
    const huge = { ...good, results: [{ ...good.results[0], points: new Array(5000).fill(point()) }] }
    expect(sanitizeReadings([huge])[0]?.results[0]?.points).toHaveLength(200)
  })

  it('drops an unknown key and a question on a summary', () => {
    const kept = sanitizeReadings([{ ...good, results: [{ ...good.results[0], question: 'Why?', extra: 1 }] }])
    expect(kept[0]?.results[0]?.question).toBeNull()
    expect(Object.keys(kept[0]?.results[0] ?? {}).sort()).toEqual(['lookedAt', 'notFound', 'points', 'question', 'task', 'unread'])
  })
})

describe('readingNoteText', () => {
  const result = (over: Partial<ReadingResult> = {}): ReadingResult => ({ task: 'summary', question: null,
    points: [], notFound: [], unread: [], lookedAt: null, ...over })

  it('names the pages not read, the points not found and the pages a follow-up looked at', () => {
    const text = readingNoteText('judgment.pdf', result({ task: 'followup', question: 'What was ordered?',
      points: [point()], notFound: [point({ text: 'Allowed.', ref: { kind: 'page', n: 2 } })],
      unread: [{ kind: 'page', n: 2 }], lookedAt: [{ kind: 'page', n: 1 }] }))
    const lines = text.split('\n')
    expect(lines[0]).toBe(READING_NOTE_MARK)
    expect(text).toContain('Question: What was ordered?')
    expect(text).toContain('Not read: page 2')
    expect(text).toContain('Looked at: page 1')
    expect(text).toContain('Not found in the document')
    expect(text).toContain(QUOTE)
  })

  it('says so when nothing was found and never lets a file name add a line', () => {
    const text = readingNoteText('judg\nment.pdf', result())
    expect(text.split('\n')[1]).toBe('Document: judg ment.pdf')
    expect(text).toContain('Nothing was found in the document.')
  })

  it('keeps a line break inside a point from starting a new line of the note', () => {
    const text = readingNoteText('judgment.pdf', result({
      points: [point({ text: 'The court\nheld that', quote: 'filed the suit\nfor recovery' })] }))
    const lines = text.split('\n')
    expect(lines).toContain('  The court held that')
    expect(lines).toContain('  page 1, quote: filed the suit for recovery')
    expect(lines.some((line) => line.startsWith('for recovery'))).toBe(false)
  })
})

describe('hostile input around checkPoints', () => {
  const base = { doc, map, lookedAt: null }

  it('drops a point whose fields throw and keeps the rest, never throwing', () => {
    const hostile = { get text(): string { throw new Error('boom') }, heading: 'facts',
      ref: { kind: 'page', n: 1 }, quote: QUOTE } as unknown as ReadingPoint
    const r = checkPoints({ ...base, task: 'summary', question: null, points: [hostile, point()] })
    expect(r.points).toEqual([point()])
  })

  it('never invents a place for a point whose ref is damaged', () => {
    const damaged = { ...point(), ref: { kind: 'line', n: 1 } } as unknown as ReadingPoint
    const r = checkPoints({ ...base, task: 'summary', question: null, points: [damaged] })
    expect(r.points).toEqual([])
    expect(r.notFound).toEqual([])
  })

  it('gives null when the points list itself has a length that throws', () => {
    const list = new Proxy([], { get: (target, key) => { if (key === 'length') throw new Error('boom'); return Reflect.get(target, key) } })
    expect(parseReadingOutput('summary', { points: list })).toBeNull()
  })
})
