// C3b: the entries of a case with their words in force, standing, source, approval and history. A conflict is sent to
// be settled; an entry that cannot be read in full is shown as such and offers nothing. Nothing is changed until the
// advocate presses, and a press that is already doing its work is not taken twice.
import { useEffect, useRef } from 'react';
import type { CSSProperties, FC } from 'react';
import { entryState, readVersion } from '@arzi/core/caseState';
import type { CaseEntry, CaseVersion } from '@arzi/core/caseTypes';
import type { RegisterEntriesProps } from '../../contractCaseRegister';
import type { T } from '../../contractNext';
import { PRESS_GAP_MS, deviceOf, versionRows } from './EntryConflict';
import { stampDay } from './stampDay';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12, maxWidth: '100%' };
const cardStyle: CSSProperties = { border: '1px solid var(--line, #ccc)', borderRadius: 6, padding: 12, minWidth: 0,
  maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' };
const rowStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, auto) minmax(0, 1fr)', gap: '2px 12px',
  margin: '8px 0 0', fontSize: 'var(--small-text, 13px)' };
const buttonStyle: CSSProperties = { minHeight: 44, minWidth: 44, padding: '8px 14px', marginTop: 10, maxWidth: '100%' };
const noteStyle: CSSProperties = { margin: '0 0 8px', fontSize: 'var(--small-text, 13px)', color: 'var(--ink-soft)' };

type Press = (key: string, run: () => void) => void;

interface CardProps { t: T; entry: CaseEntry; lookAlike: boolean; thisDeviceId: string; press: Press
  onVersion(entryId: string): void; onWithdraw(entryId: string): void; onSettle(entryId: string): void }

const EntryCard: FC<CardProps> = ({ t, entry, lookAlike, thisDeviceId, press, onVersion, onWithdraw, onSettle }) => {
  const state = entryState(entry);
  return (
    <li style={cardStyle}>
      {lookAlike && <p style={noteStyle}>{t('case_register.look_alike')}</p>}
      {state.kind === 'unreadable' && <p style={{ margin: 0 }}>{t('case_register.unreadable')}</p>}
      {state.kind === 'conflict' && (
        <button type="button" style={buttonStyle} onClick={() => press(`settle:${entry.id}`, () => onSettle(entry.id))}>
          {t('case_register.settle_first')}
        </button>
      )}
      {(state.kind === 'usable' || state.kind === 'withdrawn') && (
        <Words t={t} entry={entry} version={state.version} thisDeviceId={thisDeviceId} />
      )}
      {(state.kind === 'usable' || state.kind === 'withdrawn') && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" style={buttonStyle} onClick={() => press(`version:${entry.id}`, () => onVersion(entry.id))}>
            {t('case_register.new_version')}
          </button>
          {state.kind === 'usable' && (
            <button type="button" style={buttonStyle} onClick={() => press(`withdraw:${entry.id}`, () => onWithdraw(entry.id))}>
              {t('case_register.withdraw')}
            </button>
          )}
        </div>
      )}
    </li>
  );
};

const Words: FC<{ t: T; entry: CaseEntry; version: CaseVersion; thisDeviceId: string }> = ({ t, entry, version, thisDeviceId }) => {
  const earlier = (entry.versions.map(readVersion).filter((v) => v !== null && v.id !== version.id)) as CaseVersion[];
  return (
    <>
      <h3 style={{ margin: 0, fontSize: 'var(--small-text, 13px)' }}>{t(`case_register.kind.${version.content.kind}`)}</h3>
      <p style={{ margin: '4px 0 0' }}>{version.content.text}</p>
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
      {earlier.length > 0 && (
        <details style={{ marginTop: 8, fontSize: 'var(--small-text, 13px)' }}>
          <summary style={{ boxSizing: 'border-box', minHeight: 44, padding: '10px 0', cursor: 'pointer' }}>{t('case_register.history')}</summary>
          <ul style={{ ...listStyle, marginTop: 8 }}>
            {earlier.map((old) => (
              <li key={old.id}>
                <p style={{ margin: 0 }}>{old.content.text}</p>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>{deviceOf(t, old, thisDeviceId)}</p>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                  {t('case_register.approved_on', { date: stampDay(old.approvedAt, t) })}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
};

export const RegisterEntries: FC<RegisterEntriesProps> = ({ t, entries, lookAlikes, thisDeviceId, onNew, onVersion, onWithdraw, onSettle }) => {
  const pressed = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = pressed.current;
    return () => { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); };
  }, []);
  const press: Press = (key, run) => {
    if (pressed.current.has(key)) return;
    pressed.current.set(key, setTimeout(() => pressed.current.delete(key), PRESS_GAP_MS));
    run();
  };
  const alike = new Set(lookAlikes.flat());

  return (
    <section style={{ maxWidth: '100%', minWidth: 0 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 'var(--body-text, 16px)' }}>{t('case_register.open')}</h2>
      <button type="button" style={buttonStyle} onClick={() => press('new', onNew)}>{t('case_register.new_entry')}</button>
      <ul style={{ ...listStyle, marginTop: 12 }}>
        {entries.map((entry) => (
          <EntryCard key={entry.id} t={t} entry={entry} lookAlike={alike.has(entry.id)} thisDeviceId={thisDeviceId} press={press}
            onVersion={onVersion} onWithdraw={onWithdraw} onSettle={onSettle} />
        ))}
      </ul>
    </section>
  );
};
