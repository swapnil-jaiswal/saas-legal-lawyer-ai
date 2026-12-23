// Contract for "one PDF for e-filing" (stream S3B). Types, limits and signatures only. Planner-owned: no piece edits
// this file. Each block names the file that implements it.
//
// What the owner asked for: the advocate files one PDF, made in the browser. The app never makes the court pages:
// making them from scratch would not match the Word file and Hindi would break. The advocate saves the finished Word
// file as PDF and adds the annexure PDFs, and the app joins them, in the index order, with bookmarks, page numbers and
// honest checks. Everything stays in the browser.
//
// DECISIONS (docs/ is closed, so they are written here):
//
// 1. What is stored, and where. Nothing but the chosen order and the settings reaches the draft: one record under
//    DRAFT_FILING_KEY ('pdf-filing') in the matter body, read and written only by pdfJoinPlan.ts. 'pdf-filing' is not a
//    matterOps KNOWN_KEY: parseMatterBody keeps it as an extension field, untouched, the way 'pageSettings' is kept. The
//    files themselves are held in the panel's own memory, never in the draft, never synced, never in a backup file.
//    So the order survives a reload and the files do not: the panel says plainly that the files must be added again
//    and keeps the order it already has. A draft with no 'pdf-filing' key opens, prints and downloads exactly as today.
//
// 2. The parts of the joined file. A part is either the finished Word file saved as PDF (the main part, always first)
//    or one annexure of the matter, named by its own id. The main part is never reordered: it is the document, and an
//    order entry for it is ignored. Only the annexures move.
//
// 3. Order. The annexure list order of the draft is the filing order until the advocate changes it. The change is
//    stored as the annexure ids in the chosen order (FilingSettings.order); an annexure the order does not name yet
//    follows in list order, so a new annexure is filed without disturbing the rest. Drag and the keyboard both call
//    moveFilingPart, so they can never disagree.
//
// 4. Matching. Each file is matched to an annexure by the id the panel gives it. An annexure with no file is named on
//    the screen and blocks the download (`missing_file`): a joined file that leaves out a paper the index lists is
//    worse than no file. A file that names no annexure of this draft is reported (`unmatched_file`) and never filed
//    silently under a name the advocate did not choose.
//
// 5. What joining does to the pages. Pages are copied, so text stays text and searchable, and no page becomes a
//    picture. A digital signature already in an added file does not survive the copy into a new document: it is
//    detected with pdf-lib and warned about before the join (`signature_lost`), and the advocate decides.
//
// 6. Bookmarks. One bookmark per part, at the part's first page in the joined file. The title is the part's own data:
//    the annexure's label from the matter, which the court template's pattern made, and its description. No court word
//    and no invented title is written in code. Word's own bookmarks and PAGEREF fields are not rebuilt: the joined file
//    is a new document whose pages are renumbered by the join, so the index page numbers printed by Word are not
//    trusted here and nothing in this feature claims they are.
//
// 7. Page numbers. Drawn by the joiner on every page of the joined file (plain digits), in one of five places, first
//    number adjustable (FilingSettings.numberStart, default 1), and absent when the setting is off. The Word file is
//    not touched, so a draft that prints its own numbers keeps them.
//
// 8. The label on the first page of an annexure. It is the annexure's own label (data, from the template's pattern),
//    printed on the first page of that annexure only, and off by choice. "Annexure No" as a new phrase is court data
//    and is not written in code.
//
// 9. Settings for a court. One file or separate files, bookmarks on or off, the page size check, a size limit in MB
//    and page numbers. These follow the draft rather than a device wide library, so the page sets pattern
//    (pageFormat.ts) does not fit: a set of page values is about how the Word file lays out, and is shared across
//    drafts; these are about one filing. The shape copies that pattern where it helps: a kind and a version, a
//    tolerant read, values copied so an edit never reaches another draft.
//
// 10. The size limit. Default none (null) and marked on screen as not confirmed, because the limit belongs to the
//    court's portal, not to this app. When the advocate sets one, a total over it blocks the download. Decimal MB
//    (1 MB = 1 000 000 bytes) is used and the words say MB.
//
// 11. Memory. Every part is read into memory once and the output is held beside it, so the floor is about three times
//    the total input. Safe totals, below which this feature agrees to run: SAFE_TOTAL_MB_PHONE (30) and
//    SAFE_TOTAL_MB_LAPTOP (200). A total over the safe size of the device in use is refused before a byte is read,
//    with plain words (`too_large_for_device`). The device class is passed in by the panel, never guessed here.
//
// 12. Honest checks, before the download: a page whose size differs from the first page, a page with no searchable
//    text (said plainly, no OCR is done), a total over the limit, a password protected file, a damaged file, rotated
//    pages, a signature that the join loses, and the memory refusal. A page whose text could not be checked is
//    reported as unknown (`text_unknown`), never as a pass: a check that could not run says so.
//
// 13. Damaged stored settings. Reading never throws and never blocks a draft from opening or from its Word download.
//    A value of the wrong type or out of range is dropped on its own and the rest is kept; a record of the wrong kind
//    or version reads as null and the panel starts at the defaults. Unknown keys are dropped and counted.
//
// 14. Pictures and bounds. JPEG and PNG are accepted as a part and become one page at the picture's own pixels at
//    96 dpi; they have no text layer and the checks say so. Any other file is named as not accepted. Limits:
//    FILING_LIMITS below. Over a limit is a plain refusal, never a crash, never a partial file.
import type { Annexure, MatterBodyV1 } from './matter'

// ---------------------------------------------------------------------------------------------------------------
// The stored record (pdfJoinPlan.ts).
export const DRAFT_FILING_KEY = 'pdf-filing'
export const FILING_KIND = 'arzi-pdf-filing'
export const FILING_VERSION = 1
/** The main part's key. An annexure is keyed by its own id, so an order entry is an annexure id. */
export const MAIN_PART_KEY = 'main'

/**
 * The key of an application's principal paper: `principal:<application id>`, kind 'main'. Each application packet is
 * that paper plus the annexures filed with it; an application with no paper gets no packet of its own.
 */
export const PRINCIPAL_PAPER_PREFIX = 'principal:'

export type FilingPartKind = 'main' | 'annexure'
export type NumberPlace = 'bottom_centre' | 'bottom_right' | 'bottom_left' | 'top_centre' | 'top_right'
export const NUMBER_PLACES: readonly NumberPlace[] = ['bottom_centre', 'bottom_right', 'bottom_left', 'top_centre',
  'top_right']

export interface FilingSettings {
  kind: typeof FILING_KIND
  version: typeof FILING_VERSION
  /** Annexure ids in the order the advocate chose. Empty means the annexure list order. */
  order: readonly string[]
  oneFile: boolean
  /** One PDF for the petition and each application filed with it separately, instead of one PDF for all. */
  onePerApplication: boolean
  /** The application the main document is filed with; absent means the draft default (Q15). */
  mainApplication?: string
  /** Applications whose principal paper was added without any annexure naming them (paper-only packets). */
  paperApplications?: readonly string[]
  bookmarks: boolean
  pageNumbers: boolean
  numberPlace: NumberPlace
  /** The number printed on the first page of the joined file. */
  numberStart: number
  labelAnnexures: boolean
  checkPaper: boolean
  /** Decimal MB. null means no limit, and the screen says so. */
  sizeLimitMb: number | null
}

// Safe ranges, inclusive. Over a limit is a plain refusal.
export interface FilingLimit { min: number; max: number }
export const FILING_LIMITS: Readonly<Record<'numberStart' | 'sizeLimitMb' | 'order' | 'parts' | 'pages', FilingLimit>> = {
  numberStart: { min: 0, max: 9999 },
  sizeLimitMb: { min: 1, max: 500 },
  order: { min: 0, max: 200 },
  parts: { min: 1, max: 60 },
  pages: { min: 1, max: 2000 },
}
/** Totals this feature agrees to read into memory, in decimal MB, by the device in use. */
export const SAFE_TOTAL_MB_PHONE = 30
export const SAFE_TOTAL_MB_LAPTOP = 200
/** Two papers closer than this are the same paper. pdf-lib works in points and rounds, so an exact match is wrong. */
export const PAPER_TOLERANCE_MM = 1.5
export type DeviceClass = 'phone' | 'laptop'

// ---------------------------------------------------------------------------------------------------------------
// What a reader says about one file (apps/web/src/export/pdfRead.ts). Every field is a fact, never a guess: a page
// whose text could not be read is not in textPages, and textChecked says whether the question was asked at all.
export interface PaperMm { widthMm: number; heightMm: number }

export interface SourceFacts {
  /** The part key this file belongs to: MAIN_PART_KEY, or an annexure id. */
  key: string
  kind: 'pdf' | 'image'
  pages: number
  bytes: number
  /** A password is needed to read it. */
  encrypted: boolean
  /** It could not be read to the end. */
  damaged: boolean
  /** A digital signature is in the file. */
  signed: boolean
  /**
   * Fields of a form in the file, counting every field but a signature (which `signed` reports). Optional, because a
   * reader that never looked reports nothing rather than a zero: absent means "not counted", 0 means "counted, none".
   * Joining copies pages and not the form, so a filled field does not survive the join and the checks say so.
   */
  formFields?: number
  /** One entry per page, the page as it will be seen after rotation. Empty when unknown. */
  pageSizes: readonly PaperMm[]
  /** 1-based pages inside this file that are turned. */
  rotated: readonly number[]
  /** 1-based pages inside this file that hold searchable text. */
  textPages: readonly number[]
  /** False when the text question could not be asked: the checks then say unknown and never pass. */
  textChecked: boolean
}

// ---------------------------------------------------------------------------------------------------------------
// The plan: the parts in filing order with the page each one starts on (pdfJoinPlan.ts). Built from the rows the
// panel holds, so the pure code never touches a file.
export interface FilingRowInput {
  key: string
  kind: FilingPartKind
  /** The annexure's label from the matter, or null for the main part. */
  label: string | null
  /** The part's own name: the document's name, or the annexure's description. Data, never made up here. */
  title: string
  annexureId: string | null
  /** The application this part is filed in. Absent means the petition (MAIN_PART_KEY). */
  application?: string
  pages: number
  bytes: number
}

export interface PlanRow {
  key: string
  kind: FilingPartKind
  label: string | null
  title: string
  annexureId: string | null
  /** The application this part is filed in; MAIN_PART_KEY for the petition. */
  application?: string
  /** 1-based page in the joined file where this part begins. */
  firstPage: number
  pages: number
  bytes: number
}

export interface MissingPart { annexureId: string; label: string; description: string }

/** One ticked impugned order or decree of an appeal, with the application it is assigned to (MAIN_PART_KEY for the appeal). */
export interface ImpugnedPlacement { annexureId: string; name: string; application: string }

export interface FilingPlan {
  rows: readonly PlanRow[]
  /** Annexures of the matter that have no file, in list order. */
  missing: readonly MissingPart[]
  /** Files whose annexureId names no annexure of this draft, in the order they were given. */
  unmatched: readonly string[]
  /**
   * Annexure ids filed in the main document's PDF although they name no application of their own: no stored
   * application, or one that is not the main document's. Never a packet of annexures alone (pdfJoinPlan.ts).
   */
  unassigned: readonly string[]
  /**
   * Applications that have annexures filed with them but no principal paper. Their annexures are in the main PDF (and
   * are in unassigned), and the screen says why.
   */
  withoutPaper: readonly string[]
  /** Ticked impugned orders of an appeal with the application each is assigned to; filled by planFiling for appeals. */
  impugnedOrders?: readonly ImpugnedPlacement[]
  totalPages: number
  totalBytes: number
  settings: FilingSettings
}

export interface Bookmark { title: string; page: number }

// ---------------------------------------------------------------------------------------------------------------
// The checks (pdfJoinChecks.ts). One entry per question asked, with the pages it is about, in joined page numbers.
export type FilingCheckId = 'no_files' | 'missing_file' | 'unmatched_file' | 'no_principal_paper' | 'impugned_elsewhere'
  | 'encrypted' | 'damaged'
  | 'over_limit' | 'too_large_for_device' | 'paper_unchecked' | 'paper_differs' | 'no_text' | 'text_unknown'
  | 'rotated' | 'signature_lost' | 'form_fields_lost'
export type CheckStatus = 'pass' | 'warn' | 'block'

export interface FilingCheck {
  id: FilingCheckId
  status: CheckStatus
  /** Joined page numbers the check is about. Empty when it is about the file as a whole. */
  pages: readonly number[]
}

export interface FilingReport {
  items: readonly FilingCheck[]
  /** True when any check blocks the download. */
  blocked: boolean
  /** True when any check warns and none blocks. */
  warned: boolean
}

export type DefaultFilingSettingsFn = () => FilingSettings
/** Never throws. Bad values are dropped one by one and counted. */
export type ParseFilingSettingsFn = (raw: unknown) => { settings: FilingSettings; dropped: number }
/** The draft's own record, or null when it has none or an unreadable one. */
export type ReadFilingSettingsFn = (matter: MatterBodyV1) => FilingSettings | null
/** A copy of the body with the record set, or with the key removed when settings is null. */
export type WithFilingSettingsFn = (matter: MatterBodyV1, settings: FilingSettings | null) => MatterBodyV1
export type PlanFilingFn = (rows: readonly FilingRowInput[], annexures: readonly Annexure[],
  settings: FilingSettings) => FilingPlan
/** Moves one part of the annexure order. from and to are indices of currentOrder; out of range changes nothing. */
export type MoveFilingPartFn = (settings: FilingSettings, currentOrder: readonly string[], from: number,
  to: number) => FilingSettings
/** The number printed on a page of the joined file, or null when numbering is off. */
export type PrintedNumberFn = (page: number, settings: FilingSettings) => string | null
export type BookmarksOfFn = (plan: FilingPlan) => readonly Bookmark[]
export type CheckFilingFn = (plan: FilingPlan, facts: readonly SourceFacts[], device: DeviceClass) => FilingReport
/** The total, in decimal MB, that this feature agrees to read on that device. */
export type SafeTotalMbFn = (device: DeviceClass) => number

// ---------------------------------------------------------------------------------------------------------------
// The drawing and the copy (apps/web/src/export/pdfJoin.ts). pdf-lib is imported inside the function, never at the
// top of the file: the first page load carries none of it.
export interface JoinPart { key: string; kind: FilingPartKind; label: string | null; pages: number
  /** The application this part is filed in. Absent means the petition (MAIN_PART_KEY). */
  application?: string
  /**
   * The part's own name beside its label: the annexure's description, or the document's own name for the main part
   * (decision 6 asks the bookmark of an annexure to carry the label and the description). Optional, so a caller with
   * no words of its own writes the label alone rather than an invented title.
   */
  title?: string
  bytes: Readonly<Uint8Array> }

/** What the joiner could not print on a page. `marks_left_off`: a label or number left off a page. */
export type JoinWarningId = 'marks_left_off'

export interface JoinWarning {
  id: JoinWarningId
  /** 1-based pages of the joined file where a mark was left off. */
  pages: readonly number[]
}

export interface JoinOutput {
  fileName: string
  bytes: Uint8Array
  /** Present when the joiner left a label or a number off a page it could not fit readably. */
  warnings?: readonly JoinWarning[]
}

export interface JoinInput {
  parts: readonly JoinPart[]
  settings: FilingSettings
  /** The cover words of a separate file, so no name is built here: the panel passes the draft's own name. */
  mainTitle: string
}

export type JoinPdfsFn = (input: JoinInput) => Promise<readonly JoinOutput[]>
export type ReadSourceFn = (key: string, name: string, type: string, bytes: Uint8Array) => Promise<SourceFacts>
