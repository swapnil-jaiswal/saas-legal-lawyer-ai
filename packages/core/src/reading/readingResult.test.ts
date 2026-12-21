// S1-5 RESULT: must turn green. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, mask } from '../masking'
import { checkPoints, parseReadingOutput, readingNoteText, readingOutputState, sanitizeReadings } from './readingResult'
import { READING_NOTE_MARK } from './contract'
import type { ReadDocument, ReadingRecord } from './contract'

const doc: ReadDocument = { name: 'judgment.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Meera Dasgupt filed the suit for recovery of rent in 2018.' },
  { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
  { ref: { kind: 'page', n: 3 }, status: 'read', text: 'The suit is decreed with costs. The appeal is dismissed.' },
] }
const map = buildMaskMap(['Meera Dasgupt'])

describe('parseReadingOutput', () => {
  it('reads the fixed shape and drops extra fields', () => {
    const raw = { points: [{ heading: 'facts', text: 'A suit was filed.', page: 1, quote: 'filed the suit for recovery', extra: 'x' }],
      prediction: 'will win' }
    expect(parseReadingOutput('summary', raw)).toEqual([
      { heading: 'facts', text: 'A suit was filed.', ref: { kind: 'page', n: 1 }, quote: 'filed the suit for recovery' }])
  })
  it('reads para refs', () => {
    expect(parseReadingOutput('review', { points: [{ heading: 'denied', text: 't', para: 4, quote: 'q' }] }))
      .toEqual([{ heading: 'denied', text: 't', ref: { kind: 'para', n: 4 }, quote: 'q' }])
  })
  it('drops a point with a heading of another task, no place, a bad place or both places', () => {
    const raw = { points: [
      { heading: 'denied', text: 't', page: 1, quote: 'q' },
      { heading: 'facts', text: 't', quote: 'q' },
      { heading: 'facts', text: 't', page: 0, quote: 'q' },
      { heading: 'facts', text: 't', page: 1.5, quote: 'q' },
      { heading: 'facts', text: 't', page: 1, para: 1, quote: 'q' },
      { heading: 'facts', text: '', page: 1, quote: 'q' },
    ] }
    expect(parseReadingOutput('summary', raw)).toEqual([])
  })
  it('a follow-up accepts only the heading answer', () => {
    expect(parseReadingOutput('followup', { points: [{ heading: 'answer', text: 't', page: 1, quote: 'q' },
      { heading: 'facts', text: 't', page: 1, quote: 'q' }] })).toHaveLength(1)
  })
  it('gives null for something that is not the shape', () => {
    expect(parseReadingOutput('summary', null)).toBeNull()
    expect(parseReadingOutput('summary', 'text')).toBeNull()
    expect(parseReadingOutput('summary', { points: 'x' })).toBeNull()
    expect(parseReadingOutput('summary', [])).toBeNull()
  })
})

describe('readingOutputState', () => {
  it('tells a genuinely empty list from a list in which every point was unusable', () => {
    expect(readingOutputState('summary', { points: [] })).toBe('empty')
    expect(readingOutputState('followup', { points: [{ heading: 'answer', text: 'The notice was served.',
      page: 0, quote: 'Zorvan Quillfeather admits the notice' }] })).toBe('unusable')
    expect(readingOutputState('followup', { points: [{ heading: 'answer', text: 'The notice was served.',
      page: 1, quote: 'Zorvan Quillfeather admits the notice' }] })).toBe('usable')
    expect(readingOutputState('summary', null)).toBe('malformed')
    expect(readingOutputState('summary', { points: 'x' })).toBe('malformed')
  })
})

describe('checkPoints', () => {
  const masked = mask('Meera Dasgupt filed the suit for recovery', map)
  it('unmasks, keeps a point whose quote is on its page and puts the rest apart', () => {
    const r = checkPoints({ task: 'summary', question: null, doc, map, lookedAt: null, points: [
      { heading: 'facts', text: mask('Meera Dasgupt sued.', map), ref: { kind: 'page', n: 1 }, quote: masked },
      { heading: 'order', text: 'Decreed.', ref: { kind: 'page', n: 1 }, quote: 'The suit is decreed with costs' },
      { heading: 'order', text: 'Allowed.', ref: { kind: 'page', n: 2 }, quote: 'The appeal is allowed in full' },
    ] })
    expect(r.points).toEqual([{ heading: 'facts', text: 'Meera Dasgupt sued.', ref: { kind: 'page', n: 1 },
      quote: 'Meera Dasgupt filed the suit for recovery' }])
    expect(r.notFound.map((p) => p.text)).toEqual(['Decreed.', 'Allowed.'])
    expect(r.unread).toEqual([{ kind: 'page', n: 2 }])
    expect(r.task).toBe('summary')
    expect(r.lookedAt).toBeNull()
  })
  it('puts a point with an unknown token apart, never among the good ones', () => {
    const r = checkPoints({ task: 'review', question: null, doc, map, lookedAt: null, points: [
      { heading: 'denied', text: '[[PARTY_9]] denies.', ref: { kind: 'page', n: 1 }, quote: masked }] })
    expect(r.points).toEqual([])
    expect(r.notFound).toHaveLength(1)
  })
})

describe('sanitizeReadings', () => {
  const good: ReadingRecord = { id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
    docHidden: [], followUps: { used: 1, limit: 15 }, results: [{ task: 'summary', question: null, points: [], notFound: [],
      unread: [{ kind: 'page', n: 2 }], lookedAt: null }] }
  it('keeps good records and drops damaged ones without throwing', () => {
    expect(sanitizeReadings([good, { id: 3 }, null, 'x', { ...good, results: 'no' }])).toEqual([good])
  })
  it('gives an empty list for anything that is not a list', () => {
    expect(sanitizeReadings(undefined)).toEqual([])
    expect(sanitizeReadings({})).toEqual([])
  })
  it('M1: a stop at the join (partsDone equal to of) survives the save round trip', () => {
    const join = { limit: 'hour_dollars', untilMs: null, partsDone: 5, of: 5 }
    const withStop = { ...good, results: [{ ...good.results[0], stopped: join }] }
    expect(sanitizeReadings([withStop])[0]?.results[0]?.stopped).toEqual(join)
    // More than of is still dropped.
    const over = { ...good, results: [{ ...good.results[0], stopped: { ...join, partsDone: 6 } }] }
    expect(sanitizeReadings([over])[0]?.results[0]?.stopped).toBeUndefined()
  })
  it('drops a damaged point inside a record but keeps the record', () => {
    const bad = { ...good, results: [{ ...good.results[0], points: [{ heading: 'facts' }] }] }
    expect(sanitizeReadings([bad])[0]?.results[0]?.points).toEqual([])
  })
})

describe('readingNoteText', () => {
  it('starts with the mark, names the pages not read and gives place and quote of every point', () => {
    const text = readingNoteText('judgment.pdf', { task: 'summary', question: null, lookedAt: null,
      unread: [{ kind: 'page', n: 2 }], notFound: [],
      points: [{ heading: 'order', text: 'Decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }] })
    expect(text.split('\n')[0]).toBe(READING_NOTE_MARK)
    expect(text).toContain('page 2')
    expect(text).toContain('page 3')
    expect(text).toContain('The suit is decreed with costs')
  })
})

describe('PLAN3 review: a join stop survives storage', () => {
  it('sanitizeReadings keeps a stopped result whose partsDone equals of', () => {
    const record = {
      id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf', createdAt: '2026-01-02T03:04:05.000Z',
      docHidden: [], followUps: { used: 0, limit: 15 },
      results: [{ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [],
        incomplete: true, stopped: { limit: 'day_dollars', untilMs: null, partsDone: 3, of: 3 } }],
    }
    const kept = sanitizeReadings([record])
    expect(kept[0]?.results[0]?.stopped).toEqual({ limit: 'day_dollars', untilMs: null, partsDone: 3, of: 3 })
    expect(kept[0]?.results[0]).toMatchObject({ incomplete: true })
  })
  it('drops a damaged stop (one part past the whole)', () => {
    const record = {
      id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf', createdAt: '2026-01-02T03:04:05.000Z',
      docHidden: [], followUps: { used: 0, limit: 15 },
      results: [{ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [],
        stopped: { limit: 'day_dollars', untilMs: null, partsDone: 4, of: 3 } }],
    }
    expect(sanitizeReadings([record])[0]?.results[0]?.stopped).toBeUndefined()
  })
})

describe('GX2: a result cut at the output limit keeps its mark in storage', () => {
  it('sanitizeReadings keeps incomplete: true on a result and adds none to an old one', () => {
    const good = {
      id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf', createdAt: '2026-01-02T03:04:05.000Z',
      docHidden: [], followUps: { used: 0, limit: 15 },
      results: [{ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [] }],
    }
    const cut = { ...good, results: [{ ...good.results[0], incomplete: true }] }
    const kept = sanitizeReadings([good, cut])
    expect(kept[0]).toEqual(good)
    expect(kept[1]).toMatchObject({ results: [{ incomplete: true }] })
  })
})
