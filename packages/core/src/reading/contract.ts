// Contract of stream S1: reading a PDF, Word or text file in the browser, a judgment summary, a review of the other
// side's draft and follow-up questions on the same document. Planner-owned: no piece edits this file.
//
// Decisions (the owner may change any of them; each is a default, not a lawyer's answer):
// 1. A document is read in the browser only. Its text is never uploaded or stored; only the masked pages the advocate
//    approved go to the relay, and only the result (points with short quotes) is kept, inside the draft it was made in
//    (an optional `readings` list on the matter body, so the existing storage, sync and backup carry it). Damaged or
//    unknown entries are dropped by sanitizeReadings and never block opening the draft.
// 2. Page status: a PDF page with fewer than SCANNED_MIN_CHARS letters or digits is 'scanned'. A page whose text looks
//    like Hindi typed in an old non-Unicode font (many Latin letters in the patterns those fonts produce, no Devanagari)
//    is 'unreadable'. Neither kind is ever sent; both are named at the top of every result ("pages 4 and 9 were not read").
// 3. Word and plain text have no pages: each non-empty paragraph is one unit with ref kind 'para' ("para 12").
// 4. Limits: at most `pagesPerDocument` pages (from the limits the relay sends in /v1/me; default 150) and at most
//    MAX_DOCUMENT_BYTES (25 MB) of file. More pages: refused with a plain message, never cut silently.
// 5. A point is good only if its quote, after normalising spaces, quotes, dashes and case, is found on the page or
//    paragraph it names. A point whose quote is shorter than MIN_QUOTE_CHARS, longer than MAX_QUOTE_CHARS, names a page
//    that does not exist, or was not read, goes to `notFound` and is shown apart as "not found in the document".
// 6. Long documents: one request carries at most READING_PART_MAX_CHARS characters AND READING_PART_MAX_BYTES UTF-8
//    bytes of masked page text (the reference of a review counts in both caps). The byte cap, not a character count,
//    keeps a part of 3 byte Devanagari letters under the model input ceiling: one part's bytes (150000) plus the
//    largest fixed part of the relay call measured in reading.ts (tool schema 2623 bytes, focus instruction 1137
//    bytes, page labels and separators 3848 bytes and the 1000 token envelope = 8608 bytes) plus the prompt records
//    the relay counts in systemBytes (system.common, the task record and the Hindi language record, bounded here at
//    40000 bytes) totals at most 198608 bytes, under the 200000 token ceiling in wrangler.toml with 1392 bytes
//    left. The relay itself refuses a call whose system bytes + page bytes + tool bytes + 1000 overhead pass the
//    configured ceiling, so with prompt records within 40000 bytes a planned part can never be refused there. A
//    longer document is read in parts, at most READING_MAX_PARTS, each part one call against the spend ceiling, then
//    the part results are joined in one 'reading_join' call. All calls of one document carry the same docId: ONE unit.
//    Honest limit: about 8 parts of 120000 English characters (about 58000 Hindi characters at 2.57 bytes each), so
//    a 150 page court paper of normal density fits; a denser one is refused before anything is sent, with the number
//    of pages that would fit.
// 7. Follow-up questions: 15 per document (limits.followUpsPerDocument), counted and enforced in the relay ledger,
//    a warning when limits.followUpWarnRemaining or fewer remain. A follow-up on a long document sends the one part
//    whose pages share most words with the question (pickPartForQuestion), and says which pages it looked at.
// 8. Masking: the party register, the hidden words and the words hidden for this document only (kept with the reading,
//    never in the register) are masked; the advocate sees exactly the masked pages and approves them. The answer is
//    unmasked in the browser only.
// 9. The result never predicts an outcome and never drafts the reply: the parsers accept only the fixed fields below,
//    and every field the model adds is dropped.
// 10. Second paper (reference), Review only and optional: the advocate may add one more file (their own draft or the
//    other side's earlier pleading) so a review can check the paper against it. It is read in the browser like the
//    first (same readDocument, same page limit), masked with the SAME map the paper's masking produced (one name, one
//    token in both papers) and the same words hidden for this document, shown in the same preview under the same one
//    tick, and sent as `reference` with every reading_review part (never with a summary, follow-up or join). Its text
//    is at most READING_REFERENCE_MAX_CHARS; the paper's parts are planned with READING_PART_MAX_CHARS minus the
//    reference's characters, so one body never passes the part cap. Both papers are ONE document: one docId, one
//    unit. A review point MAY name a place and a quote in the reference (refAt + refQuote, both or neither); on the
//    wire the model writes refPage | refPara and refQuote beside its page | para and quote. The browser checks the
//    reference quote with the same quoteIsOnPage on the ORIGINAL second paper: a failed reference quote, or an unknown
//    token in it, moves the whole point to notFound. Its text is never stored; the record keeps refAt + refQuote only.
//    Follow-ups read the first paper only. No second file: every request, result and record is exactly as before.
import type { MaskMap } from '../masking'

export const SCANNED_MIN_CHARS = 40 as const
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024
export const DEFAULT_PAGES_PER_DOCUMENT = 150 as const
export const MIN_QUOTE_CHARS = 12 as const
export const MAX_QUOTE_CHARS = 400 as const
export const READING_PART_MAX_CHARS = 120_000 as const
/** The most UTF-8 bytes of masked page text in one part. 150000 bytes plus the largest fixed part of the relay call
 *  (measured in reading.ts as 8608 bytes: tool schema, focus instruction, page labels, separators and the 1000 token
 *  envelope) plus the prompt records the relay counts (system.common, task and Hindi language records, bounded at
 *  40000 bytes) is 198608 bytes, under the 200000 token ceiling in wrangler.toml with 1392 bytes left. It is at
 *  least READING_PART_MAX_CHARS, so English text plans exactly as before. */
export const READING_PART_MAX_BYTES = 150_000 as const
export const READING_MAX_PARTS = 8 as const
/** Decision 10: the most masked text the second paper of a review may carry; it rides with every review part. */
export const READING_REFERENCE_MAX_CHARS = 60_000 as const
/** The most characters of the advocate's optional focus for a summary ("the nature of the suit or the point"). */
export const MAX_FOCUS_CHARS = 300 as const

/** Where a passage is: a page of a PDF or a paragraph of a Word or text file. Both are numbered from 1. */
export interface PlaceRef { kind: 'page' | 'para'; n: number }
export type PageStatus = 'read' | 'scanned' | 'unreadable'
export interface ReadPage { ref: PlaceRef; status: PageStatus; text: string; leftOut?: 'hindi' }   // text is '' unless status is 'read'; leftOut names the part dropped, kept out of text
export type DocumentSource = 'pdf' | 'docx' | 'text'
export interface ReadDocument { name: string; source: DocumentSource; pages: ReadPage[] }

/** Why a file could not be read at all. Each maps to one plain sentence in the catalogue (reading.error.<code>). */
export type ReadFailure = 'password' | 'damaged' | 'too_large' | 'too_many_pages' | 'unsupported' | 'empty' | 'nothing_readable'
  | 'reader_missing'   // the PDF reader itself could not be loaded: it says nothing about the file
export type ReadOutcome = { ok: true; doc: ReadDocument } | { ok: false; reason: ReadFailure; pageCount?: number }

/** One text run of a PDF page as pdfjs gives it: x and y in PDF units (y grows upwards), width and the font height. */
export interface PdfTextItem { str: string; x: number; y: number; width: number; height: number }

// ---- S1-2 PAGES (core/reading/pageText.ts) ----
/** Joins a page's text items in reading order: top to bottom by line, left to right in a line, two columns only when a
 *  clear gutter splits most lines. Lines are joined with '\n', a hyphen at a line end before a lower case letter joins. */
export type OrderPageTextFn = (items: readonly PdfTextItem[]) => string
/** 'scanned' below SCANNED_MIN_CHARS letters or digits; 'unreadable' when it looks like old font Hindi; else 'read'. */
export type PageStatusFn = (text: string) => PageStatus
/** One page: its status, the text kept for it (only the readable part when a part was left out), and the part left
 *  out ('hindi' when a damaged Hindi letterhead was dropped beside sound English that was kept as read). */
export type PageReadFn = (text: string) => { status: PageStatus; text: string; leftOut?: 'hindi' }
/** The pages whose damaged Hindi part was left out and whose readable part was kept, in order. */
export type LeftOutRefsFn = (doc: ReadDocument) => PlaceRef[]
export type LooksLikeLegacyHindiFn = (text: string) => boolean
/** Word or text paragraphs to a document: one 'para' unit per non-empty paragraph, refs counted over non-empty ones. */
export type DocumentFromParagraphsFn = (name: string, source: 'docx' | 'text', paragraphs: readonly string[]) => ReadDocument
/** The refs that were not read, in order: what goes at the top of every result. */
export type UnreadRefsFn = (doc: ReadDocument) => PlaceRef[]
/** "page 4", "pages 4 and 9", "pages 4, 9 and 12", same with "para". English only; the screen uses the catalogue. */
export type DescribeRefsFn = (refs: readonly PlaceRef[]) => string

// ---- S1-3 QUOTE (core/reading/quoteCheck.ts) ----
/** Lower case, NFC, every run of white space one space, curly quotes straight, every dash '-', soft hyphen removed. */
export type NormaliseForMatchFn = (text: string) => string
/** True only when the quote (normalised) is inside the text of that READ page and has MIN..MAX_QUOTE_CHARS. */
export type QuoteIsOnPageFn = (doc: ReadDocument, ref: PlaceRef, quote: string) => boolean

// ---- Results ----
export type ReadingTask = 'summary' | 'review' | 'followup'
export type SummaryHeading = 'ratio' | 'facts' | 'issues' | 'findings' | 'order'
export type ReviewHeading = 'admitted' | 'denied' | 'unanswered' | 'contradiction' | 'missing_document' | 'citation_to_check'
export type PointHeading = SummaryHeading | ReviewHeading | 'answer'
export interface ReadingPoint { heading: PointHeading; text: string; ref: PlaceRef; quote: string
  // Decision 10, review only: the place and quote in the second paper that answer this point. Both or neither.
  refAt?: PlaceRef; refQuote?: string }
export interface ReadingResult {
  task: ReadingTask
  question: string | null            // the follow-up question, unmasked; null for a summary or review
  points: ReadingPoint[]             // checked: the quote is on that page
  notFound: ReadingPoint[]           // failed the check: shown apart, never among the good ones
  unread: PlaceRef[]                 // scanned or unreadable pages, named at the top
  /** Pages of which only the readable part was kept: a damaged Hindi part was left out (status read). */
  leftOut?: PlaceRef[]
  lookedAt: PlaceRef[] | null        // follow-up on a long document: the pages sent; null when the whole document was
  /** PLAN3 3b: a limit stopped the reading after partsDone of `of` parts; the result is the parts read, not complete.
   *  Absent: not stopped (every result kept before 3b reads as before). */
  stopped?: import('../limits').ReadingStopped
}
/** What is kept with the draft. Never the document text. */
export interface ReadingRecord {
  id: string                         // the docId: opaque UUID, the same one every call for this document used
  name: string                       // the file name the advocate chose
  createdAt: string                  // ISO time
  docHidden: string[]                // words hidden for this document only
  results: ReadingResult[]           // the summary or review first, then the follow-ups in order
  followUps: { used: number; limit: number }
}

// ---- S1-4 MASK (core/reading/docMask.ts) ----
export interface MaskedPage { ref: PlaceRef; text: string }
export interface MaskedDocument { pages: MaskedPage[]; map: MaskMap; unmaskedHits: string[] }
/** Masks every READ page with the map built from the parties plus the document's own hidden words. Pages not read are
 *  left out. unmaskedHits as findUnmasked gives them, over all pages. */
export type MaskDocumentFn = (doc: ReadDocument, map: MaskMap, docHidden: readonly string[]) => MaskedDocument
/** Splits the masked pages into parts of at most maxChars characters and maxBytes UTF-8 bytes of page text (maxBytes
 *  defaults to READING_PART_MAX_BYTES), page order kept, never splitting a page or a character. A single page over
 *  either cap, or more than READING_MAX_PARTS parts, is { ok: false }. */
export type PlanPartsFn = (pages: readonly MaskedPage[], maxChars: number, maxBytes?: number) =>
  { ok: true; parts: MaskedPage[][] } | { ok: false; reason: 'page_too_long' | 'too_many_parts'; fitsPages: number; longPage?: number }
/** The index of the part with most question words (3 letters or more, case folded) on its pages; 0 on a tie or none. */
export type PickPartForQuestionFn = (parts: readonly (readonly MaskedPage[])[], question: string) => number

// ---- S1-5 RESULT (core/reading/readingResult.ts) ----
/** Strict parse of the model output for a task: { points: [{ heading, text, page | para, quote }] }. Unknown headings,
 *  missing fields, a non-integer or < 1 place, and every extra field are dropped point by point. Not an object: null. */
export type ParseReadingOutputFn = (task: ReadingTask, raw: unknown) => ReadingPoint[] | null
/** Unmasks text and quote with the map, then sorts each point into points or notFound with quoteIsOnPage on the
 *  ORIGINAL document. A point whose text or quote still holds an unknown [[PARTY_n]] token goes to notFound.
 *  Decision 10: a point with refAt + refQuote is good only when refQuote is also on refAt of refDoc (the ORIGINAL
 *  second paper); no refDoc, a failed reference quote or an unknown token in it sends the point to notFound. */
export type CheckPointsFn = (args: { task: ReadingTask; question: string | null; points: readonly ReadingPoint[];
  doc: ReadDocument; map: MaskMap; lookedAt: PlaceRef[] | null; refDoc?: ReadDocument }) => ReadingResult
/** Stored readings back from a draft body: drops every entry that is not a ReadingRecord, never throws. */
export type SanitizeReadingsFn = (raw: unknown) => ReadingRecord[]
/** Plain text of a result for copy and for the Word note. First line: READING_NOTE_MARK. */
export type ReadingNoteTextFn = (name: string, result: ReadingResult) => string
export const READING_NOTE_MARK = 'AI-made working note. Check every point against the document before relying on it.' as const
