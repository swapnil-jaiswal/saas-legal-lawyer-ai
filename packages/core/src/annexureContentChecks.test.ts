// S3A-4-RECORDS. Fixed by this test: the details of an annexure live in the body key 'annexureRecords' (not on the
// row, which matterOps rebuilds), read tolerantly and written without touching anything else; a copy in another
// language without a translation is one warning, a true copy marking not recorded is one warning, every page the
// advocate recorded as illegible is one warning; and a detail no annexure records at all is ONE "not recorded" line for
// the draft, never one per annexure. Fails today: the stubs throw.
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
const rec = (over: Partial<AnnexureRecord>): AnnexureRecord =>
  ({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [], ...over })
const recordsOf = (entries: [string, Partial<AnnexureRecord>][]) => new Map(entries.map(([id, over]) => [id, rec(over)]))
const two = () => matter([annex('a1', L(1)), annex('a2', L(2))])
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)
const stored = (byId: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
  annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId }, ...over,
})

describe('annexureRecordsOf', () => {
  it('reads nothing recorded from a body that has no records at all', () => {
    const records = annexureRecordsOf(two())
    expect(records.size).toBe(0)
    expect(annexureRecordsOf(two()).get('a1')).toBeUndefined()
  })

  it('reads a stored record, and drops a damaged field on its own', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], stored({
      a1: { language: 'other', translation: true, trueCopy: 'yes please', pages: { from: 5, to: 2 }, illegiblePages: [3, 'x', 3, 5] },
    })) as MatterBodyV1)
    expect(records.get('a1')).toEqual({ language: 'other', translation: true, trueCopy: null, pages: null, illegiblePages: [3, 5] })
  })

  it('reads a damaged store as no records, and never throws', () => {
    expect(annexureRecordsOf(matter([annex('a1', L(1))], { annexureRecords: 'not an object' }) as MatterBodyV1).size).toBe(0)
    expect(annexureRecordsOf(matter([annex('a1', L(1))], stored({ a1: 7 })) as MatterBodyV1).size).toBe(0)
  })

  it('returns only the ids on the list, so a record of a removed annexure is ignored', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], stored({ a1: { trueCopy: true }, gone: { trueCopy: true } })) as MatterBodyV1)
    expect([...records.keys()]).toEqual(['a1'])
  })

  it('reads a range of pages that a whole number of pages allows', () => {
    const records = annexureRecordsOf(matter([annex('a1', L(1))], stored({ a1: { pages: { from: 4, to: 4 } } })) as MatterBodyV1)
    expect(records.get('a1')?.pages).toEqual({ from: 4, to: 4 })
  })
})

describe('withAnnexureRecord', () => {
  it('writes one field and keeps the rest, without changing the body it was given', () => {
    const before = matter([annex('a1', L(1))], stored({ a1: { language: 'other' } })) as MatterBodyV1
    const after = withAnnexureRecord(before, 'a1', { trueCopy: true })
    expect(annexureRecordsOf(after).get('a1')).toEqual({ language: 'other', translation: null, trueCopy: true, pages: null, illegiblePages: [] })
    expect(annexureRecordsOf(before).get('a1')?.trueCopy).toBeNull()
  })

  it('clears a field written as null', () => {
    const body = matter([annex('a1', L(1))], stored({ a1: { pages: { from: 1, to: 2 } } })) as MatterBodyV1
    const after = withAnnexureRecord(body, 'a1', { pages: null })
    expect(annexureRecordsOf(after).get('a1')?.pages).toBeNull()
  })

  it('keeps every other extension key of the body', () => {
    const body = matter([annex('a1', L(1))], { pageSettings: { kind: 'arzi-draft-page', version: 1 } }) as MatterBodyV1
    const after = withAnnexureRecord(body, 'a1', { translation: true }) as unknown as Record<string, unknown>
    expect(after.pageSettings).toEqual({ kind: 'arzi-draft-page', version: 1 })
  })

  it('replaces a damaged store instead of failing', () => {
    const body = matter([annex('a1', L(1))], { annexureRecords: 'not an object' }) as MatterBodyV1
    expect(annexureRecordsOf(withAnnexureRecord(body, 'a1', { trueCopy: true })).get('a1')?.trueCopy).toBe(true)
  })
})

describe('annexureContentWarnings', () => {
  it('warns about a copy in another language with no translation recorded', () => {
    const found = ofRule(annexureContentWarnings(two(), recordsOf([['a1', { language: 'other' }]])), 'translation_missing')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'warn', annexureId: 'a1',
      wordKey: 'annexure_rules.warn.translation_missing', params: { label: L(1) } })
  })

  it('says nothing about translation for an English copy, or for one with a translation recorded', () => {
    const records = recordsOf([['a1', { language: 'en' }], ['a2', { language: 'other', translation: true }]])
    expect(ofRule(annexureContentWarnings(two(), records), 'translation_missing')).toEqual([])
  })

  it('gives one not-recorded line per detail, not one per annexure', () => {
    const found = annexureContentWarnings(two(), new Map())
    expect(found).toHaveLength(2)
    expect(found.map((w) => [w.id, w.kind, w.key])).toEqual([
      ['translation_missing', 'not_recorded', 'translation_missing|-|'],
      ['true_copy_missing', 'not_recorded', 'true_copy_missing|-|'],
    ])
    expect(found[0]?.wordKey).toBe('annexure_rules.not_recorded.translation')
    expect(found[1]?.wordKey).toBe('annexure_rules.not_recorded.true_copy')
  })

  it('warns once per annexure whose true copy marking is not recorded, once another one records it', () => {
    const records = recordsOf([['a1', { trueCopy: true }], ['a2', { trueCopy: null }]])
    const found = ofRule(annexureContentWarnings(two(), records), 'true_copy_missing')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'warn', annexureId: 'a2',
      wordKey: 'annexure_rules.warn.true_copy_missing', params: { label: L(2) } })
  })

  it('warns for an annexure the advocate recorded as not marked', () => {
    const records = recordsOf([['a1', { trueCopy: false }]])
    expect(ofRule(annexureContentWarnings(two(), records), 'true_copy_missing').map((w) => w.annexureId)).toEqual(['a1'])
  })

  it('warns for every page recorded as illegible or missing, and for nothing stale', () => {
    const records = recordsOf([['a1', { illegiblePages: [3, 5] }]])
    const found = ofRule(annexureContentWarnings(two(), records), 'page_illegible')
    expect(found).toHaveLength(2)
    expect(found.map((w) => w.params)).toEqual([{ label: L(1), page: 3 }, { label: L(1), page: 5 }])
    expect(found.map((w) => w.key)).toEqual(['page_illegible|a1|3', 'page_illegible|a1|5'])
    expect(ofRule(annexureContentWarnings(two(), recordsOf([['a1', {}]])), 'page_illegible')).toEqual([])
  })

  it('is empty when every detail is recorded and nothing is wrong', () => {
    const records = recordsOf([['a1', { language: 'en', trueCopy: true }], ['a2', { language: 'en', trueCopy: true }]])
    expect(annexureContentWarnings(two(), records)).toEqual([])
  })
})
