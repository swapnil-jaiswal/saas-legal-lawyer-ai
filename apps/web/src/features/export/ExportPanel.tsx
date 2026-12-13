// Export screen: the document switch, the paper choice, one line per export check, the values still to
// confirm, the index note, the back-up-first line, the file name preview and Download.
// Controlled: every action is a prop and nothing here knows a court, a paper size or a format value.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { ExportPanelProps } from '../../contract45';
import type { DocumentId } from '@arzi/core/matter';
import type { ExportGateItem } from '@arzi/core/export';

/** The two documents a draft can be exported as. Navigation text only, no court wording. */
const DOCUMENT_OPTIONS: readonly { value: DocumentId; label: string }[] = [
  { value: 'petition', label: 'Petition' },
  { value: 'stay', label: 'Stay application' },
];

/** Status is always a word, so it never depends on colour alone. */
const STATUS_TEXT: Readonly<Record<ExportGateItem['status'], string>> = {
  pass: 'Pass',
  warn: 'Warning',
  block: 'Blocked',
};

/**
 * The items whose detail is a list of places in the advocate's own file, with the name the list is read out as. Each
 * entry is a short fixed phrase: never a value from the matter and never a name.
 */
const PLACES: Partial<Record<ExportGateItem['id'], string>> = {
  citations: 'Where each citation stands',
  details_missing: 'Case details still to fill in',
  refs_missing: 'Where a reference will print a blank line',
  token_unknown: 'Where a name is missing',
  placeholder_left: 'Where a placeholder would print',
};

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const sectionStyle: CSSProperties = { ...pageStyle, marginBottom: 20 };

const headingStyle: CSSProperties = { fontSize: 16, margin: '0 0 6px' };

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

const itemStyle: CSSProperties = {
  ...pageStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: 8,
  padding: '6px 0',
  borderBottom: '1px solid currentColor',
};

const itemTextStyle: CSSProperties = { ...pageStyle, flex: '1 1 auto', overflowWrap: 'anywhere' };

const statusStyle: CSSProperties = { flex: '0 0 auto', fontWeight: 600 };

const pathStyle: CSSProperties = { ...pageStyle, display: 'block', overflowWrap: 'anywhere' };

/** The locale time is only a reading aid; the value itself is the stored timestamp. */
const exportTimeText = (value: string): string => {
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? value : at.toLocaleString();
};

export const ExportPanel: FC<ExportPanelProps> = ({
  documentId,
  onDocument,
  paperOptions,
  paperSize,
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
}: ExportPanelProps) => {
  const ids = {
    document: useId(),
    paper: useId(),
    checks: useId(),
    unconfirmed: useId(),
    file: useId(),
    last: useId(),
  };

  return (
    <div style={pageStyle}>
      <section style={sectionStyle} aria-labelledby={`${ids.document}-heading`}>
        <h2 style={headingStyle} id={`${ids.document}-heading`}>
          Export
        </h2>

        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={ids.document}>
            Document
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
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={ids.paper}>
            Paper size
          </label>
          <select
            id={ids.paper}
            style={controlStyle}
            value={paperSize}
            disabled={busy}
            onChange={(event) => {
              onPaperSize(event.target.value as ExportPanelProps['paperSize']);
            }}
          >
            {paperOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section style={sectionStyle} aria-labelledby={`${ids.checks}-heading`}>
        <h2 style={headingStyle} id={`${ids.checks}-heading`}>
          Before the file is written
        </h2>
        <ul style={listStyle} aria-label="Export checks">
          {gate.items.map((item) => (
            <li style={itemStyle} key={item.id}>
              <div style={itemTextStyle}>
                {gateText(item.id) === '' ? null : <span>{gateText(item.id)}</span>}
                {/* The details still to fill in and the places a citation, a reference or a missing name stands at are
                    named one by one, so the advocate knows what is blank before the file is written. Labels only:
                    never a value and never a name. */}
                {PLACES[item.id] !== undefined && item.detail.length > 0 ? (
                  <ul style={{ ...listStyle, marginTop: 4 }} aria-label={PLACES[item.id]}>
                    {item.detail.map((label) => (
                      <li style={pathStyle} key={label}>
                        {label}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <span style={statusStyle}>{STATUS_TEXT[item.status]}</span>
            </li>
          ))}
        </ul>
        {!gate.canExport ? (
          <p style={lineStyle}>
            The file cannot be written until the blocked items above are cleared. Nothing is saved while a
            check blocks.
          </p>
        ) : null}
      </section>

      {unconfirmed.length > 0 ? (
        <section style={sectionStyle} aria-labelledby={`${ids.unconfirmed}-heading`}>
          <h2 style={headingStyle} id={`${ids.unconfirmed}-heading`}>
            Not confirmed
          </h2>
          <p style={lineStyle}>
            {templateName}, revision {templateRevision}
          </p>
          <p style={lineStyle}>
            These values come from the format and have not been checked yet. The file prints them as they are.
          </p>
          <ul style={{ ...listStyle, margin: 0 }} aria-label="Not confirmed values">
            {unconfirmed.map((path) => (
              <li style={pathStyle} key={path}>
                {path}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section style={sectionStyle} aria-labelledby={`${ids.file}-heading`}>
        <h2 style={headingStyle} id={`${ids.file}-heading`}>
          Index
        </h2>
        <p style={lineStyle}>{indexNote}</p>
      </section>

      <section style={sectionStyle} aria-labelledby={`${ids.last}-heading`}>
        <h2 style={headingStyle} id={`${ids.last}-heading`}>
          Download
        </h2>
        <p style={lineStyle}>
          Keep a backup first. The export lives in the browser until you move it, and a cleared browser loses it.
        </p>
        <p style={fieldStyle}>
          <button type="button" style={buttonStyle} onClick={onBackup}>
            Back up first
          </button>
        </p>
        <p style={lineStyle}>
          File name: <span style={{ ...pageStyle, overflowWrap: 'anywhere' }}>{fileNamePreview}</span>
        </p>
        <p style={fieldStyle}>
          <button
            type="button"
            style={buttonStyle}
            disabled={!gate.canExport || busy}
            aria-busy={busy ? true : undefined}
            onClick={onExport}
          >
            Download
          </button>
        </p>
        {lastExportAt !== null ? (
          <p style={lineStyle}>Last export: {exportTimeText(lastExportAt)}</p>
        ) : null}
        {/* What the file still needs, beside the last export. One line per kind with the count, and the message
            never carries a name, a path or paragraph text, so it can be read aloud. role="status" is polite. */}
        {exportWarnings.length > 0 ? (
          <div role="status">
            <p style={lineStyle}>The file was written. It still needs this before you file it:</p>
            <ul style={{ ...listStyle, margin: 0 }} aria-label="Export warnings">
              {exportWarnings.map((warning) => (
                <li style={pathStyle} key={warning.code}>
                  {warning.text} This came up {warning.count} {warning.count === 1 ? 'time' : 'times'}.
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {error !== null ? <p style={lineStyle} role="alert">{error}</p> : null}
      </section>
    </div>
  );
};
