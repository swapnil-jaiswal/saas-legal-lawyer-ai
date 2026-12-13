// The signed-in workspace: drafts list, due list, backup and Drive sync for one
// Google account. The account's store, device id and sync session live in
// useDrafts; this file is the frame around them.
import { useCallback, useEffect, useState } from 'react';
import type { DraftMeta, DraftRecord, DraftStatus, DeviceId, IsoDate, IsoDateTime, UsageSnapshot } from '@arzi/core/types';
import type { CourtTemplate } from '@arzi/core/template';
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
import { browserApprovalStore } from './approval';
import type { ApprovalStore } from './approval';
import { MatterWorkspace } from './MatterWorkspace';
import './global.css';

// What the workspace needs from the app's own wiring: the template data and the one way out
// (relay base URL, token, fetch). main.tsx builds it with the real pieces; a test builds it with
// fakes. Without it the drafts list stays a list.
export interface AppWorkspace {
  templates: readonly CourtTemplate[];
  relayBaseUrl: string;
  getIdToken(): string | null;
  fetchImpl: typeof fetch;
}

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
  // The approval flags on this device; the default keeps them in this browser's localStorage.
  approval?: ApprovalStore;
  // The workspace wiring; absent until main.tsx supplies it.
  workspace?: AppWorkspace;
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
const CHECKING_ACCOUNT = 'Checking your account…';
const ACCOUNT_UNCHECKED =
  'Your account could not be checked with the office. Check the connection, then retry.';
const DELETED_ELSEWHERE = 'This draft was deleted in another tab. Your change was not saved.';

/** How far the relay has got with approving the signed-in account on this device. */
type Gate = 'checking' | 'approved' | 'denied' | 'unreachable';

interface GateState {
  sub: string;
  gate: Gate;
}

// Built once, on first use: a new store on every render would re-run the approval check endlessly.
let cachedApproval: ApprovalStore | null = null;
const defaultApproval = (): ApprovalStore => (cachedApproval ??= browserApprovalStore());

/**
 * The screen between sign-in and the drafts: nothing of the account is opened until the
 * relay has confirmed the account, and a check that could not run says so and offers a retry.
 */
const AccountGate = ({ gate, onRetry }: { gate: 'checking' | 'unreachable'; onRetry(): void }) => (
  <main className="sign-in">
    <h1>Sign in to Arzi</h1>
    {gate === 'checking' ? (
      <p role="status">{CHECKING_ACCOUNT}</p>
    ) : (
      <>
        <p role="alert">{ACCOUNT_UNCHECKED}</p>
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </>
    )}
  </main>
);

export function App(p: AppProps) {
  const { auth, relay, openStore, deviceIdFor, startSync, clientId, today, now, newId } = p;
  const requestPersistence = p.requestPersistence ?? requestPersistentStorage;
  const approval = p.approval ?? defaultApproval();

  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [session, setSession] = useState<GoogleSession | null>(null);
  const [gateState, setGateState] = useState<GateState | null>(null);

  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [view, setView] = useState<View>('due');
  const [persistence, setPersistence] = useState<PersistState>('unknown');
  const [editingRecord, setEditingRecord] = useState<DraftRecord | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);

  // An account approved on this device before opens at once, also offline: the relay is
  // asked again in the background and its answer can still close the workspace.
  const approvedBefore = session !== null && approval.isApproved(session.sub);
  const gate: Gate | null =
    session === null
      ? null
      : gateState !== null && gateState.sub === session.sub
        ? gateState.gate
        : approvedBefore
          ? 'approved'
          : 'checking';
  const approved = gate === 'approved';

  const drafts = useDrafts({
    // No store, no device id and no sync session before the relay has approved the account.
    accountKey: approved ? (session?.sub ?? null) : null,
    email: session?.email ?? null,
    openStore,
    deviceIdFor,
    startSync,
    now,
    newId,
  });
  const { account, reload, isOpen } = drafts;

  // The record of the draft open for editing, read once each time the draft is opened.
  const openId = drafts.openId;
  const routed = p.workspace !== undefined;
  useEffect(() => {
    if (openId === null || account === null) {
      setEditingRecord(null);
      return;
    }
    let cancelled = false;
    const store = account.store;
    void store
      .get(openId)
      .then((record) => {
        if (!cancelled && isOpen(store)) setEditingRecord(record);
      })
      .catch(() => {
        // A store that cannot be read keeps the workspace closed; the list shows its own notice.
      });
    return () => {
      cancelled = true;
    };
  }, [openId, account, isOpen]);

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

  // Another account never sees the numbers or the notices of the one before it.
  const sessionSub = session?.sub ?? null;
  useEffect(() => {
    setUsage(null);
    setRestoreNotice(null);
  }, [sessionSub]);

  // One relay answer decides both the approval and the usage meter: the drafts of a new
  // account are not opened before it, whatever the screen does with the numbers.
  useEffect(() => {
    if (session === null) {
      setUsage(null);
      setUsageLoading(false);
      setUsageError(null);
      setGateState(null);
      return;
    }

    const sub = session.sub;
    let cancelled = false;
    const knownHere = approval.isApproved(sub);
    if (!knownHere) setGateState({ sub, gate: 'checking' });
    setUsageLoading(true);
    setUsageError(null);

    // A check that did not run (503, no connection) never denies the account: an account
    // approved here stays open, and one that was never approved says so and offers a retry.
    const notChecked = (): void => {
      if (cancelled) return;
      setUsageLoading(false);
      if (knownHere) setUsageError(USAGE_UNAVAILABLE);
      else setGateState({ sub, gate: 'unreachable' });
    };

    void relay
      .me()
      .then((result) => {
        if (cancelled) return;
        setUsageLoading(false);
        if (result.ok) {
          approval.remember(sub);
          setGateState({ sub, gate: 'approved' });
          setUsage(result.data.usage);
          return;
        }
        if (result.status === 401) {
          auth.signOut();
          return;
        }
        if (result.status === 403 || result.code === 'not_allowed') {
          // The flag is forgotten so the next visit is checked before anything opens.
          approval.forget(sub);
          setGateState({ sub, gate: 'denied' });
          setUsage(null);
          return;
        }
        notChecked();
      })
      .catch(notChecked);

    return () => {
      cancelled = true;
    };
  }, [session, relay, auth, approval, reloadToken]);

  // After a relay call the usage meter is re-read. This never reopens the account or the
  // draft: a check or a draft must not be interrupted by its own refresh.
  const refreshMe = useCallback((): void => {
    setReloadToken((token) => token + 1);
  }, []);

  const retry = useCallback((): void => {
    setUsageError(null);
    setRestoreNotice(null);
    setReloadToken((token) => token + 1);
    drafts.retry();
  }, [drafts]);

  // The way back from a check that could not run: the relay is asked again, and nothing
  // else of the account is touched.
  const checkAgain = useCallback((): void => {
    setUsageError(null);
    setReloadToken((token) => token + 1);
  }, []);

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
  if (gate === 'denied') {
    return <SignInScreen status="not_allowed" renderGoogleButton={auth.renderButton} onSignOut={signOut} />;
  }
  // Nothing of the account is shown, and no store is open, until the relay has approved it.
  if (gate !== 'approved') {
    return <AccountGate gate={gate === 'unreachable' ? 'unreachable' : 'checking'} onRetry={checkAgain} />;
  }

  const notice = usageError ?? drafts.notice ?? restoreNotice ?? drafts.sync.message;
  // A change that was not saved because the draft is gone cannot be fixed by retrying it.
  const noticeRetryable = usageError !== null || (drafts.notice !== null && drafts.notice !== DELETED_ELSEWHERE);
  const banner =
    notice === null ? undefined : (
      <p className="app-banner" role="status">
        {notice}{' '}
        {noticeRetryable ? (
          <button type="button" onClick={retry}>
            Try again
          </button>
        ) : null}
      </p>
    );
  // The change the advocate typed for a draft that is gone, kept where it can be copied.
  const unsaved = drafts.unsaved;
  const unsavedField =
    unsaved === null ? null : (
      <div className="app-banner">
        <p style={{ margin: 0 }}>
          {unsaved.label}, kept here so you can copy it:
        </p>
        <input
          type="text"
          readOnly
          aria-label="Your change, not saved"
          value={unsaved.text}
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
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

  const workspace = p.workspace;
  const workspaceView =
    routed && workspace !== undefined && account !== null && editingRecord !== null && !editingRecord.meta.deleted ? (
      <MatterWorkspace
        key={editingRecord.meta.id}
        draftId={editingRecord.meta.id}
        store={account.store}
        deviceId={account.deviceId}
        templates={workspace.templates}
        relayBaseUrl={workspace.relayBaseUrl}
        getIdToken={workspace.getIdToken}
        accountKey={session.sub}
        fetchImpl={workspace.fetchImpl}
        now={now}
        newId={newId}
        onRelayCall={refreshMe}
        onClose={() => {
          drafts.open(null);
          void reload();
        }}
      />
    ) : null;

  const body =
    view === 'backup' ? (
      // Keyed by account, so a finished link, a typed password or a notice never survives
      // into the next account at the same position in the tree.
      <section key={session.sub} aria-labelledby="backup-heading">
        <h1 id="backup-heading" className="view-heading">Backup</h1>
        <BackupPanel
          onExport={exportBackup}
          onImport={importBackup}
          persistence={persistence}
          onRequestPersistence={askForPersistence}
        />
      </section>
    ) : view === 'drafts' ? (
      <section aria-labelledby="drafts-heading">
        <h1 id="drafts-heading" className="view-heading">Drafts</h1>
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
        <h1 id="due-heading" className="view-heading">Due</h1>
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
      {unsavedField}
      {body}
      {workspaceView}
      <p className="app-note">Every output is a first draft. Read it through and check it before you rely on it.</p>
    </AppLayout>
  );
}
