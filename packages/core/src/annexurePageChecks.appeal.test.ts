// The page numbers are recorded against the order the index prints: an appeal's ticked impugned order or decree
// stands first there, so a ticked annexure on pages 1-2 ahead of the rest is no step backwards.
import { describe, expect, it } from 'vitest'
import { annexurePageWarnings } from './annexurePageChecks'
import type { AnnexureRecord } from './annexureRuleFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const L = (n: number) => `Zq Exhibit Q${n}`
const annex = (id: string, label: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false, ...over })
const rec = (over: Partial<AnnexureRecord>): AnnexureRecord =>
  ({ language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [], ...over })
const recordsOf = (entries: [string, Partial<AnnexureRecord>][]) =>
  new Map(entries.map(([id, over]) => [id, rec(over)]))
const appeal = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docTypeId: 'first_appeal',
})

describe('annexurePageWarnings: the index order of an appeal', () => {
  it('does not call the ticked impugned order on pages 1-2 a step backwards', () => {
    const m = appeal([annex('a1', L(1)), annex('a2', L(2), { impugned: true })])
    const found = annexurePageWarnings(m, recordsOf([
      ['a2', { pages: { from: 1, to: 2 } }], ['a1', { pages: { from: 3, to: 4 } }]]))
    expect(found).toEqual([])
  })

  it('still warns when the ticked order is recorded after the annexure that follows it', () => {
    const m = appeal([annex('a1', L(1)), annex('a2', L(2), { impugned: true })])
    const found = annexurePageWarnings(m, recordsOf([
      ['a2', { pages: { from: 3, to: 4 } }], ['a1', { pages: { from: 1, to: 2 } }]]))
    expect(found.map((w) => w.id)).toEqual(['pages_index_step'])
    expect(found[0]?.annexureId).toBe('a1')
  })

  it('keeps the list order for a petition, where the tick is not read', () => {
    const m = { ...appeal([annex('a1', L(1)), annex('a2', L(2), { impugned: true })]), docTypeId: 'petition' as const }
    const found = annexurePageWarnings(m, recordsOf([
      ['a2', { pages: { from: 1, to: 2 } }], ['a1', { pages: { from: 3, to: 4 } }]]))
    expect(found.map((w) => w.id)).toEqual(['pages_index_step'])
  })
})
