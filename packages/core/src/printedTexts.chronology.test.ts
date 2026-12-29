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

describe('chronologyPrints: a row with no date and no text', () => {
  const empty = row({ date: null, dateText: '', event: '', status: 'proposed' })

  it('prints nowhere and counts nowhere, alone or beside another row', () => {
    expect(chronologyPrints(empty)).toBe(false)
    expect(printedChronology(matter([empty]))).toEqual([])
    expect(unconfirmedChronology(matter([empty]))).toEqual([])
  })

  it('keeps behaving as before for a row with only a date or only text', () => {
    expect(chronologyPrints({ ...empty, date: '2031-01-09' })).toBe(true)
    expect(chronologyPrints({ ...empty, dateText: '9 January 2031' })).toBe(true)
    expect(chronologyPrints({ ...empty, event: 'An invented event.' })).toBe(true)
  })

  it('counts a proposed row with only a chosen date as waiting for confirmation', () => {
    const dated = row({ date: '2031-01-09', dateText: '', event: '', status: 'proposed', proposedBy: 'model' })
    expect(chronologyPrints(dated)).toBe(false)
    expect(printedChronology(matter([dated]))).toEqual([])
    expect(unconfirmedChronology(matter([dated]))).toEqual([dated])
    expect(chronologyPrints({ ...dated, status: 'confirmed' })).toBe(true)
    expect(unconfirmedChronology(matter([{ ...dated, status: 'confirmed' }]))).toEqual([])
  })

  it('counts an empty row nowhere even when a model proposed it', () => {
    const modelEmpty = row({ dateText: '', event: '', proposedBy: 'model' })
    expect(unconfirmedChronology(matter([modelEmpty]))).toEqual([])
  })
})
