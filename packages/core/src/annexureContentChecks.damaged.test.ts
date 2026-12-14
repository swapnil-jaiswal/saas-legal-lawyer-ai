// S3-FIX, fault 1: one damaged record must not throw away every record of the draft. annexureRecordsOf used to read a
// store as untrustworthy as a whole as soon as one entry was of the wrong type, so an ordinary draft whose store held
// one bad entry (a hand-edited backup, a partial sync) read as "nothing recorded": the panel claimed pages, language
// and the true copy were never recorded, and the page rules went silent on facts the advocate did enter.
// The contract is annexureRuleFormat.ts, decisions 2 and 7: a damaged entry is dropped on its own and the rest is kept,
// nothing throws. Every name and document below is invented.
import { describe, expect, it } from 'vitest'
import { annexureContentWarnings, annexureRecordsOf, withAnnexureRecord } from './annexureContentChecks'
import { annexurePageWarnings } from './annexurePageChecks'
import { defaultAnnexureRuleSettings } from './annexureRuleFormat'
import type { AnnexureRecord } from './annexureRuleFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[], over: Record<string, unknown> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const store = (byId: Record<string, unknown>) => ({ annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId } })
const RECORDED: AnnexureRecord = { language: 'en', translation: null, trueCopy: true, pages: { from: 1, to: 2 },
  illegiblePages: [] }

describe('one damaged record in the store', () => {
  it('is dropped on its own, whatever the wrong type is, and every good record is kept', () => {
    const body = matter([annex('a1', 'Annexure No. 1'), annex('a2', 'Annexure No. 2'), annex('a3', 'Annexure No. 3'), annex('a4', 'Annexure No. 4')],
      store({
        a1: { language: 'en', trueCopy: true, pages: { from: 1, to: 2 } },
        a2: 'damaged',
        a3: 17,
        a4: { language: 'other', pages: { from: 3, to: 4 } },
      }))
    const records = annexureRecordsOf(body)
    expect([...records.keys()]).toEqual(['a1', 'a4'])
    expect(records.get('a1')).toEqual(RECORDED)
    expect(records.get('a4')?.language).toBe('other')
  })

  it('is dropped when it is null, an array or a string, and nothing throws', () => {
    for (const bad of [null, [], 'damaged', 0, true] as const) {
      const body = matter([annex('a1', 'Annexure No. 1')], store({ a1: { language: 'en' }, a2: bad }))
      const records = annexureRecordsOf(body)
      expect(records.get('a1'), String(bad)).toEqual({ language: 'en', translation: null, trueCopy: null, pages: null,
        illegiblePages: [] })
    }
  })

  it('leaves the body it read untouched, damaged entry included', () => {
    const body = matter([annex('a1', 'Annexure No. 1')], store({ a1: { language: 'en' }, a2: 'damaged' }))
    const before = JSON.stringify(body)
    annexureRecordsOf(body)
    expect(JSON.stringify(body)).toBe(before)
  })

  it('keeps the good entries of a damaged store on the next write and stores the new one', () => {
    const body = matter([annex('a1', 'Annexure No. 1'), annex('a2', 'Annexure No. 2')],
      store({ a1: { language: 'en', pages: { from: 1, to: 2 } }, a2: 'damaged' }))
    const after = withAnnexureRecord(body, 'a2', { trueCopy: true })
    const records = annexureRecordsOf(after)
    expect(records.get('a1')?.pages).toEqual({ from: 1, to: 2 })
    expect(records.get('a2')?.trueCopy).toBe(true)
  })

  it('does not bring back the three "not recorded" lines on a draft that recorded them', () => {
    // The effect the advocate would meet: the store holds one bad entry beside the good ones, and the check must speak
    // about the details that really are missing (nothing) instead of claiming nothing was ever recorded.
    const body = matter([annex('a1', 'Annexure No. 1'), annex('a2', 'Annexure No. 2')], {
      ...store({
        a1: { language: 'en', trueCopy: true, pages: { from: 1, to: 2 } },
        a2: { language: 'en', trueCopy: true, pages: { from: 3, to: 4 } },
        gone: 'damaged',
      }),
      annexureDismissed: [],
    })
    const records = annexureRecordsOf(body)
    const found = annexureContentWarnings(body, records)
    expect(found.filter((warning) => warning.kind === 'not_recorded')).toEqual([])
    expect(found).toEqual([])
    expect(annexurePageWarnings(body, records)).toEqual([])
    expect(defaultAnnexureRuleSettings().length).toBeGreaterThan(0)
    expect(NOW).toContain('2030')
  })
})

describe('a body handed in without a list of annexures', () => {
  it('reads as a draft with no rows in the page checks, and throws nothing', () => {
    // parseMatterBody always builds the array; a caller that skips it must not meet a throw (the number checks carry
    // the same guard).
    const noList = { ...matter([]), annexures: undefined } as unknown as MatterBodyV1
    expect(() => annexurePageWarnings(noList, new Map())).not.toThrow()
    expect(annexurePageWarnings(noList, new Map())).toEqual([])
    expect(annexureContentWarnings(noList, new Map())).toEqual([])
    expect(annexureRecordsOf(noList).size).toBe(0)
  })
})
