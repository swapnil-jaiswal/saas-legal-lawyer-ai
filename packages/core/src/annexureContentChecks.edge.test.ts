// S3A-4-RECORDS, beyond the planner's test: damaged stores, hostile values, a record of an id no longer on the list,
// two writes in a row, a prototype name and a body of 200 annexures. Each one asserts what the brief's hard cases say.
import { describe, expect, it } from 'vitest'
import { annexureContentWarnings, annexureRecordsOf, withAnnexureRecord } from './annexureContentChecks'
import type { AnnexureRecord } from './annexureRuleFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[], over: Record<string, unknown> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const store = (byId: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
  annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId }, ...over,
})
const raw = (m: MatterBodyV1): Record<string, unknown> => m as unknown as Record<string, unknown>
const byIdOf = (m: MatterBodyV1): Record<string, unknown> =>
  (raw(m).annexureRecords as Record<string, unknown>).byId as Record<string, unknown>
const result = (m: MatterBodyV1): AnnexureRecord | undefined => annexureRecordsOf(m).get('a1')

describe('a damaged store is no records, never a throw', () => {
  it('drops the whole store when byId is an array', () => {
    expect(annexureRecordsOf(matter([annex('a1', L(1))], store([] as unknown as Record<string, unknown>))).size).toBe(0)
  })

  // Corrected by S3-FIX: the contract (annexureRuleFormat.ts, decisions 2 and 7) says a damaged entry is dropped on
  // its own and the rest is kept, so this store must read as a1's record and no a2 record - never as nothing at all.
  // What this case has always guarded (nothing is thrown, the bad entry is never read) stands unchanged.
  it('drops the record that is null on its own, and keeps the rest', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], store({ a1: { trueCopy: true }, a2: null })))
    expect(records.size).toBe(1)
    expect(records.has('a2')).toBe(false)
    expect(records.get('a1')?.trueCopy).toBe(true)
  })

  it('drops the whole store on a kind or a version that does not match', () => {
    const body = (kind: string, version: number) =>
      matter([annex('a1', L(1))], { annexureRecords: { kind, version, byId: { a1: { trueCopy: true } } } })
    expect(annexureRecordsOf(body('arzi-annexure-records', 2)).size).toBe(0)
    expect(annexureRecordsOf(body('arzi-draft-page', 1)).size).toBe(0)
  })

  it('keeps the readable fields of a record whose other fields are hostile', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], store({
      a1: { language: 1, translation: 'true', trueCopy: 1, pages: 'p', illegiblePages: 'p' },
    })))
    expect(records.get('a1')).toEqual({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [] })
  })

  it('drops a page number outside 1..9999 and keeps the rest, ascending and without repeats', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], store({
      a1: { illegiblePages: [0, -3, 4, 4, 10000, 2.5, 9] },
    })))
    expect(records.get('a1')?.illegiblePages).toEqual([4, 9])
  })

  it('reads no page range backwards, from a string, or out of range', () => {
    const pages = (value: unknown) => annexureRecordsOf(matter([annex('a1', L(1))], store({ a1: { pages: value } })))
    expect(pages({ from: 5, to: 2 }).get('a1')?.pages).toBeNull()
    expect(pages({ from: '5', to: 7 }).get('a1')?.pages).toBeNull()
    expect(pages({ from: 0, to: 7 }).get('a1')?.pages).toBeNull()
    expect(pages({ from: 1, to: 9999, extra: 'x' }).get('a1')?.pages).toEqual({ from: 1, to: 9999 })
  })
})

describe('a write keeps everything it does not change', () => {
  it('leaves the body it was given exactly as it was, nested store included', () => {
    const before = matter([annex('a1', L(1))], store({ a1: { language: 'other' } }))
    const snapshot = JSON.stringify(before)
    withAnnexureRecord(before, 'a1', { trueCopy: true })
    withAnnexureRecord(before, 'a9', { language: 'en' })
    expect(JSON.stringify(before)).toBe(snapshot)
  })

  it('keeps a record of an id no longer on the list, and reads it nowhere', () => {
    const body = matter([annex('a1', L(1))], store({ gone: { language: 'other', trueCopy: true } }))
    const after = withAnnexureRecord(body, 'a1', { trueCopy: true })
    const kept = byIdOf(after)
    expect(Object.keys(kept).sort()).toEqual(['a1', 'gone'])
    expect(annexureRecordsOf(after).has('gone')).toBe(false)
  })

  it('applies a second write over the first', () => {
    const once = withAnnexureRecord(matter([annex('a1', L(1))]), 'a1', { language: 'other' })
    const twice = withAnnexureRecord(once, 'a1', { translation: true })
    expect(result(twice)).toEqual({ language: 'other', translation: true, trueCopy: null, pages: null, illegiblePages: [] })
  })

  it('writes a damaged patch value as nothing recorded instead of storing it', () => {
    const after = withAnnexureRecord(matter([annex('a1', L(1))]), 'a1', {
      language: 'xx' as unknown as 'en', pages: { from: 9, to: 1 },
    })
    expect(result(after)).toEqual({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [] })
  })

  it('stores __proto__ as a plain own key and never as a prototype', () => {
    const after = withAnnexureRecord(matter([annex('a1', L(1))]), '__proto__', { trueCopy: true })
    const byId = byIdOf(after)
    expect(Object.prototype.hasOwnProperty.call(byId, '__proto__')).toBe(true)
    expect(raw(after).kind).toBe('matter')
    expect(({} as Record<string, unknown>).trueCopy).toBeUndefined()
    expect(JSON.parse(JSON.stringify(after))).toMatchObject({ kind: 'matter', version: 1 })
  })

  it('clears a field the caller passes as undefined', () => {
    const body = withAnnexureRecord(matter([annex('a1', L(1))]), 'a1', { trueCopy: true, pages: { from: 1, to: 3 } })
    const after = withAnnexureRecord(body, 'a1', { pages: undefined })
    expect(result(after)?.pages).toBeNull()
    expect(result(after)?.trueCopy).toBe(true)
  })

  it('replaces a store whose byId is an array, and keeps the one id written', () => {
    const body = matter([annex('a1', L(1))], { annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId: [] } })
    const after = withAnnexureRecord(body, 'a1', { trueCopy: true })
    expect(Object.keys(byIdOf(after))).toEqual(['a1'])
  })

  it('survives a save and a reload: the written store reads back the same', () => {
    const after = withAnnexureRecord(matter([annex('a1', L(1))]), 'a1',
      { language: 'other', trueCopy: false, illegiblePages: [7, 2, 7] })
    const reloaded = JSON.parse(JSON.stringify(after)) as MatterBodyV1
    expect(annexureRecordsOf(reloaded).get('a1')).toEqual({
      language: 'other', translation: null, trueCopy: false, pages: null, illegiblePages: [2, 7],
    })
  })
})

describe('a read leaves the body alone', () => {
  it('does not change the body it reads, twice in a row', () => {
    const body = matter([annex('a1', L(1))], store({ a1: { language: 'other', illegiblePages: [5, 3] } }))
    const snapshot = JSON.stringify(body)
    const first = annexureRecordsOf(body)
    const second = annexureRecordsOf(body)
    expect(JSON.stringify(body)).toBe(snapshot)
    expect([...first.keys()]).toEqual([...second.keys()])
    expect(first.get('a1')?.illegiblePages).toEqual([3, 5])
    expect(second.get('a1')?.illegiblePages).not.toBe(first.get('a1')?.illegiblePages)
  })

  it('reads a __proto__ key that a saved body carries as its own record', () => {
    const saved = JSON.parse(JSON.stringify({ annexureRecords: { kind: 'arzi-annexure-records', version: 1,
      byId: { ['__proto__']: { trueCopy: true } } } })) as Record<string, unknown>
    const body = matter([annex('__proto__', L(1))], saved)
    expect(annexureRecordsOf(body).get('__proto__')?.trueCopy).toBe(true)
    expect(({} as Record<string, unknown>).trueCopy).toBeUndefined()
  })
})

describe('the three checks on a body they were not written for', () => {
  it('shows exactly two lines for 200 annexures and no store', () => {
    const many = Array.from({ length: 200 }, (_, i) => annex(`a${i + 1}`, L(i + 1)))
    const started = Date.now()
    const found = annexureContentWarnings(matter(many), new Map())
    expect(found.map((w) => w.key)).toEqual(['translation_missing|-|', 'true_copy_missing|-|'])
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('warns for a copy in another language the advocate recorded as not translated', () => {
    const records = new Map([['a1', { language: 'other' as const, translation: false, trueCopy: null,
      pages: null, illegiblePages: [] }]])
    const found = annexureContentWarnings(matter([annex('a1', L(1))]), records)
    expect(found.filter((w) => w.id === 'translation_missing').map((w) => w.key)).toEqual(['translation_missing|a1|'])
  })

  it('does not warn about translation for a row that records nothing once another row does', () => {
    const records = new Map([
      ['a1', { language: 'en' as const, translation: null, trueCopy: null, pages: null, illegiblePages: [] }],
      ['a2', { language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [] }],
    ])
    const found = annexureContentWarnings(matter([annex('a1', L(1)), annex('a2', L(2))]), records)
    expect(found.filter((w) => w.id === 'translation_missing')).toEqual([])
  })

  it('warns about a true copy for a row recorded as not marked even when no row is marked', () => {
    const records = new Map([['a1', { language: null, translation: null, trueCopy: false, pages: null, illegiblePages: [] }]])
    const found = annexureContentWarnings(matter([annex('a1', L(1)), annex('a2', L(2))]), records)
    expect(found.filter((w) => w.id === 'true_copy_missing').map((w) => w.annexureId)).toEqual(['a1'])
  })

  it('gives every illegible page its own key, in list order', () => {
    const records = new Map([
      ['a1', { language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [9, 2] }],
      ['a2', { language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [4] }],
    ])
    const found = annexureContentWarnings(matter([annex('a1', L(1)), annex('a2', L(2))]), records)
    expect(found.filter((w) => w.id === 'page_illegible').map((w) => w.key))
      .toEqual(['page_illegible|a1|9', 'page_illegible|a1|2', 'page_illegible|a2|4'])
  })

  it('says nothing about an empty list', () => {
    expect(annexureContentWarnings(matter([]), new Map())).toEqual([])
  })

  it('passes a label through untouched, whatever it holds', () => {
    const odd = '  Zq  Exhibit No. ४ / draft  '
    const records = new Map([['a1', { language: 'other' as const, translation: null, trueCopy: null,
      pages: null, illegiblePages: [] }]])
    const found = annexureContentWarnings(matter([annex('a1', odd)]), records)
    expect(found[0]?.params).toEqual({ label: odd })
  })

  it('ignores a record of an id that is not on the list', () => {
    const records = new Map([['gone', { language: 'other' as const, translation: null, trueCopy: null,
      pages: null, illegiblePages: [3] }]])
    expect(annexureContentWarnings(matter([annex('a1', L(1))]), records).map((w) => w.key))
      .toEqual(['translation_missing|-|', 'true_copy_missing|-|'])
  })
})
