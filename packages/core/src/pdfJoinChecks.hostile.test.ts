// My own tests for pdfJoinChecks.ts: the parts the planner's test does not reach. The plan is built by hand, so a
// check is tested on the facts it is given and nothing else. Every case here is an input that could make a check pass
// on bad data, which is worse than no check.
import { describe, expect, it } from 'vitest'
import type {
  FilingCheck, FilingCheckId, FilingPlan, FilingRowInput, FilingSettings, SourceFacts,
} from '@arzi/core/pdfJoinFormat'
import { checkFiling, safeTotalMb } from '@arzi/core/pdfJoinChecks'

const settings: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const A4 = { widthMm: 210, heightMm: 297 }

const mainRow: FilingRowInput = { key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages: 3, bytes: 1000 }
const annexureRow = (id: string, pages: number, bytes: number): FilingRowInput =>
  ({ key: id, kind: 'annexure', label: `Annexure ${id}`, title: `Scan ${id}`, annexureId: id, pages, bytes })

/** A plan in filing order, page one first. Written here, so this file never depends on pdfJoinPlan.ts. */
const plan = (rows: readonly FilingRowInput[], over: Partial<FilingPlan> = {}): FilingPlan => {
  let page = 1
  const placed = rows.map((row) => {
    const at = { ...row, firstPage: page }
    page += row.pages
    return at
  })
  return {
    rows: placed, missing: [], unmatched: [], unassigned: [], withoutPaper: [], totalPages: page - 1,
    totalBytes: rows.reduce((sum, row) => sum + row.bytes, 0), settings, ...over,
  }
}

const pdf = (key: string, pages: number, over: Partial<SourceFacts> = {}): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

const item = (report: { items: readonly FilingCheck[] }, id: FilingCheckId): FilingCheck | undefined =>
  report.items.find((one) => one.id === id)

describe('facts that do not answer for a part', () => {
  it('never passes a part the reader did not report, and never names a page it did report elsewhere', () => {
    // The file the reader reported belongs to no part of this plan; the main part has no facts at all.
    const report = checkFiling(plan([mainRow]), [pdf('ghost', 5)], 'laptop')
    expect(item(report, 'paper_unchecked')).toEqual({ id: 'paper_unchecked', status: 'warn', pages: [1, 2, 3] })
    expect(item(report, 'text_unknown')).toEqual({ id: 'text_unknown', status: 'warn', pages: [1, 2, 3] })
    // Nothing was read, so no page can be called a page without text.
    expect(item(report, 'no_text')).toBeUndefined()
    // No paper was measured anywhere, so there is no paper to compare with.
    expect(item(report, 'paper_differs')).toBeUndefined()
    expect(report.blocked).toBe(false)
    expect(report.warned).toBe(true)
    for (const one of report.items) for (const page of one.pages) expect(page).toBeLessThanOrEqual(3)
  })

  it('reads a part the reader saw fewer pages of as unknown after the pages it saw', () => {
    const report = checkFiling(plan([mainRow]), [pdf('main', 1)], 'laptop')
    expect(item(report, 'text_unknown')).toEqual({ id: 'text_unknown', status: 'warn', pages: [2, 3] })
    expect(item(report, 'no_text')).toEqual({ id: 'no_text', status: 'pass', pages: [] })
  })

  it('uses one fact per key, and answers the same way whichever order the facts arrive in', () => {
    const first = pdf('main', 3, { rotated: [1] })
    const second = pdf('main', 3, { rotated: [2], signed: true })
    const one = checkFiling(plan([mainRow]), [first, second], 'laptop')
    const other = checkFiling(plan([mainRow]), [second, first], 'laptop')
    expect(item(one, 'rotated')).toEqual({ id: 'rotated', status: 'warn', pages: [1] })
    expect(item(one, 'signature_lost')).toEqual({ id: 'signature_lost', status: 'pass', pages: [] })
    // The first fact of a key is the one used, wherever it stands in the list.
    expect(item(checkFiling(plan([mainRow]), [first], 'laptop'), 'rotated')).toEqual(item(one, 'rotated'))
    expect(item(checkFiling(plan([mainRow]), [second], 'laptop'), 'rotated')).toEqual(item(other, 'rotated'))
  })
})

describe('pages the reader reports badly', () => {
  it('reads a source that reports no pages as unmeasured and unknown, never as passed', () => {
    const report = checkFiling(plan([mainRow]), [pdf('main', 0)], 'laptop')
    expect(item(report, 'paper_unchecked')).toEqual({ id: 'paper_unchecked', status: 'warn', pages: [1, 2, 3] })
    expect(item(report, 'text_unknown')).toEqual({ id: 'text_unknown', status: 'warn', pages: [1, 2, 3] })
    expect(item(report, 'no_text')).toBeUndefined()
    expect(report.warned).toBe(true)
  })

  it('leaves the pages past a short size list unmeasured, and names no page past a part for a long one', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    // The main part measured 2 of its 3 pages; the annexure reported 4 sizes for 2 pages.
    const report = checkFiling(plan(rows),
      [pdf('main', 3, { pageSizes: [A4, A4] }), pdf('a1', 2, { pageSizes: [A4, A4, A4, A4] })], 'laptop')
    expect(item(report, 'paper_unchecked')).toEqual({ id: 'paper_unchecked', status: 'warn', pages: [3] })
    expect(item(report, 'paper_differs')).toEqual({ id: 'paper_differs', status: 'pass', pages: [] })
    for (const one of report.items) for (const page of one.pages) expect(page).toBeLessThanOrEqual(5)
  })

  it('treats a page of no size as unmeasured, and never as the paper the rest are compared with', () => {
    const rows = [mainRow, annexureRow('a1', 1, 900)]
    const report = checkFiling(plan(rows),
      [pdf('main', 3, { pageSizes: [{ widthMm: 0, heightMm: 0 }, A4, A4] }), pdf('a1', 1)], 'laptop')
    expect(item(report, 'paper_unchecked')).toEqual({ id: 'paper_unchecked', status: 'warn', pages: [1] })
    // Page 1 was never measured, so nothing says what the filing's paper is.
    expect(item(report, 'paper_differs')).toBeUndefined()
  })

  it('names a huge page as a paper that differs, in joined page numbers', () => {
    const rows = [mainRow, annexureRow('a1', 1, 900)]
    const report = checkFiling(plan(rows),
      [pdf('main', 3), pdf('a1', 1, { pageSizes: [{ widthMm: 2000, heightMm: 3000 }] })], 'laptop')
    expect(item(report, 'paper_differs')).toEqual({ id: 'paper_differs', status: 'warn', pages: [4] })
  })
})

describe('turned pages', () => {
  it('names no page past the end of a part, no page 0 and no half page', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const odd = checkFiling(plan(rows), [pdf('main', 3, { rotated: [0, -1, 99, 2.5] }), pdf('a1', 2)], 'laptop')
    expect(item(odd, 'rotated')).toEqual({ id: 'rotated', status: 'pass', pages: [] })
    const real = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2, { rotated: [1, 4, 2, 2] })], 'laptop')
    expect(item(real, 'rotated')).toEqual({ id: 'rotated', status: 'warn', pages: [4, 5] })
  })
})

describe('the totals', () => {
  it('passes a total exactly at what the device reads, and refuses one byte over', () => {
    const at = checkFiling(plan([mainRow], { totalBytes: 30_000_000 }), [pdf('main', 3)], 'phone')
    expect(item(at, 'too_large_for_device')).toEqual({ id: 'too_large_for_device', status: 'pass', pages: [] })
    const over = checkFiling(plan([mainRow], { totalBytes: 30_000_001 }), [pdf('main', 3)], 'phone')
    expect(item(over, 'too_large_for_device')).toEqual({ id: 'too_large_for_device', status: 'block', pages: [] })
    expect(over.blocked).toBe(true)
  })

  it('asks the size limit at the byte, and passes an empty total', () => {
    const limit = { ...settings, sizeLimitMb: 1 }
    const below = checkFiling(plan([mainRow], { totalBytes: 999_999, settings: limit }), [pdf('main', 3)], 'laptop')
    expect(item(below, 'over_limit')).toEqual({ id: 'over_limit', status: 'pass', pages: [] })
    const on = checkFiling(plan([mainRow], { totalBytes: 1_000_000, settings: limit }), [pdf('main', 3)], 'laptop')
    expect(item(on, 'over_limit')).toEqual({ id: 'over_limit', status: 'pass', pages: [] })
    const above = checkFiling(plan([mainRow], { totalBytes: 1_000_001, settings: limit }), [pdf('main', 3)], 'laptop')
    expect(item(above, 'over_limit')).toEqual({ id: 'over_limit', status: 'block', pages: [] })
    const empty = checkFiling(plan([mainRow], { totalBytes: 0, settings: limit }), [pdf('main', 3)], 'laptop')
    expect(item(empty, 'over_limit')?.status).toBe('pass')
  })

  it('reads a device it does not know as the smaller one, so a mistake can only refuse a filing', () => {
    expect(safeTotalMb('phone')).toBe(30)
    expect(safeTotalMb('laptop')).toBe(200)
    expect(safeTotalMb('tablet' as unknown as 'phone')).toBe(30)
  })
})

describe('a filing that is not one file', () => {
  it('names every page when every source is locked, in joined page order', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900), annexureRow('a2', 1, 900)]
    const report = checkFiling(plan(rows),
      [pdf('main', 3, { encrypted: true }), pdf('a1', 2, { encrypted: true }), pdf('a2', 1, { encrypted: true })], 'laptop')
    expect(item(report, 'encrypted')).toEqual({ id: 'encrypted', status: 'block', pages: [1, 2, 3, 4, 5, 6] })
    expect(report.warned).toBe(false)
  })

  it('reports a warning beside a block as it stands, and says nothing is only warned', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const report = checkFiling(plan(rows, { unmatched: ['zz'] }),
      [pdf('main', 3, { rotated: [1] }), pdf('a1', 2, { damaged: true })], 'laptop')
    expect(item(report, 'unmatched_file')?.status).toBe('warn')
    expect(item(report, 'damaged')).toEqual({ id: 'damaged', status: 'block', pages: [4, 5] })
    expect(report.blocked).toBe(true)
    expect(report.warned).toBe(false)
  })
})

describe('sixty parts of a thousand pages', () => {
  it('answers without a crash and without walking the pages of a part for every page', () => {
    const rows: FilingRowInput[] = [{ ...mainRow, pages: 1000 }]
    for (let at = 0; at < 59; at += 1) rows.push(annexureRow(`x${String(at)}`, 1000, 1000))
    const facts = rows.map((row) => pdf(row.key, row.pages))
    const started = Date.now()
    const report = checkFiling(plan(rows), facts, 'laptop')
    const elapsed = Date.now() - started
    expect(report.blocked).toBe(false)
    expect(report.warned).toBe(false)
    expect(item(report, 'no_text')).toEqual({ id: 'no_text', status: 'pass', pages: [] })
    expect(report.items.every((one) => one.pages.length === 0)).toBe(true)
    // The scan is one pass over the pages of the plan: 60 000 pages, far below this.
    expect(elapsed).toBeLessThan(5000)
  })

  it('names all 60 000 pages once when every part is locked', () => {
    const rows: FilingRowInput[] = [{ ...mainRow, pages: 1000 }]
    for (let at = 0; at < 59; at += 1) rows.push(annexureRow(`x${String(at)}`, 1000, 1000))
    const facts = rows.map((row) => pdf(row.key, row.pages, { encrypted: true }))
    const pages = item(checkFiling(plan(rows), facts, 'laptop'), 'encrypted')?.pages ?? []
    expect(pages.length).toBe(60_000)
    expect(pages[0]).toBe(1)
    expect(pages[pages.length - 1]).toBe(60_000)
    expect(new Set(pages).size).toBe(60_000)
  })
})

describe('the same input twice', () => {
  it('gives the same report, ids once each and in the order of FilingCheckId', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900), annexureRow('a2', 0, 0)]
    const facts = [pdf('main', 3, { rotated: [2, 2], signed: true }), pdf('a1', 2, { textChecked: false }),
      pdf('a2', 0)]
    const first = checkFiling(plan(rows, { totalBytes: 4000 }), facts, 'phone')
    const again = checkFiling(plan(rows, { totalBytes: 4000 }), facts, 'phone')
    expect(again).toEqual(first)
    expect(new Set(first.items.map((one) => one.id)).size).toBe(first.items.length)
    const order: readonly FilingCheckId[] = ['no_files', 'missing_file', 'unmatched_file', 'encrypted', 'damaged',
      'over_limit', 'too_large_for_device', 'paper_unchecked', 'paper_differs', 'no_text', 'text_unknown', 'rotated',
      'signature_lost']
    const places = first.items.map((one) => order.indexOf(one.id))
    expect(places).toEqual([...places].sort((left, right) => left - right))
  })
})
