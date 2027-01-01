// The list shown with the finished PDF: what was measured, what fell short and what the PDF is not. Every line names a
// fact about the file. None says that a court will accept it.
import type { ReportLine, ScanPdfFacts } from './contract'


const MB = 1_000_000
/** Under this many dots an inch a page counts as low. A rounding of 300 (299.6, say) does not. */
const LOW_DPI = 299

/** The page numbers as runs: 1, 2, 3, 5 is "1-3, 5". */
const pageRuns = (pages: number[]): string => {
  const parts: string[] = []
  for (let i = 0; i < pages.length; ) {
    let last = i
    while (last + 1 < pages.length && pages[last + 1] === pages[last]! + 1) last += 1
    parts.push(last === i ? `${pages[i]}` : `${pages[i]}-${pages[last]}`)
    i = last + 1
  }
  return parts.join(', ')
}

const sizeLine = ({ bytes, pages, options }: ScanPdfFacts): ReportLine => {
  // Decimal MB, rounded up to a tenth and never below 0.1, so a file over the limit never shows the limit's own number.
  const tenths = Math.max(1, Math.ceil(bytes / 100_000))
  const size = tenths / 10
  const limit = options.sizeLimitMb
  if (limit === null) return { key: 'scans.report.size_no_limit', params: { size: String(size) }, met: null }
  // Met is judged on the bytes, before any rounding.
  if (bytes > limit * MB) {
    const anyGrey = pages.some((page) => (page.colour ?? options.colour) === 'grey')
    const lowered = pages.some((page) => page.loweredQuality === true)
    // When quality was already lowered to try to fit, the advice for black and white carries the warning that it can lose ink.
    const key = anyGrey ? (lowered ? 'scans.report.size_over_lowered' : 'scans.report.size_over') : 'scans.report.size_over_bw'
    return { key, params: { size: String(size), limit: String(limit) }, met: false }
  }
  // Rounding up must not show a number above the limit, so a file just under 18.05 MB shows 18.05.
  return { key: 'scans.report.size_under', params: { size: String(Math.min(size, limit)), limit: String(limit) }, met: true }
}

export const scanReport = (facts: ScanPdfFacts): ReportLine[] => {
  const numbered = facts.pages.map((page, i) => ({ page, number: i + 1 }))
  const typed = numbered.filter((one) => one.page.hadText).map((one) => one.number)
  // A typed page has no dots of its own. A scan with a text layer has both, so its dots are still judged.
  const judged = numbered.filter((one) => one.page.dpi !== null || !one.page.hadText)
  const low = judged.filter((one) => one.page.dpi !== null && one.page.dpi < LOW_DPI).map((one) => one.number)
  const unknown = judged.filter((one) => one.page.dpi === null).map((one) => one.number)
  const lines: ReportLine[] = [sizeLine(facts)]
  // Pages whose grey picture was saved at a lower quality to fit the limit are named, so the advocate can look at them.
  const lowered = numbered.filter((one) => one.page.loweredQuality === true).map((one) => one.number)
  if (lowered.length > 0) {
    lines.push({ key: lowered.length === 1 ? 'scans.report.quality_page' : 'scans.report.quality_pages', params: { pages: pageRuns(lowered) }, met: false })
  }

  if (low.length > 0) lines.push({ key: low.length === 1 ? 'scans.report.low_page' : 'scans.report.low_pages', params: { pages: pageRuns(low) }, met: false })
  else if (judged.length > 0 && unknown.length === 0) lines.push({ key: 'scans.report.dpi_ok', params: {}, met: true })
  if (unknown.length > 0) lines.push({ key: unknown.length === 1 ? 'scans.report.dpi_unknown_page' : 'scans.report.dpi_unknown_pages', params: { pages: pageRuns(unknown) }, met: null })
  if (typed.length > 0) lines.push({ key: typed.length === 1 ? 'scans.report.typed_page' : 'scans.report.typed_pages', params: { pages: pageRuns(typed) }, met: false })
  const notes = numbered.filter((one) => one.page.undrawnNote === true).map((one) => one.number)
  const fields = numbered.filter((one) => one.page.undrawnField === true).map((one) => one.number)
  if (notes.length > 0) lines.push({ key: notes.length === 1 ? 'scans.report.note_page' : 'scans.report.note_pages', params: { pages: pageRuns(notes) }, met: false })
  if (fields.length > 0) lines.push({ key: fields.length === 1 ? 'scans.report.field_page' : 'scans.report.field_pages', params: { pages: pageRuns(fields) }, met: false })
  const colours = numbered.map((one) => one.page.colour ?? facts.options.colour)
  const kept = numbered.filter((one) => one.page.keptGrey === true).map((one) => one.number)
  if (kept.length > 0) {
    lines.push({ key: kept.length === 1 ? 'scans.report.kept_grey_page' : 'scans.report.kept_grey_pages', params: { pages: pageRuns(kept) }, met: null })
  }
  const anyGrey = colours.some((colour) => colour === 'grey')
  const anyBw = colours.some((colour) => colour === 'black_white')
  const colour = anyGrey && anyBw ? 'colour_mixed' : anyGrey ? 'colour_grey' : 'colour_bw'
  lines.push({ key: `scans.report.${colour}`, params: {}, met: null })
  if (anyBw) lines.push({ key: 'scans.bw_warning', params: {}, met: null })
  lines.push({ key: facts.options.paper === 'a4' ? 'scans.report.paper_a4' : 'scans.report.paper_legal', params: {}, met: null })
  lines.push({ key: 'scans.report.not_searchable', params: {}, met: null })
  lines.push({ key: 'scans.report.bookmarks', params: {}, met: null })
  lines.push({ key: 'scans.report.check_rule', params: {}, met: null })
  return lines
}

/** The name of the finished file, from the draft's own name: its a-z and 0-9 words, in lower case. */
export const scanFileName = (title: string): string => {
  const words = title.toLowerCase().match(/[a-z0-9]+/g) ?? []
  // "-scans.pdf" is 10 characters, so 70 are left for the name to keep the whole file name at 80 or fewer.
  const base = words.join('-').slice(0, 70).replace(/-+$/, '')
  return base ? `${base}-scans.pdf` : 'scans.pdf'
}
