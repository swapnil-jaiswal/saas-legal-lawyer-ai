// Export screen: the document switch, the paper choice, the checks that hold the file back, the layout nobody has
// confirmed, the index note, the back-up-first line, the file name preview and one Download.
// Controlled: every action is a prop and nothing here knows a court, a paper size or a format value. The checks, the
// paper control, the layout note and Download are the parts the document type panel draws as well: one file, one set of
// words, so the two screens never disagree about the same file.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import type { ExportPanelProps } from '../../contract45';
import type { DocumentId } from '@arzi/core/matter';
import { exportTimeText } from './exportTimeText';
import { useT, useUiLang } from '../../i18n/language';
import { DownloadAction, ExportChecks, ExportLayoutNote, PaperField } from './ExportChecks';
import { DownloadReceipt } from './DownloadReceipt';

/** The two documents a draft can be exported as. Navigation text only, no court wording; the value never changes. */
const DOCUMENT_OPTIONS: readonly { value: DocumentId; key: string }[] = [
  { value: 'petition', key: 'export_panel.document.petition' },
  { value: 'stay', key: 'export_panel.document.stay' },
];

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const sectionStyle: CSSProperties = { ...pageStyle, marginBottom: 20 };

const headingStyle: CSSProperties = { fontSize: 18, margin: '0 0 8px' };

const lineStyle: CSSProperties = { margin: '0 0 6px', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 12 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: 16,
};

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 16px',
  fontSize: 16,
};

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const pathStyle: CSSProperties = { ...pageStyle, display: 'block', overflowWrap: 'anywhere' };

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
}: ExportPanelProps & {
  selfChecked?: boolean
  checklist?: ReactNode
  onRepair?(target: string): void
}) => {
  const ids = {
    document: useId(),
    paper: useId(),
    checks: useId(),
    unconfirmed: useId(),
    file: useId(),
    last: useId(),
  };

  const t = useT();
  const lang = useUiLang();
  // The receipt belongs to the download that was just made: a last export from an earlier visit shows its date alone.
  const [receipt, setReceipt] = useState<{ fileName: string; at: string } | null>(null);
  const previousExport = useRef(lastExportAt);
  useEffect(() => {
    if (lastExportAt !== null && lastExportAt !== previousExport.current) {
      setReceipt({ fileName: fileNamePreview, at: lastExportAt });
    }
    previousExport.current = lastExportAt;
  }, [lastExportAt, fileNamePreview]);

  return (
    <>
    <div className="form-pane" style={pageStyle}>
      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${ids.document}-heading`}>
        <h2 className="section-title" style={headingStyle} id={`${ids.document}-heading`}>
          {t('export_panel.heading')}
        </h2>

        <div style={fieldStyle}>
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
            {DOCUMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.key)}
              </option>
            ))}
          </select>
        </div>

        <PaperField
          id={ids.paper}
          label={t('export_panel.paper_size')}
          value={paperSize}
          options={paperOptions}
          customPaper={customPaper}
          disabled={busy}
          onPaperSize={onPaperSize}
        />
      </section>

      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${ids.checks}-heading`}>
        <h2 className="section-title" style={headingStyle} id={`${ids.checks}-heading`}>
          {t('export_panel.checks_heading')}
        </h2>
        <ExportChecks gate={gate} gateText={gateText} selfChecked={selfChecked} onRepair={onRepair} />
        {!gate.canExport ? (
          <p style={lineStyle}>{t('export_panel.blocked_note')}</p>
        ) : null}
      </section>

      {checklist}

      {unconfirmed.length > 0 ? (
        <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${ids.unconfirmed}-heading`}>
          <h2 className="section-title" style={headingStyle} id={`${ids.unconfirmed}-heading`}>
            {t('export_panel.unconfirmed_heading')}
          </h2>
          <ExportLayoutNote
            unconfirmed={unconfirmed}
            templateName={templateName}
            templateRevision={templateRevision}
          />
        </section>
      ) : null}

      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${ids.file}-heading`}>
        <h2 className="section-title" style={headingStyle} id={`${ids.file}-heading`}>
          {t('export_panel.index_heading')}
        </h2>
        {indexNote === '' ? null : <p style={lineStyle}>{indexNote}</p>}
      </section>

      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${ids.last}-heading`}>
        <h2 className="section-title" style={headingStyle} id={`${ids.last}-heading`}>
          {t('export_panel.download_heading')}
        </h2>
        <p style={lineStyle}>{t('export_panel.backup_note')}</p>
        <p style={fieldStyle}>
          <button type="button" style={buttonStyle} onClick={onBackup}>
            {t('export_panel.backup_first')}
          </button>
        </p>
        <p style={lineStyle}>
          {t('export_panel.file_name_label')}{' '}
          <span className="figures" style={{ ...pageStyle, overflowWrap: 'anywhere' }}>{fileNamePreview}</span>
        </p>
      </section>
    </div>

    {/* The foot bar: the one filled button of the screen, then the receipt of the download just made. */}
    <div className="check-foot" style={pageStyle}>
      <DownloadAction canExport={gate.canExport} busy={busy} onExport={onExport} />
      {receipt === null ? null : <DownloadReceipt fileName={receipt.fileName} at={receipt.at} />}
      {lastExportAt !== null ? (
        <p style={{ ...lineStyle, marginTop: 8 }}>{t('export_panel.last_export', { when: exportTimeText(lastExportAt, lang) })}</p>
      ) : null}
      {/* What the file still needs, beside the last export. One line per kind with the count, and the message
          never carries a name, a path or paragraph text, so it can be read aloud. role="status" is polite. */}
      {exportWarnings.length > 0 ? (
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
      ) : null}
      {error !== null ? <p style={lineStyle} role="alert">{error}</p> : null}
    </div>
    </>
  );
};
