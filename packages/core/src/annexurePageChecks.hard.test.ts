// S3A-3-PAGES, my own probes: the hard cases of the brief that the planner's test does not pin. Invented data only.
import { describe, expect, it } from 'vitest'
import { annexurePageWarnings } from './annexurePageChecks'
import type { AnnexureRecord } from './annexureRuleFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const rec = (over: Partial<AnnexureRecord>): AnnexureRecord =>
  ({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [], ...over })
const recordsOf = (entries: [string, Partial<AnnexureRecord>][]) =>
  new Map(entries.map(([id, over]) => [id, rec(over)]))
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)
const rows = (n: number) => matter(Array.from({ length: n }, (_, i) => annex(`a${i + 1}`, L(i + 1))))

describe('annexurePageWarnings, hard cases', () => {
  it('says nothing on one annexure whose pages are recorded', () => {
    const m = matter([annex('a1', L(1))])
    expect(annexurePageWarnings(m, recordsOf([['a1', { pages: { from: 1, to: 4 } }]]))).toEqual([])
  })

  it('gives the one draft line on one annexure with no pages, with empty params', () => {
    const found = annexurePageWarnings(matter([annex('a1', L(1))]), new Map())
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: 'pages_missing', kind: 'not_recorded', annexureId: null, params: {} })
  })

  it('is silent on thirty annexures that rise in order', () => {
    const m = rows(30)
    const records = new Map(m.annexures.map((a, i) => [a.id, rec({ pages: { from: i * 3 + 1, to: i * 3 + 3 } })]))
    expect(annexurePageWarnings(m, records)).toEqual([])
  })

  it('keeps every key of thirty warning rows unique', () => {
    const m = rows(30)
    const records = new Map(m.annexures.map((a) => [a.id, rec({ pages: { from: 1, to: 2 } })]))
    const found = annexurePageWarnings(m, records)
    const keys = found.map((w) => w.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('names the page when two rows record the same single page, and says the step too', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 5, to: 5 } }], ['a2', { pages: { from: 5, to: 5 } }]]))
    const overlap = ofRule(found, 'pages_overlap')
    expect(overlap).toHaveLength(1)
    expect(overlap[0]?.key).toBe('pages_overlap|a2|5')
    expect(overlap[0]?.params).toEqual({ label: L(2), other: L(1), page: 5 })
    const step = ofRule(found, 'pages_index_step')
    expect(step).toHaveLength(1)
    expect(step[0]?.key).toBe('pages_index_step|a2|5')
    expect(step[0]?.params).toEqual({ label: L(2), page: 5, before: 5, other: L(1) })
  })

  it('does not warn on a gap between ranges', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2))])
    expect(annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 7, to: 9 } }], ['a2', { pages: { from: 12, to: 14 } }]]))).toEqual([])
  })

  it('warns when a later range starts on the page the row before it ended on', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 3, to: 4 } }],
      ['a3', { pages: { from: 5, to: 6 } }]]))
    expect(ofRule(found, 'pages_overlap').map((w) => w.key)).toEqual(['pages_overlap|a2|3'])
    expect(ofRule(found, 'pages_index_step')).toEqual([])
  })

  it('accepts a range of one page and from = to = 1', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3))])
    expect(annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 1, to: 1 } }], ['a2', { pages: { from: 2, to: 2 } }],
      ['a3', { pages: { from: 3, to: 3 } }]]))).toEqual([])
  })

  it('reads every damaged range as not recorded and never throws', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3)), annex('a4', L(4))])
    const records = new Map([
      ['a1', rec({ pages: { from: 3.5, to: 4 } })],
      ['a2', rec({ pages: { from: 0, to: 4 } })],
      ['a3', rec({ pages: { from: 1, to: 100000 } })],
      ['a4', rec({ pages: { from: 5, to: 4 } })],
    ])
    const found = annexurePageWarnings(m, records)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: 'pages_missing', kind: 'not_recorded', annexureId: null })
  })

  it('reads one damaged range as not recorded beside a good one without a step from it', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 9, to: 4 } }]]))
    expect(found.map((w) => [w.id, w.annexureId])).toEqual([['pages_missing', 'a2']])
  })

  it('ignores a record for an id that is not on the list', () => {
    const m = matter([annex('a1', L(1))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 1, to: 2 } }], ['gone', { pages: { from: 50, to: 60 } }]]))
    expect(found).toEqual([])
  })

  it('reports the three rules in order, each in list order', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 4, to: 6 } }], ['a3', { pages: { from: 2, to: 5 } }]]))
    expect(found.map((w) => w.id)).toEqual(['pages_missing', 'pages_overlap', 'pages_index_step'])
    expect(found.map((w) => w.annexureId)).toEqual(['a2', 'a3', 'a3'])
  })

  it('keeps typed text out of the dismissal key', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 1, to: 2 } }]]))
    expect(found.every((w) => !w.key.includes('Zq'))).toBe(true)
  })

  it('skips a row without pages when walking the step, and does not move the row before', () => {
    const m = matter([annex('a1', L(1)), annex('a2', L(2)), annex('a3', L(3))])
    const found = annexurePageWarnings(m, recordsOf([
      ['a1', { pages: { from: 10, to: 12 } }], ['a3', { pages: { from: 2, to: 3 } }]]))
    expect(ofRule(found, 'pages_index_step')).toHaveLength(1)
    expect(ofRule(found, 'pages_index_step')[0]).toMatchObject({ annexureId: 'a3', params: { other: L(1), page: 2, before: 10 } })
    expect(ofRule(found, 'pages_missing').map((w) => w.annexureId)).toEqual(['a2'])
  })
})
