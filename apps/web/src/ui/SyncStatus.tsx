import type { FC, ReactNode } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import { toIndiaTime } from '@arzi/core/indiaTime';
import type { SyncStatusProps } from '../contract';
import type { SyncLineProps } from '../contractAuth';
import { useT } from '../i18n/language';

const pad = (value: number): string => String(value).padStart(2, '0');

/** Shown in Indian time, whatever clock the computer keeps: it is the time the advocate's court and clients use. */
export const formatSyncTime = (iso: IsoDateTime): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const india = toIndiaTime(at);
  const date = `${pad(india.getUTCDate())}-${pad(india.getUTCMonth() + 1)}-${india.getUTCFullYear()}`;
  return `${date} ${pad(india.getUTCHours())}:${pad(india.getUTCMinutes())} IST`;
};

export const SyncStatus: FC<SyncStatusProps & SyncLineProps & { pending?: boolean; checking?: boolean; problem?: string | null }> = ({
  state,
  lastSyncedAt,
  onSyncNow,
  onConnect,
  line,
  pending = false,
  checking = false,
  problem = null,
}) => {
  const t = useT();

  // Drive chosen and not yet answered: neither "this device only" nor a Connect button is true.
  if (checking && state === 'not_connected') {
    return (
      <div className={line ? 'sync-line' : 'sync-status'}>
        <p role="status" className={line ? 'sync-line__text' : undefined}>
          {t('frame.sync.line_checking')}
        </p>
      </div>
    );
  }

  // One sign-in: one quiet line that says where drafts are saved, with its next step beside it.
  if (line) {
    const syncing = state === 'syncing';
    const offline = state === 'offline';
    let text: ReactNode;
    if (state === 'not_connected') {
      text = t('frame.sync.line_device_only');
    } else if (state === 'syncing') {
      text = t('frame.sync.line_saving');
    } else if (state === 'offline') {
      text = t('frame.sync.line_offline');
    } else if (state === 'error') {
      text = t('frame.sync.line_failed');
    } else if (pending) {
      text = t('frame.sync.line_waiting');
    } else if (lastSyncedAt === null) {
      text = t('frame.sync.line_saved_plain');
    } else {
      text = (
        <time dateTime={lastSyncedAt}>{t('frame.sync.line_saved', { time: formatSyncTime(lastSyncedAt) })}</time>
      );
    }
    return (
      <div className="sync-line">
        <p role="status" className="sync-line__text">
          {text}
        </p>
        {state === 'not_connected' && (
          <button type="button" className="sync-line__action" onClick={onConnect}>
            {t('frame.sync.connect')}
          </button>
        )}
        {state === 'error' && (
          <button type="button" className="sync-line__action" onClick={onSyncNow}>
            {t('frame.sync.try_again')}
          </button>
        )}
        {state !== 'not_connected' && (
          <button
            type="button"
            className="sync-line__now"
            onClick={onSyncNow}
            disabled={syncing || offline}
          >
            {syncing ? t('frame.sync.syncing') : t('frame.sync.now')}
          </button>
        )}
      </div>
    );
  }

  if (state === 'not_connected') {
    return (
      <div className="sync-status">
        <p>{t('frame.sync.not_connected')}</p>
        <button type="button" onClick={onConnect}>
          {t('frame.sync.connect')}
        </button>
      </div>
    );
  }

  const syncing = state === 'syncing';
  const offline = state === 'offline';

  return (
    <div className="sync-status">
      <p>
        {lastSyncedAt === null ? (
          t('frame.sync.never')
        ) : (
          // The time is a record of the last upload, not a word: it stays the same in both languages.
          <time dateTime={lastSyncedAt}>{t('frame.sync.last_synced', { time: formatSyncTime(lastSyncedAt) })}</time>
        )}
      </p>
      {state === 'error' && <p role="alert">{problem ?? t('frame.sync.failed')}</p>}
      {offline && <p>{t('frame.sync.offline')}</p>}
      <button type="button" onClick={onSyncNow} disabled={syncing || offline}>
        {syncing ? t('frame.sync.syncing') : t('frame.sync.now')}
      </button>
    </div>
  );
};
