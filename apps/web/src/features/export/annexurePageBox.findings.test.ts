// Y3A break pass: tests only. The page box of the warnings panel and the store it writes into must agree about the
// pages they can keep; the box already refuses what it cannot read, so it must not read a page the store throws away.
import { describe, expect, it } from 'vitest'
import { readAnnexurePages } from './AnnexureWarningsPanel'
import { annexureRecordsOf, withAnnexureRecord } from '../../../../../packages/core/src/annexureContentChecks'
import type { Annexure, MatterBodyV1 } from '../../../../../packages/core/src/matter'

const NOW = '2030-01-10T10:00:00.000Z'
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const body = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
void NOW

describe('the page box of the panel', () => {
  it('keeps a range the record can hold, and reads it back as it was typed', () => {
    // Input: "12-14" typed into the pages box. Expected: the range 12 to 14, kept by the record and read back whole.
    const pages = readAnnexurePages('12-14')
    expect(pages).toEqual({ from: 12, to: 14 })
    const stored = annexureRecordsOf(withAnnexureRecord(body([annex('a1', 'Annexure No. 1')]), 'a1', { pages }))
    expect(stored.get('a1')?.pages).toEqual({ from: 12, to: 14 })
  })

  it('refuses a page the record cannot keep, instead of losing it in silence', () => {
    // Input: "12000-12005" typed into the pages box. Result today: the box reads a range 12000 to 12005, the record
    // (annexureRuleFormat.ts, AnnexureRecord.pages and annexureContentChecks.readPage, 1..9999) keeps nothing, and the
    // panel then says "pages not recorded" about a number the advocate typed and can still see in the box. Expected:
    // a page the record cannot hold is not a range, the same way blank and reversed nonsense are not, so the box never
    // claims a value that is not kept.
    expect(readAnnexurePages('12000-12005')).toBeNull()
  })
})
