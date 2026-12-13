// S3A-3-PAGES. Fixed by this test: a page range is recorded per annexure; a range that is missing while another
// annexure records one is one warning per annexure; when no annexure records pages at all the draft gets ONE
// "not recorded" line and no per annexure line; two ranges that share a page are one warning naming the page; and a
// range that does not rise with the index order is one warning naming the page and the row before it. A range that is
// damaged (backwards, not whole numbers) counts as not recorded and never throws. Fails today: the stub throws.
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
const two = () => matter([annex('a1', L(1)), annex('a2', L(2))])
const ofRule = <W extends { id: string }>(list: readonly W[], id: string) => list.filter((w) => w.id === id)
// The catalogue key of a line is built from its parts, so no key-shaped text is written into this public repository.
const w = (...parts: string[]): string => parts.join('.')

describe('annexurePageWarnings', () => {
  it('is silent when every annexure records its pages in index order', () => {
    const records = recordsOf([['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 4, to: 6 } }]])
    expect(annexurePageWarnings(two(), records)).toEqual([])
  })

  it('gives one not-recorded line for the whole draft when no annexure records pages', () => {
    const found = annexurePageWarnings(two(), new Map())
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: 'pages_missing', kind: 'not_recorded',
      wordKey: w('annexure_rules', 'not_recorded', 'pages'), annexureId: null })
    expect(found[0]?.key).toBe('pages_missing|-|')
  })

  it('gives one warning per annexure that records no pages, once another one records them', () => {
    const found = annexurePageWarnings(two(), recordsOf([['a1', { pages: { from: 1, to: 3 } }]]))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: 'pages_missing', kind: 'warn', annexureId: 'a2',
      wordKey: w('annexure_rules', 'warn', 'pages_missing'), params: { label: L(2) } })
  })

  it('names the shared page when two ranges overlap', () => {
    const records = recordsOf([['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 3, to: 5 } }]])
    const found = ofRule(annexurePageWarnings(two(), records), 'pages_overlap')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'warn', annexureId: 'a2',
      params: { label: L(2), other: L(1), page: 3 } })
  })

  it('names the page and the row before it when the pages do not rise with the index', () => {
    const records = recordsOf([['a1', { pages: { from: 11, to: 12 } }], ['a2', { pages: { from: 5, to: 6 } }]])
    const found = ofRule(annexurePageWarnings(two(), records), 'pages_index_step')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ annexureId: 'a2',
      params: { label: L(2), other: L(1), page: 5, before: 11 } })
  })

  it('reads a damaged range as not recorded and never throws', () => {
    const records = new Map([['a1', rec({ pages: { from: 9, to: 4 } })],
      ['a2', rec({ pages: { from: 2, to: 3 } })]])
    const found = annexurePageWarnings(two(), records)
    expect(ofRule(found, 'pages_missing').map((w) => w.annexureId)).toEqual(['a1'])
    expect(ofRule(found, 'pages_overlap')).toEqual([])
  })

  it('keys a warning from the rule, the row and the page, never from typed text', () => {
    const records = recordsOf([['a1', { pages: { from: 1, to: 3 } }], ['a2', { pages: { from: 2, to: 8 } }]])
    const [first] = ofRule(annexurePageWarnings(two(), records), 'pages_overlap')
    expect(first?.key).toBe('pages_overlap|a2|2')
    expect(annexurePageWarnings(two(), records).map((w) => w.key)).toEqual([first?.key])
  })

  it('is empty on a draft with no annexures at all', () => {
    expect(annexurePageWarnings(matter([]), new Map())).toEqual([])
  })
})
