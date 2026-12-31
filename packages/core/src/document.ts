// Stage 4 contract: the document model between the matter and the .docx file. Types only; nothing here knows a court.
// Every layout value is copied from CourtTemplateV1 by buildDocument; the docx writer reads only this model and the
// template. Labels (paragraph numbers, annexure labels) are already resolved in code; the writer never numbers.
import type { IsoDateTime, PaperSize } from './types';
import type { MarginMm } from './margins';
import type { EmphasisUse, BlockAlign } from './courtFormat';
import type { DocumentId, SectionId } from './matter';

export interface DocRun { text: string; use: EmphasisUse | null; bold: boolean; italic: boolean }
  // bold/italic are true only when the template allows them for `use`; the writer re-checks and drops the rest
export interface DocParagraph { kind: 'paragraph' | 'heading'; id: string; label: string | null; runs: readonly DocRun[];
  align: BlockAlign; keepWithNext: boolean; bookmark: string | null;   // label: from numbering, e.g. "4." or "A."
  // In the memo of parties a numbered party line or the particulars under it; absent on a document built before roles,
  // which the writer then reads by the numbers in the sequence.
  role?: 'party' | 'particulars' }
export type DocCellValue = { text: string } | { pageRef: string };       // pageRef: a bookmark name, rendered as a PAGEREF field
export interface DocCell { value: DocCellValue; bold: boolean }
export interface DocTable { kind: 'table'; id: string; columns: readonly { label: string; widthPct: number; align: BlockAlign }[];
  rows: readonly { cells: readonly DocCell[]; header: boolean }[]; bookmark: string | null }
export interface DocPageBreak { kind: 'pageBreak'; id: string }
export type DocBlock = DocParagraph | DocTable | DocPageBreak;
export interface DocSection { id: string; sectionId: SectionId | null; part: string | null; startOnNewPage: boolean; blocks: readonly DocBlock[] }

export type ExportWarningCode = 'template_unconfirmed' | 'template_fallback' | 'index_pages_by_field' | 'annexure_gap'
  | 'ref_missing' | 'placeholder_missing' | 'section_missing' | 'section_not_printed' | 'annexures_not_listed' | 'revision_missing'
  // earlier_petition_unset: the advocate has not chosen whether an earlier petition was filed, so no declaration
  // prints. earlier_petition_conflict: the choice and the record disagree ('none_filed' with an earlier case recorded,
  // or 'filed' with nothing recorded), so no declaration prints. verification_empty: nothing sworn is held for the
  // verification, so neither its heading nor its lines print.
  | 'earlier_petition_unset' | 'earlier_petition_conflict' | 'verification_empty'
  // dates_not_confirmed: the list of dates leaves out rows the model proposed and the advocate has not confirmed. The
  // detail holds the count of them. A list with no confirmed row does not print at all.
  | 'dates_not_confirmed';
export interface ExportWarning { code: ExportWarningCode; detail: string | null }   // detail: a path or id, never matter text
export interface CaseDocument { kind: 'case-document'; version: 1; document: DocumentId; title: string;
  // The title the document type carries for this draft, when an answer selected a title variant. Absent when the
  // definition's own title applies, so a draft that selects no variant writes the same bytes as before.
  documentTitle?: string;
  templateId: string; templateRevision: number; paperSize: PaperSize; sections: readonly DocSection[];
  bookmarks: readonly string[]; warnings: readonly ExportWarning[]; builtAt: IsoDateTime;
  // The per-document margin override in mm, present only when the advocate set one. Absent: the template's margins,
  // so a file without an override is shaped and written exactly as before.
  margins?: MarginMm;
  // The matter's paper layout mark, carried into the document: present (2) only for a new draft, so the file and its
  // readers can tell a new draft from an old one. Absent for an old draft, so its document has the shape it had.
  paperLayout?: number;
  // Nonprinting metadata, one entry per citation this file prints that carries a standing confirmation, in the order
  // the file prints them: the citation exactly as printed, and the stored time the advocate confirmed it. Absent when
  // nothing is confirmed, so a plain file gains no part and no byte changes.
  confirmedCitations?: readonly { citation: string; confirmedAt: IsoDateTime }[] }
