// Hostile and damaged input for pdfJoinPlan.ts, written after the planner's test went green: the cases the brief names,
// each one asking only what the contract promises. A read never throws, never writes through a guarded name and never
// invents a value the advocate did not enter.
import { describe, expect, it } from 'vitest'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
import type { FilingRowInput, FilingSettings, PlanRow } from '@arzi/core/pdfJoinFormat'
import { DRAFT_FILING_KEY } from '@arzi/core/pdfJoinFormat'
import {
  bookmarksOf, moveFilingPart, parseFilingSettings, planFiling, printedNumber,
  readFilingSettings, withFilingSettings,
} from '@arzi/core/pdfJoinPlan'

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const body = (extra: Record<string, unknown> = {}): MatterBodyV1 =>
  ({ kind: 'arzi-matter', version: 1, templateId: 'test-only', annexures: [], sections: {},
    ...extra } as unknown as MatterBodyV1)

const annexure = (id: string, label: string, description: string): Annexure =>
  ({ id, label, description, date: null, attached: true, scanned: false })

const main = (pages: number, bytes: number): FilingRowInput =>
  ({ key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages, bytes })
const file = (id: string, pages: number, bytes: number, label: string | null = `Annexure ${id}`): FilingRowInput =>
  ({ key: id, kind: 'annexure', label, title: `Paper ${id}`, annexureId: id, pages, bytes })

const RECORD_KEYS = ['bookmarks', 'checkPaper', 'kind', 'labelAnnexures', 'numberPlace', 'numberStart', 'oneFile',
  'onePerApplication', 'order', 'pageNumbers', 'sizeLimitMb', 'version']

/** A stored record built by hand, the way storage hands one back: an own key named __proto__ writes nothing through. */
const fromJson = (text: string): unknown => JSON.parse(text) as unknown

const keysOfRecord = (held: MatterBodyV1): string[] =>
  Object.keys((held as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>).sort()

describe('parseFilingSettings on a body that is not this record', () => {
  it('gives the defaults for a record held as a string, a number, an array, an empty object or a near miss', () => {
    const notMine = [null, undefined, 0, 7, 'pdf-filing', 'arzi-pdf-filing', [], [DEFAULTS], {},
      { kind: 'arzi-pdf-filing' }, { version: 1 }, { kind: 'arzi-pdf-filing', version: '1' },
      { kind: 'arzi-pdf-filing', version: 0 }]
    for (const raw of notMine) {
      expect(parseFilingSettings(raw)).toEqual({ settings: DEFAULTS, dropped: 0 })
    }
  })

  it('does not read kind and version through the prototype of the record', () => {
    const raw = fromJson('{"__proto__":{"kind":"arzi-pdf-filing","version":1,"oneFile":false}}')
    expect(parseFilingSettings(raw)).toEqual({ settings: DEFAULTS, dropped: 0 })
    expect(({} as Record<string, unknown>).oneFile).toBeUndefined()
  })

  it('drops an own guarded key of the record and writes nothing through it', () => {
    const raw = fromJson('{"kind":"arzi-pdf-filing","version":1,"__proto__":{"polluted":true},'
      + '"constructor":{"polluted":true},"prototype":{"polluted":true}}')
    const parsed = parseFilingSettings(raw)
    expect(parsed.settings).toEqual(DEFAULTS)
    expect(parsed.dropped).toBe(3)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false)
  })

  it('counts a key this build does not know, and keeps every setting it does know', () => {
    expect(parseFilingSettings({ ...DEFAULTS, notMine: 'x', alsoNotMine: 2 })).toEqual({
      settings: DEFAULTS, dropped: 2,
    })
  })
})

describe('parseFilingSettings on a damaged order', () => {
  it('drops the three guarded names, an empty entry and a blank entry one by one', () => {
    const parsed = parseFilingSettings({ ...DEFAULTS,
      order: ['__proto__', 'constructor', 'prototype', '', '   ', 'a1'] })
    expect(parsed.settings.order).toEqual(['a1'])
    expect(parsed.dropped).toBe(5)
  })

  it('keeps the bound of two hundred entries and counts every one past it', () => {
    const order = Array.from({ length: 500 }, (_, at) => `a${at + 1}`)
    const parsed = parseFilingSettings({ ...DEFAULTS, order })
    expect(parsed.settings.order).toHaveLength(200)
    expect(parsed.settings.order[0]).toBe('a1')
    expect(parsed.settings.order[199]).toBe('a200')
    expect(parsed.dropped).toBe(300)
  })

  it('holds one entry for two hundred copies of the same id', () => {
    const parsed = parseFilingSettings({ ...DEFAULTS, order: Array.from({ length: 200 }, () => 'a1') })
    expect(parsed.settings.order).toEqual(['a1'])
    expect(parsed.dropped).toBe(199)
  })

  it('drops an order that is not a list, an object or a number instead of refusing the record', () => {
    for (const order of ['a1', 7, { a1: true }, null]) {
      const parsed = parseFilingSettings({ ...DEFAULTS, order, bookmarks: false })
      expect(parsed.settings.order).toEqual([])
      expect(parsed.settings.bookmarks).toBe(false)
      expect(parsed.dropped).toBe(1)
    }
  })
})

describe('parseFilingSettings on the numbers', () => {
  it('keeps the first number from zero to 9999 and drops everything else', () => {
    expect(parseFilingSettings({ ...DEFAULTS, numberStart: 0 }).settings.numberStart).toBe(0)
    expect(parseFilingSettings({ ...DEFAULTS, numberStart: 9999 }).settings.numberStart).toBe(9999)
    for (const numberStart of [10000, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null]) {
      const parsed = parseFilingSettings({ ...DEFAULTS, numberStart })
      expect(parsed.settings.numberStart).toBe(1)
      expect(parsed.dropped).toBe(1)
    }
  })

  it('drops a size limit that is not a whole MB inside the range', () => {
    for (const sizeLimitMb of [0, 501, 1.5, 'ten', -1, Number.NaN]) {
      const parsed = parseFilingSettings({ ...DEFAULTS, sizeLimitMb })
      expect(parsed.settings.sizeLimitMb).toBeNull()
      expect(parsed.dropped).toBe(1)
    }
    expect(parseFilingSettings({ ...DEFAULTS, sizeLimitMb: 500 }).settings.sizeLimitMb).toBe(500)
    expect(parseFilingSettings({ ...DEFAULTS, sizeLimitMb: 1 }).settings.sizeLimitMb).toBe(1)
  })

  it('keeps null as no limit without counting it', () => {
    expect(parseFilingSettings({ ...DEFAULTS, sizeLimitMb: null })).toEqual({ settings: DEFAULTS, dropped: 0 })
  })
})

describe('readFilingSettings on damaged stored data', () => {
  it('reads null from a body that is not an object, or a record held as a list', () => {
    for (const matter of [null, undefined, 7, 'body', [], [DEFAULTS]]) {
      expect(readFilingSettings(matter as unknown as MatterBodyV1)).toBeNull()
    }
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: [] }))).toBeNull()
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: ['arzi-pdf-filing', 1] }))).toBeNull()
  })

  it('reads null from a record whose guarded key holds the name of this build', () => {
    const held = fromJson(`{"${DRAFT_FILING_KEY}":{"__proto__":{"kind":"arzi-pdf-filing","version":1}}}`)
    expect(readFilingSettings(body(held as Record<string, unknown>))).toBeNull()
  })

  it('reads the defaults, not null, from a record of this kind that holds nothing else', () => {
    expect(readFilingSettings(body({ [DRAFT_FILING_KEY]: { kind: 'arzi-pdf-filing', version: 1 } })))
      .toEqual(DEFAULTS)
  })

  it('opens a draft that holds no sections and no annexures, and keeps it opening after a write', () => {
    const empty = body({ sections: {}, annexures: [] })
    expect(readFilingSettings(empty)).toBeNull()
    const written = withFilingSettings(empty, { ...DEFAULTS, order: ['a1'] })
    expect(readFilingSettings(written)).toEqual({ ...DEFAULTS, order: ['a1'] })
    expect(readFilingSettings(withFilingSettings(written, null))).toBeNull()
  })
})

describe('withFilingSettings never writes through a caller or a guarded name', () => {
  const matter = (): MatterBodyV1 => body({ facts: 'kept', sections: { facts: { sectionId: 'facts' } } })

  it('leaves the body it was given exactly as it was', () => {
    const before = matter()
    const copy = JSON.parse(JSON.stringify(before)) as unknown
    withFilingSettings(before, DEFAULTS)
    withFilingSettings(before, null)
    expect(JSON.parse(JSON.stringify(before))).toEqual(copy)
  })

  it('stores the contract keys only, the kind and version of this build, and no guarded name', () => {
    const nasty = fromJson('{"kind":"other","version":9,"order":["a1"],"__proto__":{"polluted":true},'
      + '"notMine":"x"}') as unknown as FilingSettings
    const stored = withFilingSettings(matter(), nasty)
    expect(keysOfRecord(stored)).toEqual(RECORD_KEYS)
    const record = (stored as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>
    expect(record.kind).toBe('arzi-pdf-filing')
    expect(record.version).toBe(1)
    expect(record.order).toEqual(['a1'])
    expect(record.notMine).toBeUndefined()
    expect(record.polluted).toBeUndefined()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('is not reached by an edit of the caller object after the write', () => {
    const mine: FilingSettings = { ...DEFAULTS, order: ['a1'] }
    const stored = withFilingSettings(matter(), mine)
    const record = (stored as unknown as Record<string, unknown>)[DRAFT_FILING_KEY] as Record<string, unknown>
    ;(mine.order as string[]).push('a2')
    mine.pageNumbers = false
    mine.numberStart = 42
    expect(record.order).toEqual(['a1'])
    expect(record.pageNumbers).toBe(true)
    expect(record.numberStart).toBe(1)
  })

  it('drops a damaged value on the way in, so what is stored reads back clean', () => {
    const damaged = { ...DEFAULTS, numberStart: 10000, sizeLimitMb: 501, order: ['a1', 'a1', ''] } as FilingSettings
    const read = readFilingSettings(withFilingSettings(matter(), damaged))
    expect(read).toEqual({ ...DEFAULTS, order: ['a1'] })
  })
})

describe('planFiling on damaged rows and annexures', () => {
  const one = [annexure('a1', 'Annexure A-1', 'Notice to Zorvan Quillfeather')]

  it('gives an empty plan for rows that are not a list and annexures that are not a list', () => {
    const plan = planFiling(undefined as unknown as readonly FilingRowInput[],
      undefined as unknown as readonly Annexure[], DEFAULTS)
    expect(plan.rows).toEqual([])
    expect(plan.missing).toEqual([])
    expect(plan.unmatched).toEqual([])
    expect(plan.totalPages).toBe(0)
  })

  it('counts a page count of zero or less for nothing and never as NaN', () => {
    const plan = planFiling([main(0, 100), file('a1', -2, -5)], one, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.firstPage, row.pages, row.bytes]))
      .toEqual([['main', 1, 0, 100], ['a1', 1, 0, 0]])
    expect(plan.totalPages).toBe(0)
    expect(plan.totalBytes).toBe(100)
    expect(bookmarksOf(plan)).toEqual([])
  })

  it('counts a page count or a size that is not a whole number as its whole part only', () => {
    const plan = planFiling([main(2.7, 10.9), file('a1', Number.NaN, Number.POSITIVE_INFINITY)], one, DEFAULTS)
    expect(plan.rows.map((row) => [row.pages, row.bytes])).toEqual([[2, 10], [0, 0]])
    expect(plan.totalPages).toBe(2)
    expect(plan.totalBytes).toBe(10)
  })

  it('files the first of two rows for one annexure only, once', () => {
    const plan = planFiling([main(1, 10), file('a1', 2, 20), file('a1', 9, 90)], one, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.firstPage, row.pages, row.bytes])).toEqual([['main', 1, 1, 10],
      ['a1', 2, 2, 20]])
    expect(plan.unmatched).toEqual([])
    expect(plan.totalPages).toBe(3)
    expect(plan.totalBytes).toBe(30)
  })

  it('treats two annexures with one id as one paper, named by the first', () => {
    const twice = [annexure('a1', 'Annexure A-1', 'First paper'), annexure('a1', 'Annexure A-9', 'Second paper')]
    const missing = planFiling([main(1, 10)], twice, DEFAULTS)
    expect(missing.missing).toEqual([{ annexureId: 'a1', label: 'Annexure A-1', description: 'First paper' }])
    const filed = planFiling([main(1, 10), file('a1', 2, 20)], twice, DEFAULTS)
    expect(filed.rows.map((row) => [row.key, row.label])).toEqual([['main', null], ['a1', 'Annexure A-1']])
    expect(filed.missing).toEqual([])
  })

  it('reports a file that names no annexure, and one that names nothing at all, without filing either', () => {
    const noId: FilingRowInput = { ...file('x', 2, 20), key: 'loose', annexureId: null }
    const plan = planFiling([main(1, 10), file('gone', 2, 20), noId], one, DEFAULTS)
    expect(plan.unmatched).toEqual(['gone', 'loose'])
    expect(plan.rows.map((row) => row.key)).toEqual(['main'])
    expect(plan.missing).toHaveLength(1)
  })

  it('keeps the main part first whatever the order says, and names a missing paper once', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10)], one,
      { ...DEFAULTS, order: ['main', 'a1', 'main', 'a1', 'not-here'] })
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([['main', 1], ['a1', 3]])
    expect(plan.missing).toEqual([])
    expect(plan.unmatched).toEqual([])
  })

  it('reads a long order without losing a part and without counting a page twice', () => {
    const many = Array.from({ length: 250 }, (_, at) => annexure(`a${at + 1}`, `Annexure ${at + 1}`, `Paper ${at + 1}`))
    const rows = [main(1, 10), ...many.map((entry) => file(entry.id, 1, 10))]
    const order = many.map((entry) => entry.id).reverse()
    const plan = planFiling(rows, many, { ...DEFAULTS, order })
    expect(plan.rows).toHaveLength(251)
    expect(plan.rows[1]?.key).toBe('a250')
    expect(plan.rows[250]?.firstPage).toBe(251)
    expect(plan.totalPages).toBe(251)
  })

  it('gives a plan whose settings are a copy, so a later edit of the caller reaches nothing', () => {
    const settings: FilingSettings = { ...DEFAULTS, order: ['a1'] }
    const plan = planFiling([main(1, 10), file('a1', 1, 10)], one, settings)
    ;(plan.settings.order as string[]).push('a2')
    expect(settings.order).toEqual(['a1'])
  })

  it('leaves the rows and the annexures it was given as they were', () => {
    const rows = [main(2, 10), file('a1', 3, 20)]
    const annexures = one
    const rowsCopy = JSON.parse(JSON.stringify(rows)) as unknown
    const annexuresCopy = JSON.parse(JSON.stringify(annexures)) as unknown
    planFiling(rows, annexures, { ...DEFAULTS, order: ['a1'] })
    expect(JSON.parse(JSON.stringify(rows))).toEqual(rowsCopy)
    expect(JSON.parse(JSON.stringify(annexures))).toEqual(annexuresCopy)
  })

  it('files one main part only, so a second file for the document never makes a second document', () => {
    const second: FilingRowInput = { ...main(5, 50), key: 'main-again' }
    const plan = planFiling([main(2, 10), second, file('a1', 1, 10)], one, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.firstPage, row.pages]))
      .toEqual([['main', 1, 2], ['a1', 3, 1]])
    expect(plan.totalPages).toBe(3)
  })

  it('files an annexure whose id is a guarded name without writing through it', () => {
    const guarded = [annexure('__proto__', 'Annexure A-1', 'Paper')]
    const plan = planFiling([main(1, 10), file('__proto__', 2, 20)], guarded, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([['main', 1], ['__proto__', 2]])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('plans a frozen body and a frozen settings object without writing to either', () => {
    const frozen = Object.freeze([main(1, 10), file('a1', 2, 20)])
    const plan = planFiling(frozen, Object.freeze(one), Object.freeze({ ...DEFAULTS, order: ['a1'] }))
    expect(plan.rows.map((row) => row.key)).toEqual(['main', 'a1'])
    expect(() => withFilingSettings(Object.freeze(body()), Object.freeze(DEFAULTS))).not.toThrow()
  })
})

describe('moveFilingPart on a move that cannot be made', () => {
  const current = ['a1', 'a2', 'a3']

  it('changes nothing for an index that is not a whole number inside the order', () => {
    for (const [from, to] of [[0.5, 1], [Number.NaN, 0], [0, Number.NaN], ['1', 0], [null, 0], [3, 3], [0, -1]]) {
      const moved = moveFilingPart({ ...DEFAULTS, order: current }, current, from as unknown as number,
        to as unknown as number)
      expect(moved.order).toEqual(current)
    }
  })

  it('gives an empty order for an order that is not a list, and copies the one it was given', () => {
    expect(moveFilingPart(DEFAULTS, undefined as unknown as readonly string[], 0, 1).order).toEqual([])
    const given = ['a1', 'a2']
    const moved = moveFilingPart(DEFAULTS, given, 0, 1)
    ;(moved.order as string[]).push('a3')
    expect(given).toEqual(['a1', 'a2'])
  })

  it('does not change the settings it was given, and writes nothing through a guarded entry', () => {
    const settings: FilingSettings = { ...DEFAULTS, order: ['a1'] }
    const moved = moveFilingPart(settings, ['a1', '__proto__', 'a2'], 1, 0)
    expect(moved.order).toEqual(['__proto__', 'a1', 'a2'])
    expect(settings.order).toEqual(['a1'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('moves a part across the whole order and back again', () => {
    const down = moveFilingPart({ ...DEFAULTS, order: current }, current, 0, 2)
    expect(down.order).toEqual(['a2', 'a3', 'a1'])
    expect(moveFilingPart(down, down.order, 2, 0).order).toEqual(current)
  })
})

describe('printedNumber on a page or a setting that cannot be numbered', () => {
  it('prints nothing for a page that is not a whole number from one', () => {
    for (const page of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(printedNumber(page, DEFAULTS)).toBeNull()
    }
  })

  it('prints nothing when the setting is off or not a boolean this build can trust', () => {
    expect(printedNumber(1, { ...DEFAULTS, pageNumbers: false })).toBeNull()
    expect(printedNumber(1, { ...DEFAULTS, pageNumbers: 'yes' } as unknown as FilingSettings)).toBeNull()
  })

  it('prints from the last safe first number and falls back to one for a damaged one', () => {
    expect(printedNumber(2000, { ...DEFAULTS, numberStart: 9999 })).toBe('11998')
    expect(printedNumber(2, { ...DEFAULTS, numberStart: 10000 })).toBe('2')
  })
})

describe('bookmarksOf on a plan whose parts hold no page or no words', () => {
  const row = (over: Partial<PlanRow>): PlanRow => ({
    key: 'a1', kind: 'annexure', label: 'Annexure A-1', title: 'Paper', annexureId: 'a1', firstPage: 1, pages: 1,
    bytes: 10, ...over,
  })
  const planOf = (rows: readonly PlanRow[], settings = DEFAULTS) => ({
    rows, missing: [], unmatched: [], unassigned: [], totalPages: 1, totalBytes: 10, settings,
  })

  it('is empty when the setting turns bookmarks off', () => {
    expect(bookmarksOf(planOf([row({})], { ...DEFAULTS, bookmarks: false }))).toEqual([])
  })

  it('holds no bookmark for a part with no page and none for a page that is not there', () => {
    expect(bookmarksOf(planOf([row({ pages: 0 }), row({ firstPage: 0 }), row({ firstPage: 1.5 }), row({})])))
      .toEqual([{ title: 'Annexure A-1 Paper', page: 1 }])
  })

  it('names a part by its own data, and falls back to its key rather than to an empty title', () => {
    const plan = planOf([row({ key: 'a1', label: null, title: 'Paper only' }),
      row({ key: 'a2', label: 'Annexure A-2', title: '' }), row({ key: 'a3', label: null, title: '  ' }),
      row({ key: 'main', kind: 'main', label: null, title: '' })])
    expect(bookmarksOf(plan)).toEqual([
      { title: 'Paper only', page: 1 }, { title: 'Annexure A-2', page: 1 }, { title: 'a3', page: 1 },
      { title: 'main', page: 1 },
    ])
  })

  it('gives no bookmark for a plan that holds no rows at all', () => {
    expect(bookmarksOf(planOf(undefined as unknown as readonly PlanRow[]))).toEqual([])
  })
})
