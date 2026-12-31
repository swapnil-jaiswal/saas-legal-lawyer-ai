// Stage 4 and 5 signatures. Implementations live in the files named; each exports `export const name: Type = ...`.
// Pure functions: no I/O, no clock, no DOM. `now` and `newId` arrive as parameters.
import type * as M from './matter';
import type * as C from './citations';
import type * as T from './types';
import type * as D from './document';
import type * as E from './export';
import type { CourtTemplateV1, DefectChecklistV1, TemplateCatalogue, TemplateLoadResult } from './courtFormat';
import type { ErrorCode } from './api';

// courtTemplate.ts (P4-CORE-TEMPLATE)
// Structural and numeric checks, one message per fault, each naming the path only: page 100..500 mm, margins and
// header/footer 0..80 mm, font 8..24 pt, spacing 1..3, column widths sum to 100 ± 0.5, every placeholder in
// TEMPLATE_PLACEHOLDERS, every numbering key a SectionId, every PAPER_OPTIONS value once, every provenance key a real path.
export type ParseCourtTemplateFn = (raw: unknown) => TemplateLoadResult;
export type LoadCatalogueFn = (raws: readonly unknown[]) => TemplateCatalogue;            // invalid data is rejected, never patched
export type UnconfirmedPathsFn = (t: CourtTemplateV1) => string[];                         // sorted leaf paths whose covering provenance is not confirmed
// No id (the matter names none) → the default template with usedFallback false: absent selects the default, which is not
// a fallback. An id the catalogue does not hold → the default with usedFallback true; no valid template at all → null.
export type ResolveTemplateFn = (id: string | undefined, c: TemplateCatalogue, defaultId: string) => { template: CourtTemplateV1; usedFallback: boolean } | null;
export type PaperSpecFn = (t: CourtTemplateV1, size: T.PaperSize) => { widthMm: number; heightMm: number };   // throws Error('unknown paper: <size>')
export type FillPlaceholdersFn = (line: string, values: Readonly<Record<string, string | null>>) => { text: string; missing: string[] };
// defects.ts (P4-CORE-GATE)
export type ParseDefectChecklistFn = (raw: unknown) => DefectChecklistV1;                  // throws Error('invalid checklist: <path>'); empty checks valid

// exportRefs.ts (P4-CORE-REFS): {{para:id}} → label, {{cite:a#p}} → the authority's citation text from the list
export type ResolveExportRefsFn = (text: string, labels: ReadonlyMap<string, string>, authorities: readonly C.AuthorityEntry[]) => E.ExportRefsResult;
// parts.ts (P4-CORE-PARTS)
export type BuildPartFn = (id: E.StandardPartId, ctx: E.PartContext, newId: () => string) => { blocks: D.DocBlock[]; warnings: D.ExportWarning[] };
// indexPlan.ts (P4-CORE-INDEX)
// document: the file being planned. Only the petition file carries the matter's annexures, so only its index lists
// them; absent counts as 'petition' for callers written before the stay file had its own index.
export type BuildIndexPlanFn = (sections: readonly D.DocSection[], m: M.MatterBodyV1, t: CourtTemplateV1,
  document?: M.DocumentId) => E.IndexPlan;
export type BookmarkNameFn = (seed: string, taken: ReadonlySet<string>) => string;         // Word-safe: [A-Za-z][A-Za-z0-9_]{0,39}
// buildDocument.ts (P4-CORE-DOC)
export type BuildCaseDocumentFn = (i: { matter: M.MatterBodyV1; document: M.DocumentId; template: CourtTemplateV1;
  usedFallback: boolean; unconfirmed: readonly string[]; paperSize: T.PaperSize; title: string; labels: ReadonlyMap<string, string>;
  values: E.PartValues; now: T.IsoDateTime; newId(): string; margins?: import('./margins').MarginMm;
  hindiLines?: boolean },
  d: { refs: ResolveExportRefsFn; part: BuildPartFn; indexPlan: BuildIndexPlanFn }) => D.CaseDocument;
// annexures.ts (P4-CORE-ANNEX)
export type CheckAnnexuresFn = (m: M.MatterBodyV1, t: CourtTemplateV1, format: (n: number, style: string) => string) => E.AnnexureReport;
// importText.ts (P4-CORE-IMPORT)
export type ClassifyImportFn = (i: E.ImportInput) => E.ImportKind;
export type ExtractImportTextFn = (i: E.ImportInput, d: { unzip: E.UnzipEntryFn }) => Promise<E.ImportResult>;
// exportGate.ts (P4-CORE-GATE). citations allowed:false, a sworn paragraph without basis, a pending import and an
// invalid template block; annexure gaps, unconfirmed format and defect checks warn. blockedBy in ExportGateItemId order.
export type ExportGateFn = (i: E.ExportGateInput) => E.ExportGate;
// messages.ts (P5-CORE-MESSAGES): plain English, what happened and what to do, < 160 chars, ends with a full stop,
// no code, no underscore, never echoes input.
export type MessageKey = ErrorCode | 'network' | 'unmasked_name' | 'invalid_output' | D.ExportWarningCode | E.ExportGateItemId
  | E.ImportResult['messageKey'] | E.AnnexureStatus | 'imported_footnotes_left' | 'gate_blocked' | 'write_failed' | 'save_failed'
  | 'impugned_decree_missing' | 'impugned_order_suggested';
export type MessageFor = (key: MessageKey) => string;
