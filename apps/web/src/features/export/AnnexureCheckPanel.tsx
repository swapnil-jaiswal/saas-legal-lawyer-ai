// Annexure check panel: one row per item of the annexure report, then the registry-defect
// checklist when the loaded checklist has entries. Read-only on purpose: a change belongs in
// the stage-2 annexure editor, so nothing here edits, and every action is a prop. Labels that
// the wording of a court document owns (annexure labels, status words, queries) arrive through
// the report and statusText; this file holds only screen chrome.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { AnnexureCheckPanelProps } from '../../contract45';
import type { T } from '../../contractNext';
import { UI_CATALOGUE, translate } from '@arzi/core/i18n';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';

/**
 * What the report says about one annexure, in the interface language. The report carries the line in English with the
 * annexure's own label in it; the same line is a catalogue frame keyed by the status, so the label stays data and the
 * words around it are read in the language the screen is showing. A status the catalogue does not know is shown as
 * the report wrote it.
 */
const queryInLang = (t: T, item: { status: string; label: string; query: string | null }): string => {
  if (item.query === null) return '';
  const key = `workspace.annexure.${item.status}`;
  if (!Object.hasOwn(UI_CATALOGUE, key)) return item.query;
  // Only the report's own line is reworded: a query the report writes itself, for a status this build does not know,
  // is shown as the report wrote it and is never replaced.
  return translate('en', key, { label: item.label }) === item.query ? t(key, { label: item.label }) : item.query;
};

/** Severity shown as a word, so the mark does not rest on colour. Looked up while rendering, in the interface language. */
const severityKey = (severity: 'stop' | 'fix'): string =>
  (severity === 'stop' ? 'annexures.check.severity_stop' : 'annexures.check.severity_fix');
const severityText = (t: T, severity: 'stop' | 'fix'): string => t(severityKey(severity));

// One card-heading size across the check stage (Fable item F / Astra 4): 18 px like ExportPanel and the warnings panel.
const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 8px' };

const scrollStyle: CSSProperties = { overflowX: 'auto', maxWidth: '100%' };

const tableStyle: CSSProperties = {
  tableLayout: 'fixed',
  width: '100%',
  fontSize: '0.875rem',
};

const cellStyle: CSSProperties = {
  padding: '8px 6px',
  textAlign: 'left',
  verticalAlign: 'top',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  minWidth: 44,
  marginTop: 12,
  padding: '10px 16px',
  fontSize: '1rem',
  cursor: 'pointer',
};

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0 };

const listItemStyle: CSSProperties = {
  padding: '10px 12px',
  margin: '0 0 8px',
};

const questionStyle: CSSProperties = { margin: '0 0 4px', fontSize: '0.9375rem' };

const lookAtStyle: CSSProperties = { margin: '0 0 6px', fontSize: 'var(--small-text, 13px)' };

export const AnnexureCheckPanel: FC<AnnexureCheckPanelProps> = ({
  report,
  statusText,
  defects,
  onOpenAnnexures,
}: AnnexureCheckPanelProps) => {
  const t = useT();
  const prefix = useId();
  const checkHeadingId = `${prefix}-check`;
  const defectsHeadingId = `${prefix}-defects`;

  return (
    <div className="card annexure-check" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <section className="annexure-check__check" aria-labelledby={checkHeadingId}>
        <h2 id={checkHeadingId} className="section-title" style={headingStyle}>
          {t('annexures.check.heading')}
        </h2>

        {report.items.length === 0 ? (
          <p style={{ margin: '0 0 8px', fontSize: '0.875rem' }}>{t('annexures.check.empty')}</p>
        ) : (
          <div style={scrollStyle}>
            <table className="table" aria-labelledby={checkHeadingId} style={tableStyle}>
              <thead>
                <tr>
                  <th scope="col" style={cellStyle}>
                    {t('annexures.check.col_annexure')}
                  </th>
                  <th scope="col" style={cellStyle}>
                    {t('annexures.check.col_status')}
                  </th>
                  <th scope="col" style={cellStyle}>
                    {t('annexures.check.col_query')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item, index) => (
                  <tr key={item.annexureId ?? `${index}-${item.label}`}>
                    <td style={cellStyle}>{item.label}</td>
                    <td style={cellStyle}>
                      {item.status === 'not_attached' && item.referencedIn.length === 0
                        ? t('export_panel.annexure_not_attached_unreferenced')
                        : statusText(item.status)}
                    </td>
                    <td style={cellStyle}>{queryInLang(t, item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <button type="button" style={buttonStyle} onClick={onOpenAnnexures}>
          {t('annexures.check.open')}
        </button>
      </section>

      {defects.length > 0 ? (
        <section className="annexure-check__defects" aria-labelledby={defectsHeadingId} style={{ marginTop: 16 }}>
          <h3 id={defectsHeadingId} className="section-title" style={headingStyle}>
            {t('annexures.check.defects')}
          </h3>
          <ul aria-labelledby={defectsHeadingId} style={listStyle}>
            {defects.map((check) => (
              <li
                key={check.id}
                className={check.severity === 'stop' ? 'callout callout--danger' : 'callout callout--warn'}
                style={listItemStyle}
              >
                <Icon name={check.severity === 'stop' ? 'circle-x' : 'triangle-alert'} size={18} />
                <p style={questionStyle}>{check.question}</p>
                <p className="muted" style={lookAtStyle}>{check.lookAt}</p>
                <span className={check.severity === 'stop' ? 'badge badge--danger' : 'badge badge--warn'}>
                  {severityText(t, check.severity)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
