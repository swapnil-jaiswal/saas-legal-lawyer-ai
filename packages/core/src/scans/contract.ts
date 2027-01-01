// Prepare scans for filing: the shapes every part shares. Lead-owned: no piece edits this file.
//
// Decisions
//  1. Everything happens in this browser. Nothing is stored, logged or sent, and the chosen files are never changed.
//  2. No court rule is guessed. The size limit has no default (null, and the screen says so), and paper and colour are
//     the advocate's choice. Every page is grey unless the advocate chooses black and white for that page. The app
//     names what it measured, never that a court will accept the file.
//  3. A picture is never enlarged: extra pixels would only hide a poor scan. It is brought down to 300 dpi at most.
//  4. Resolution is never lowered to meet the size limit. Grey pictures may be pressed harder, in the steps of
//     GREY_QUALITIES; when the last step is still too large the file is made and named as over the limit.
//  5. The finished PDF is made of pictures, so its text can't be searched, and the list of results always says so.
//  6. Bookmarks, page numbers and annexure labels belong to "One PDF for e-filing", which takes this PDF as a file.
//  7. Pages are worked on one at a time and no full-size picture is kept, because a phone has little memory.

/** One grey picture: a byte a pixel, 0 black to 255 white, rows from the top. */
export interface GreyPlane { width: number; height: number; data: Uint8Array }

export type QuarterTurn = 0 | 90 | 180 | 270
/** How much is cut from each edge, as a part of the turned and straightened page: 0 to CROP_MAX. */
export interface CropEdges { top: number; right: number; bottom: number; left: number }
/** Applied in this order: the quarter turn, the small tilt, the crop. Both turns are clockwise. */
export interface PageEdits { turn: QuarterTurn; tilt: number; crop: CropEdges }

export const CROP_MAX = 0.45
/** Degrees, either way. A page further off than this was turned, not tilted. */
export const TILT_MAX = 10
export const NO_EDITS: PageEdits = { turn: 0, tilt: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 } }

export type ScanColour = 'black_white' | 'grey'
export type ScanPaper = 'legal' | 'a4'
export interface ScanOptions {
  colour: ScanColour
  paper: ScanPaper
  /** Decimal MB, as the join counts them. null means no limit was given. */
  sizeLimitMb: number | null
}
export const DEFAULT_OPTIONS: ScanOptions = { colour: 'grey', paper: 'legal', sizeLimitMb: null }

export const SCAN_DPI = 300
/** Measured at 200 dpi on A4: 0.8 keeps 8-point print clean; lower steps are only for the size limit. */
export const GREY_QUALITIES: readonly number[] = [0.8, 0.6, 0.4]
/** The most pages held at once, over all files. */
export const MAX_SCAN_PAGES = 300
/** The most pixels one page is drawn with. Some phones refuse a larger canvas (16.7 million on an iPhone). */
export const MAX_DRAW_PIXELS = 16_000_000

export type ScanRefusal = 'unsupported' | 'heic' | 'damaged' | 'password' | 'too_many_pages' | 'too_large'
  /** The part of the app that reads PDFs could not be loaded: the file itself may be sound. */
  | 'no_reader'

/** One page the advocate can see and change. It holds no picture: render makes one each time it is asked. */
export interface ScanPage {
  id: string
  fileName: string
  /** The place of the page in its own file, from 1. A photo is 1 of 1. */
  pageNumber: number
  pagesInFile: number
  kind: 'photo' | 'pdf'
  /** Width over height of the page as it is seen, before any edit. */
  aspect: number
  /**
   * Pixels on the longer side of the page as its picture gives them. null when a PDF page is not plainly one scan: it
   * has other words, lines or stamps on it, or pictures of different detail. Such a page is drawn at the size asked for.
   */
  nativeLongSide: number | null
  /** The page holds typed text, which is lost when the page becomes a picture. */
  hasText: boolean
  /** The page holds a note, or a form value, that will not stand in its picture. */
  undrawnNote?: boolean
  undrawnField?: boolean
  /** The page as it is seen, upright, on white, about `longSide` pixels long and never larger than the picture itself. */
  render(longSide: number): Promise<GreyPlane>
}

export type OpenedScan = { ok: true; pages: ScanPage[]; close(): void } | { ok: false; reason: ScanRefusal }

/** colour is the advocate's choice for this page; when absent, the options' colour (grey by default) is used. */
export interface ChosenPage { page: ScanPage; edits: PageEdits; colour?: ScanColour }

/** What was measured of one finished page. dpi is null when the original's own detail isn't known. */
export interface PageFacts {
  dpi: number | null
  hadText: boolean
  undrawnNote?: boolean
  undrawnField?: boolean
  /** The colour this page was saved in. */
  colour?: ScanColour
  /** The page was chosen black and white, but a dark edge shadow could not be told from a solid mark, so it is kept grey. */
  keptGrey?: boolean
  /** True when the size limit made this page's grey picture lower in quality. */
  loweredQuality?: boolean
}

export interface ScanPdfFacts { bytes: number; pages: readonly PageFacts[]; options: ScanOptions }

export type BuiltScan =
  | { ok: true; bytes: Uint8Array; facts: ScanPdfFacts }
  | { ok: false; reason: 'cancelled' }
  /** The page at this place (from 1) could not be drawn or pressed. */
  | { ok: false; reason: 'page_failed'; page: number }

/** One line of the list shown with the PDF. met: true, false, or null for a plain note. */
export interface ReportLine { key: string; params: Record<string, string | number>; met: boolean | null }
