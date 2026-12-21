// Piece q4-pdf-split: "One PDF per application" in the pure plan. A part carries the application it is filed in;
// a part that names none is filed in the petition, whose key is MAIN_PART_KEY. The default is still one PDF.
import { describe, expect, it } from 'vitest'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
import type { FilingRowInput, FilingSettings } from '@arzi/core/pdfJoinFormat'
import { DRAFT_FILING_KEY, MAIN_PART_KEY } from '@arzi/core/pdfJoinFormat'
import {
  bookmarksOf, defaultFilingSettings, parseFilingSettings, planFiling, readFilingSettings, withFilingSettings,
} from '@arzi/core/pdfJoinPlan'

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}

const body = (extra: Record<string, unknown> = {}): MatterBodyV1 =>
  ({ kind: 'arzi-matter', version: 1, templateId: 'test-only', annexures: [], sections: {},
    ...extra } as unknown as MatterBodyV1)

const annexure = (id: string, label: string, description: string, application?: string): Annexure =>
  ({ id, label, description, date: null, attached: true, scanned: false,
    ...(application === undefined ? {} : { application }) })

const main = (pages: number, bytes: number, application?: string): FilingRowInput =>
  ({ key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages, bytes,
    ...(application === undefined ? {} : { application }) })
const file = (id: string, pages: number, bytes: number, application?: string): FilingRowInput =>
  ({ key: id, kind: 'annexure', label: `Annexure ${id}`, title: `Paper ${id}`, annexureId: id, pages, bytes,
    ...(application === undefined ? {} : { application }) })

describe('the one PDF per application setting', () => {
  it('is off by default, so a new filing is still one PDF', () => {
    expect(defaultFilingSettings().onePerApplication).toBe(false)
    expect(defaultFilingSettings().oneFile).toBe(true)
  })

  it('reads back on, drops a bad value and keeps the other settings', () => {
    expect(parseFilingSettings({ ...DEFAULTS, onePerApplication: true }).settings.onePerApplication).toBe(true)
    const bad = parseFilingSettings({ ...DEFAULTS, onePerApplication: 'yes', bookmarks: false })
    expect(bad.settings.onePerApplication).toBe(false)
    expect(bad.settings.bookmarks).toBe(false)
    expect(bad.dropped).toBe(1)
  })

  it('is stored on the draft and read back, and stays out of a record of the defaults', () => {
    const written = withFilingSettings(body(), { ...DEFAULTS, onePerApplication: true })
    const record = (written as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>
    expect(record.onePerApplication).toBe(true)
    expect(readFilingSettings(written)).toEqual({ ...DEFAULTS, onePerApplication: true })
  })
})

describe('planFiling, the application of each part', () => {
  const annexures = [annexure('a1', 'Annexure A-1', 'Notice'), annexure('a2', 'Annexure A-2', 'Reply')]

  it('files main and every annexure in the petition when no application is named', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10), file('a2', 1, 10)], annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.application)).toEqual([MAIN_PART_KEY, MAIN_PART_KEY, MAIN_PART_KEY])
  })

  it('keeps the application a row names, and files an annexure without one with the main document', () => {
    const plan = planFiling([
      main(2, 10, 'stay'),
      file('a1', 1, 10, 'stay'),
      file('a2', 1, 10),
    ], annexures, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.application]))
      .toEqual([['main', 'stay'], ['a1', 'stay'], ['a2', 'stay']])
    expect(plan.unassigned).toEqual(['a2'])
    // The page each part starts on is still the page in the one joined filing the plan counts.
    expect(plan.rows.map((row) => row.firstPage)).toEqual([1, 3, 4])
  })

  it('treats a blank or damaged application name as the petition, never as a made-up group', () => {
    const rows = [
      main(1, 10, ''),
      file('a1', 1, 10, '   '),
      { ...file('a2', 1, 10), application: 7 } as unknown as FilingRowInput,
    ]
    const plan = planFiling(rows, annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.application)).toEqual([MAIN_PART_KEY, MAIN_PART_KEY, MAIN_PART_KEY])
  })

  it('keeps the bookmarks of the plan in filing order whichever application a part is in', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10, 'stay'), file('a2', 1, 10)], annexures, DEFAULTS)
    expect(bookmarksOf(plan).map((mark) => mark.page)).toEqual([1, 3, 4])
  })
})

describe('planFiling, annexures with no application of their own', () => {
  const annexures = [annexure('a1', 'Annexure A-1', 'Notice'), annexure('a2', 'Annexure A-2', 'Reply')]

  it('lists an annexure with no stored application as unassigned, and files it with the main document', () => {
    const plan = planFiling([main(2, 10, 'stay'), file('a1', 1, 10), file('a2', 1, 10, 'stay')], annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.application)).toEqual(['stay', 'stay', 'stay'])
    expect(plan.unassigned).toEqual(['a1'])
  })

  it('never makes a packet of annexures alone: an annexure filed in an application with no document goes to the main PDF', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10, 'stay'), file('a2', 1, 10)], annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.application)).toEqual([MAIN_PART_KEY, MAIN_PART_KEY, MAIN_PART_KEY])
    expect(plan.unassigned).toEqual(['a1', 'a2'])
  })

  it('does not list an annexure whose application is the main document\'s own', () => {
    const plan = planFiling([main(2, 10, 'stay'), file('a1', 1, 10, 'stay'), file('a2', 1, 10, 'stay')], annexures, DEFAULTS)
    expect(plan.unassigned).toEqual([])
  })
})
