// The signed-in workspace: drafts list, due list, backup and Drive sync for one
// Google account. The account's store, device id and sync session live in
// useDrafts; this file is the frame around them.
import { useCallback, useEffect, useState } from 'react';
import type { DraftMeta, DraftStatus, DeviceId, IsoDate, IsoDateTime, UsageSnapshot } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type {
  DraftStore,
  GoogleAuth,
  GoogleSession,
  RelayClient,
  RequestPersistentStorage,
  StartSync,
} from '../contract';
import { SignInScreen } from '../auth/SignInScreen';
import { AppLayout } from '../ui/AppLayout';
import { SyncStatus } from '../ui/SyncStatus';
import { UsageMeter } from '../ui/UsageMeter';
import { BackupPanel } from '../features/backup/BackupPanel';
import { DraftsList } from '../features/drafts/DraftsList';
import { DueList } from '../features/drafts/DueList';
import { NewDraftForm } from '../features/drafts/NewDraftForm';
import { requestPersistentStorage } from '../storage/persist';
import type { PersistState } from '../contract';
import { restoreBackup } from './restoreBackup';
import { useDrafts } from './useDrafts';
import './global.css';

export interface AppProps {
  auth: GoogleAuth;
  relay: RelayClient;
  openStore(accountKey: string): Promise<DraftStore>;
  deviceIdFor(accountKey: string, storeIsEmpty: boolean): DeviceId;
  startSync: StartSync;
  clientId: string;
  today(): IsoDate;
  now(): IsoDateTime;
  newId(): string;
  // The wiring piece passes requestPersistentStorage; the default keeps App usable on its own.
  requestPersistence?: RequestPersistentStorage;
}

type View = 'due' | 'drafts' | 'backup';

const NAV = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'backup', label: 'Backup' },
];

const STATUSES: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const USAGE_UNAVAILABLE = 'The relay cannot check your usage right now. Your drafts are safe on this device.';
const PART_OF_BACKUP_LOST =
  'The backup was restored only in part: not every draft could be saved. The rest are on this device.';

export function App(p: AppProps) {
  const { auth, relay, openStore, deviceIdFor, startSync, clientId, today, now, newId } = p;
  const requestPersistence = p.requestPersistence ?? requestPersistentStorage;

  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [session, setSession] = useState<GoogleSession | null>(null);
  const [notAllowed, setNotAllowed] = useState(false);

  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [view, setView] = useState<View>('due');
  const [persistence, setPersistence] = useState<PersistState>('unknown');
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);

  const drafts = useDrafts({
    accountKey: session?.sub ?? null,
    email: session?.email ?? null,
    openStore,
    deviceIdFor,
    startSync,
    now,
    newId,
  });
  const { account, reload, isOpen } = drafts;

  // Sign-in: start Google once, then follow every change it reports.
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = auth.onChange((next) => {
      if (!cancelled) setSession(next);
    });

    setSession(auth.current());
    void auth
      .init(clientId)
      .then(() => {
        if (cancelled) return;
        setSession(auth.current());
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setReady(true);
        setAuthError('Google sign-in could not start. Check the connection and reload the page.');
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [auth, clientId]);

  // Usage meter for the signed-in account.
  useEffect(() => {
    if (session === null) {
      setUsage(null);
      setUsageLoading(false);
      setUsageError(null);
      setNotAllowed(false);
      return;
    }

    let cancelled = false;
    setUsageLoading(true);
    setUsageError(null);
    setNotAllowed(false);

    void relay
      .me()
      .then((result) => {
        if (cancelled) return;
        setUsageLoading(false);
        if (result.ok) {
          setUsage(result.data.usage);
          return;
        }
        if (result.status === 401) {
          auth.signOut();
          return;
        }
        if (result.status === 403 || result.code === 'not_allowed') {
          setNotAllowed(true);
          return;
        }
        setUsageError(USAGE_UNAVAILABLE);
      })
      .catch(() => {
        if (cancelled) return;
        setUsageLoading(false);
        setUsageError(USAGE_UNAVAILABLE);
      });

    return () => {
      cancelled = true;
    };
  }, [session, relay, auth, reloadToken]);

  const retry = useCallback((): void => {
    setUsageError(null);
    setRestoreNotice(null);
    setReloadToken((token) => token + 1);
    drafts.retry();
  }, [drafts]);

  const signOut = useCallback((): void => {
    auth.signOut();
  }, [auth]);

  const exportBackup = useCallback(
    async (password: string): Promise<Blob> => {
      if (account === null) throw new Error('No account is open');
      const store = account.store;
      const records = await store.all();
      // The advocate may have left this account while its store was read: the file would
      // hold another account's drafts, so no file is made.
      if (!isOpen(store)) throw new Error('The account changed');
      const file = await encryptBackup({ schemaVersion: 1, exportedAt: now(), drafts: records }, password);
      // The same check once more: the encryption takes long enough for the account to change.
      if (!isOpen(store)) throw new Error('The account changed');
      return new Blob([JSON.stringify(file)], { type: 'application/json' });
    },
    [account, isOpen, now],
  );

  const importBackup = useCallback(
    async (file: File, password: string): Promise<{ imported: number; conflictCopies: number }> => {
      if (account === null) throw new Error('No account is open');
      const store = account.store;
      setRestoreNotice(null);

      // A bad password or a file that is not a backup throws before anything is written.
      const payload = await decryptBackup(JSON.parse(await file.text()), password);

      const outcome = await restoreBackup(payload.drafts, {
        store,
        merge: mergeDrafts,
        now,
        newId,
        isCurrent: () => isOpen(store),
      });

      await reload();
      // The account may have changed while the drafts were written: a restore of the
      // account that was left says nothing on the next account's screen.
      if (isOpen(store) && outcome.failed > 0) setRestoreNotice(PART_OF_BACKUP_LOST);
      return { imported: outcome.imported, conflictCopies: outcome.conflictCopies };
    },
    [account, isOpen, now, newId, reload],
  );

  const askForPersistence = useCallback((): void => {
    void requestPersistence().then((state) => setPersistence(state));
  }, [requestPersistence]);

  if (!ready) return <SignInScreen status="loading" renderGoogleButton={auth.renderButton} />;
  if (authError !== null) {
    return <SignInScreen status="error" message={authError} renderGoogleButton={auth.renderButton} />;
  }
  if (session === null) {
    return <SignInScreen status="signed_out" renderGoogleButton={auth.renderButton} />;
  }
  if (notAllowed) {
    return <SignInScreen status="not_allowed" renderGoogleButton={auth.renderButton} onSignOut={signOut} />;
  }

  const notice = usageError ?? drafts.notice ?? restoreNotice ?? drafts.sync.message;
  const banner =
    notice === null ? undefined : (
      <p className="app-banner" role="status">
        {notice}{' '}
        {usageError !== null || drafts.notice !== null ? (
          <button type="button" onClick={retry}>
            Try again
          </button>
        ) : null}
      </p>
    );

  const rows: DraftMeta[] = drafts.drafts ?? [];
  // The list is null while the account's store is read, and after a read that failed.
  const loading = drafts.drafts === null && drafts.notice === null;
  const loadingDrafts = (
    <p style={{ margin: 0, color: '#666' }} role="status">
      Loading drafts…
    </p>
  );
  const opened = drafts.openId === null ? null : (rows.find((draft) => draft.id === drafts.openId && !draft.deleted) ?? null);

  const openPanel =
    opened === null ? null : (
      <section className="draft-open" aria-labelledby="open-draft-heading">
        <h2 id="open-draft-heading">Open draft</h2>
        <p className="draft-open__title">{opened.title}</p>
        <button type="button" className="draft-open__delete" onClick={() => void drafts.removeDraft(opened.id)}>
          Delete draft
        </button>
      </section>
    );

  const body =
    view === 'backup' ? (
      // Keyed by account, so a finished link, a typed password or a notice never survives
      // into the next account at the same position in the tree.
      <BackupPanel
        key={session.sub}
        onExport={exportBackup}
        onImport={importBackup}
        persistence={persistence}
        onRequestPersistence={askForPersistence}
      />
    ) : view === 'drafts' ? (
      <section aria-labelledby="drafts-heading">
        <h2 id="drafts-heading">Drafts</h2>
        <NewDraftForm onCreate={drafts.createDraft} />
        {loading ? (
          loadingDrafts
        ) : (
          <DraftsList drafts={rows} today={today()} onOpen={drafts.open} onUpdateMeta={drafts.updateMeta} statuses={STATUSES} />
        )}
        {openPanel}
      </section>
    ) : (
      <section aria-labelledby="due-heading">
        <h2 id="due-heading">Due</h2>
        {loading ? loadingDrafts : <DueList items={rows} today={today()} onOpen={drafts.open} />}
        {openPanel}
      </section>
    );

  return (
    <AppLayout
      email={session.email}
      nav={NAV}
      current={view}
      onNavigate={(id) => setView(id === 'drafts' || id === 'backup' ? id : 'due')}
      onSignOut={signOut}
      banner={banner}
    >
      <UsageMeter usage={usage} loading={usageLoading} />
      {account !== null ? (
        <SyncStatus
          state={drafts.sync.state}
          lastSyncedAt={drafts.sync.lastSyncedAt}
          onSyncNow={drafts.syncNow}
          onConnect={drafts.connectDrive}
        />
      ) : null}
      {body}
      <p className="app-note">Every output is a first draft. Read it through and check it before you rely on it.</p>
    </AppLayout>
  );
}
