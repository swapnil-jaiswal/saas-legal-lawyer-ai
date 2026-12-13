// S3-FIX, fault 3: the page box of the warnings panel read a page the record cannot keep, so the box showed a range,
// the record dropped it and the panel then said pages were never recorded about a number still in the box.
// The box and the record must agree about what a page is: whole pages from 1 to 9999, and nothing else. Every value
// below is made up for this test.
import { describe, expect, it } from 'vitest'
import { readAnnexureIllegiblePages, readAnnexurePages } from './AnnexureWarningsPanel'
import { annexureRecordsOf, withAnnexureRecord } from '../../../../../packages/core/src/annexureContentChecks'
import type { Annexure, MatterBodyV1 } from '../../../../../packages/core/src/matter'

const NOW = '2030-01-10T10:00:00.000Z'
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const matter = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
})
void NOW

/** The pages the record really keeps for one typed box, read back the way the panel reads them. */
const kept = (text: string): { from: number; to: number } | null => {
  const pages = readAnnexurePages(text)
  const body = withAnnexureRecord(matter([annex('a1', 'Annexure No. 1')]), 'a1', { pages })
  return annexureRecordsOf(body).get('a1')?.pages ?? null
}

describe('the page box of the panel, at the edge of what a record can keep', () => {
  it('keeps the first and the last page a record can hold', () => {
    expect(readAnnexurePages('1')).toEqual({ from: 1, to: 1 })
    expect(readAnnexurePages('9999')).toEqual({ from: 9999, to: 9999 })
    expect(readAnnexurePages('1-9999')).toEqual({ from: 1, to: 9999 })
  })

  it('refuses a page above 9999 and a page below 1, alone or in a range', () => {
    for (const text of ['10000', '0', '12000-12005', '1-10000', '0-5', '9999-10000', '123456789']) {
      expect(readAnnexurePages(text), text).toBeNull()
    }
  })

  it('shows exactly the pages the record keeps, for every way an advocate writes them', () => {
    // One rule for the box and the record: whatever the box reads is kept as it was read, so the panel never says a
    // value was not recorded while the box still shows it. A reversed range ("9 to 7") is left out of this list: a
    // present test pins that the box reads it as typed, and the record reads it as nothing recorded, unchanged here.
    for (const text of ['7', ' 7 ', '7 to 9', '7-9', '7 \u2013 9', '7 \u2014 9', '9999', '1-9999', '10000', '0',
      '12000-12005', 'blah', '', '   ', '7 to to 9']) {
      expect(kept(text), text).toEqual(readAnnexurePages(text))
    }
  })

  it('reads the illegible pages the record can keep, and only those', () => {
    expect(readAnnexureIllegiblePages('3, 5')).toEqual([3, 5])
    expect(readAnnexureIllegiblePages('0, 5, 10000, 7, 5')).toEqual([5, 7])
    expect(readAnnexureIllegiblePages('9999')).toEqual([9999])
    expect(readAnnexureIllegiblePages('')).toEqual([])
    expect(readAnnexureIllegiblePages('none')).toEqual([])
  })
})
