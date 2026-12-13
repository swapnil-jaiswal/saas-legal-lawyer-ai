// Stage 4 contract: the document model between the matter and the .docx file. Types only; nothing here knows a court.
// Every layout value is copied from CourtTemplateV1 by buildDocument; the docx writer reads only this model and the
// template. Labels (paragraph numbers, annexure labels) are already resolved in code; the writer never numbers.
import type { IsoDateTime, PaperSize } from './types';
import type { EmphasisUse, BlockAlign } from './courtFormat';
import type { DocumentId, SectionId } from './matter';

export interface DocRun { text: string; use: EmphasisUse | null; bold: boolean; italic: boolean }
  // bold/italic are true only when the template allows them for `use`; the writer re-checks and drops the rest
export interface DocParagraph { kind: 'paragraph' | 'heading'; id: string; label: string | null; runs: readonly DocRun[];
  align: BlockAlign; keepWithNext: boolean; bookmark: string | null }   // label: from numbering, e.g. "4." or "A."
export type DocCellValue = { text: string } | { pageRef: string };       // pageRef: a bookmark name, rendered as a PAGEREF field
export interface DocCell { value: DocCellValue; bold: boolean }
export interface DocTable { kind: 'table'; id: string; columns: readonly { label: string; widthPct: number; align: BlockAlign }[];
  rows: readonly { cells: readonly DocCell[]; header: boolean }[]; bookmark: string | null }
export interface DocPageBreak { kind: 'pageBreak'; id: string }
export type DocBlock = DocParagraph | DocTable | DocPageBreak;
export interface DocSection { id: string; sectionId: SectionId | null; part: string | null; startOnNewPage: boolean; blocks: readonly DocBlock[] }

export type ExportWarningCode = 'template_unconfirmed' | 'template_fallback' | 'index_pages_by_field' | 'annexure_gap'
  | 'ref_missing' | 'placeholder_missing' | 'section_missing' | 'section_not_printed' | 'revision_missing';
export interface ExportWarning { code: ExportWarningCode; detail: string | null }   // detail: a path or id, never matter text
export interface CaseDocument { kind: 'case-document'; version: 1; document: DocumentId; title: string;
  templateId: string; templateRevision: number; paperSize: PaperSize; sections: readonly DocSection[];
  bookmarks: readonly string[]; warnings: readonly ExportWarning[]; builtAt: IsoDateTime;
  // Nonprinting metadata, one entry per citation this file prints that carries a standing confirmation, in the order
  // the file prints them: the citation exactly as printed, and the stored time the advocate confirmed it. Absent when
  // nothing is confirmed, so a plain file gains no part and no byte changes.
  confirmedCitations?: readonly { citation: string; confirmedAt: IsoDateTime }[] }
