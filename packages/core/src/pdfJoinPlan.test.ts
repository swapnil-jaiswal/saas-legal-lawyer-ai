// Expects pdfJoinPlan.ts: defaultFilingSettings, parseFilingSettings, readFilingSettings, withFilingSettings,
// planFiling, moveFilingPart, printedNumber, bookmarksOf, typed by pdfJoinFormat.ts. Pure functions, no files.
// Values are exact: a page number, an order and a dropped count are the whole contract.
import { describe, expect, it } from 'vitest'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
import type { FilingPlan, FilingRowInput, FilingSettings } from '@arzi/core/pdfJoinFormat'
import { DRAFT_FILING_KEY } from '@arzi/core/pdfJoinFormat'
import {
  bookmarksOf, defaultFilingSettings, moveFilingPart, parseFilingSettings, planFiling, printedNumber,
  readFilingSettings, withFilingSettings,
} from '@arzi/core/pdfJoinPlan'

const body = (extra: Record<string, unknown> = {}): MatterBodyV1 =>
  ({ kind: 'arzi-matter', version: 1, templateId: 'test-only', annexures: [], sections: {}, ...extra } as unknown as MatterBodyV1)

const annexure = (id: string, label: string, description: string, extra: Partial<Annexure> = {}): Annexure =>
  ({ id, label, description, date: null, attached: true, scanned: false, ...extra })

const main = (pages: number, bytes: number): FilingRowInput =>
  ({ key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages, bytes })
const file = (id: string, pages: number, bytes: number, label = `Annexure ${id.toUpperCase()}`): FilingRowInput =>
  ({ key: id, kind: 'annexure', label, title: `Notice to Zorvan Quillfeather ${id}`, annexureId: id, pages, bytes })

// The defaults, written out: the screen starts here and a fresh draft stores nothing.
const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

describe('defaultFilingSettings', () => {
  it('is the one set of defaults, page numbers on and no size limit', () => {
    expect(defaultFilingSettings()).toEqual(DEFAULTS)
  })

  it('gives a new object every time, so a caller cannot change the defaults', () => {
    const first = defaultFilingSettings()
    ;(first.order as string[]).push('a1')
    expect(defaultFilingSettings().order).toEqual([])
  })
})

describe('parseFilingSettings', () => {
  it('reads back what it wrote, with nothing dropped', () => {
    expect(parseFilingSettings(DEFAULTS)).toEqual({ settings: DEFAULTS, dropped: 0 })
  })

  it('gives the defaults for anything that is not a record of this kind, and never throws', () => {
    for (const raw of [null, undefined, 7, 'pdf-filing', [], { kind: 'other', version: 1 },
      { kind: 'arzi-pdf-filing', version: 2 }]) {
      expect(parseFilingSettings(raw)).toEqual({ settings: DEFAULTS, dropped: 0 })
    }
  })

  it('drops bad values one by one and keeps the rest', () => {
    const raw = {
      kind: 'arzi-pdf-filing', version: 1,
      order: ['a1', 7, 'a1', '__proto__', 'a2'],
      oneFile: 'yes', bookmarks: false, pageNumbers: 1, numberPlace: 'middle',
      numberStart: 3.5, labelAnnexures: true, checkPaper: false, sizeLimitMb: 0,
    }
    // Dropped: three order entries, oneFile, pageNumbers, numberPlace, numberStart, sizeLimitMb.
    expect(parseFilingSettings(raw)).toEqual({
      settings: { ...DEFAULTS, order: ['a1', 'a2'], bookmarks: false, checkPaper: false },
      dropped: 8,
    })
  })

  it('drops an order longer than the bound instead of refusing the whole record', () => {
    const order = Array.from({ length: 205 }, (_, at) => `a${at + 1}`)
    const parsed = parseFilingSettings({ ...DEFAULTS, order })
    expect(parsed.settings.order).toHaveLength(200)
    expect(parsed.dropped).toBe(5)
  })

  it('keeps a size limit inside the range and drops one outside it', () => {
    expect(parseFilingSettings({ ...DEFAULTS, sizeLimitMb: 10 }).settings.sizeLimitMb).toBe(10)
    expect(parseFilingSettings({ ...DEFAULTS, sizeLimitMb: 501 }).settings.sizeLimitMb).toBeNull()
  })

  it('keeps added application papers, dropping unknown or damaged entries one by one', () => {
    const kept = parseFilingSettings({ ...DEFAULTS, paperApplications: ['stay', 'misc_application'] })
    expect(kept.settings.paperApplications).toEqual(['stay', 'misc_application'])
    expect(kept.dropped).toBe(0)
    const damaged = parseFilingSettings({ ...DEFAULTS, paperApplications: ['stay', 'future_type', 7, 'stay', '', '__proto__'] })
    expect(damaged.settings.paperApplications).toEqual(['stay'])
    expect(damaged.dropped).toBe(5)
    expect(parseFilingSettings({ ...DEFAULTS, paperApplications: 'stay' }).settings.paperApplications).toBeUndefined()
    expect(parseFilingSettings({ ...DEFAULTS, paperApplications: 'stay' }).dropped).toBe(1)
  })

  it('loads an old saved record with no added papers and stores added papers only when present', () => {
    expect(parseFilingSettings(DEFAULTS).settings.paperApplications).toBeUndefined()
    const stored = withFilingSettings(body(), { ...DEFAULTS, paperApplications: ['stay'] })
    const record = (stored as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>
    expect(record.paperApplications).toEqual(['stay'])
    expect(readFilingSettings(stored)).toEqual({ ...DEFAULTS, paperApplications: ['stay'] })
  })
})

describe('readFilingSettings and withFilingSettings', () => {
  it('reads null from a draft that never used this, and from a damaged record', () => {
    expect(readFilingSettings(body())).toBeNull()
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: 'v1' }))).toBeNull()
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: { kind: 'x', version: 1 } }))).toBeNull()
  })

  it('reads the record a draft holds, with its damaged values dropped', () => {
    const held = { ...DEFAULTS, order: ['a2', 'a1'], sizeLimitMb: 'ten' }
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: held }))).toEqual({ ...DEFAULTS, order: ['a2', 'a1'] })
  })

  it('removes the key when the settings go back to nothing, and keeps every other field', () => {
    const withSettings = withFilingSettings(body({ facts: 'kept' }), DEFAULTS)
    const cleared = withFilingSettings(withSettings, null)
    expect(Object.prototype.hasOwnProperty.call(cleared, DRAFT_FILING_KEY)).toBe(false)
    expect((cleared as unknown as Record<string, unknown>).facts).toBe('kept')
  })

  it('stores a copy of the contract keys only, so a later edit of the caller object reaches nothing', () => {
    const mine = { ...DEFAULTS, order: ['a1'], notMine: 'x' } as unknown as FilingSettings
    const stored = withFilingSettings(body(), mine)
    const record = (stored as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>
    expect(Object.keys(record).sort()).toEqual(['bookmarks', 'checkPaper', 'kind', 'labelAnnexures', 'numberPlace',
      'numberStart', 'oneFile', 'onePerApplication', 'order', 'pageNumbers', 'sizeLimitMb', 'version'])
    ;(mine.order as string[]).push('a2')
    expect(record.order).toEqual(['a1'])
  })
})

describe('planFiling', () => {
  const annexures = [annexure('a1', 'Annexure A-1', 'Notice to Zorvan Quillfeather'), annexure('a2', 'Annexure A-2', 'Reply of Mirel Tandakar')]

  it('puts the main file first, then the annexures in list order, with the page each one starts on', () => {
    const plan = planFiling([main(3, 1000), file('a2', 5, 2000), file('a1', 2, 500)], annexures, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.firstPage, row.pages])).toEqual([['main', 1, 3], ['a1', 4, 2], ['a2', 6, 5]])
    expect(plan.totalPages).toBe(10)
    expect(plan.totalBytes).toBe(3500)
    expect(plan.missing).toEqual([])
    expect(plan.unmatched).toEqual([])
  })

  it('honours the stored order, and ignores an order that is no longer reorderable', () => {
    const plan = planFiling([main(3, 1000), file('a1', 2, 500), file('a2', 5, 2000)], annexures,
      { ...DEFAULTS, order: ['a2', 'a1', 'gone'] })
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([['main', 1], ['a2', 4], ['a1', 9]])
  })

  it('files an annexure the order does not name yet in list order, after the named ones', () => {
    const plan = planFiling([main(1, 10), file('a1', 1, 10), file('a2', 1, 10)], annexures, { ...DEFAULTS, order: ['a2'] })
    expect(plan.rows.map((row) => row.key)).toEqual(['main', 'a2', 'a1'])
  })

  it('names an annexure that has no file, in list order, and leaves it out of the pages', () => {
    const plan = planFiling([main(2, 100)], annexures, DEFAULTS)
    expect(plan.missing).toEqual([
      { annexureId: 'a1', label: 'Annexure A-1', description: 'Notice to Zorvan Quillfeather' },
      { annexureId: 'a2', label: 'Annexure A-2', description: 'Reply of Mirel Tandakar' },
    ])
    expect(plan.rows).toHaveLength(1)
    expect(plan.totalPages).toBe(2)
  })

  it('reports a file that names no annexure of this draft and does not file it', () => {
    const plan = planFiling([main(2, 100), file('zz', 4, 400)], annexures, DEFAULTS)
    expect(plan.unmatched).toEqual(['zz'])
    expect(plan.rows.map((row) => row.key)).toEqual(['main'])
    expect(plan.totalPages).toBe(2)
  })

  it('works with no part at all and says nothing it cannot know', () => {
    const plan = planFiling([], annexures, DEFAULTS)
    expect(plan.rows).toEqual([])
    expect(plan.totalPages).toBe(0)
    expect(plan.totalBytes).toBe(0)
    expect(plan.missing).toHaveLength(2)
  })
})

describe('moveFilingPart', () => {
  const current = ['a1', 'a2', 'a3']

  it('moves one part and keeps every other setting as it was', () => {
    const moved = moveFilingPart({ ...DEFAULTS, order: current }, current, 2, 0)
    expect(moved.order).toEqual(['a3', 'a1', 'a2'])
    expect({ ...moved, order: [] }).toEqual({ ...DEFAULTS, order: [] })
  })

  it('changes nothing when the move is out of range or goes nowhere', () => {
    for (const [from, to] of [[-1, 0], [3, 0], [0, 3], [1, 1]]) {
      expect(moveFilingPart({ ...DEFAULTS, order: current }, current, from!, to!).order).toEqual(current)
    }
  })

  it('orders the annexures it was given, so a part added since the last move is not lost', () => {
    expect(moveFilingPart(DEFAULTS, [], 0, 1).order).toEqual([])
  })
})

describe('printedNumber', () => {
  it('is null when the numbers are off', () => {
    expect(printedNumber(1, { ...DEFAULTS, pageNumbers: false })).toBeNull()
  })

  it('prints the start number on the first page and counts on from it', () => {
    expect(printedNumber(1, DEFAULTS)).toBe('1')
    expect(printedNumber(4, { ...DEFAULTS, numberStart: 7 })).toBe('10')
    expect(printedNumber(1, { ...DEFAULTS, numberStart: 0 })).toBe('0')
  })
})

describe('bookmarksOf', () => {
  it('gives one bookmark per part, at its first page, titled by the part’s own data', () => {
    const plan: FilingPlan = planFiling([main(3, 10), file('a1', 2, 10, 'Annexure A-1')],
      [annexure('a1', 'Annexure A-1', 'Notice to Zorvan Quillfeather')], DEFAULTS)
    expect(bookmarksOf(plan)).toEqual([
      { title: 'Petition file', page: 1 },
      { title: 'Annexure A-1 Notice to Zorvan Quillfeather a1', page: 4 },
    ])
  })

  it('is empty for a plan with no part, and holds no page that is not there', () => {
    const plan: FilingPlan = planFiling([], [], DEFAULTS)
    expect(bookmarksOf(plan)).toEqual([])
  })
})

describe('planFiling, appeals and the shared annexure order', () => {
  const rows = [main(2, 100), file('a1', 1, 10), file('a2', 1, 10), file('a3', 1, 10)]

  it('files the saved order a2, a3, a1 without a tick and puts the ticked impugned order first', () => {
    const plain = [annexure('a1', 'Annexure A-1', 'First'), annexure('a2', 'Annexure A-2', 'Second'),
      annexure('a3', 'Annexure A-3', 'Third')]
    const settings = { ...DEFAULTS, order: ['a2', 'a3', 'a1'] }
    expect(planFiling(rows, plain, settings, 'first_appeal').rows
      .filter((row) => row.kind === 'annexure').map((row) => row.annexureId)).toEqual(['a2', 'a3', 'a1'])
    const ticked = plain.map((one) => (one.id === 'a3' ? { ...one, impugned: true } : one))
    expect(planFiling(rows, ticked, settings, 'first_appeal').rows
      .filter((row) => row.kind === 'annexure').map((row) => row.annexureId)).toEqual(['a3', 'a2', 'a1'])
  })
})
