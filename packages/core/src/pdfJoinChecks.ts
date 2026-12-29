// Piece S3B-2 (core checks): the honest checks of a joined filing, over facts the reader reports. Pure: no pdf
// library, no I/O, no clock. Contract and decisions: pdfJoinFormat.ts (see decisions 11 and 12).
//
// The report holds one entry per question asked, in the order FilingCheckId writes the ids, and the pages of an entry
// are joined page numbers. A question a setting turns off, or that has nothing to answer, is absent, never a pass: an
// absent check cannot be read as a yes, and a passing check that never ran would be a lie. A page whose text was
// never read is never named as a page without text, and a page the plan does not hold is never named at all.
import type {
  CheckFilingFn, CheckStatus, DeviceClass, FilingCheck, FilingPlan, ImpugnedPlacement, PaperMm, SafeTotalMbFn,
  SourceFacts,
} from './pdfJoinFormat'
import { MAIN_PART_KEY, PAPER_TOLERANCE_MM, PRINCIPAL_PAPER_PREFIX, SAFE_TOTAL_MB_LAPTOP, SAFE_TOTAL_MB_PHONE } from './pdfJoinFormat'
import { applicationOfPlanRow } from './pdfJoinPlan'

/** Decimal MB: 1 MB is 1 000 000 bytes, and the words on the screen say MB (decision 10). */
const BYTES_IN_MB = 1_000_000

// A count a reader reports is data, so a broken one is read as nothing. Nothing is ever grown from it, so a huge or a
// negative number cannot make this file work over pages that are not there.
const countOf = (value: number): number => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

// A page number a reader reports, inside the pages it actually saw.
const isPageIn = (page: number, count: number): boolean => Number.isInteger(page) && page >= 1 && page <= count

// A paper is measured when the reader reported two real lengths. A page of 0 by 0 mm is not a paper: it is a page
// nothing was measured on, so it is never used as the paper the others are compared with.
const isMeasured = (size: PaperMm | undefined): size is PaperMm =>
  size !== undefined && Number.isFinite(size.widthMm) && Number.isFinite(size.heightMm)
  && size.widthMm > 0 && size.heightMm > 0

// Two papers closer than the tolerance are the same paper; pdf-lib works in points and rounds, so an exact match
// would be wrong (PAPER_TOLERANCE_MM).
const differsFrom = (paper: PaperMm, reference: PaperMm): boolean =>
  Math.abs(paper.widthMm - reference.widthMm) >= PAPER_TOLERANCE_MM
  || Math.abs(paper.heightMm - reference.heightMm) >= PAPER_TOLERANCE_MM

// The paper of the first page of the joined file: the page every other page is compared with (decision 12). It is
// known only when the reader measured that page; when it was not measured the paper question has nothing to compare
// against and is not answered at all, rather than answered as a pass.
const referencePaper = (rows: readonly FilingPlan['rows'][number][], byKey: ReadonlyMap<string, SourceFacts>):
  PaperMm | null => {
  for (const row of rows) {
    if (countOf(row.pages) === 0) continue
    const size = byKey.get(row.key)?.pageSizes[0]
    return isMeasured(size) ? size : null
  }
  return null
}

// One reference paper for each application file when the filing is split: a stay application on legal paper is
// compared with its own first page, never with the petition's A4 page.
const referenceByApplication = (
  plan: FilingPlan,
  byKey: ReadonlyMap<string, SourceFacts>,
): ReadonlyMap<string, PaperMm | null> => {
  const references = new Map<string, PaperMm | null>()
  for (const row of plan.rows) {
    const key = applicationOfPlanRow(row)
    if (references.has(key) || countOf(row.pages) === 0) continue
    const size = byKey.get(row.key)?.pageSizes[0]
    references.set(key, isMeasured(size) ? size : null)
  }
  return references
}

/**
 * The ticked impugned orders of an appeal that are not in the appeal's own packet. The rule is one place, read by the
 * pure check and the panel: only in one-PDF-per-application mode, because in a single PDF every annexure is in the
 * same file. The appeal's own packet is the packet of the main paper (MAIN_PART_KEY when it is absent).
 */
export const impugnedElsewhereOf = (
  ticked: readonly ImpugnedPlacement[],
  mainApplication: string,
  onePerApplication: boolean,
): readonly ImpugnedPlacement[] =>
  (onePerApplication ? ticked.filter((one) => one.application !== mainApplication) : [])

const mainApplicationOfPlan = (plan: FilingPlan): string => {
  const rows = Array.isArray(plan.rows) ? plan.rows : []
  const main = rows.find((row) => row.kind === 'main' && !row.key.startsWith(PRINCIPAL_PAPER_PREFIX))
    ?? rows.find((row) => row.key === MAIN_PART_KEY)
  return main === undefined ? MAIN_PART_KEY : applicationOfPlanRow(main)
}

// The total, in decimal MB, this feature agrees to read on that device (decision 11). An unknown device is read as
// the phone, the smaller of the two, so a mistake in the caller can only refuse a filing, never allow one the device
// cannot read.
export const safeTotalMb: SafeTotalMbFn = (device: DeviceClass): number =>
  (device === 'laptop' ? SAFE_TOTAL_MB_LAPTOP : SAFE_TOTAL_MB_PHONE)

/** One made file's share of a check's pages: the application whose packet it is, its 1-based place among the
 *  filing's outputs (the join names the files in that order), and its pages counted from one within that file. */
export interface CheckPagesFile {
  application: string
  fileNumber: number
  pages: readonly number[]
}

/**
 * The pages of a check, split into the files one PDF per application makes: each file's own page numbers, never
 * joined numbers that count through the whole plan. A page the plan does not hold is never named.
 */
export const checkPagesByFile = (plan: FilingPlan, pages: readonly number[]): readonly CheckPagesFile[] => {
  const wanted = new Set<number>()
  for (const page of pages) if (Number.isInteger(page) && page > 0) wanted.add(page)
  if (wanted.size === 0) return []
  const rows = Array.isArray(plan.rows) ? plan.rows : []
  const order: string[] = []
  const nextLocal = new Map<string, number>()
  const placed: { application: string; firstPage: number; localFirst: number; count: number }[] = []
  for (const row of rows) {
    const application = applicationOfPlanRow(row)
    let localFirst = nextLocal.get(application)
    if (localFirst === undefined) {
      order.push(application)
      localFirst = 1
      nextLocal.set(application, 1)
    }
    const firstPage = row.firstPage
    const count = countOf(row.pages)
    if (Number.isInteger(firstPage) && firstPage >= 1 && count > 0) {
      placed.push({ application, firstPage, localFirst, count })
      nextLocal.set(application, localFirst + count)
    }
  }
  const byFile = new Map<string, Set<number>>()
  for (const page of wanted) {
    for (const row of placed) {
      if (page >= row.firstPage && page < row.firstPage + row.count) {
        const local = row.localFirst + page - row.firstPage
        const held = byFile.get(row.application)
        if (held === undefined) byFile.set(row.application, new Set<number>([local]))
        else held.add(local)
        break
      }
    }
  }
  const out: CheckPagesFile[] = []
  order.forEach((application, at) => {
    const local = byFile.get(application)
    if (local === undefined || local.size === 0) return
    out.push({ application, fileNumber: at + 1, pages: [...local].sort((a, b) => a - b) })
  })
  return out
}

/** One finished file that is larger than the size limit, with how many bytes it is over. */
export interface FinishedOverLimit {
  /** Its place in the outputs the join returned, in filing order. */
  index: number
  bytes: number
  overBytes: number
}

// The made files carry overhead the inputs did not have (page numbers, bookmarks, the PDF structure), so the real
// bytes of every finished file are measured again before any of them is handed to Save. A limit that is absent or
// broken is read as no limit, the same way the plan reads it.
export const finishedOverLimit = (
  outputs: readonly { bytes: Uint8Array }[],
  limitMb: number | null,
): readonly FinishedOverLimit[] => {
  if (typeof limitMb !== 'number' || !Number.isFinite(limitMb) || limitMb <= 0) return []
  const limitBytes = limitMb * BYTES_IN_MB
  const over: FinishedOverLimit[] = []
  outputs.forEach((output, index) => {
    const bytes = typeof output.bytes?.byteLength === 'number' ? output.bytes.byteLength : 0
    if (bytes > limitBytes) over.push({ index, bytes, overBytes: bytes - limitBytes })
  })
  return over
}

// The sum of the File sizes chosen so far, including files still being read, measured against the device budget
// before any byte is read. A broken size is read as nothing, so a mistake in the caller can only refuse.
export const overDeviceMemory = (sizes: Iterable<number>, device: DeviceClass): boolean => {
  let total = 0
  for (const size of sizes) if (Number.isFinite(size) && size > 0) total += size
  return total > safeTotalMb(device) * BYTES_IN_MB
}

export const checkFiling: CheckFilingFn = (plan, facts, device) => {
  // Facts by the key they belong to. Two facts for one key is a fault of the reader, not of the filing: the first is
  // used, so one input never answers differently from one run to the next.
  const byKey = new Map<string, SourceFacts>()
  for (const fact of facts) if (!byKey.has(fact.key)) byKey.set(fact.key, fact)
  const splitByApplication = plan.settings.onePerApplication === true
  const reference = splitByApplication ? null : referencePaper(plan.rows, byKey)
  const referencesByApplication = splitByApplication ? referenceByApplication(plan, byKey) : new Map()
  const paperReferenceKnown = splitByApplication
    ? [...referencesByApplication.values()].some((value) => value !== null)
    : reference !== null

  // One pass over the pages of the plan; each set holds joined page numbers (plan.rows[at].firstPage + n - 1).
  const encrypted = new Set<number>()
  const damaged = new Set<number>()
  const signed = new Set<number>()
  const withForm = new Set<number>()
  const rotated = new Set<number>()
  const unmeasured = new Set<number>()
  const offPaper = new Set<number>()
  const withoutText = new Set<number>()
  const unknownText = new Set<number>()
  // How many pages of the joined file the text question was actually asked about. Zero means it was never answered,
  // and then no_text is absent rather than a pass.
  let answered = 0
  // True once a reader has counted a part's form fields: only then is the form question answered at all.
  let formSeen = false
  // A part the reader could not open at all (a password, a torn file, a picture renamed .pdf) comes back with no page,
  // so the page loop below never reaches its facts. It is held here instead: a locked or torn part cannot be joined,
  // and a filing that cannot be made is never passed as if it could.
  let lockedPart = false
  let tornPart = false

  for (const row of plan.rows) {
    const count = countOf(row.pages)
    if (count === 0) {
      const unseen = byKey.get(row.key)
      if (unseen?.encrypted === true) lockedPart = true
      if (unseen?.damaged === true) tornPart = true
      continue
    }
    // A part the reader reported nothing about is not fine: its pages are named as unmeasured and as unknown below,
    // never passed. A part the reader saw fewer pages of than the plan holds is read the same way.
    const fact = byKey.get(row.key) ?? null
    // The pages of this part the text question was answered about. A reader that says it never asked it, or never
    // reported the part at all, leaves every page unknown.
    const seen = fact === null || !fact.textChecked ? 0 : Math.min(count, countOf(fact.pages))
    const textPages = new Set<number>()
    if (fact !== null) for (const page of fact.textPages) if (isPageIn(page, seen)) textPages.add(page)
    const sizes = fact?.pageSizes ?? []
    // A page number past the end of a part is not a page of this filing and is never named.
    if (fact !== null) for (const page of fact.rotated) if (isPageIn(page, count)) rotated.add(row.firstPage + page - 1)

    for (let page = 1; page <= count; page += 1) {
      const joined = row.firstPage + page - 1
      if (fact !== null) {
        if (fact.encrypted) encrypted.add(joined)
        if (fact.damaged) damaged.add(joined)
        if (fact.signed) signed.add(joined)
        // A form field is lost by the copy as well, so its part's pages are named before the join (decision 5).
        if (fact.formFields !== undefined) formSeen = true
        if ((fact.formFields ?? 0) > 0) withForm.add(joined)
      }
      const size = page <= sizes.length ? sizes[page - 1] : undefined
      if (isMeasured(size)) {
        const rowReference = splitByApplication
          ? referencesByApplication.get(applicationOfPlanRow(row)) ?? null
          : reference
        if (rowReference !== null && differsFrom(size, rowReference)) offPaper.add(joined)
      } else {
        // Nothing was measured on this page: a picture has no layer to measure (decision 14), and a page the reader
        // never reported is just as unmeasured.
        unmeasured.add(joined)
      }
      if (page > seen) {
        // The text question was never asked about this page, so it is unknown and never a page without text.
        unknownText.add(joined)
        continue
      }
      answered += 1
      if (!textPages.has(page)) withoutText.add(joined)
    }
  }

  const limitMb = plan.settings.sizeLimitMb
  const checkPaper = plan.settings.checkPaper !== false
  const totalBytes = Number.isFinite(plan.totalBytes) ? Math.max(0, plan.totalBytes) : 0
  const safeBytes = safeTotalMb(device) * BYTES_IN_MB
  const ascending = (left: number, right: number): number => left - right

  const items: FilingCheck[] = []
  const push = (id: FilingCheck['id'], status: CheckStatus, pages: Iterable<number> = []): void => {
    items.push({ id, status, pages: [...pages].sort(ascending) })
  }

  // The order below is the order of FilingCheckId, so two runs of one input print alike. A question with nothing to
  // answer is simply not pushed.
  // Nothing to join at all: asked only when the plan holds no part, because a plan with parts already answers it.
  if (plan.rows.length === 0) push('no_files', 'block')
  const tickedOrders = Array.isArray(plan.impugnedOrders) ? plan.impugnedOrders : []
  const filedAnnexures = new Set(plan.rows.map((row) => row.annexureId).filter((id): id is string => typeof id === 'string'))
  const impugnedUnfiled = tickedOrders.some((one) => !filedAnnexures.has(one.annexureId))
  push('missing_file', plan.missing.length > 0 || impugnedUnfiled ? 'block' : 'pass')
  push('unmatched_file', plan.unmatched.length > 0 ? 'warn' : 'pass')
  // One PDF per application: a packet with annexures and no principal paper would be a PDF of annexures alone, so it
  // blocks. In single-PDF mode there is no packet of its own and the question is not asked.
  if (splitByApplication) {
    const withMain = new Set<string>()
    for (const row of plan.rows) if (row.kind === 'main') withMain.add(applicationOfPlanRow(row))
    const annexureOnly = plan.rows.some((row) => row.kind === 'annexure' && !withMain.has(applicationOfPlanRow(row)))
    push('no_principal_paper', annexureOnly ? 'block' : 'pass')
  }
  // In one PDF per application the ticked impugned order or decree of an appeal must be in the appeal's own packet.
  // The question is asked when the plan names a ticked order, and never in single-PDF mode.
  const tickedImpugned = Array.isArray(plan.impugnedOrders) ? plan.impugnedOrders : []
  if (splitByApplication && tickedImpugned.length > 0) {
    const outside = impugnedElsewhereOf(tickedImpugned, mainApplicationOfPlan(plan), true)
    push('impugned_elsewhere', outside.length > 0 ? 'block' : 'pass')
  }
  // A part the reader could not open blocks its own check, even when the plan holds it with no page at all: a locked
  // or torn file has no joined page to name, so the pages are empty and the block speaks for the whole filing.
  push('encrypted', encrypted.size > 0 || lockedPart ? 'block' : 'pass', encrypted)
  push('damaged', damaged.size > 0 || tornPart ? 'block' : 'pass', damaged)
  // The limit belongs to the court's portal and is off by default (decision 10): with no limit there is no question.
  // When the filing is split into one PDF per application, each output is filed on its own, so the limit is asked
  // of each application's bytes (the same grouping the join uses), never of the whole filing's total.
  if (typeof limitMb === 'number' && Number.isFinite(limitMb) && limitMb > 0) {
    const limitBytes = limitMb * BYTES_IN_MB
    let overLimit: boolean
    if (plan.settings.onePerApplication === true) {
      const groupBytes = new Map<string, number>()
      for (const row of plan.rows) {
        const name = applicationOfPlanRow(row)
        const bytes = Number.isFinite(row.bytes) ? Math.max(0, row.bytes) : 0
        groupBytes.set(name, (groupBytes.get(name) ?? 0) + bytes)
      }
      overLimit = [...groupBytes.values()].some((bytes) => bytes > limitBytes)
    } else {
      overLimit = totalBytes > limitBytes
    }
    push('over_limit', overLimit ? 'block' : 'pass')
  }
  push('too_large_for_device', totalBytes > safeBytes ? 'block' : 'pass')
  // The paper questions are asked only when the advocate left them on, and only about what was measured.
  if (checkPaper && unmeasured.size > 0) push('paper_unchecked', 'warn', unmeasured)
  if (checkPaper && paperReferenceKnown) push('paper_differs', offPaper.size > 0 ? 'warn' : 'pass', offPaper)
  if (answered > 0) push('no_text', withoutText.size > 0 ? 'warn' : 'pass', withoutText)
  push('text_unknown', unknownText.size > 0 ? 'warn' : 'pass', unknownText)
  push('rotated', rotated.size > 0 ? 'warn' : 'pass', rotated)
  // A part that carries a signature loses it in the copy (decision 5), so the pages of that part are named.
  push('signature_lost', signed.size > 0 ? 'warn' : 'pass', signed)
  // A filled form field is lost the same way: the copy takes the page and not the form it belongs to. Asked only
  // when a reader counted the fields of some part, because a reader that never looked answers nothing.
  if (formSeen) push('form_fields_lost', withForm.size > 0 ? 'warn' : 'pass', withForm)

  // A file that names no annexure of this draft would be dropped from the joined file without a word, so the filing
  // does not go out while one is held: the entry says what happened, and the download stays closed.
  const blocked = items.some((item) => item.status === 'block') || plan.unmatched.length > 0
  const warned = !blocked && items.some((item) => item.status === 'warn')
  return { items, blocked, warned }
}
