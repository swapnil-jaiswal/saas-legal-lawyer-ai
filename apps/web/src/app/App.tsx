// The signed-in workspace: drafts list, due list, backup and Drive sync for one
// Google account. The account's store, device id and sync session live in
// useDrafts; this file is the frame around them.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DraftMeta, DraftRecord, DraftStatus, DeviceId, IsoDate, IsoDateTime, UsageSnapshot } from '@arzi/core/types';
import type { CourtTemplate } from '@arzi/core/template';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { translate } from '@arzi/core/i18n';
import type { PageSetLibrary } from '@arzi/core/pageFormat';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { defaultPageSetFor, draftSettingsFromSet, setOwnPageValue } from '@arzi/core/pageSets';
import type { TrackerFilter, UiLang } from '@arzi/core/signaturesNext';
import { trackerOptions, trackerRows, weekView } from '@arzi/core/tracker';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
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
import { TrackerFilters } from '../features/drafts/TrackerFilters';
import { TrackerTable } from '../features/drafts/TrackerTable';
import { WeekView } from '../features/drafts/WeekView';
import { LanguageSettings } from '../features/settings/LanguageSettings';
import { PageSetsSettings } from '../features/pages/PageSetsSettings';
import { createUiLanguageStore, applyDocumentLang } from '../lib/uiLanguage';
import { createPageSetStore } from '../lib/pageSetStore';
import { UiLangProvider, showInLang, useT } from '../i18n/language';
import type { DocTypeChoice, T } from '../contractNext';
import { requestPersistentStorage } from '../storage/persist';
import type { PersistState } from '../contract';

import { restoreBackup } from './restoreBackup';
import { useDrafts } from './useDrafts';
import { useLocalDay } from './useLocalDay';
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

type View = 'due' | 'drafts' | 'backup' | 'settings';

// The catalogue keys of the navigation, in the order the tabs are shown.
const NAV: { id: View; labelKey: string }[] = [
  { id: 'due', labelKey: 'nav.due' },
  { id: 'drafts', labelKey: 'nav.drafts' },
  { id: 'backup', labelKey: 'nav.backup' },
  { id: 'settings', labelKey: 'nav.settings' },
];

// The three ways the drafts view shows the same drafts: the version 1 list, the tracker table and the week.
type DraftView = 'list' | 'tracker' | 'week';

const DRAFT_VIEWS: { id: DraftView; labelKey: string }[] = [
  { id: 'list', labelKey: 'drafts.view.list' },
  { id: 'tracker', labelKey: 'drafts.view.tracker' },
  { id: 'week', labelKey: 'drafts.view.week' },
];

// The switch is a row of buttons that wraps at 375 px; each is at least 44 px tall so a thumb can hit it.
const viewSwitchStyle = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px', maxWidth: '100%' } as const;
const viewButtonStyle = { minHeight: 44, padding: '6px 12px', fontSize: 15, cursor: 'pointer' } as const;
const pressedButtonStyle = { ...viewButtonStyle, fontWeight: 700, textDecoration: 'underline' } as const;

// The one control that deletes the draft sits at the foot of its page, a step away from the work above it.
const deleteRowStyle = { marginTop: 16 } as const;

// The definitions a new draft may be started as, in picker order: petition first, as version 1 could only make one.
const DOC_TYPE_CHOICES: DocTypeChoice[] = ALL_DEFINITIONS.map((definition) => ({
  id: definition.id,
  title: definition.title,
  confirmed: definition.confirmed,
  family: definition.family,
}));

// The draft language and the numerals are defaults for the next new draft, kept in this browser and nowhere else:
// the language a draft is actually written in is stored with that draft.
const DRAFT_LANGUAGE_KEY = 'arzi.draftLanguage';
const DEVANAGARI_NUMERALS_KEY = 'arzi.devanagariNumerals';

const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // A browser that refuses storage starts on the defaults: English interface, English draft, Latin numerals.
    return null;
  }
};

const writeStorage = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Quota or private mode: the choice lasts for this page only.
  }
};

const readDraftLanguage = (): 'en' | 'hi' => (readStorage(DRAFT_LANGUAGE_KEY) === 'hi' ? 'hi' : 'en');
const readDevanagariNumerals = (): boolean => readStorage(DEVANAGARI_NUMERALS_KEY) === 'true';

// Built once, on first use: importing the module never reads storage, so a page in a browser that denies it starts
// in English without a failed read at load time.
let cachedUiLanguage: ReturnType<typeof createUiLanguageStore> | null = null;
const uiLanguageStore = (): ReturnType<typeof createUiLanguageStore> =>
  (cachedUiLanguage ??= createUiLanguageStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The named page sets this browser keeps, built once on first use for the same reason as the language store: importing
// the module never reads storage, so a browser that denies it starts with no sets and no failed read at load time.
let cachedPageSetStore: ReturnType<typeof createPageSetStore> | null = null;
const pageSetStore = (): ReturnType<typeof createPageSetStore> =>
  (cachedPageSetStore ??= createPageSetStore(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  ));

// The shipped court template the page values are laid over: the standard the settings screen shows, and the paper the
// sets are checked on. It is the same validated template the export builds from, read once.
const standardTemplate = (() => {
  try {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    return resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  } catch {
    return null;
  }
})();

const STATUSES: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const USAGE_UNAVAILABLE = 'The relay cannot check your usage right now. Your drafts are safe on this device.';
const PART_OF_BACKUP_LOST =
  'The backup was restored only in part: not every draft could be saved. The rest are on this device.';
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
const AccountGate = ({ gate, onRetry }: { gate: 'checking' | 'unreachable'; onRetry(): void }) => {
  const t = useT();
  return (
    <main className="sign-in">
      <h1>{t('workspace.app.sign_in_heading')}</h1>
      {gate === 'checking' ? (
        <p role="status">{t('workspace.app.checking_account')}</p>
      ) : (
        <>
          <p role="alert">{t('workspace.app.account_unchecked')}</p>
          <button type="button" onClick={onRetry}>
            {t('workspace.try_again')}
          </button>
        </>
      )}
    </main>
  );
};

export function App(p: AppProps) {
  // The interface language is a display choice this browser keeps; loading and saving it are the store's own job.
  const [uiLang, setUiLang] = useState<UiLang>(() => uiLanguageStore().load());
  return (
    <UiLangProvider value={uiLang}>
      <AppScreen {...p} uiLang={uiLang} setUiLang={setUiLang} />
    </UiLangProvider>
  );
}

function AppScreen({ uiLang, setUiLang, ...p }: AppProps & { uiLang: UiLang; setUiLang(lang: UiLang): void }) {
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

  // The open draft is in front, or the view the advocate chose is. The draft's own page stays mounted either way, so
  // nothing typed into it and no request it has running is lost when a view comes in front of it.
  const [draftInFront, setDraftInFront] = useState(false);
  // Counts the presses that bring the draft to the front: each one starts at the top of it, with the focus on its name.
  const [frontSignal, setFrontSignal] = useState(0);
  // The question that deletes the open draft. It is a question, not a step: nothing is deleted until it is answered.
  const [deleteAsking, setDeleteAsking] = useState(false);
  // True while the open workspace holds words that are not stored yet, or a notice about them.
  const [unsavedOpen, setUnsavedOpen] = useState(false);

  // What the drafts view is showing: the version 1 list of editable rows first, then the tracker and the week.
  const [draftView, setDraftView] = useState<DraftView>('list');
  const [filter, setFilter] = useState<TrackerFilter>({});

  // The draft language and the Devanagari numerals are only the defaults a new draft starts from: the language a draft is
  // written in belongs to that draft.
  const [draftLanguage, setDraftLanguage] = useState<'en' | 'hi'>(readDraftLanguage);
  const [devanagariNumerals, setDevanagariNumerals] = useState<boolean>(readDevanagariNumerals);

  // The named page sets, read from this browser once and saved back on every change: like the language, they stay on
  // this device (decision 1 of pageFormat.ts).
  const [pageLibrary, setPageLibrary] = useState<PageSetLibrary>(() => pageSetStore().load());

  // Every new screen takes its words through this, so the same code reads in English or Hindi.
  const t = useCallback<T>((key, params) => translate(uiLang, key, params), [uiLang]);

  // One local day for the whole screen, read again at local midnight and on every return to the window. The tracker,
  // the week, the due list and the draft list all take their day from here, so no two of them can say different days.
  const day = useLocalDay(today);

  // The page says which language it is in, so a screen reader reads Hindi with the Hindi voice and the line breaks
  // follow the chosen language.
  useEffect(() => {
    applyDocumentLang(document, uiLang);
  }, [uiLang]);

  const chooseUiLang = useCallback((lang: UiLang): void => {
    setUiLang(lang);
    uiLanguageStore().save(lang);
  }, [setUiLang]);

  const chooseDraftLanguage = useCallback((lang: 'en' | 'hi'): void => {
    setDraftLanguage(lang);
    writeStorage(DRAFT_LANGUAGE_KEY, lang);
  }, []);

  const chooseDevanagariNumerals = useCallback((on: boolean): void => {
    setDevanagariNumerals(on);
    writeStorage(DEVANAGARI_NUMERALS_KEY, on ? 'true' : 'false');
  }, []);

  const choosePageLibrary = useCallback((next: PageSetLibrary): void => {
    setPageLibrary(next);
    pageSetStore().save(next);
  }, []);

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

  // --- The open draft, the view in front of it, and the question that deletes it. Every hook lives here, above the
  // early returns, so the order of the hooks is the same whatever the account is doing.

  // Opening a draft, or coming back to it, starts at the top of it: the first words read are the draft's own name.
  const bringDraftToFront = useCallback((): void => {
    setDraftInFront(true);
    setFrontSignal((count) => count + 1);
  }, []);

  const openById = drafts.open;
  // Any list of drafts opens the same way: the draft comes to the front, whatever was in front before it.
  const openDraft = useCallback(
    (id: string): void => {
      // A question asked about one draft is never left open on another.
      setDeleteAsking(false);
      openById(id);
      bringDraftToFront();
    },
    [openById, bringDraftToFront],
  );

  // Closing a draft puts the drafts view in front: the meter and the list are what the advocate works from next.
  const closeDraft = useCallback((): void => {
    setDeleteAsking(false);
    openById(null);
    void reload();
    setView('drafts');
    setDraftInFront(false);
  }, [openById, reload]);

  // A press on a view puts that view in front of the open draft, which is folded away and kept, not closed.
  const chooseView = useCallback((id: string): void => {
    setDeleteAsking(false);
    setView(NAV.find((item) => item.id === id)?.id ?? 'due');
    setDraftInFront(false);
  }, []);

  const deleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusToDelete = useRef(false);
  const focusedForSignal = useRef(0);

  // The heading takes the focus with tabindex -1, and the page its top. MatterWorkspace is not touched: the heading
  // is its own, and this only says where reading starts. The workspace reads its own record before it draws that
  // heading, so this asks again for a moment rather than once.
  useEffect(() => {
    if (!routed || !draftInFront || frontSignal === 0 || focusedForSignal.current === frontSignal) return undefined;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const start = (): void => {
      const heading = document.getElementById('workspace-heading');
      if (heading === null) {
        // A store that has not answered within a second and a half has its own notice on screen, and nothing to focus.
        tries += 1;
        if (tries < 60) timer = setTimeout(start, 25);
        return;
      }
      focusedForSignal.current = frontSignal;
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
      try {
        window.scrollTo(0, 0);
      } catch {
        // A browser that will not scroll has the focus in the right place all the same.
      }
    };
    start();
    return () => {
      if (timer !== null) clearTimeout(timer);
    };
  }, [routed, draftInFront, frontSignal]);

  // The question takes the focus on the answer that keeps the draft, so a second press is always a considered one.
  useEffect(() => {
    if (deleteAsking) keepButtonRef.current?.focus();
  }, [deleteAsking]);

  // Escape is the same answer as "Keep it": the question closes and the focus goes back to the press that asked.
  useEffect(() => {
    if (!deleteAsking) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setDeleteAsking(false);
      returnFocusToDelete.current = true;
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteAsking]);

  useEffect(() => {
    if (deleteAsking || !returnFocusToDelete.current) return;
    returnFocusToDelete.current = false;
    deleteButtonRef.current?.focus();
  }, [deleteAsking]);

  const keepDraft = useCallback((): void => {
    setDeleteAsking(false);
    returnFocusToDelete.current = true;
  }, []);

  // The second press, and only it, deletes. A delete the store refuses leaves the page on the draft, where its notice
  // says what happened, so the advocate can look at the newer draft and delete again.
  const deleteThisDraft = useCallback((): void => {
    setDeleteAsking(false);
    const id = drafts.openId;
    if (id === null || account === null) return;
    const store = account.store;
    void drafts.removeDraft(id).then(async () => {
      let gone: boolean;
      try {
        const record = await store.get(id);
        gone = record === null || record.meta.deleted;
      } catch {
        // A store that cannot be read keeps the draft page, where the notice of the failed delete is in sight.
        gone = false;
      }
      // The account may have been left while the delete ran: the next account's screen is told nothing.
      if (!gone || !isOpen(store)) return;
      setView('drafts');
      setDraftInFront(false);
    });
  }, [account, drafts, isOpen]);

  if (!ready) return <SignInScreen status="loading" renderGoogleButton={auth.renderButton} />;
  if (authError !== null) {
    return <SignInScreen status="error" message={showInLang(t, authError)} renderGoogleButton={auth.renderButton} />;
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
        {showInLang(t, notice)}{' '}
        {noticeRetryable ? (
          <button type="button" onClick={retry}>
            {t('workspace.try_again')}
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

  // The record of the open draft, once it has been read: the page the advocate works on. While it is still being read,
  // and after it was deleted elsewhere, this is null, so the drafts view is what shows and never an empty page. Words
  // typed here that are not stored yet keep the page open after such a deletion, until they are safe.
  const openRecord =
    editingRecord !== null && editingRecord.meta.id === drafts.openId && !editingRecord.meta.deleted
      && (opened !== null || unsavedOpen) ? editingRecord : null;
  // The page in front. A view the advocate chose is in front until a draft is opened or brought back.
  const draftShown = openRecord !== null && draftInFront;

  // The drafts view. The list comes first because that is what an advocate's six drafts looked like before; the
  // tracker and the week are one press away, over the same drafts and the same store.
  const draftsBody =
    draftView === 'list' ? (
      <DraftsList
        drafts={rows}
        today={day}
        onOpen={openDraft}
        onUpdateMeta={drafts.updateMeta}
        statuses={STATUSES}
        t={t}
      />
    ) : draftView === 'tracker' ? (
      // The filters sit in their own labelled region: a screen reader says where it is, and the new-draft form's own
      // document type picker above it is a different control with the same name.
      <section aria-label={t('drafts.filters_label')}>
        <TrackerFilters
          t={t}
          value={filter}
          options={trackerOptions(rows)}
          statuses={STATUSES}
          onChange={setFilter}
        />
        <TrackerTable t={t} rows={trackerRows(rows, filter, day)} today={day} onOpen={openDraft} />
      </section>
    ) : (
      <WeekView t={t} week={weekView(rows, day)} onOpen={openDraft} />
    );

  const workspace = p.workspace;
  const workspaceView =
    routed && workspace !== undefined && account !== null && openRecord !== null ? (
      <MatterWorkspace
        key={openRecord.meta.id}
        draftId={openRecord.meta.id}
        store={account.store}
        {...(opened === null ? {} : { storedVersions: JSON.stringify(opened.versions) })}
        onUnsaved={setUnsavedOpen}
        deviceId={account.deviceId}
        templates={workspace.templates}
        relayBaseUrl={workspace.relayBaseUrl}
        getIdToken={workspace.getIdToken}
        accountKey={session.sub}
        pageLibrary={pageLibrary}
        fetchImpl={workspace.fetchImpl}
        now={now}
        newId={newId}
        onRelayCall={refreshMe}
        uiLang={uiLang}
        onClose={closeDraft}
      />
    ) : null;

  // The draft's own page: the workspace, and under it the one control that deletes the draft. Both live in a wrapper
  // that is hidden, not unmounted, while a view is in front, so a typed word and a running request are still there
  // when the advocate comes back to it.
  const draftPage =
    openRecord === null ? null : (
      <div hidden={!draftShown}>
        {workspaceView}
        {deleteAsking ? (
          <div className="app-banner" role="group" aria-labelledby="delete-question" style={deleteRowStyle}>
            <p id="delete-question" role="alert" style={{ margin: 0 }}>
              {t('drafts.delete_question', { title: openRecord.meta.title })}
            </p>
            <button type="button" onClick={deleteThisDraft}>
              {t('drafts.delete')}
            </button>
            <button type="button" ref={keepButtonRef} onClick={keepDraft}>
              {t('drafts.delete_keep')}
            </button>
          </div>
        ) : (
          <div style={deleteRowStyle}>
            <button type="button" className="btn-quiet" ref={deleteButtonRef} onClick={() => setDeleteAsking(true)}>
              {t('drafts.delete_this')}
            </button>
          </div>
        )}
      </div>
    );

  // The bar at the top that says the draft is still open while a view is in front of it, with the one press that
  // brings it back. It is not the drafts view and not the draft: it is the way between them.
  const stillOpenBar =
    openRecord === null || draftShown ? null : (
      <div className="app-banner" role="status">
        <p style={{ margin: 0 }}>{t('drafts.still_open', { title: openRecord.meta.title })}</p>
        <button type="button" className="btn-primary" onClick={bringDraftToFront}>
          {t('drafts.back_to_draft')}
        </button>
      </div>
    );

  const body =
    view === 'backup' ? (
      // Keyed by account, so a finished link, a typed password or a notice never survives
      // into the next account at the same position in the tree.
      <section key={session.sub} aria-labelledby="backup-heading">
        <h1 id="backup-heading" className="view-heading">{t('nav.backup')}</h1>
        <BackupPanel
          onExport={exportBackup}
          onImport={importBackup}
          persistence={persistence}
          onRequestPersistence={askForPersistence}
        />
      </section>
    ) : view === 'settings' ? (
      <section aria-labelledby="settings-heading">
        <h1 id="settings-heading" className="view-heading">{t('nav.settings')}</h1>
        <LanguageSettings
          t={t}
          uiLang={uiLang}
          onUiLang={chooseUiLang}
          draftLanguage={draftLanguage}
          onDraftLanguage={chooseDraftLanguage}
          devanagariNumerals={devanagariNumerals}
          onDevanagariNumerals={chooseDevanagariNumerals}
        />
        {/* The named sets carry their own heading (pages_sets.heading) and their own words. */}
        {standardTemplate === null ? null : (
          <PageSetsSettings
            t={t}
            library={pageLibrary}
            standard={standardTemplate}
            paperSize={standardTemplate.paper.defaultSize}
            docTypes={DOC_TYPE_CHOICES}
            onChange={choosePageLibrary}
            newId={newId}
            now={now}
          />
        )}
      </section>
    ) : view === 'drafts' ? (
      <section aria-labelledby="drafts-heading">
        <h1 id="drafts-heading" className="view-heading">{t('nav.drafts')}</h1>
        <NewDraftForm
          // A new draft takes the language and the numerals chosen at this moment, and keeps them from then on. It also
          // starts with a copy of the default set of page values of its document type, when one is named.
          onCreate={(input) => {
            const docType = input.docType ?? DOC_TYPE_CHOICES[0]?.id;
            const set = docType === undefined ? null : defaultPageSetFor(pageLibrary, docType);
            const copy = set === null ? undefined : draftSettingsFromSet(set);
            // A paper the advocate picked is the draft's own paper, written beside the copy of the set: the stored meta
            // paper, the form and the file then agree, because useDrafts reads the paper from these very values.
            const settings = copy === undefined || input.ownPaper === undefined
              ? copy
              : setOwnPageValue(copy, 'paper', { size: input.ownPaper });
            return drafts.createDraft({
              title: input.title,
              paperSize: input.paperSize,
              ...(input.docType === undefined ? {} : { docType: input.docType }),
              draftLanguage,
              draftNumerals: devanagariNumerals ? 'devanagari' : 'latin',
              ...(settings === undefined ? {} : { pageSettings: settings }),
            });
          }}
          // The paper control starts on the paper of the type's default set, and moves with the type until the
          // advocate picks one; a set that prints on its own size is named in the form, with that size.
          setPaperFor={(docType) => {
            const set = docType === undefined ? null : defaultPageSetFor(pageLibrary, docType);
            return set === null ? null : { paper: set.values.paper, setName: set.name };
          }}
          docTypeChoices={DOC_TYPE_CHOICES}
          defaultDocType={DOC_TYPE_CHOICES[0]?.id}
          t={t}
        />
        <div role="group" aria-label={t('drafts.view.label')} style={viewSwitchStyle}>
          {DRAFT_VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={draftView === option.id}
              onClick={() => setDraftView(option.id)}
              style={draftView === option.id ? pressedButtonStyle : viewButtonStyle}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
        {loading ? loadingDrafts : draftsBody}
      </section>
    ) : (
      <section aria-labelledby="due-heading">
        <h1 id="due-heading" className="view-heading">{t('nav.due')}</h1>
        {loading ? loadingDrafts : <DueList items={rows} today={day} onOpen={openDraft} />}
      </section>
    );

  return (
    <AppLayout
      email={session.email}
      nav={NAV.map((item) => ({ id: item.id, label: t(item.labelKey) }))}
      // While the draft is in front, no view is the page the advocate is on: the draft is.
      current={draftShown ? '' : view}
      onNavigate={chooseView}
      onSignOut={signOut}
      banner={banner}
    >
      {stillOpenBar}
      {/* The meter and the Drive box belong to the views the navigation opens: the open draft is not one of them, so
          they are not on its page. Neither holds anything the advocate typed. */}
      {draftShown ? null : <UsageMeter usage={usage} loading={usageLoading} />}
      {draftShown || account === null ? null : (
        <SyncStatus
          state={drafts.sync.state}
          lastSyncedAt={drafts.sync.lastSyncedAt}
          onSyncNow={drafts.syncNow}
          onConnect={drafts.connectDrive}
        />
      )}
      {unsavedField}
      {/* The list, the tracker, the week and the due list, folded away under the open draft rather than unmounted: a
          title half typed into the new-draft form and the filters the advocate chose are still there when it closes. */}
      <div hidden={draftShown}>{body}</div>
      {draftPage}
      <p className="app-note">{t('workspace.app.first_draft_note')}</p>
    </AppLayout>
  );
}