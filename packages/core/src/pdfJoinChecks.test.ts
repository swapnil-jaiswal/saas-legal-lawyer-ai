// Expects pdfJoinChecks.ts: safeTotalMb and checkFiling, typed by pdfJoinFormat.ts. The plan is built by hand here so
// this file tests the checks alone: page numbers in a report are joined page numbers, which the plan supplies.
import { describe, expect, it } from 'vitest'
import type { FilingCheck, FilingCheckId, FilingPlan, FilingRowInput, FilingSettings, SourceFacts } from '@arzi/core/pdfJoinFormat'
import { checkFiling, safeTotalMb } from '@arzi/core/pdfJoinChecks'
import { defaultFilingSettings, planFiling } from '@arzi/core/pdfJoinPlan'

const DEFAULTS: FilingSettings = defaultFilingSettings()

const settings: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const A4 = { widthMm: 210, heightMm: 297 }
const LEGAL = { widthMm: 216, heightMm: 356 }

const mainRow: FilingRowInput = { key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages: 3, bytes: 1000 }
const annexureRow = (id: string, pages: number, bytes: number): FilingRowInput =>
  ({ key: id, kind: 'annexure', label: `Annexure ${id}`, title: `Scan ${id}`, annexureId: id, pages, bytes })

/** A plan with the main part and the annexures named, in that order. Written here, not by pdfJoinPlan.ts. */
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

const item = (report: { items: readonly FilingCheck[] }, id: FilingCheckId): FilingCheck | undefined =>
  report.items.find((entry) => entry.id === id)

const pdf = (key: string, pages: number, over: Partial<SourceFacts> = {}): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

describe('safeTotalMb', () => {
  it('gives the safe total of each device, the phone far below the laptop', () => {
    expect(safeTotalMb('phone')).toBe(30)
    expect(safeTotalMb('laptop')).toBe(200)
  })
})

describe('checkFiling on a clean filing', () => {
  it('asks every question and passes them all, with no limit set and no page named', () => {
    const rows = [mainRow, annexureRow('a1', 2, 1000)]
    const report = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(report.blocked).toBe(false)
    expect(report.warned).toBe(false)
    expect(report.items.map((item) => [item.id, item.status])).toEqual([
      ['missing_file', 'pass'], ['unmatched_file', 'pass'], ['encrypted', 'pass'], ['damaged', 'pass'],
      ['too_large_for_device', 'pass'], ['paper_differs', 'pass'], ['no_text', 'pass'], ['text_unknown', 'pass'],
      ['rotated', 'pass'], ['signature_lost', 'pass'],
    ])
    for (const item of report.items) expect(item.pages).toEqual([])
  })

  it('does not ask the questions a setting turns off or that have nothing to answer', () => {
    const rows = [mainRow]
    const off = checkFiling(plan(rows, { settings: { ...settings, checkPaper: false } }), [pdf('main', 3)], 'laptop')
    expect(off.items.map((item) => item.id)).not.toContain('paper_differs')
    const noLimit = checkFiling(plan(rows), [pdf('main', 3)], 'laptop')
    expect(noLimit.items.map((item) => item.id)).not.toContain('over_limit')
  })
})

describe('checkFiling blocks what cannot be filed', () => {
  it('blocks with no part at all', () => {
    const report = checkFiling(plan([]), [], 'laptop')
    expect(report.items[0]).toEqual({ id: 'no_files', status: 'block', pages: [] })
    expect(report.blocked).toBe(true)
  })

  it('blocks when an annexure of the list has no file, and names nothing else', () => {
    const report = checkFiling(plan([mainRow], { missing: [{ annexureId: 'a9', label: 'Annexure a9', description: 'Order of the court' }] }),
      [pdf('main', 3)], 'laptop')
    expect(report.items.find((item) => item.id === 'missing_file')).toEqual({ id: 'missing_file', status: 'block', pages: [] })
    expect(report.blocked).toBe(true)
  })

  it('blocks a total over the size limit the advocate set, and passes a total exactly on it', () => {
    const over = checkFiling(plan([mainRow], { totalBytes: 1_500_000, settings: { ...settings, sizeLimitMb: 1 } }),
      [pdf('main', 3)], 'laptop')
    expect(over.items.find((item) => item.id === 'over_limit')).toEqual({ id: 'over_limit', status: 'block', pages: [] })
    const onLimit = checkFiling(plan([mainRow], { totalBytes: 1_000_000, settings: { ...settings, sizeLimitMb: 1 } }),
      [pdf('main', 3)], 'laptop')
    expect(onLimit.items.find((item) => item.id === 'over_limit')?.status).toBe('pass')
  })

  it('checks the size limit per application when the filing is split, and blocks only when one file is over', () => {
    const split = { ...settings, onePerApplication: true, sizeLimitMb: 1 }
    const rows = [
      { ...mainRow, bytes: 600_000 },
      { key: 'principal:stay', kind: 'main' as const, label: null, title: 'Stay paper', annexureId: null,
        pages: 1, bytes: 0, application: 'stay' },
      { ...annexureRow('a1', 2, 600_000), application: 'stay' },
    ]
    // Total 1.2 MB is over 1 MB, but each application's own file is 600 kB. Each packet has a principal paper.
    const under = checkFiling(plan(rows, { settings: split }),
      [pdf('main', 3), pdf('principal:stay', 1), pdf('a1', 2)], 'laptop')
    expect(item(under, 'over_limit')).toEqual({ id: 'over_limit', status: 'pass', pages: [] })
    expect(under.blocked).toBe(false)
    // The same total still blocks when the filing is one whole PDF.
    const whole = checkFiling(plan(rows, { settings: { ...settings, sizeLimitMb: 1 } }),
      [pdf('main', 3), pdf('principal:stay', 1), pdf('a1', 2)], 'laptop')
    expect(item(whole, 'over_limit')?.status).toBe('block')
    // One application's own file over the limit blocks, even when the other is small.
    const oneOver = [
      { ...mainRow, bytes: 600_000, application: 'petition' },
      { ...annexureRow('a1', 2, 500_000), application: 'petition' },
      { ...annexureRow('a2', 1, 100_000), application: 'stay' },
    ]
    const over = checkFiling(plan(oneOver, { settings: split }),
      [pdf('main', 3), pdf('a1', 2), pdf('a2', 1)], 'laptop')
    expect(item(over, 'over_limit')?.status).toBe('block')
    expect(over.blocked).toBe(true)
  })

  it('compares each application file with its own first page when the filing is split', () => {
    // Decision: one PDF per application makes each application a filing of its own, so legal stay pages are not
    // warned as different from the petition's A4 pages.
    const split = { ...settings, onePerApplication: true }
    const rows = [
      { ...mainRow, application: 'stay' },
      { ...annexureRow('a1', 2, 1000), application: 'main' },
    ]
    const report = checkFiling(plan(rows, { settings: split }),
      [pdf('main', 3), pdf('a1', 2, { pageSizes: [LEGAL, LEGAL] })], 'laptop')
    expect(item(report, 'paper_differs')).toEqual({ id: 'paper_differs', status: 'pass', pages: [] })
    // A page that differs from the first page of its own application file still warns.
    const mixed = checkFiling(plan(rows, { settings: split }),
      [pdf('main', 3), pdf('a1', 2, { pageSizes: [LEGAL, A4] })], 'laptop')
    expect(item(mixed, 'paper_differs')).toEqual({ id: 'paper_differs', status: 'warn', pages: [5] })
  })

  it('blocks an annexure-only packet in one PDF per application and leaves single-PDF mode alone', () => {
    const split = { ...settings, onePerApplication: true, oneFile: false }
    const rows = [
      { ...mainRow, application: 'stay' },
      { ...annexureRow('a1', 2, 1000), application: 'main' },
    ]
    const orphan = checkFiling(plan(rows, { settings: split }), [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(item(orphan, 'no_principal_paper')).toEqual({ id: 'no_principal_paper', status: 'block', pages: [] })
    expect(orphan.blocked).toBe(true)
    // Single-PDF mode has no packet of its own, so nothing changes there.
    const whole = checkFiling(plan(rows, { settings }), [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(item(whole, 'no_principal_paper')).toBeUndefined()
    expect(whole.blocked).toBe(false)
    // Assigned to the application that has the main paper: the check passes.
    const assigned = checkFiling(plan([
      { ...mainRow, application: 'stay' },
      { ...annexureRow('a1', 2, 1000), application: 'stay' },
    ], { settings: split }), [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(item(assigned, 'no_principal_paper')).toEqual({ id: 'no_principal_paper', status: 'pass', pages: [] })
    expect(assigned.blocked).toBe(false)
  })

  it('blocks a ticked impugned order outside the appeal packet only in one PDF per application mode', () => {
    const orderRows = [
      mainRow,
      { key: 'principal:condonation_application', kind: 'main' as const, label: null, title: 'Condonation paper', annexureId: null,
        pages: 1, bytes: 1, application: 'condonation_application' },
      { ...annexureRow('a1', 2, 1), application: 'condonation_application' },
    ]
    const annexures = [{ id: 'a1', label: 'Annexure a1', description: 'Impugned order', date: null,
      attached: true, scanned: false, impugned: true, application: 'condonation_application' }]
    const planFor = (over: Partial<FilingSettings>) => planFiling(orderRows, annexures, { ...DEFAULTS, ...over }, 'first_appeal')
    const splitPlan = planFor({ onePerApplication: true, oneFile: false })
    const block = checkFiling(splitPlan, [pdf('main', 3), pdf('principal:condonation_application', 1), pdf('a1', 2)], 'laptop')
    expect(item(block, 'impugned_elsewhere')).toEqual({ id: 'impugned_elsewhere', status: 'block', pages: [] })
    expect(block.blocked).toBe(true)
    // In single-PDF mode every annexure is in the one file, so an assignment alone does not block.
    const whole = checkFiling(planFor({}), [pdf('main', 3), pdf('principal:condonation_application', 1), pdf('a1', 2)], 'laptop')
    expect(item(whole, 'impugned_elsewhere')).toBeUndefined()
    expect(whole.blocked).toBe(false)
    // The same ticked order filed in the appeal packet passes.
    const inAppeal = planFiling([
      mainRow,
      { ...annexureRow('a1', 2, 1) },
    ], annexures, { ...DEFAULTS, onePerApplication: true, oneFile: false }, 'first_appeal')
    const pass = checkFiling(inAppeal, [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(item(pass, 'impugned_elsewhere')).toEqual({ id: 'impugned_elsewhere', status: 'pass', pages: [] })
    expect(pass.blocked).toBe(false)
  })

  it('blocks an appeal whose ticked impugned order has no file in either mode', () => {
    const annexures = [{ id: 'a1', label: 'Annexure a1', description: 'Impugned order', date: null,
      attached: true, scanned: false, impugned: true }]
    const single = planFiling([mainRow], annexures, DEFAULTS, 'first_appeal')
    const split = planFiling([mainRow], annexures, { ...DEFAULTS, onePerApplication: true, oneFile: false }, 'first_appeal')
    for (const plan of [single, split]) {
      // Even a plan whose missing list was lost still blocks while the ticked order has no filed row.
      const report = checkFiling({ ...plan, missing: [] }, [pdf('main', 3)], 'laptop')
      expect(item(report, 'missing_file')).toEqual({ id: 'missing_file', status: 'block', pages: [] })
      expect(report.blocked).toBe(true)
    }
    const filed = planFiling([mainRow, annexureRow('a1', 1, 100)], annexures, DEFAULTS, 'first_appeal')
    expect(item(checkFiling(filed, [pdf('main', 3), pdf('a1', 1)], 'laptop'), 'missing_file')?.status).toBe('pass')
  })

  it('blocks a password protected file and a damaged file, naming the pages they would have taken', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const encrypted = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2, { encrypted: true })], 'laptop')
    expect(encrypted.items.find((item) => item.id === 'encrypted')).toEqual({ id: 'encrypted', status: 'block', pages: [4, 5] })
    const damaged = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2, { damaged: true })], 'laptop')
    expect(damaged.items.find((item) => item.id === 'damaged')).toEqual({ id: 'damaged', status: 'block', pages: [4, 5] })
  })

  it('refuses a total over what the device can read, before anything is read', () => {
    const rows = [{ ...mainRow, bytes: 20_000_000 }, annexureRow('a1', 2, 11_000_000)]
    const phone = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2)], 'phone')
    expect(phone.items.find((item) => item.id === 'too_large_for_device')).toEqual({ id: 'too_large_for_device', status: 'block', pages: [] })
    const laptop = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2)], 'laptop')
    expect(laptop.items.find((item) => item.id === 'too_large_for_device')?.status).toBe('pass')
    const exactly = checkFiling(plan([{ ...mainRow, bytes: 30_000_000 }]), [pdf('main', 3)], 'phone')
    expect(exactly.items.find((item) => item.id === 'too_large_for_device')?.status).toBe('pass')
  })
})

describe('checkFiling warns, and warns only once it has not blocked', () => {
  it('warns about a paper that differs from the first page, in joined page numbers', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const report = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 2, { pageSizes: [LEGAL, LEGAL] })], 'laptop')
    expect(report.items.find((item) => item.id === 'paper_differs')).toEqual({ id: 'paper_differs', status: 'warn', pages: [4, 5] })
    expect(report.warned).toBe(true)
    expect(report.blocked).toBe(false)
  })

  it('treats a paper within the tolerance as the same paper', () => {
    const rows = [mainRow, annexureRow('a1', 1, 900)]
    const report = checkFiling(plan(rows), [pdf('main', 3), pdf('a1', 1, { pageSizes: [{ widthMm: 210.6, heightMm: 297.4 }] })], 'laptop')
    expect(report.items.find((item) => item.id === 'paper_differs')?.status).toBe('pass')
  })

  it('warns about a page with no searchable text, and says unknown when the question was not asked', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const empty = checkFiling(plan(rows), [pdf('main', 3, { textPages: [1, 2] }), pdf('a1', 2)], 'laptop')
    expect(empty.items.find((item) => item.id === 'no_text')).toEqual({ id: 'no_text', status: 'warn', pages: [3] })
    const unknown = checkFiling(plan(rows), [pdf('main', 3, { textChecked: false, textPages: [] }), pdf('a1', 2)], 'laptop')
    expect(unknown.items.find((item) => item.id === 'text_unknown')).toEqual({ id: 'text_unknown', status: 'warn', pages: [1, 2, 3] })
    // A page whose text was never read is never reported as a page with no text: unknown is not a failure.
    expect(unknown.items.find((item) => item.id === 'no_text')).toEqual({ id: 'no_text', status: 'pass', pages: [] })
  })

  it('warns that a picture has no searchable text, and does not claim anything was lost', () => {
    const rows = [mainRow, annexureRow('a1', 1, 900)]
    const picture: SourceFacts = { key: 'a1', kind: 'image', pages: 1, bytes: 900, encrypted: false, damaged: false,
      signed: false, pageSizes: [], rotated: [], textPages: [], textChecked: true }
    const report = checkFiling(plan(rows), [pdf('main', 3), picture], 'laptop')
    expect(report.items.find((item) => item.id === 'no_text')).toEqual({ id: 'no_text', status: 'warn', pages: [4] })
    // Nothing was measured about a picture's paper, so the paper question is not answered as a pass.
    expect(report.items.find((item) => item.id === 'paper_unchecked')).toEqual({ id: 'paper_unchecked', status: 'warn', pages: [4] })
  })

  it('warns about turned pages and about a signature the join loses', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const report = checkFiling(plan(rows), [pdf('main', 3, { rotated: [2] }), pdf('a1', 2, { signed: true })], 'laptop')
    expect(report.items.find((item) => item.id === 'rotated')).toEqual({ id: 'rotated', status: 'warn', pages: [2] })
    expect(report.items.find((item) => item.id === 'signature_lost')).toEqual({ id: 'signature_lost', status: 'warn', pages: [4, 5] })
  })

  it('reports a file that matches no annexure, and stays honest when a block and a warning stand together', () => {
    const report = checkFiling(plan([mainRow], { unmatched: ['a1'] }), [pdf('main', 3, { rotated: [1] })], 'laptop')
    expect(report.items.find((item) => item.id === 'unmatched_file')).toEqual({ id: 'unmatched_file', status: 'warn', pages: [] })
    expect(report.blocked).toBe(true)
    expect(report.warned).toBe(false)
  })

  it('answers every question the same way twice, and keeps one entry per question', () => {
    const rows = [mainRow, annexureRow('a1', 2, 900)]
    const facts = [pdf('main', 3, { rotated: [1], signed: true }), pdf('a1', 2, { pageSizes: [LEGAL, LEGAL] })]
    const first = checkFiling(plan(rows), facts, 'laptop')
    expect(checkFiling(plan(rows), facts, 'laptop')).toEqual(first)
    expect(new Set(first.items.map((item) => item.id)).size).toBe(first.items.length)
  })
})
