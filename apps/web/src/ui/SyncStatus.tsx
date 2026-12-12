import type { FC } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import type { SyncStatusProps } from '../contract';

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
  if (state === 'not_connected') {
    return (
      <div className="sync-status">
        <p>Google Drive is not connected. Drafts stay on this device until you connect.</p>
        <button type="button" onClick={onConnect}>
          Connect Google Drive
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
          'Not synced yet'
        ) : (
          <time dateTime={lastSyncedAt}>{`Last synced ${formatSyncTime(lastSyncedAt)}`}</time>
        )}
      </p>
      {state === 'error' && (
        <p role="alert">Sync failed. Your drafts are safe on this device, try again.</p>
      )}
      {offline && <p>Offline. Drafts will sync when the connection returns.</p>}
      <button type="button" onClick={onSyncNow} disabled={syncing || offline}>
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  );
};
