// Export screen: the document switch, the paper choice, one line per export check, the values still to
// confirm, the index note, the back-up-first line, the file name preview and Download.
// Controlled: every action is a prop and nothing here knows a court, a paper size or a format value.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { ExportPanelProps } from '../../contract45';
import type { DocumentId } from '@arzi/core/matter';
import type { ExportGateItem } from '@arzi/core/export';
import { useT } from '../../i18n/language';

/** The two documents a draft can be exported as. Navigation text only, no court wording; the value never changes. */
const DOCUMENT_OPTIONS: readonly { value: DocumentId; key: string }[] = [
  { value: 'petition', key: 'export_panel.document.petition' },
  { value: 'stay', key: 'export_panel.document.stay' },
];

/** Status is always a word, so it never depends on colour alone. */
const STATUS_KEY: Readonly<Record<ExportGateItem['status'], string>> = {
  pass: 'export_panel.status.pass',
  warn: 'export_panel.status.warn',
  block: 'export_panel.status.block',
};

/**
 * The items whose detail is a list of places in the advocate's own file, with the name the list is read out as. Each
 * entry is a short fixed phrase: never a value from the matter and never a name.
 */
export const PLACES: Partial<Record<ExportGateItem['id'], string>> = {
  citations: 'export_panel.places.citations',
  details_missing: 'export_panel.places.details_missing',
  refs_missing: 'export_panel.places.refs_missing',
  token_unknown: 'export_panel.places.token_unknown',
  placeholder_left: 'export_panel.places.placeholder_left',
  dates_not_printed: 'export_panel.places.dates_not_printed',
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

  const t = useT();

  return (
    <div style={pageStyle}>
      <section style={sectionStyle} aria-labelledby={`${ids.document}-heading`}>
        <h2 style={headingStyle} id={`${ids.document}-heading`}>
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

        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={ids.paper}>
            {t('export_panel.paper_size')}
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
          {t('export_panel.checks_heading')}
        </h2>
        <ul style={listStyle} aria-label={t('export_panel.checks_label')}>
          {gate.items.map((item) => {
            const placesKey = PLACES[item.id];
            return (
              <li style={itemStyle} key={item.id}>
                <div style={itemTextStyle}>
                  {gateText(item.id) === '' ? null : <span>{gateText(item.id)}</span>}
                  {/* The details still to fill in and the places a citation, a reference or a missing name stands at are
                      named one by one, so the advocate knows what is blank before the file is written. Labels only:
                      never a value and never a name. */}
                  {placesKey !== undefined && item.detail.length > 0 ? (
                    <ul style={{ ...listStyle, marginTop: 4 }} aria-label={t(placesKey)}>
                      {item.detail.map((label) => (
                        <li style={pathStyle} key={label}>
                          {label}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <span style={statusStyle}>{t(STATUS_KEY[item.status])}</span>
              </li>
            );
          })}
        </ul>
        {!gate.canExport ? (
          <p style={lineStyle}>{t('export_panel.blocked_note')}</p>
        ) : null}
      </section>

      {unconfirmed.length > 0 ? (
        <section style={sectionStyle} aria-labelledby={`${ids.unconfirmed}-heading`}>
          <h2 style={headingStyle} id={`${ids.unconfirmed}-heading`}>
            {t('export_panel.unconfirmed_heading')}
          </h2>
          <p style={lineStyle}>
            {t('export_panel.template_revision', { template_name: templateName, template_revision: templateRevision })}
          </p>
          <p style={lineStyle}>{t('export_panel.unconfirmed_note')}</p>
          <ul style={{ ...listStyle, margin: 0 }} aria-label={t('export_panel.unconfirmed_label')}>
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
          {t('export_panel.index_heading')}
        </h2>
        <p style={lineStyle}>{indexNote}</p>
      </section>

      <section style={sectionStyle} aria-labelledby={`${ids.last}-heading`}>
        <h2 style={headingStyle} id={`${ids.last}-heading`}>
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
          <span style={{ ...pageStyle, overflowWrap: 'anywhere' }}>{fileNamePreview}</span>
        </p>
        <p style={fieldStyle}>
          <button
            type="button"
            style={buttonStyle}
            disabled={!gate.canExport || busy}
            aria-busy={busy ? true : undefined}
            onClick={onExport}
          >
            {t('export_panel.download_button')}
          </button>
        </p>
        {lastExportAt !== null ? (
          <p style={lineStyle}>{t('export_panel.last_export', { when: exportTimeText(lastExportAt) })}</p>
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
      </section>
    </div>
  );
};
