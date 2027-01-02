// Stage 4 contract: export, standard parts, annexure check, text import and the export gate. Types only.
import type * as M from './matter';
import type * as C from './citations';
import type { IsoDate } from './types';
import type { CourtTemplateV1, DefectCheck } from './courtFormat';

export type StandardPartId = 'index' | 'cause_title' | 'memo_of_parties' | 'earlier_proceedings' | 'alternative_remedy'
  | 'advocate_block' | 'verification_block' | 'stay_title'
  // Lines of template wording set inside a drafted section; each prints nothing when its block is absent from the
  // template. affidavit_opening and deponent_signature go in the affidavit, prayer_lead under the prayer heading.
  | 'affidavit_opening' | 'deponent_signature' | 'prayer_lead';
// Wording of every part comes from template.parts; values for placeholders from PartValues. A missing value leaves
// the placeholder in place and adds a placeholder_missing warning; nothing is guessed.
export interface PartValues { advocateName: string | null; advocateEnrolment: string | null; place: string | null;
  date: IsoDate | null; caseNumber: string | null; deponent: string | null }
export interface PartContext { matter: M.MatterBodyV1; template: CourtTemplateV1; labels: ReadonlyMap<string, string>; values: PartValues;
  // The document of the file being built: one draft may print more than one paper (a petition and its stay).
  document?: M.DocumentId
  // The centred UNDER line an application, appeal or notice prints in its cause title, built by buildDocument from
  // the advocate's own answer. Absent for every other part and for the writ petition and stay.
  underLine?: string
  // A type that prints the court line and suit number from its own answers instead of the template's High Court
  // heading and case-number line. Absent for every type but the injunction application.
  causeTitleLines?: { court: string; suitNumber: string }
  // The side words of the document type; absent means the template's own side labels.
  partyLabels?: { petitioner: string; respondent: string; proforma?: string }
  // The switch for the proposed Hindi of the fixed English lines (hindiFixedLines.ts). Absent or false: English.
  hindiLines?: boolean
  // True when this file lays the memo of parties before the cause title: the memo prints the party block with its
  // particulars there, and the cause title does not print the same block a second time.
  memoOfPartiesFirst?: boolean }

export type AnnexureStatus = 'attached' | 'not_attached' | 'scanned_not_read' | 'referenced_not_listed' | 'listed_not_referenced';
export interface AnnexureReportItem { annexureId: string | null; label: string; status: AnnexureStatus;
  referencedIn: { sectionId: M.SectionId; paragraphId: string }[]; query: string | null }   // query: plain English, no party name
export interface AnnexureReport { items: readonly AnnexureReportItem[]; complete: boolean }

export interface CitationRender { authorityId: string; passageId: string; unresolved: boolean }
export interface ExportRefsResult { text: string; missingRefs: readonly string[]; citations: readonly CitationRender[];
  damaged: readonly string[] }   // damaged: leftover {{ }} or [[ ]] fragments, reported, never silently dropped

export interface IndexRow { serial: number; description: string; dateText: string; annexureLabel: string | null;
  targetBookmark: string | null }   // null: nothing this file places can be pointed at, so the page cell stays empty
export interface IndexPlan { rows: readonly IndexRow[]; pageSource: 'field' | 'blank'; noteKey: 'index_by_field' | 'index_blank' }

export type ImportKind = 'pasted' | 'txt' | 'docx' | 'pdf' | 'unsupported';
export interface ImportInput { fileName: string | null; mime: string | null; bytes: Uint8Array | null; pasted: string | null }
export interface ImportResult { kind: ImportKind; text: string; paragraphCount: number;
  annexure: { description: string; scanned: boolean } | null;
  messageKey: 'imported' | 'imported_old_font' | 'pdf_attached_not_read' | 'unreadable' | 'unsupported' | 'empty';
  // A partly read PDF: the 1-based page numbers that gave no readable text, in page order. Absent when every page
  // gave text and for every other kind of import, so an old result still fits.
  noTextPages?: readonly number[]
  // A Word file whose footnotes or endnotes hold words: they are not brought in, and the panel says so.
  footnotesLeft?: boolean }
// Async because the browser's DecompressionStream is async. Returns null when the entry is absent or unreadable.
export type UnzipEntryFn = (zip: Uint8Array, entry: string) => Promise<Uint8Array | null>;

export type ExportGateItemId = 'citations' | 'sworn_basis' | 'revision_missing' | 'annexures' | 'impugned_order_missing' | 'appeal_particulars' | 'details_missing'
  | 'filed_under_missing' | 'required_answer_missing' | 'required_date_missing' | 'earlier_petition' | 'party_role_missing'
  | 'party_side_missing'
  | 'sections_missing' | 'verification_missing' | 'verification_numbers' | 'dates_unconfirmed' | 'dates_not_printed' | 'format_unconfirmed' | 'import_pending'
  | 'registry_defects' | 'doctype_unknown' | 'template_invalid'
  | 'refs_missing' | 'token_unknown' | 'placeholder_left' | 'cheque_demand_missing' | 'cheque_demand_unclear' | 'cheque_demand_amount' | 'counter_paragraphs_unanswered'
  | 'notice_side_words'
  | 'notice_court_words'
  // C6b: the two items of the case register. All are reported only when the caller hands over registerBlocks (the
  // switch is on and the paper is linked to a case), so with the switch off the gate reports exactly the items before.
  | 'register_undecided' | 'register_redraft' | 'register_unread';
// empty: the check had nothing to compare yet (nothing entered), so it is never reported as Pass.
export type ExportGateStatus = 'pass' | 'warn' | 'block' | 'empty' | 'not_checked';
export interface ExportGateItem { id: ExportGateItemId; status: ExportGateStatus; detail: readonly string[];   // detail: ids, paths or short plain labels only, never matter text
  /** The paragraph a notice wording row sends the advocate to, for the link that opens it in Draft. */
  paragraph?: { sectionId: string; paragraphId: string }
  /** dates_not_printed only: every date named stands in the table of particulars and only the paragraphs lack it. */
  inTable?: true }
export interface ExportGate { canExport: boolean; items: readonly ExportGateItem[]; blockedBy: readonly ExportGateItemId[] }
// documentId: the document about to be saved; without it the gate checks the petition.
export interface ExportGateInput { matter: M.MatterBodyV1; template: CourtTemplateV1 | null; unconfirmed: readonly string[];
  citationGate: C.DownloadGate; annexures: AnnexureReport; importPending: boolean; defects: readonly DefectCheck[];
  documentId?: M.DocumentId;
  // S2: the citations the advocate checked personally, where every occurrence in a paragraph has a current self-check
  // (selfCheck.ts). Absent or empty: the gate is exactly as before. Never read for cells or details.
  selfCheckedCitations?: readonly string[];
  // C6b: what the case register holds against this paper, as caseFlags.registerBlocks gives it: flags without a
  // choice (own_words never counts) and the ids of the sections stale with CASE_STALE_REASON. Absent: the two
  // register items are not reported at all, so with the switch off nothing new appears.
  registerBlocks?: { undecided: number; redraft: string[]; unread?: boolean } }
