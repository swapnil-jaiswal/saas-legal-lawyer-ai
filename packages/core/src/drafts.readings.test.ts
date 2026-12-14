// S1-11 WIRING: the readings a draft body carries, read back from storage. Two promises: a damaged entry is dropped
// and the draft still opens, and a draft with no reading writes exactly the bytes it wrote before the field existed.
import { describe, expect, it } from 'vitest'
import { readingsOf, withReadings } from './drafts'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import type { ReadingRecord, ReadingResult } from './reading/contract'

const NOW = '2026-01-02T03:04:05.000Z'
const ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'

const result = (): ReadingResult => ({
  task: 'summary', question: null, unread: [], lookedAt: null, notFound: [],
  points: [{ heading: 'facts', ref: { kind: 'page', n: 1 }, text: 'The suit was filed.', quote: 'the suit was filed' }],
})

const record = (o: Partial<ReadingRecord> = {}): ReadingRecord => ({
  id: ID, name: 'judgment.pdf', createdAt: NOW, docHidden: [], results: [result()],
  followUps: { used: 0, limit: 10 }, ...o,
})

const body = (o: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...o })

describe('readingsOf, a stored readings field', () => {
  it('gives an empty list for a body that has none, and never throws', () => {
    expect(readingsOf(body())).toEqual([])
    expect(readingsOf({ readings: undefined })).toEqual([])
    expect(readingsOf({ readings: 'not a list' })).toEqual([])
    expect(readingsOf({ readings: {} })).toEqual([])
    expect(readingsOf({ readings: null })).toEqual([])
  })

  it('keeps a good entry exactly as it was stored', () => {
    const good = record()
    expect(readingsOf({ readings: [good] })).toEqual([good])
  })

  it('drops every damaged entry and keeps the good ones, so the draft still opens', () => {
    const good = record()
    const stored = [null, 'x', 7, { ...good, id: 'not-a-uuid' }, { ...good, results: 'no' }, good, { ...good, id: 3 }]
    expect(readingsOf({ readings: stored })).toEqual([good])
  })

  it('a damaged list of one entry means a draft with no readings, never a failed open', () => {
    expect(readingsOf({ readings: [{ id: 3, name: 4 }] })).toEqual([])
  })
})

describe('withReadings, the body that is saved', () => {
  it('a body with no reading saves exactly the bytes it saved before the field existed', () => {
    const plain = body({ bareFacts: 'A fact the advocate typed.' })
    const saved = withReadings(plain, [])
    expect(JSON.stringify(saved)).toBe(JSON.stringify(plain))
    expect('readings' in saved).toBe(false)
  })

  it('a body that held a reading and loses it goes back to those same bytes', () => {
    const plain = body()
    const emptied = withReadings(withReadings(plain, [record()]), [])
    expect(JSON.stringify(emptied)).toBe(JSON.stringify(plain))
  })

  it('a body with a reading carries it, and the caller keeps its own list', () => {
    const list = [record()]
    const saved = withReadings(body(), list)
    expect(saved.readings).toEqual(list)
    expect(saved.readings).not.toBe(list)
    saved.readings?.push(record({ id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' }))
    expect(list).toHaveLength(1)
  })

  it('never changes the body it was given', () => {
    const plain = body({ bareFacts: 'kept' })
    const before = JSON.stringify(plain)
    withReadings(plain, [record()])
    expect(JSON.stringify(plain)).toBe(before)
  })

  it('replaces a stored list rather than adding to it, so a dropped entry never comes back', () => {
    const kept = record()
    const next = withReadings({ ...body(), readings: [record({ id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })] }, [kept])
    expect(next.readings).toEqual([kept])
  })
})
