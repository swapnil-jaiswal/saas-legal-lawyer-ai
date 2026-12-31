// Export screen: the document switch, the paper choice, the checks that hold the file back, the layout nobody has
// confirmed, the index note, the back-up-first line, the file name preview and one Download.
// Controlled: every action is a prop and nothing here knows a court, a paper size or a format value. The checks, the
// paper control, the layout note and Download are the parts the document type panel draws as well: one file, one set of
// words, so the two screens never disagree about the same file.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import type { ExportPanelProps } from '../../contract45';
import type { MarginOverride } from '@arzi/core/margins';
import type { DetailBlocker } from '@arzi/core/exportGate';
import type { DocumentId } from '@arzi/core/matter';
import { definitionFor } from '@arzi/core/buildDocument';
import { exportTimeText } from './exportTimeText';
import { useT, useUiLang } from '../../i18n/language';
import { SAID_IN_VERDICT, DownloadAction, ExportChecks, ExportLayoutNote, ExportVerdict, MarginFields, PaperField, lackingSentence, openPointSentences, unapprovedSentence, unconfirmedSentence } from './ExportChecks';
import type { OpenPoint } from './notReady';
import { NotesFramingContext } from './NotesBeforeDownloadPanel';
import type { NotesFraming } from './NotesBeforeDownloadPanel';
import { DownloadReceipt } from './DownloadReceipt';
import { usePhone } from './phoneScreen';
import { Fold } from '../../ui/Fold';

// The notes are framed by the screen around them: plain while the download is open, headed as optional items while
// anything blocks it, and inside the phone's fold without a heading of their own, where the fold title is the heading.
const NOTES_OPEN: NotesFraming = { blocked: false, headingInFold: false, countInVerdict: true };
const NOTES_BLOCKED: NotesFraming = { blocked: true, headingInFold: false, countInVerdict: false };
const NOTES_BLOCKED_FOLD: NotesFraming = { blocked: true, headingInFold: true, countInVerdict: false };

/** The two documents a petition draft can be exported as. Navigation text only, no court wording; the value never changes. */
const DOCUMENT_OPTIONS: readonly { value: DocumentId; key: string }[] = [
  { value: 'petition', key: 'export_panel.document.petition' },
  { value: 'stay', key: 'export_panel.document.stay' },
];

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };


const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 8px' };

const lineStyle: CSSProperties = { margin: '0 0 6px', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 12 };

// 13 px on a wider screen, 14 px on a phone (--small-text): no 13 px text below 640 px.
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: '1rem',
};

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const pathStyle: CSSProperties = { ...pageStyle, display: 'block', overflowWrap: 'anywhere' };


// A link-style button: still a 44 px target, still shows the focus ring, and carries its colour by its words.
// Whether this browser's sign-in granted Google Drive (the same record oneSignIn keeps). A grant only: it says nothing
// of whether this draft has reached Drive, so the backup line never claims a Drive save from it.
const storedDriveSynced = (): boolean => {
  try {
    const raw = window.localStorage.getItem('arzi.signin');
    if (raw === null) return false;
    const record = JSON.parse(raw) as { drive?: unknown };
    return record.drive === true;
  } catch {
    return false;
  }
};

const linkButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '8px 0',
  fontSize: '0.9375rem',
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  textAlign: 'start',
  overflowWrap: 'anywhere',
};

export const ExportPanel: FC<ExportPanelProps & {
  /**
   * True when some citation on this file carries the advocate's own check. The contract's props are fixed and owned by
   * another piece, so the field is added here, where the panel reads it, and handed to the checks under the export
   * panel: the one screen where the file really opens says who checked the citation, the advocate or the app.
   */
  selfChecked?: boolean
  /** Drawn after the checks and before Download: the before-filing checklist of the document type. */
  checklist?: ReactNode
  /** A repair link on a blocked check calls back with the workspace tab that fixes it. */
  onRepair?(target: string): void
  /** Links to the switched-on draft tools, drawn in the receipt beside Download started. */
  afterDownload?: ReactNode
  /** The annexure boxes of the workspace, drawn inside the one closed fold of the screen. */
  moreChecks?: ReactNode
  /** The section 138 notice has no demand paragraph: the workspace adds it to the body. */
  onAddDemand?(): void
  /** The unclear wording: the workspace opens the paragraph that names the 15 days. */
  onOpenDemandParagraph?(): void
  /** The notice wording rows: the workspace opens the paragraph the gate names. */
  onOpenParagraph?(sectionId: string, paragraphId: string): void
  /** The open question a citation taken out left behind, and the link that opens it in the Questions panel. */
  openQuestionId?: string
  onOpenQuestion?(questionId: string): void
  /** The notes open before the download, counted in the verdict line. */
  notesCount?: number
  /** The notes panel, drawn directly under the verdict line. */
  notes?: ReactNode
  /** The PDF and page settings links, drawn as text links under the download. */
  fileTools?: ReactNode
  /** True when the sign-in granted Google Drive (not proof of a sync); absent, read from the stored sign-in record. */
  driveSynced?: boolean
  /** Per-document margins in inches, shown beside the paper size with the effective defaults. */
  margins?: MarginOverride | null
  marginDefaults?: MarginOverride | null
  onMargins?(next: MarginOverride | null): void
  marginError?: boolean
  /** Stored sides outside 0.25 to 3 inches for this document: named beside the margin fields, as DocTypeExport does. */
  marginNotes?: readonly number[];
  severalPapers?: boolean;
  /** Drafted sections nobody has approved yet, by key: one warning under the verdict, each a link to its section. */
  unapprovedSections?: readonly string[];
  onOpenSection?(sectionId: string): void;
  /** Facts and dates the advocate has not confirmed: named under the verdict, never a stop. */
  unconfirmedFacts?: number;
  unconfirmedDates?: number;
  /** What still stands open: the verdict begins "Not ready", names each point first, and the button asks once. */
  openPoints?: readonly OpenPoint[];
  /** The notice time could not be checked: a warning under the verdict, never a stop. */
  noticeTimeWarning?: boolean;
  /** True when the next line already carries the one filled button of the screen: the Download is then plain. */
  linePrimary?: boolean;
  /** True when the screen keeps the notes in sight on a phone even while something blocks the download. */
  notesStayOpen?: boolean
  /** The gate's own rule for a case-detail blank that blocks, handed to the checks and the verdict. */
  blocksDetail?: DetailBlocker
}> = ({
  documentId,
  onDocument,
  paperOptions,
  paperSize,
  customPaper,
  onPaperSize,
  gate,
  gateText,
  unconfirmed,
  templateName,
  templateRevision,
  indexNote,
  fileNamePreview,
  busy,
  error,
  lastExportAt,
  exportWarnings,
  onExport,
  onBackup,
  selfChecked,
  checklist,
  onRepair,
  afterDownload,
  moreChecks,
  onAddDemand,
  onOpenDemandParagraph,
  onOpenParagraph,
  openQuestionId,
  onOpenQuestion,
  notesCount,
  notes,
  fileTools,
  driveSynced,
  margins,
  marginDefaults,
  onMargins,
  marginError,
  marginNotes,
  sample,
  onStartOwnDraft,
  severalPapers,
  unapprovedSections,
  onOpenSection,
  unconfirmedFacts,
  unconfirmedDates,
  openPoints,
  noticeTimeWarning,
  notesStayOpen,
  linePrimary,
  blocksDetail,
}: ExportPanelProps & {
  /** True when the draft holds more than one paper: the line above the button then names the one it writes. */
  severalPapers?: boolean
  selfChecked?: boolean
  checklist?: ReactNode
  onRepair?(target: string): void
  /** The section 138 notice has no demand paragraph: the workspace adds it to the body. */
  onAddDemand?(): void
  /** The unclear wording: the workspace opens the paragraph that names the 15 days. */
  onOpenDemandParagraph?(): void
  /** The notice wording rows: the workspace opens the paragraph the gate names. */
  onOpenParagraph?(sectionId: string, paragraphId: string): void
  openQuestionId?: string
  onOpenQuestion?(questionId: string): void
  /** The notes open before the download, counted in the verdict line. */
  notesCount?: number
  /** The notes panel, drawn directly under the verdict line. */
  notes?: ReactNode
  /** The PDF and page settings links, drawn as text links under the download. */
  fileTools?: ReactNode
  afterDownload?: ReactNode
  moreChecks?: ReactNode
  /** True when the sign-in granted Google Drive (not proof of a sync); absent, read from the stored sign-in record. */
  driveSynced?: boolean
  margins?: MarginOverride | null
  marginDefaults?: MarginOverride | null
  onMargins?(next: MarginOverride | null): void
  marginError?: boolean;
  marginNotes?: readonly number[];
  /** True for the sample case: after a download the screen offers "Start my own draft". */
  sample?: boolean
  onStartOwnDraft?: () => void
  unapprovedSections?: readonly string[];
  onOpenSection?(sectionId: string): void;
  unconfirmedFacts?: number;
  unconfirmedDates?: number;
  openPoints?: readonly OpenPoint[];
  noticeTimeWarning?: boolean;
  notesStayOpen?: boolean
  /** True when the next line already carries the one filled button of the screen: the Download is then plain. */
  linePrimary?: boolean
  /** The gate's own rule for a case-detail blank that blocks, handed to the checks and the verdict. */
  blocksDetail?: DetailBlocker
}) => {
  const ids = {
    document: useId(),
    paper: useId(),
    checks: useId(),
    unconfirmed: useId(),
    file: useId(),
    heading: useId(),
  };

  const t = useT();
  const lang = useUiLang();
  const phone = usePhone();
  const synced = driveSynced ?? storedDriveSynced();
  // The folds of the shorter screen: closed at first, and what the advocate opened stays open while the paper is
  // open (the panel stays mounted with the paper). Nothing in them stops the download.
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const onFold = (name: string, open: boolean): void => {
    setFolds((before) => ({ ...before, [name]: open }));
  };
  const fold = (name: string): { open: boolean; onToggle(open: boolean): void } =>
    ({ open: folds[name] === true, onToggle: (open) => { onFold(name, open); } });
  // The verdict's way to the checks: the one fold opens first, and the keyboard lands on its own button, which names
  // the checks and settings and says, through aria-expanded, that the part below it is now open.
  const openChecks = (): void => {
    onFold('more', true);
    const button = globalThis.document.querySelector<HTMLElement>(`button[aria-controls="${ids.checks}"]`);
    if (button === null) return;
    if (typeof button.scrollIntoView === 'function') button.scrollIntoView({ block: 'start' });
    button.focus({ preventScroll: true });
  };
  const noteCount = notesCount ?? 0;
  // The open points in plain words, the same sentences the verdict names: the deliberate button asks with them.
  const openPointsList = openPoints ?? [];
  const openTexts = [
    ...openPointSentences(t, openPointsList).map((one) => one.text),
    ...((unapprovedSections ?? []).length > 0 ? [unapprovedSentence(t, unapprovedSections ?? [])] : []),
    ...(gate.canExport && lackingSentence(t, gate) !== null ? [lackingSentence(t, gate)!] : []),
    ...(openPointsList.length === 0
      ? [unconfirmedSentence(t, unconfirmedFacts ?? 0, unconfirmedDates ?? 0)].filter((one) => one !== '') : []),
  ];
  // The receipt belongs to the download that was just made: a last export from an earlier visit shows its date alone.
  const [receipt, setReceipt] = useState<{ fileName: string; at: string } | null>(null);
  const previousExport = useRef(lastExportAt);
  useEffect(() => {
    if (lastExportAt !== null && lastExportAt !== previousExport.current) {
      setReceipt({ fileName: fileNamePreview, at: lastExportAt });
    }
    previousExport.current = lastExportAt;
  }, [lastExportAt, fileNamePreview]);
  // A download that fails takes the earlier receipt away: "Download started" must never stand beside the error.
  useEffect(() => {
    if (error !== null) setReceipt(null);
  }, [error]);
  // The notes fold on a phone only while anything blocks and there is a count and a panel to fold; the heading is
  // handed to the fold only when the fold is really drawn (review 24, Sol 2 and DeepSeek m2).
  const foldNotes = phone && !gate.canExport && notesStayOpen !== true && (notesCount ?? 0) > 0
    && notes !== undefined && notes !== null;
  const framing = !gate.canExport ? (foldNotes ? NOTES_BLOCKED_FOLD : NOTES_BLOCKED) : NOTES_OPEN;

  return (
    <>
    <section className="form-pane export-pane" style={pageStyle} aria-labelledby={ids.heading}>
      {/* The name of the screen for a reader who cannot see the stage tab beside it; not a line to read on screen. */}
      <h2 className="visually-hidden" style={{ margin: 0 }} id={ids.heading}>{t('export_panel.heading')}</h2>
      {/* The short screen: the verdict in one line, then only what stops the download with its button, then the
          items to review, then the download. Everything else is in one fold, closed until asked for. */}
      <ExportVerdict gate={gate} notesCount={noteCount} onChecks={openChecks} gateText={gateText} onRepair={onRepair}
        blocksDetail={blocksDetail} onAddDemand={onAddDemand}
        unapproved={unapprovedSections} onOpenSection={onOpenSection}
        unconfirmedFacts={unconfirmedFacts} unconfirmedDates={unconfirmedDates} openPoints={openPointsList}
        noticeTimeWarning={noticeTimeWarning} />

      {exportWarnings.length > 0 ? (
        <Fold
          title={t(exportWarnings.length === 1 ? 'export_panel.fold_warnings_one' : 'export_panel.fold_warnings_many',
            { count: String(exportWarnings.length) })}
          {...fold('warnings')}
          level={2}
        >
          {/* What the file still needs, one line per kind with the count; never a name, a path or paragraph text. */}
          <div role="status">
            <p style={lineStyle}>{t('export_panel.warnings_heading')}</p>
            <ul style={{ ...listStyle, margin: 0 }} aria-label={t('export_panel.warnings_label')}>
              {exportWarnings.map((warning) => (
                <li style={pathStyle} key={warning.code}>
                  {t(warning.count === 1 ? 'export_panel.warning_once' : 'export_panel.warning_many',
                    { text: warning.text, count: warning.count })}
                </li>
              ))}
            </ul>
          </div>
        </Fold>
      ) : null}

      {notes === undefined || notes === null ? null : noteCount > 0 && notesStayOpen !== true ? (
        <div className="check-notes-fold">
          <Fold
            title={t(noteCount === 1 ? 'export_panel.fold_notes_one' : 'export_panel.fold_notes_many',
              { count: String(noteCount) })}
            {...fold('notes')}
            level={2}
          >
            <NotesFramingContext.Provider value={framing}>
              {notes}
            </NotesFramingContext.Provider>
          </Fold>
        </div>
      ) : (
        // Notes without an open one (only the notes the advocate left behind): nothing to count, so no fold is drawn;
        // the panel itself says nothing when it holds nothing.
        <NotesFramingContext.Provider value={framing}>
          {notes}
        </NotesFramingContext.Provider>
      )}

      {/* The layout nobody has confirmed stands in the open above Download, never behind the fold: a Ready verdict
          and a Download never stand without the warning in sight. */}
      {unconfirmed.length > 0 ? (
        <section className="card" style={{ ...pageStyle, marginBottom: 16, padding: 16 }} aria-labelledby={`${ids.unconfirmed}-heading`}>
          <h2 className="section-title" style={headingStyle} id={`${ids.unconfirmed}-heading`}>
            {t('export_panel.unconfirmed_heading')}
          </h2>
          <ExportLayoutNote
            templateName={templateName}
            templateRevision={templateRevision}
          />
        </section>
      ) : null}

      {/* The one filled button of the screen, with the receipt of the download just made. */}
      <div className="check-foot" style={pageStyle}>
        {severalPapers === true ? (
          <p className="check-foot__paper" style={{ ...lineStyle, fontWeight: 600 }}>
            {t('polish_q2.button_paper', { paper: t(`export_panel.document.${documentId}`) })}
          </p>
        ) : null}
        <DownloadAction canExport={gate.canExport} busy={busy} onExport={onExport} fileName={fileNamePreview}
          points={openTexts} linePrimary={linePrimary === true} />
        <p className="backup-line muted" style={{ ...lineStyle, marginTop: 12, fontSize: '0.9375rem' }}>
          {/* The panel has no word from the sync of this revision, so neither line claims a Drive save. */}
          {t(synced ? 'design_u.backup_line_drive_granted' : 'polish_q2.backup_line')}{' '}
          <button type="button" className="btn-quiet" style={linkButtonStyle} onClick={onBackup}>
            {t('polish_q2.backup_action')}
          </button>
        </p>
        {receipt === null ? null : <DownloadReceipt fileName={receipt.fileName} at={receipt.at} after={afterDownload} />}
        {sample === true && receipt !== null && onStartOwnDraft !== undefined ? (
          <p style={{ ...lineStyle, marginTop: 8 }}>
            <button type="button" className="btn-primary" onClick={onStartOwnDraft}>
              {t('sample_case.start_own')}
            </button>
          </p>
        ) : null}
        {lastExportAt !== null ? (
          <p style={{ ...lineStyle, marginTop: 8 }}>{t('export_panel.last_export', { when: exportTimeText(lastExportAt, lang) })}</p>
        ) : null}
        {error !== null ? <p style={lineStyle} role="alert">{error}</p> : null}
      </div>

      {/* The picker sits by Download, so the right document is chosen before the file is made. */}
      <div style={{ ...fieldStyle, marginTop: 12 }}>
        <label style={labelStyle} htmlFor={ids.document}>
          {t('export_panel.document_label')}
        </label>
        <select
          id={ids.document}
          style={controlStyle}
          value={documentId}
          disabled={busy}
          onChange={(event) => {
            onDocument(event.target.value as DocumentId);
          }}
        >
          {/* A "Stay application only" draft holds no petition: its Petition choice wrote an empty one. */}
          {DOCUMENT_OPTIONS.filter((option) => severalPapers !== false || option.value === 'stay'
            || option.value === documentId).map((option) => (
            <option key={option.value} value={option.value}>
              {t(option.key)}
            </option>
          ))}
        </select>
      </div>

      {/* Everything else of the check screen, under one closed fold. Nothing in it stops the download. */}
      <Fold title={t('export_panel.fold_more')} {...fold('more')} level={2} id={ids.checks}>
        <h2 className="section-title" style={headingStyle}>{t('export_panel.more_settings')}</h2>
        <PaperField
          id={ids.paper}
          label={t('export_panel.paper_size')}
          value={paperSize}
          options={paperOptions}
          customPaper={customPaper}
          disabled={busy}
          onPaperSize={onPaperSize}
        />
        {marginDefaults === undefined || marginDefaults === null || onMargins === undefined ? null : (
          /* Keyed by the document: what was half typed in one document's boxes never stands in the other's. */
          <MarginFields
            key={documentId}
            value={margins ?? null}
            defaults={marginDefaults}
            outOfRange={marginNotes}
            disabled={busy}
            onMargins={onMargins}
          />
        )}
        {marginError === true ? <p role="alert" style={lineStyle}>{t('export_panel.margin_not_saved')}</p> : null}
        {fileTools}

        <h2 className="section-title" style={headingStyle} id={`${ids.checks}-heading`}>
          {t('export_panel.checks_heading')}
        </h2>
        <ExportChecks gate={gate} gateText={gateText} definition={definitionFor(documentId)}
          blocksDetail={blocksDetail} selfChecked={selfChecked} onRepair={onRepair} onAddDemand={onAddDemand}
          onOpenDemandParagraph={onOpenDemandParagraph} onOpenParagraph={onOpenParagraph}
          openQuestionId={openQuestionId}
          onOpenQuestion={onOpenQuestion} hideVerdict hideBlocked hidePassed alreadySaid={SAID_IN_VERDICT} notesCount={noteCount}
          noticeTimeWarning={noticeTimeWarning} />
        {!gate.canExport ? (
          <p style={lineStyle}>{t('export_panel.blocked_note')}</p>
        ) : null}
        {checklist}

        <h2 className="section-title" style={headingStyle} id={`${ids.file}-heading`}>
          {t('export_panel.index_heading')}
        </h2>
        {indexNote === '' ? null : <p style={lineStyle}>{indexNote}</p>}
        <p style={{ ...lineStyle, marginBottom: 0 }}>
          {t('export_panel.file_name_label')}{' '}
          <span className="figures" style={{ ...pageStyle, overflowWrap: 'anywhere' }}>{fileNamePreview}</span>
        </p>
        {moreChecks}
      </Fold>
    </section>
    </>
  );
};
