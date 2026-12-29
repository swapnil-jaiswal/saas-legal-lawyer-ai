// The checks of a joined filing, attacked from the side the reader's own facts come from (brought in from the
// break-the-code pass and kept green by the finish pass). A file the reader could not open at all (a password, a torn
// file, a picture renamed .pdf) comes back from pdfRead.ts as blank() plus one flag: pages 0, no paper, no text
// question asked. The plan therefore holds a part with no page, and the question here is whether the check that names
// that flag still answers.
import { describe, expect, it } from 'vitest'
import type { FilingCheck, FilingCheckId, FilingPlan, FilingRowInput, FilingSettings, SourceFacts } from '@arzi/core/pdfJoinFormat'
import { checkFiling } from '@arzi/core/pdfJoinChecks'

const settings: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const mainRow: FilingRowInput = { key: 'main', kind: 'main', label: null, title: 'Petition file', annexureId: null, pages: 3, bytes: 1000 }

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
  pageSizes: Array.from({ length: pages }, () => ({ widthMm: 210, heightMm: 297 })), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true, ...over,
})

const item = (report: { items: readonly FilingCheck[] }, id: FilingCheckId): FilingCheck | undefined =>
  report.items.find((one) => one.id === id)

describe('a part the reader could not open, so the plan holds it with no page', () => {
  // Input: the main file is a PDF that needs a password, so pdfRead.ts answers exactly as its blank() does for it:
  // pages 0, no paper measured, textChecked false, encrypted true. planFiling keeps the part with pages 0.
  // This was the fault: the page loop skips a part of no page, so 'encrypted' was pushed as a pass and blocked was
  // false, and the panel enabled "Make the PDF" over a filing it could not make.
  // Expected now: the locked part blocks the download, and so does a torn one, because neither can be joined.
  it('names a locked part and a torn part as a block, not as a pass', () => {
    const locked = checkFiling(plan([{ ...mainRow, pages: 0 }]), [pdf('main', 0, { encrypted: true })], 'laptop')
    expect(item(locked, 'encrypted')).toEqual({ id: 'encrypted', status: 'block', pages: [] })
    expect(locked.blocked).toBe(true)

    const torn = checkFiling(plan([{ ...mainRow, pages: 0 }]), [pdf('main', 0, { damaged: true })], 'laptop')
    expect(item(torn, 'damaged')).toEqual({ id: 'damaged', status: 'block', pages: [] })
    expect(torn.blocked).toBe(true)
  })

  it('blocks for both when a part with no page is locked and torn', () => {
    const both = checkFiling(plan([{ ...mainRow, pages: 0 }]), [pdf('main', 0, { encrypted: true, damaged: true })], 'laptop')
    expect(item(both, 'encrypted')).toEqual({ id: 'encrypted', status: 'block', pages: [] })
    expect(item(both, 'damaged')).toEqual({ id: 'damaged', status: 'block', pages: [] })
  })

  // Input: a valid PDF that holds no page at all: pdfRead.ts reports pages 0, encrypted false, damaged false.
  // This was the fault: the zero-page part was skipped, 'damaged' passed, and Make was offered over a filing the
  // join then refused with a general error that named nothing.
  // Expected now: the part with no page blocks the download as a damaged one.
  it('blocks a valid PDF that holds no page, as a damaged file', () => {
    const empty = checkFiling(plan([{ ...mainRow, pages: 0 }]), [pdf('main', 0)], 'laptop')
    expect(item(empty, 'damaged')).toEqual({ id: 'damaged', status: 'block', pages: [] })
    expect(item(empty, 'encrypted')).toEqual({ id: 'encrypted', status: 'pass', pages: [] })
    expect(empty.blocked).toBe(true)
  })
})
