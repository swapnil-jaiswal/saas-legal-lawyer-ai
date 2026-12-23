// A stored draft whose annexure list holds an entry that is not a row (null or a bare value) still meets every check
// without a throw: the damaged entry is dropped on its own and the rows beside it are read as before
// (annexureRuleFormat.ts, decisions 2 and 7). The number rules already guard this list; the page checks, the content
// checks, the records reader and checkAnnexures guard it the same way. Every name and document below is invented.
import { describe, expect, it } from 'vitest'
import { annexureContentWarnings, annexureRecordsOf } from './annexureContentChecks'
import { annexurePageWarnings } from './annexurePageChecks'
import { annexureWarnings } from './annexureRules'
import { annexureReferences, checkAnnexures } from './annexures'
import { defaultAnnexureRuleSettings } from './annexureRuleFormat'
import { COURT_TEMPLATE_DATA } from './templateData'
import { formatNumber } from './numbering'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: unknown): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [],
  annexures: annexures as Annexure[], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
const labelOf = (n: number): string => `Annexure No. ${String(n)}`

describe('an annexure list with a damaged entry', () => {
  it('gives no throw and no warning from the page, content and joined checks on a lone null row', () => {
    const m = matter([null])
    expect(() => annexurePageWarnings(m, new Map())).not.toThrow()
    expect(annexurePageWarnings(m, new Map())).toEqual([])
    expect(() => annexureContentWarnings(m, new Map())).not.toThrow()
    expect(annexureContentWarnings(m, new Map())).toEqual([])
    expect(() => annexureWarnings(m, tpl(), formatNumber, defaultAnnexureRuleSettings(), [])).not.toThrow()
    expect(annexureWarnings(m, tpl(), formatNumber, defaultAnnexureRuleSettings(), [])).toEqual([])
  })

  it('drops the damaged entry and keeps the warnings about the rows beside it', () => {
    const good = annex('a1', labelOf(1))
    const m = matter([null, good, 'damaged'])
    const records = new Map([['a1', { language: 'other' as const, translation: null, trueCopy: false, pages: null,
      illegiblePages: [2] }]])
    const content = annexureContentWarnings(m, records)
    expect(content.filter((w) => w.id === 'translation_missing').map((w) => w.annexureId)).toEqual(['a1'])
    expect(content.filter((w) => w.id === 'page_illegible').map((w) => w.key)).toEqual(['page_illegible|a1|2'])
    const pages = annexurePageWarnings(m, records)
    expect(pages.map((w) => [w.id, w.kind, w.annexureId])).toEqual([['pages_missing', 'not_recorded', null]])
  })

  it('reads the records of the good rows and never throws on the damaged ones', () => {
    const m = matter([null, annex('a1', labelOf(1))])
    const body = { ...m, annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId: { a1: { trueCopy: true } } } } as MatterBodyV1
    expect(() => annexureRecordsOf(body)).not.toThrow()
    expect(annexureRecordsOf(body).get('a1')?.trueCopy).toBe(true)
  })

  it('reads the references and checks the list of the good rows without a throw', () => {
    const m = matter([null, annex('a1', labelOf(1))])
    const body = { ...m, bareFacts: `A copy is ${labelOf(1)}.` } as MatterBodyV1
    expect(annexureReferences(body, labelOf).map((r) => [r.label, r.place])).toEqual([[labelOf(1), 'Bare facts, typed text']])
    const r = checkAnnexures(body, tpl(), formatNumber)
    expect(r.items.map((item) => [item.label, item.status])).toEqual([[labelOf(1), 'attached']])
    expect(r.complete).toBe(true)
  })
})
