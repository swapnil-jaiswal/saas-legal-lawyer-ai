// C3b: the two (or more) versions in force of one entry, side by side with the day each was approved.
// Nothing is picked until the advocate presses; a press that is already doing its work is not taken twice.
import { useEffect, useId, useRef } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { CSSProperties, FC } from 'react';
import type { CaseVersion } from '@arzi/core/caseTypes';
import type { EntryConflictProps } from '../../contractCaseRegister';
import type { T } from '../../contractNext';
import { stampDay } from './stampDay';

export interface VersionRow { label: string; value: string }

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12, maxWidth: '100%' };
const cardStyle: CSSProperties = { border: '1px solid var(--line, #ccc)', borderRadius: 6, padding: 12, minWidth: 0,
  maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' };
const rowStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, auto) minmax(0, 1fr)', gap: '2px 12px',
  margin: '8px 0 0', fontSize: 'var(--small-text, 13px)' };
const buttonStyle: CSSProperties = { minHeight: 44, minWidth: 44, padding: '8px 14px', marginTop: 10, maxWidth: '100%' };

/** Whether a version was written on this device or another, as words; never the device id itself. */
export const deviceOf = (t: T, version: CaseVersion, thisDeviceId: string): string =>
  t(version.device === thisDeviceId ? 'case_register.device.this' : 'case_register.device.other');

/** How long a press holds off a second press of the same control, so a double press does the thing once. */
export const PRESS_GAP_MS = 1000;

/** The rows that say where a version stands, from whom, where it came from and when it was approved. */
export const versionRows = (t: T, version: CaseVersion): VersionRow[] => {
  const rows: VersionRow[] = [{ label: t('case_register.field.standing'), value: t(`case_register.standing.${version.standing}`) }];
  if (version.by !== null) {
    rows.push({ label: t('case_register.field.who'), value: version.by.who });
    rows.push({ label: t('case_register.field.where'), value: version.by.where });
  }
  const { source } = version;
  if (source.kind === 'paper') {
    rows.push({ label: t('case_register.field.document'), value: t('case_register.source_paper', { title: source.title }) });
  } else {
    const document = source.date === null ? source.document : `${source.document} (${screenDateBy(source.date, t)})`;
    rows.push({ label: t('case_register.field.document'), value: document });
    rows.push({ label: t('case_register.field.paragraph'), value: source.paragraph });
    rows.push({ label: t('case_register.field.page'), value: source.page });
  }
  const { content } = version;
  if (content.kind === 'date') rows.push({ label: t('case_register.field.date'), value: content.dateText });
  if (content.kind === 'order') {
    rows.push({ label: t('case_register.field.court'), value: content.court });
    rows.push({ label: t('case_register.field.reference'), value: content.reference });
    rows.push({ label: t('case_register.field.date'), value: screenDateBy(content.date, t) });
    rows.push({ label: t('case_register.field.finality'), value: t(`case_register.order_finality.${content.finality}`) });
    rows.push({ label: t('case_register.field.order_state'), value: t(`case_register.order_state.${content.state}`) });
  }
  if (content.kind !== 'order' && content.asOn !== null) {
    rows.push({ label: t('case_register.field.as_on'), value: screenDateBy(content.asOn, t) });
  }
  if (version.reason !== null) rows.push({ label: t('case_register.field.reason'), value: t(`case_register.reason.${version.reason}`) });
  return rows.filter((row) => row.value !== '');
};

export const EntryConflict: FC<EntryConflictProps> = ({ t, versions, thisDeviceId, onPick, onType, onClose }) => {
  const headingId = useId();
  // One guard for the whole conflict: a pick of either side holds off the next pick, so picking A then B sends only A.
  const sideKey = 'pick';
  const pressed = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = pressed.current;
    return () => { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); };
  }, []);
  const press = (key: string, run: () => void) => {
    if (pressed.current.has(key)) return;
    pressed.current.set(key, setTimeout(() => pressed.current.delete(key), PRESS_GAP_MS));
    run();
  };

  return (
    <section aria-labelledby={headingId} style={{ maxWidth: '100%', minWidth: 0 }}>
      <h3 id={headingId} style={{ margin: '0 0 8px', fontSize: 'var(--body-text, 16px)' }}>{t('case_register.conflict')}</h3>
      <ul style={listStyle}>
        {versions.map((version) => (
          <li key={version.id} style={cardStyle}>
            <p style={{ margin: 0 }}>{version.content.text}</p>
            <dl style={{ margin: 0 }}>
              {versionRows(t, version).map((row) => (
                <div key={row.label} style={rowStyle}>
                  <dt>{row.label}</dt>
                  <dd style={{ margin: 0 }}>{row.value}</dd>
                </div>
              ))}
            </dl>
            <p style={{ margin: '8px 0 0', fontSize: 'var(--small-text, 13px)' }}>{deviceOf(t, version, thisDeviceId)}</p>
            <p style={{ margin: 0, fontSize: 'var(--small-text, 13px)' }}>
              {t('case_register.approved_on', { date: stampDay(version.approvedAt, t) })}
            </p>
            <button type="button" style={buttonStyle}
              onClick={() => press(sideKey, () => onPick(version))}>
              {t('case_register.conflict_pick')}
            </button>
          </li>
        ))}
      </ul>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <button type="button" style={buttonStyle} onClick={() => press('type', onType)}>
          {t('case_register.conflict_type')}
        </button>
        <button type="button" style={buttonStyle} onClick={() => press('close', onClose)}>
          {t('case_register.cancel')}
        </button>
      </div>
    </section>
  );
};
