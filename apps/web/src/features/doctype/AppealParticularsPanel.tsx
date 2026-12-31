// The typed particulars of an appeal on the matter screen: the court fee and the optional particulars the export gate
// asks for. A type that is not an appeal has no fields, so the panel renders nothing.
import { useId } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import { appealParticularsView } from '@arzi/core/doctypes/appeals';
import { useT } from '../../i18n/language';
import { docFieldName } from './docTypeName';

export interface AppealParticularsPanelProps {
  definitionId: string;
  values: Readonly<Record<string, string>> | undefined;
  onChange(key: string, value: string): void;
}

const panelStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 16,
  marginTop: 12,
};

const fieldStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none', minWidth: 0 };

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 'var(--small-text, 13px)',
  fontWeight: 600,
  marginBottom: 4,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const requiredStyle: CSSProperties = { fontWeight: 400, color: 'var(--ink-soft)' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '8px 10px',
  fontSize: '1rem',
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

export const AppealParticularsPanel = ({ definitionId, values, onChange }: AppealParticularsPanelProps) => {
  const t = useT();
  const prefix = useId();
  const view = appealParticularsView(definitionId, values);
  if (view.rows.length === 0) return null;

  return (
    <section className="card" style={panelStyle} aria-labelledby={`${prefix}-heading`}>
      <h2 id={`${prefix}-heading`} className="section-title" style={{ fontSize: '1rem', margin: '0 0 12px' }}>
        {t('doctype.appeal_particulars.heading')}
      </h2>
      {view.rows.map((row) => {
        const boxId = `${prefix}-${row.key}`;
        return (
          <div key={row.key} style={fieldStyle}>
            <label style={labelStyle} htmlFor={boxId}>
              {docFieldName(row.key, row.label, t)}
              {row.required ? (
                <>
                  {' '}
                  <span style={requiredStyle}>{t('doctype.appeal_particulars.required')}</span>
                </>
              ) : null}
            </label>
            <textarea
              id={boxId}
              style={controlStyle}
              rows={2}
              required={row.required}
              value={row.typed}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange(row.key, event.target.value)}
            />
          </div>
        );
      })}
    </section>
  );
};
