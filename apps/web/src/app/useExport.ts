// The Export tab's state, in one hook: the template resolved from the draft's templateId through loadCatalogue, the
// paragraph labels, the annexure report, the gate, the file name preview and the one call to runExport.
// Every step of the export is the real function bound in exportDeps.ts. Nothing here calls the relay, and no court
// value is written here: the paper list, the index note and the wording all come from the template data or messages.ts.
import { CHEQUE_COMPARE, CHEQUE_COMPARED, chequeAmountShown, chequeDemandCheck } from '@arzi/core/chequeSum';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExportOutcome, ExportWarningLine, RunExport } from '../contract45';
import type { IsoDate, IsoDateTime, PaperSize } from '@arzi/core/types';
import type { ExportWarning, ExportWarningCode } from '@arzi/core/document';
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import type { DetailBlocker } from '@arzi/core/exportGate';
import { detailBlockerFor } from '@arzi/core/exportGate';
import type { DownloadGate } from '@arzi/core/citations';
import type { RegisterBlocks } from '@arzi/core/caseFlags';
import type * as E from '@arzi/core/export';
import type { CourtTemplateV1, DefectCheck } from '@arzi/core/courtFormat';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { checkAnnexures } from '@arzi/core/annexures';
import { definitionFor, printsIndex } from '@arzi/core/buildDocument';
import { loadCatalogue, resolveTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { applyPageValues } from '@arzi/core/pageSettings';
import { applyMarginOverride, defaultMarginInches, marginRoomProblem, readMarginOverride } from '@arzi/core/margins';
import type { MarginOverride } from '@arzi/core/margins';
import { paperChoicesOf, paperTemplate } from '@arzi/core/paperChoices';
import { languageSettingsFor } from '@arzi/core/draftLanguage';
import { effectivePageValues, readDraftPageSettings } from '@arzi/core/pageSets';
import { applyStayTitleOverride, readStayTitleOverride } from '@arzi/core/stayTitle';
import { parseDefectChecklist } from '@arzi/core/defects';
import { activeBuiltInDefects } from '@arzi/core/defectSettings';
import { useDefectSettings } from '../lib/defectSettingsStore';
import { deponentOnRegister, deponentOnRegisterFor } from '@arzi/core/filingChoices';
import { formatNumber } from '@arzi/core/numbering';
import { messageFor } from '@arzi/core/messages';
import { appealSuggestsDecree } from '@arzi/core/doctypes/appeals';
import { useMessage, useT, useUiLang } from '../i18n/language';
import { DEFAULT_COURT_TEMPLATE_ID, COURT_TEMPLATE_DATA, DEFECT_CHECKLIST_DATA } from '@arzi/core/templateData';
import { PAPER_OPTIONS } from '@arzi/core/template';
import { exportFileName, sampleExportFileName } from '../export/download';
import { isSampleMatter, withSampleHeader } from '@arzi/core/sampleCase';
import { caseNumberFor } from '@arzi/core/caseNumber';
import { indiaDay } from '../features/export/indiaDay';
import { runExport } from '../export/runExport';
import { affidavitOpeningBlankPlaces } from '@arzi/core/exportGate';
import { browserDownload, createExportDeps } from './exportDeps';
import { supportGapKey } from '../features/authorities/supportGapWords';
import { downloadKey, noteDownload } from '../features/finalWord/downloadRecord';

// A build fault is a client-side refusal with no relay code, so it has no key of its own in messages.ts: its words are
// the catalogue's `workspace.export.build_failed`, and the index note that leaves the page column blank is
// `workspace.export.index_blank`.

export interface ExportOptions {
  matter: MatterBodyV1;
  title: string;
  labels: ReadonlyMap<string, string>;
  documentId: DocumentId;
  onDocument(document: DocumentId): void;
  paperSize: PaperSize;
  onPaperSize(paper: PaperSize): void;
  /** The draft's per-document margin override in inches, or null for the court template's own margins. */
  margins?: MarginOverride | null;
  onMargins?(next: MarginOverride | null): void;
  citationGate: DownloadGate;
  /** The citations the advocate checked himself: the core export gate never blocks on one of these. */
  selfCheckedCitations?: readonly string[];
  /** What the case register holds back. Absent: the switch is off or the paper is in no case. */
  registerBlocks?: RegisterBlocks;
  importPending: boolean;
  /** True when a read has finished and its text waits for Keep or Discard, so nothing is being read any more. */
  importWaiting?: boolean;
  now(): IsoDateTime;
  newId(): string;
  onBackup(): void;
  /** The export steps. The real ones by default; a test may stand in for them. */
  steps?: Parameters<RunExport>[1];
  /** The draft's own id for the download record. Without it no record is kept: a title can name two drafts. */
  draftId?: string;
}

export interface ExportState {
  documentId: DocumentId;
  onDocument(document: DocumentId): void;
  paperOptions: readonly { value: PaperSize; label: string }[];
  paperSize: PaperSize;
  customPaper: { widthMm: number; heightMm: number } | null;
  onPaperSize(paper: PaperSize): void;
  /** The draft's margin override in inches, the court defaults in inches, and the setter. */
  margins: MarginOverride | null;
  marginDefaults: MarginOverride | null;
  onMargins(next: MarginOverride | null): void;
  gate: E.ExportGate;
  gateText(id: E.ExportGateItemId): string;
  /** The gate's own rule for a case-detail blank that blocks, so each repair button leads only to a true blocker. */
  blocksDetail: DetailBlocker;
  unconfirmed: readonly string[];
  templateName: string;
  templateRevision: number;
  indexNote: string;
  fileNamePreview: string;
  busy: boolean;
  error: string | null;
  lastExportAt: IsoDateTime | null;
  /** The build's warnings from the last download, one line per kind, in the order they first appeared. */
  exportWarnings: readonly ExportWarningLine[];
  onExport(): void;
  /** What a download would be made from now, or null while there is no valid template. Nothing is made or checked. */
  draftInput(): Parameters<RunExport>[0] | null;
  /** The steps that write this draft's file. */
  steps: Parameters<RunExport>[1];
  onBackup(): void;
  /** The template the export will print, or null when the data holds no valid one (the gate then blocks). */
  template: CourtTemplateV1 | null;
  usedFallback: boolean;
  /** What the file prints with where the paper list or the page form alone would say something else. */
  pageNotes: readonly string[];
  report: E.AnnexureReport;
  defects: readonly DefectCheck[];
}

// The note the Export panel shows about the page column of the index, when the file has one to show: a file with no
// index, or an index whose columns hold no page column, gets no sentence about a column it does not print. A field
// column is filled in Word, a blank one is filled by hand or not at all, and the words for each are in messages.ts.
export const indexNoteFor = (definition: DocTypeDefinition | null,
  template: CourtTemplateV1 | null): 'index_pages_by_field' | 'index_blank' | null => {
  if (!printsIndex(definition, template)) return null;
  if (template === null || !template.index.columns.some((column) => column.key === 'page')) return null;
  return template.index.pageSource === 'field' ? 'index_pages_by_field' : 'index_blank';
};

const noAnnexures: E.AnnexureReport = { items: [], complete: true };

const paperLabel = (size: PaperSize): string => PAPER_OPTIONS.find((option) => option.value === size)?.label ?? size;

/** The reason the file was not written, in the interface language. A build fault has no key of its own in messages.ts. */
const reasonText = (reason: 'gate_blocked' | 'build_failed' | 'write_failed' | 'save_failed',
  message: (key: Parameters<typeof messageFor>[0]) => string, buildFailed: string): string =>
  reason === 'build_failed' ? buildFailed : message(reason);

/**
 * One line per kind of warning, with the count, and never the detail: a detail can be a token, a path or a
 * fragment of the advocate's own text, and none of that belongs on the screen beside the download.
 */
export const warningLines = (warnings: readonly ExportWarning[],
  text: (code: ExportWarningCode) => string = messageFor): readonly ExportWarningLine[] => {
  const counts = new Map<ExportWarningCode, number>();
  for (const warning of warnings) counts.set(warning.code, (counts.get(warning.code) ?? 0) + 1);
  return [...counts].map(([code, count]) => ({ code, text: text(code), count }));
};

export const useExport = (o: ExportOptions): ExportState => {
  const { matter, title, labels, documentId, paperSize, citationGate, importPending, now, newId, onBackup } = o;
  const importWaiting = o.importWaiting === true;
  // The citations the advocate checked himself, handed to the core gate with the rest of its input. Absent for a
  // caller that has no self-checks, and then every check reads exactly as it did before.
  const { registerBlocks } = o;
  const selfCheckedCitations = useMemo(() => o.selfCheckedCitations ?? [], [o.selfCheckedCitations]);
  // The real steps are built once; an injected set keeps its own identity.
  const injected = o.steps;
  // Every line this hook keeps in words is read in the interface language: the checks, the index note and the warnings.
  const message = useMessage();
  const t = useT();
  const uiLang = useUiLang();
  const draftId = o.draftId;
  const buildFailed = t('workspace.export.build_failed');
  const steps = useMemo(() => injected ?? createExportDeps(browserDownload), [injected]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastExportAt, setLastExportAt] = useState<IsoDateTime | null>(null);
  const [exportWarnings, setExportWarnings] = useState<readonly ExportWarningLine[]>([]);
  const busyRef = useRef(false);

  // The warning lines belong to the file that was made, so a change of document in the draft clears them. Choosing
  // another document here clears them at once, and a change made elsewhere (a note that opens this document) clears
  // them on the next render.
  // The reason a file was not made belongs to that file in the same way.
  const onDocument = o.onDocument;
  const shownDocument = useRef(documentId);
  useEffect(() => {
    shownDocument.current = documentId;
    setExportWarnings([]);
    setError(null);
  }, [documentId]);
  const chooseDocument = useCallback((document: DocumentId): void => {
    setExportWarnings([]);
    setError(null);
    onDocument(document);
  }, [onDocument]);

  // The template comes from the draft's own id, through the validated catalogue. No valid template at all: null.
  const resolved = useMemo(() => {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    return resolveTemplate(matter.templateId, catalogue, DEFAULT_COURT_TEMPLATE_ID);
  }, [matter.templateId]);
  const template = resolved?.template ?? null;
  const usedFallback = resolved?.usedFallback ?? false;

  // The page values of this draft, laid over a copy of the template just before the file is built (decision 3 of
  // pageFormat.ts). A draft with no page settings lays nothing over it and prints exactly as before. Everything below
  // reads the laid-over template and the paper the file is set on, so the unconfirmed notes, the gate, the annexure
  // check and the build all see the same page.
  const marginOverride = useMemo(() => readMarginOverride(o.margins ?? null), [o.margins]);
  const onMarginsProp = o.onMargins;
  const onMarginsCallback = useCallback((next: MarginOverride | null): void => { onMarginsProp?.(next); },
    [onMarginsProp]);
  const pageValues = useMemo(() => effectivePageValues(readDraftPageSettings(matter)), [matter]);
  // The page values laid over the template, before any per-document margin override: the effective layout every
  // control and check below reads.
  const laid = useMemo(
    () => (template === null ? null : applyPageValues(template, pageValues, paperSize)),
    [template, pageValues, paperSize],
  );
  // The defaults shown in the margin fields, the base of a one-side edit and what Reset prints are the margins of
  // the effective template after the page settings, so the three never disagree.
  const marginDefaults = useMemo(() => (laid === null ? null : defaultMarginInches(laid.template)), [laid]);
  const applied = useMemo(() => {
    if (laid === null) return null;
    // The per-document margin override is laid over the effective template, but only when the text still has room
    // on the paper the file prints on; an override that leaves too little is dropped and named in the page notes.
    const overrideDropped = marginOverride !== null
      && marginRoomProblem(laid.template, marginOverride, laid.paperSize) !== null;
    const effective = overrideDropped ? null : marginOverride;
    const withMargins = applyMarginOverride(laid.template, effective, marginDefaults);
    // The draft's own choices on the parts of the paper: whether the index pages are numbered as pages 1, and one flag
    // for the bold of every heading. They are laid over the page values, never into the stored template.
    const withPaper = paperTemplate(withMargins, paperChoicesOf(matter));
    // The draft's own stay application title lines, laid over the copy last. With no override the template returned
    // here is the one above unchanged, so the file prints byte-for-byte as before.
    return { ...laid, overrideDropped, template: applyStayTitleOverride(withPaper, readStayTitleOverride(matter)) };
  }, [laid, matter, marginOverride, marginDefaults]);
  const sampleDraft = isSampleMatter(matter);
  const printedBase = applied?.template ?? null;
  // The sample case prints its own line in the header of every page, in its own language, and it cannot be switched
  // off. Every other paper's template is left exactly as it was.
  const printed = useMemo(
    () => (printedBase !== null && sampleDraft ? withSampleHeader(printedBase, matter.draftLanguage === 'hi' ? 'hi' : 'en') : printedBase),
    [printedBase, sampleDraft, matter.draftLanguage],
  );
  const blocksDetail = useMemo(() => detailBlockerFor(matter, documentId, printed), [matter, documentId, printed]);
  // The margins of the template the file prints with, in mm, for the build; null when there is no accepted override.
  // Read from the effective template, so the sides that kept their exact millimetres are not re-converted from inches.
  const effectiveMargins = useMemo(() => {
    if (applied === null || marginOverride === null || applied.overrideDropped) return null;
    const m = applied.template.margins;
    return { topMm: m.topMm, bottomMm: m.bottomMm, leftMm: m.leftMm, rightMm: m.rightMm };
  }, [applied, marginOverride]);
  const printedPaper = applied?.paperSize ?? paperSize;
  const dropped = applied?.dropped ?? [];
  const ownPaper = pageValues.paper;
  const hindi = languageSettingsFor(matter);
  const pageNotes: string[] = [];
  if (dropped.length > 0) pageNotes.push(t('pages_draft.values_dropped'));
  if (applied?.overrideDropped === true) pageNotes.push(t('export_panel.margin_dropped'));
  if (ownPaper?.size === 'custom' && !dropped.includes('paper')) {
    pageNotes.push(t('pages_draft.custom_paper', { width: String(ownPaper.widthMm), height: String(ownPaper.heightMm) }));
  }
  if (hindi !== null && pageValues.fontFamily !== undefined) {
    pageNotes.push(t('pages_draft.hindi_font', { font: hindi.complexScriptFont }));
  }

  // The size the page values in force really print on, when it is one of the advocate's own. A named paper, or a custom
  // value the lay-over dropped, says nothing here, so the paper control keeps showing the named size the file is on.
  const customPaper = ownPaper?.size === 'custom' && !dropped.includes('paper')
    ? { widthMm: ownPaper.widthMm, heightMm: ownPaper.heightMm }
    : null;

  // The registry-defect list ships empty; an unreadable one is reported as no checks rather than invented.
  // A built-in check the advocate switched off in Settings is left out; the shipped entry itself is unchanged.
  const defectSettings = useDefectSettings();
  const defects = useMemo<readonly DefectCheck[]>(() => {
    try {
      return activeBuiltInDefects(defectSettings, parseDefectChecklist(DEFECT_CHECKLIST_DATA).checks);
    } catch {
      return [];
    }
  }, [defectSettings]);

  // The sample case is not for filing: the office's unconfirmed court values are not a note for it. Every other
  // draft keeps its own list exactly as before.
  const unconfirmed = useMemo(() => (printed === null || sampleDraft ? [] : unconfirmedPaths(printed)), [printed, sampleDraft]);

  const report = useMemo<E.AnnexureReport>(
    () => (printed === null ? noAnnexures : checkAnnexures(matter, printed, formatNumber)),
    [matter, printed],
  );

  const rawGate = useMemo(
    () => steps.gate({ matter, template: printed, unconfirmed, citationGate, annexures: report, importPending, defects,
      documentId, selfCheckedCitations, registerBlocks }),
    [steps, matter, printed, unconfirmed, citationGate, report, importPending, defects, documentId,
      selfCheckedCitations, registerBlocks],
  );
  // The document-type export screen does not count the notes before the download in its verdict, so a blank in the
  // affidavit's opening line stops the file here and names its place. The petition and stay screens keep the count.
  // An old draft only warns of these blanks, as it always did.
  const gate = useMemo(() => {
    const blanks = isNewPaperLayout(matter) ? affidavitOpeningBlankPlaces(matter, documentId, printed) : [];
    if (blanks.length === 0) return rawGate;
    const items = rawGate.items.map((item) => item.id === 'details_missing'
      ? { ...item, status: 'block' as const, detail: [...item.detail, ...blanks] }
      : item);
    const blockedBy = items.filter((item) => item.status === 'block').map((item) => item.id);
    return { ...rawGate, items, blockedBy, canExport: false };
  }, [rawGate, matter, documentId, printed]);

  const paperOptions = useMemo(() => (printed === null
    ? PAPER_OPTIONS.map((option) => ({ value: option.value, label: option.label }))
    : printed.paper.options.map((option) => ({ value: option.size, label: paperLabel(option.size) }))), [printed]);

  // One line per check: the plain-English reason only where something has to be done, and the status word alone for a
  // check that passed, so a passing list says "Pass" and not a warning it does not have.
  const gateText = useCallback((id: E.ExportGateItemId): string => {
    const item = gate.items.find((entry) => entry.id === id);
    if (item === undefined || item.status === 'pass' || item.status === 'empty' || item.status === 'not_checked') return '';
    // A waiting import is no longer being read: the next step is the Keep or Discard button beside the text.
    if (id === 'import_pending' && importWaiting) return t('export_panel.import_waiting');
    if (id === 'dates_not_printed' && item.inTable === true) return t('export_panel.gate.dates_in_table_only');
    // The affidavit opening blanks block this row in this hook while the core gate calls it an advisory: a blocked
    // row says the download is held and where the deponent's particulars are typed, never that a line can be written.
    // When the same row also names a Court and counsel field, the sentence names both steps; when only some of the
    // three particulars are blank, it names the deponent's particulars and not all three.
    if (id === 'details_missing' && item.status === 'block') {
      const opening = item.detail.filter((line) => line.startsWith('Affidavit opening, '));
      if (opening.length > 0) {
        const others = item.detail.filter((line) => !line.startsWith('Affidavit opening, ')
          && line !== 'deponent age' && line !== 'deponent parentage' && line !== 'deponent address');
        if (others.length > 0) return t('export_panel.gate.details_missing_held_both');
        const allThree = opening.length === 3 && ['deponent age', 'deponent parentage', 'deponent address']
          .every((tail) => opening.some((line) => line.endsWith(tail)));
        return t(allThree ? 'export_panel.gate.details_missing_held'
          : 'export_panel.gate.details_missing_held_particulars');
      }
    }
    // The sentence names the annexure this paper suggests: its impugned decree for the two decree appeals, else the order.
    if (id === 'impugned_order_missing') {
      return message(appealSuggestsDecree(documentId) ? 'impugned_decree_missing' : 'impugned_order_suggested');
    }
    if (id === 'citations' && item.status === 'warn') {
      // A citation standing on the advocate's word whose support check did not pass: the warning names every kind
      // the core list holds, each with its own count, in the language of the screen.
      const gaps = citationGate.supportGaps ?? [];
      if (gaps.length > 0) {
        return gaps.map((group) => t(supportGapKey(group.kind, group.count), { count: group.count })).join(' ');
      }
      const open = matter.questions.filter((question) => question.origin === 'citation' && question.status === 'open').length;
      if (open > 0) return t(open === 1 ? 'workspace.export.citation_question_one' : 'workspace.export.citation_question_many',
        { count: open });
    }
    if (id === 'cheque_demand_unclear') return t('export_panel.message.cheque_demand_unclear');
    if (id === 'cheque_demand_amount' && item.status === 'block' && item.detail[0] === 'enter_cheque_amount') {
      return t('export_panel.message.enter_cheque_amount');
    }
    if (id === 'cheque_demand_amount' && item.status === 'block' && item.detail[0] === 'demand_amount_blank') {
      return t('export_panel.message.demand_amount_blank');
    }
    if (id === 'cheque_demand_amount' && (item.detail[0] === CHEQUE_COMPARE || item.detail[0] === CHEQUE_COMPARED)) {
      const check = chequeDemandCheck(matter);
      const cheque = check === null ? String(item.detail[1] ?? '') : chequeAmountShown(check, uiLang);
      const line = t(item.detail[0] === CHEQUE_COMPARE ? 'export_panel.message.cheque_demand_stop' : 'export_panel.message.cheque_demand_confirmed', { cheque });
      return item.detail[2] === undefined ? line
        : `${t('export_panel.message.cheque_demand_other', { cheque: String(item.detail[1]), other: item.detail[2] })} ${line}`;
    }
    if (id === 'cheque_demand_amount' && item.status === 'warn' && item.detail.length === 2
      && !(item.detail[0] ?? '').startsWith('Cheque amount:')) {
      return t('export_panel.message.cheque_demand_other', { cheque: String(item.detail[0] ?? ''),
        other: String(item.detail[1] ?? '') });
    }
    if (id === 'cheque_demand_amount' && item.status === 'warn' && item.detail.length === 1) {
      return t('export_panel.detail.amount_check_demand');
    }
    return message(id);
  }, [gate, message, t, uiLang, importWaiting, matter, citationGate, documentId]);

  // A page field is printed only where this file really carries an index with a page column, and only a field index
  // leaves that column for the advocate to fill in Word. Any other file prints no note at all: there is no column to
  // speak of.
  const noteKey = printed === null ? null : indexNoteFor(definitionFor(documentId), printed);
  // The words of the F9 note are a message in messages.ts, the words of the blank column are the catalogue's own line.
  const indexNote = noteKey === null ? ''
    : noteKey === 'index_pages_by_field' ? message(noteKey) : t('workspace.export.index_blank');

  const today: IsoDate = indiaDay(now());
  const fileNameFor = useCallback((titleNow: string, atDay: IsoDate): string => (sampleDraft
    ? sampleExportFileName(titleNow, documentId, atDay)
    : exportFileName(titleNow, documentId, atDay)), [sampleDraft, documentId]);
  const fileNamePreview = fileNameFor(title, today);

  const inputAt = useCallback((at: IsoDateTime): Parameters<RunExport>[0] | null => {
    if (printed === null) return null;
    const deponent = (isNewPaperLayout(matter)
      ? deponentOnRegisterFor(matter, definitionFor(documentId))
      : deponentOnRegister(matter))?.name ?? null;
    // Every court value comes from the case details the advocate typed on the Entry tab. A field they left empty
    // stays null here and prints as a line to fill in by hand; nothing is filled in on their behalf.
    const details = matter.caseDetails ?? {};
    return {
      gateInput: { matter, template: printed, unconfirmed, citationGate, annexures: report, importPending, defects,
        documentId, selfCheckedCitations, registerBlocks },
      build: {
        matter, document: documentId, template: printed, usedFallback, unconfirmed, paperSize: printedPaper, title, labels,
        values: {
          advocateName: details.advocateName ?? null,
          advocateEnrolment: details.advocateEnrolment ?? null,
          place: details.place ?? null,
          // The date is free text the advocate types, so it is read from the case details rather than as an ISO date.
          date: null,
          caseNumber: caseNumberFor(matter, documentId) || null,
          deponent: details.deponent ?? deponent,
        },
        now: at,
        newId,
        // Present only when the advocate's override was accepted (not dropped for lack of room), and then exactly the
        // margins of the effective template: the gate, the preview and the writer all read one accepted result. A file
        // without an accepted override builds exactly as before.
        ...(effectiveMargins === null ? {} : { margins: effectiveMargins }),
      },
      fileName: fileNameFor(title, indiaDay(at)),
    };
  }, [printed, matter, unconfirmed, citationGate, report, importPending, defects, documentId, usedFallback, printedPaper,
    title, labels, newId, selfCheckedCitations, registerBlocks, effectiveMargins, fileNameFor]);
  const draftInput = useCallback(() => inputAt(now()), [inputAt, now]);

  const onExport = useCallback((): void => {
    if (busyRef.current) return;
    const at = now();
    const input = inputAt(at);
    if (input === null) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);

    // The download record is noted before the file reaches the browser; the record keeps no text and lives only
    // in this page.
    const downloadable: Parameters<RunExport>[1] = {
      ...steps,
      save: (file) => {
        if (draftId !== undefined) void noteDownload(downloadKey(draftId, documentId), file.bytes, at);
        steps.save(file);
      },
    };
    // runExport runs the gate first and each step in its own order; this hook only supplies the inputs.
    void runExport(input, downloadable).then((outcome: ExportOutcome) => {
      if (outcome.ok) {
        setLastExportAt(at);
        // Kept, not thrown away: the file has been saved, so the advocate needs to hear what it still needs
        // before it is filed. One line per kind, plain words, never a detail.
        // A file that is finished after another document was chosen says nothing under that one.
        if (shownDocument.current === documentId) setExportWarnings(warningLines(outcome.warnings, message));
        setError(null);
      } else {
        setError(reasonText(outcome.reason, message, buildFailed));
      }
    }).catch(() => {
      setError(message('internal'));
    }).finally(() => {
      busyRef.current = false;
      setBusy(false);
    });
  }, [steps, inputAt, now, message, buildFailed, documentId, draftId]);

  return {
    documentId,
    onDocument: chooseDocument,
    paperOptions,
    paperSize,
    customPaper,
    onPaperSize: o.onPaperSize,
    margins: marginOverride,
    marginDefaults,
    onMargins: onMarginsCallback,
    gate,
    gateText,
    blocksDetail,
    unconfirmed,
    templateName: printed?.name ?? '',
    templateRevision: printed?.revision ?? 0,
    indexNote,
    fileNamePreview,
    busy,
    error,
    lastExportAt,
    exportWarnings,
    pageNotes,
    onExport,
    draftInput,
    steps,
    onBackup,
    template: printed,
    usedFallback,
    report,
    defects,
  };
};