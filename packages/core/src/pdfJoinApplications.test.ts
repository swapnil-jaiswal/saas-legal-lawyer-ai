// Piece q4-pdf-split: "One PDF per application" in the pure plan. A part carries the application it is filed in;
// a part that names none is filed in the petition, whose key is MAIN_PART_KEY. The default is still one PDF.
import { describe, expect, it } from 'vitest'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
import type { FilingRowInput, FilingSettings } from '@arzi/core/pdfJoinFormat'
import { DRAFT_FILING_KEY, MAIN_PART_KEY } from '@arzi/core/pdfJoinFormat'
import {
  bookmarksOf, defaultFilingSettings, parseFilingSettings, planApplicationOutputs, planFiling, readFilingSettings,
  withFilingSettings,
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

  it('keeps the application a row names, and files an annexure without one with the main petition', () => {
    const plan = planFiling([
      main(2, 10, 'stay'),
      file('a1', 1, 10, 'stay'),
      file('a2', 1, 10),
    ], annexures, DEFAULTS)
    // A row that names no application is the main petition, never the application the main document is filed with.
    expect(plan.rows.map((row) => [row.key, row.application]))
      .toEqual([['main', 'stay'], ['a1', 'stay'], ['a2', 'main']])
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

  it('lists an annexure with no stored application as unassigned, and files it with the main petition', () => {
    const plan = planFiling([main(2, 10, 'stay'), file('a1', 1, 10), file('a2', 1, 10, 'stay')], annexures, DEFAULTS)
    // Decision (f7-orphan-c): the main paper is followed at once by all annexures of its own application (stay),
    // then the other packets. The unassigned annexure is in the main petition packet, after the stay packet.
    expect(plan.rows.map((row) => [row.key, row.application]))
      .toEqual([['main', 'stay'], ['a2', 'stay'], ['a1', 'main']])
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

// Option (a): each application packet is that application's own principal paper plus the annexures filed with it.
// An annexure goes to the main packet when it names no application, or when its application has no paper.
const paper = (application: string, pages: number, bytes: number): FilingRowInput =>
  ({ key: `principal:${application}`, kind: 'main', label: null, title: `${application} paper`, annexureId: null,
    pages, bytes, application })

describe('planFiling, principal papers and the packet of each application', () => {
  const annexures = [annexure('a1', 'Annexure A-1', 'Notice'), annexure('a2', 'Annexure A-2', 'Reply')]

  it('keeps each annexure in its own application packet, after that application paper', () => {
    const plan = planFiling([main(2, 10), paper('stay', 1, 10), file('a1', 1, 10, 'stay'), file('a2', 1, 10)],
      annexures, DEFAULTS)
    // Decision (f7-orphan-c): the main paper is followed at once by all its own annexures (a2 belongs to the main
    // petition packet), then the stay packet, so the main paper is never separated from its annexures.
    expect(plan.rows.map((row) => [row.key, row.application, row.firstPage]))
      .toEqual([['main', 'main', 1], ['a2', 'main', 3], ['principal:stay', 'stay', 4], ['a1', 'stay', 5]])
    expect(plan.unassigned).toEqual(['a2'])
    expect(plan.withoutPaper).toEqual([])
    const outputs = planApplicationOutputs(plan)
    expect(outputs.map((output) => [output.rows[0]!.application, output.totalPages, output.rows.map((row) => row.key)]))
      .toEqual([[MAIN_PART_KEY, 3, ['main', 'a2']], ['stay', 2, ['principal:stay', 'a1']]])
  })

  it('files an annexure named for an application with no paper in the main packet and says why', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10, 'stay'), file('a2', 1, 10)], annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.application)).toEqual([MAIN_PART_KEY, MAIN_PART_KEY, MAIN_PART_KEY])
    expect(plan.unassigned).toEqual(['a1', 'a2'])
    expect(plan.withoutPaper).toEqual(['stay'])
    expect(planApplicationOutputs(plan)).toHaveLength(1)
  })

  it('makes no annexure-only packet when the application paper is the only row given for it', () => {
    const plan = planFiling([main(2, 10), paper('stay', 1, 10), file('a1', 1, 10)], annexures, DEFAULTS)
    const outputs = planApplicationOutputs(plan)
    // A paper with no annexures is its own application packet; an annexure is never filed without its paper.
    expect(outputs.map((output) => output.rows.map((row) => row.key))).toEqual([['main', 'a1'], ['principal:stay']])
    expect(plan.withoutPaper).toEqual([])
  })

  // Decision: packets stay contiguous in one joined PDF. The main document is first, then each packet as a whole in
  // the shared annexure order, packets in the order their first annexure is filed. This test added by 4c963213
  // expected interleaving (main, a1, principal, a2, a3); that was the bug, now changed to contiguous packets.
  it('keeps packets contiguous in the shared order inside each packet even when annexures alternate across packets', () => {
    const three = [annexure('a1', 'A-1', 'One'), annexure('a2', 'A-2', 'Two'), annexure('a3', 'A-3', 'Three')]
    const plan = planFiling([
      main(2, 10), paper('condonation_application', 1, 10),
      file('a1', 1, 10, 'main'), file('a2', 1, 10, 'condonation_application'), file('a3', 1, 10, 'main'),
    ], three, { ...DEFAULTS, order: ['a1', 'a2', 'a3'] }, 'first_appeal')
    expect(plan.rows.filter((row) => row.kind === 'annexure').map((row) => row.annexureId))
      .toEqual(['a1', 'a3', 'a2'])
    expect(plan.rows.map((row) => row.key))
      .toEqual(['main', 'a1', 'a3', 'principal:condonation_application', 'a2'])
  })

  it('keeps three alternating application packets contiguous with correct pages and bookmarks', () => {
    const list = [annexure('a1', 'A-1', 'One'), annexure('a2', 'A-2', 'Two'), annexure('a3', 'A-3', 'Three'),
      annexure('a4', 'A-4', 'Four'), annexure('a5', 'A-5', 'Five')]
    const plan = planFiling([
      main(2, 10), paper('stay', 3, 10), paper('condonation_application', 1, 10),
      file('a1', 2, 10, 'main'), file('a2', 1, 10, 'stay'), file('a3', 1, 10, 'condonation_application'),
      file('a4', 1, 10, 'main'), file('a5', 2, 10, 'stay'),
    ], list, { ...DEFAULTS, order: ['a1', 'a2', 'a3', 'a4', 'a5'] })
    expect(plan.rows.map((row) => row.key)).toEqual([
      'main', 'a1', 'a4',
      'principal:stay', 'a2', 'a5',
      'principal:condonation_application', 'a3',
    ])
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([
      ['main', 1], ['a1', 3], ['a4', 5], ['principal:stay', 6], ['a2', 9], ['a5', 10],
      ['principal:condonation_application', 12], ['a3', 13],
    ])
    expect(bookmarksOf(plan).map((mark) => [mark.title, mark.page])).toEqual([
      ['Petition file', 1], ['A-1 Paper a1', 3], ['A-4 Paper a4', 5], ['stay paper', 6], ['A-2 Paper a2', 9],
      ['A-5 Paper a5', 10], ['condonation_application paper', 12], ['A-3 Paper a3', 13],
    ])
    const outputs = planApplicationOutputs(plan)
    expect(outputs.map((output) => output.rows.map((row) => row.key))).toEqual([
      ['main', 'a1', 'a4'], ['principal:stay', 'a2', 'a5'], ['principal:condonation_application', 'a3'],
    ])
  })

  it('keeps the main paper next to all its annexures even when a stay annexure comes first in the saved order', () => {
    const list = [
      annexure('a1', 'A-1', 'Stay one'), annexure('a2', 'A-2', 'Petition one'),
      annexure('a3', 'A-3', 'Stay two'), annexure('a4', 'A-4', 'Petition two'),
    ]
    const plan = planFiling([
      main(2, 10), paper('stay', 3, 10),
      file('a1', 1, 10, 'stay'), file('a2', 2, 10, 'main'), file('a3', 1, 10, 'stay'), file('a4', 1, 10, 'main'),
    ], list, { ...DEFAULTS, order: ['a1', 'a2', 'a3', 'a4'] })
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([
      ['main', 1], ['a2', 3], ['a4', 5], ['principal:stay', 6], ['a1', 9], ['a3', 10],
    ])
    expect(bookmarksOf(plan).map((mark) => [mark.title, mark.page])).toEqual([
      ['Petition file', 1], ['A-2 Paper a2', 3], ['A-4 Paper a4', 5], ['stay paper', 6],
      ['A-1 Paper a1', 9], ['A-3 Paper a3', 10],
    ])
    expect(planApplicationOutputs(plan).map((output) => output.rows.map((row) => row.key))).toEqual([
      ['main', 'a2', 'a4'], ['principal:stay', 'a1', 'a3'],
    ])
  })

  it('keeps a ticked impugned order in the appeal packet next to the appeal paper when the saved order starts elsewhere', () => {
    const list = [
      annexure('a1', 'A-1', 'Stay one'), annexure('a2', 'A-2', 'Impugned order'),
      annexure('a3', 'A-3', 'Stay two'), annexure('a4', 'A-4', 'Appeal reply'),
    ].map((one) => (one.id === 'a2' ? { ...one, impugned: true } : one))
    const plan = planFiling([
      main(2, 10), paper('stay', 1, 10),
      file('a1', 1, 10, 'stay'), file('a2', 2, 10, 'main'), file('a3', 1, 10, 'stay'), file('a4', 1, 10, 'main'),
    ], list, { ...DEFAULTS, order: ['a1', 'a2', 'a3', 'a4'] }, 'first_appeal')
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([
      ['main', 1], ['a2', 3], ['a4', 5], ['principal:stay', 6], ['a1', 7], ['a3', 8],
    ])
    expect(plan.rows.filter((row) => row.kind === 'annexure').map((row) => row.annexureId))
      .toEqual(['a2', 'a4', 'a1', 'a3'])
    expect(planApplicationOutputs(plan).map((output) => output.rows.map((row) => row.key))).toEqual([
      ['main', 'a2', 'a4'], ['principal:stay', 'a1', 'a3'],
    ])
  })

  it('keeps the ticked impugned order first among annexures and its appeal packet contiguous', () => {
    const appealList = [
      annexure('a1', 'A-1', 'First'), annexure('a2', 'A-2', 'Impugned order', 'stay'),
      annexure('a3', 'A-3', 'Third'), { ...annexure('a2', 'A-2', 'Impugned order', 'stay'), impugned: true },
    ]
    const list = [appealList[0]!, appealList[3]!, appealList[2]!]
    const plan = planFiling([
      main(2, 10), paper('stay', 1, 10),
      file('a1', 1, 10, 'main'), file('a2', 1, 10, 'stay'), file('a3', 1, 10, 'main'),
    ], list, { ...DEFAULTS, order: ['a1', 'a2', 'a3'] }, 'first_appeal')
    // Decision (f7-orphan-c): main paper, then all its own annexures (a1, a3), then the stay packet (paper, a2).
    expect(plan.rows.map((row) => [row.key, row.firstPage])).toEqual([
      ['main', 1], ['a1', 3], ['a3', 4], ['principal:stay', 5], ['a2', 6],
    ])
    expect(plan.rows.filter((row) => row.kind === 'annexure').map((row) => row.annexureId))
      .toEqual(['a1', 'a3', 'a2'])
    expect(bookmarksOf(plan).map((mark) => [mark.title, mark.page])).toEqual([
      ['Petition file', 1], ['A-1 Paper a1', 3], ['A-3 Paper a3', 4], ['stay paper', 5], ['A-2 Paper a2', 6],
    ])
  })

  it('reads an old draft with no assignments as one petition PDF, every annexure listed as unassigned', () => {
    const plan = planFiling([main(2, 10), file('a1', 1, 10), file('a2', 1, 10)], annexures, DEFAULTS)
    expect(plan.rows.map((row) => row.key)).toEqual(['main', 'a1', 'a2'])
    expect(plan.unassigned).toEqual(['a1', 'a2'])
    expect(plan.withoutPaper).toEqual([])
    expect(planApplicationOutputs(plan).map((output) => output.totalPages)).toEqual([4])
  })

  it('never takes a principal paper for the main document, and the main row stays the petition', () => {
    const plan = planFiling([paper('stay', 1, 10), main(2, 10), paper('main', 5, 10), file('a1', 1, 10, 'stay')],
      annexures, DEFAULTS)
    expect(plan.rows.map((row) => [row.key, row.application])).toEqual([['main', 'main'], ['principal:stay', 'stay'], ['a1', 'stay']])
    expect(plan.totalPages).toBe(4)
  })
})
