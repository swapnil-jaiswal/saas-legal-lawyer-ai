// "My details" in Settings: the advocate's own name, enrolment number, address for service and place, kept in this
// browser under the signed-in account's key (myDetails.ts). Each field saves as it is typed; nothing is ever sent.
import { useEffect, useId, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import type { T } from '../../contractNext';
import { EMPTY_MY_DETAILS, loadMyDetails, saveMyDetails } from './myDetails';
import type { MyDetails } from './myDetails';

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', padding: 16, margin: '0 0 16px' },
  legend: { margin: '0 0 6px', fontSize: '0.9375rem', fontWeight: 600 },
  note: { margin: '0 0 10px', maxWidth: '100%', overflowWrap: 'anywhere' },
  field: { margin: '0 0 10px', minWidth: 0 },
  label: { display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' },
  input: { boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, minHeight: 44, padding: '8px 10px', fontSize: '1rem' },
} as const satisfies Record<string, CSSProperties>;

export interface MyDetailsSettingsProps {
  t: T;
  /** The signed-in account whose details these are; null signs nothing in and stores nothing. */
  accountKey: string | null;
}

const FIELDS: readonly { field: keyof MyDetails; labelKey: string; type: 'text' | 'textarea' }[] = [
  { field: 'name', labelKey: 'settings.my_details.name', type: 'text' },
  { field: 'enrolment', labelKey: 'settings.my_details.enrolment', type: 'text' },
  { field: 'address', labelKey: 'settings.my_details.address', type: 'textarea' },
  { field: 'place', labelKey: 'settings.my_details.place', type: 'text' },
  { field: 'phone', labelKey: 'settings.my_details.phone', type: 'text' },
];

export const MyDetailsSettings: FC<MyDetailsSettingsProps> = ({ t, accountKey }) => {
  const id = useId();
  const headingId = `${id}-heading`;
  const [details, setDetails] = useState<MyDetails>(() => loadMyDetails(accountKey));
  // True while the browser refuses the last write: the words stay in the open form for this session only.
  const [notSaved, setNotSaved] = useState(false);

  // Another account's details (or none) never stand on this account's screen.
  useEffect(() => {
    setDetails(loadMyDetails(accountKey));
    setNotSaved(false);
  }, [accountKey]);

  const change = (field: keyof MyDetails, value: string): void => {
    // The open form keeps the words typed in it, even when the browser refuses the write.
    setDetails((before) => ({ ...before, [field]: value }));
    // Read what is stored at this moment and merge the one field this tab changed, so another tab's saved fields
    // are never overwritten with this tab's stale copy.
    setNotSaved(!saveMyDetails(accountKey, { ...loadMyDetails(accountKey), [field]: value }));
  };

  return (
    <section className="card" style={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} style={styles.legend}>{t('settings.my_details')}</h2>
      <p className="muted" style={styles.note}>{t('settings.my_details.note')}</p>
      {notSaved ? <p role="status">{t('case_names.not_saved_device')}</p> : null}
      {FIELDS.map(({ field, labelKey, type }) => {
        const fieldId = `${id}-${field}`;
        const value = details[field] ?? EMPTY_MY_DETAILS[field];
        return (
          <div key={field} style={styles.field}>
            <label style={styles.label} htmlFor={fieldId}>{t(labelKey)}</label>
            {type === 'textarea' ? (
              <textarea id={fieldId} style={styles.input} rows={2} value={value} onChange={(event) => { change(field, event.target.value); }} />
            ) : (
              <input id={fieldId} style={styles.input} type="text" value={value} onChange={(event) => { change(field, event.target.value); }} />
            )}
          </div>
        );
      })}
    </section>
  );
};
