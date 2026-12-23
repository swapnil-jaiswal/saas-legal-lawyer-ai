// F1 review H1: a row carried from an earlier paper waits for confirmation again, even when the advocate typed it in
// the source. Invented data only.
import { describe, expect, it } from 'vitest'
import type { ChronologyEntry, MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { chronologyPrints, printedChronology, unconfirmedChronology } from './printedTexts'

const row = (over: Partial<ChronologyEntry> = {}): ChronologyEntry => ({
  id: 'c1', date: null, dateText: '9 January 2031', event: 'The shop was sealed.', factIds: [], annexureId: null,
  quote: null, status: 'proposed', ...over,
})
const matter = (chronology: ChronologyEntry[]): MatterBodyV1 => ({ ...emptyMatter(), chronology })

describe('chronologyPrints: carried rows wait for confirmation', () => {
  it('holds back a carried proposed row the advocate typed in the source', () => {
    const carried = row({ carriedFrom: 'earlier_paper' })
    expect(chronologyPrints(carried)).toBe(false)
    expect(printedChronology(matter([carried]))).toEqual([])
    expect(unconfirmedChronology(matter([carried]))).toEqual([carried])
  })

  it('prints a carried row once the advocate confirms it again', () => {
    const confirmed = row({ status: 'confirmed', carriedFrom: 'earlier_paper' })
    expect(chronologyPrints(confirmed)).toBe(true)
    expect(printedChronology(matter([confirmed]))).toEqual([confirmed])
    expect(unconfirmedChronology(matter([confirmed]))).toEqual([])
  })

  it('holds back a carried model row empty of a quote too', () => {
    expect(chronologyPrints(row({ carriedFrom: 'earlier_paper', proposedBy: 'model' }))).toBe(false)
  })

  it('behaves as before for an old proposed row without carriedFrom', () => {
    const old = row()
    expect(chronologyPrints(old)).toBe(true)
    expect(printedChronology(matter([old]))).toEqual([old])
    expect(unconfirmedChronology(matter([old]))).toEqual([])
  })

  it('still holds back a model row without carriedFrom, and prints a typed row with a status', () => {
    expect(chronologyPrints(row({ proposedBy: 'model' }))).toBe(false)
    expect(chronologyPrints(row({ quote: 'An invented passage.' }))).toBe(false)
    expect(chronologyPrints(row({ status: 'confirmed' }))).toBe(true)
  })
})
