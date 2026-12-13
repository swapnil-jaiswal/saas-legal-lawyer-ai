import type { FC } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import type { SyncStatusProps } from '../contract';
import { useT } from '../i18n/language';

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Shown in UTC so the label reads the same wherever the browser is: a sync
 * time is a record of the last upload, not a local clock.
 */
export const formatSyncTime = (iso: IsoDateTime): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const date = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
  return `${date} ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
};

export const SyncStatus: FC<SyncStatusProps> = ({ state, lastSyncedAt, onSyncNow, onConnect }) => {
  const t = useT();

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
      {state === 'error' && <p role="alert">{t('frame.sync.failed')}</p>}
      {offline && <p>{t('frame.sync.offline')}</p>}
      <button type="button" onClick={onSyncNow} disabled={syncing || offline}>
        {syncing ? t('frame.sync.syncing') : t('frame.sync.now')}
      </button>
    </div>
  );
};
