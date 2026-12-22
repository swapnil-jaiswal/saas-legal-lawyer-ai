// Admin page v1, piece W1: the entry point of admin.html.
// It reads the build settings, turns a return from Google into a token in memory, creates the client and mounts the
// admin app (AdminApp.tsx, piece W2), wiring the advocates section (W3's table, drawer and add form) through the
// renderAdvocates slot. Any 404 from the relay shows "This page is not available." and clears the token.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminAdvocatesSlot, AdminAppProps, AdminClient, AdminClientDeps } from '../contractAdmin';
import type { AdminAppLaterProps, AdminLaterClient } from '../contractAdminLater';
import { createAdminClient } from './adminClient';
import { createAdminLaterClient } from './adminLaterClient';
import { finishAdminSignIn, startAdminSignIn } from './adminSignIn';
import { focusIsFree } from './focusIsFree';
import { AddAdvocate } from './AddAdvocate';
import { AdvocateDrawer } from './AdvocateDrawer';
import { AdvocateTable } from './AdvocateTable';
import './admin.css';
import './advocates.css';

export const ADMIN_NOT_AVAILABLE = 'This page is not available.';
export const ADMIN_SIGNIN_FAILED = 'The admin service could not be reached. Try again.';
export const ADMIN_SIGNIN_BLOCKED = 'This browser is blocking site data. Allow it for this page and try again.';
export const ADMIN_APP_MISSING = 'The admin page could not be loaded.';
export const ADMIN_SESSION_ENDED = 'Your session ended. Sign in again.';

// ---- build settings -------------------------------------------------------------------------------------------

export interface AdminConfig {
  relayUrl: string;
  clientId: string;
}

export type AdminConfigResult = { ok: true; config: AdminConfig } | { ok: false; message: string };

// Plain http carries the token in the clear, so it is allowed only on the machine that runs the relay for development.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

const relayProblem = (value: string): string | null => {
  if (value === '') return 'is missing';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'is not a usable address';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'is not an http or https address';
  if (url.username !== '' || url.password !== '') return 'carries a user name or password';
  if (url.search !== '' || url.hash !== '') return 'carries a query or a fragment';
  if (url.hostname === '') return 'names no host';
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) return 'uses plain http outside this machine';
  return null;
};

const withoutTrailingSlash = (value: string): string => {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
};

export const readAdminConfig = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): AdminConfigResult => {
  const relayUrl = (env['VITE_RELAY_URL'] ?? '').trim();
  const clientId = (env['VITE_ADMIN_GOOGLE_CLIENT_ID'] ?? '').trim();
  const missing: string[] = [];
  const problem = relayProblem(relayUrl);
  if (problem !== null) missing.push(`VITE_RELAY_URL, the address of the relay, ${problem}`);
  if (clientId === '') missing.push('VITE_ADMIN_GOOGLE_CLIENT_ID, the Google sign-in client id of the admin page, is missing');
  if (missing.length > 0) {
    return {
      ok: false,
      message: `This copy of Arzi Admin cannot start: ${missing.join(' and ')}. The admin page needs both settings at build time.`,
    };
  }
  return { ok: true, config: { relayUrl: withoutTrailingSlash(relayUrl), clientId } };
};

// ---- the page state -------------------------------------------------------------------------------------------

export interface AdminSnapshot {
  token: string | null;
  gone: boolean;
  notice: string | null;
}

export interface AdminEnv {
  sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  location: { hash: string; origin: string; pathname: string; search: string };
  replaceUrl(url: string): void;
  assign(url: string): void;
  fetchImpl: typeof fetch;
}

export interface AdminPage {
  client: AdminClient;
  /** The client of the LATER admin paths, built with the same deps as client; undefined while that piece is absent. */
  laterClient?: AdminLaterClient;
  snapshot(): AdminSnapshot;
  subscribe(listener: () => void): () => void;
  /** Reads a return from Google once: keeps the token in memory and strips the fragment. */
  start(): void;
  signIn(): Promise<void>;
  signOut(): void;
}

export const createAdminPage = (config: AdminConfig, env: AdminEnv): AdminPage => {
  const listeners = new Set<() => void>();
  let snap: AdminSnapshot = { token: null, gone: false, notice: null };

  const set = (patch: Partial<AdminSnapshot>): void => {
    snap = { ...snap, ...patch };
    for (const listener of [...listeners]) listener();
  };

  const deps: AdminClientDeps = {
    relayUrl: config.relayUrl,
    getToken: () => snap.token,
    fetchImpl: env.fetchImpl,
    // Decision (AF3, DeepSeek L4): a 404 while a token is held means the session ended: clear the token and offer the
    // sign-in button again. With no token (e.g. /nonce) a 404 means admin is off: the page is not available.
    onGone: () => {
      if (snap.token !== null) set({ token: null, gone: false, notice: ADMIN_SESSION_ENDED });
      else set({ token: null, gone: true, notice: null });
    },
  };
  const client = createAdminClient(deps);
  // The LATER client shares the v1 deps (same relay, token, fetch and gone handling). Until that module is built
  // (piece AL-4) it throws: the page then runs with no later sections and makes no later request.
  let laterClient: AdminLaterClient | undefined;
  try {
    laterClient = createAdminLaterClient(deps);
  } catch {
    laterClient = undefined;
  }

  const start = (): void => {
    const ret = finishAdminSignIn({
      location: { hash: env.location.hash },
      storage: env.sessionStorage,
      // finishAdminSignIn passes '': strip the fragment and keep the path and the query.
      replaceUrl: (url) => env.replaceUrl(url === '' ? `${env.location.pathname}${env.location.search}` : url),
    });
    if (ret.kind === 'token') {
      set({ token: ret.idToken, gone: false, notice: null });
    } else if (ret.kind === 'refused') {
      set({ notice: 'Sign-in was refused. Try again.' });
    } else if (ret.kind === 'mismatch') {
      set({ notice: 'Sign-in could not be verified. Try again.' });
    }
  };

  const signIn = async (): Promise<void> => {
    if (snap.gone) return;
    set({ notice: null });
    const answer = await client.nonce();
    if (!answer.ok) {
      // A 404 already set gone through onGone.
      if (answer.kind !== 'gone') set({ notice: ADMIN_SIGNIN_FAILED });
      return;
    }
    try {
      startAdminSignIn({
        clientId: config.clientId,
        redirectUri: `${env.location.origin}/admin.html`,
        nonce: answer.value.nonce,
        storage: env.sessionStorage,
        go: (url) => env.assign(url),
      });
    } catch {
      set({ notice: ADMIN_SIGNIN_BLOCKED });
    }
  };

  const signOut = (): void => {
    // Decision (AF3, shared contract): Sign out calls POST /v1/admin/sign-out with the token before clearing it, and
    // its errors are ignored. Sign-out never clears `gone`, and when the token is already gone (a session-ended 404
    // led here through AdminApp's onSignOut) the session-ended notice is kept and the sign-in button stays.
    if (snap.token === null) return;
    try {
      void client.signOut().catch(() => undefined);
    } catch {
      // Ignored: sign-out never fails in the page.
    }
    set({ token: null, notice: null });
  };

  return {
    client,
    laterClient,
    snapshot: () => snap,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    signIn,
    signOut,
  };
};

// ---- the root component ---------------------------------------------------------------------------------------

/** W3's advocates section as main.tsx wires it: find by email, Blocked now, Add advocate, the table and the drawer,
 *  all given the page's client and the overview reload. */
export interface AdminAdvocatesProps {
  client: AdminClient;
  /** The LATER client handed to the drawer's RefusalHistory and OverrideForm; absent, the drawer is v1 only. */
  laterClient?: AdminLaterClient;
  rows: AdvocateRow[];
  reload(): void;
}

export const AdminAdvocates = ({ client, laterClient, rows, reload }: AdminAdvocatesProps) => {
  const [query, setQuery] = useState('');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  // The row button the drawer was opened from, so closing the drawer returns the focus there.
  const openerRef = useRef<HTMLElement | null>(null);
  // When the row that opened the drawer is gone (Blocked now is on and the advocate was unblocked, say), closing the
  // drawer sends the focus to the filter instead of leaving it on the page body.
  const filterRef = useRef<HTMLInputElement>(null);
  // True while the drawer is on screen, so a drawer that vanishes because its row left the list is told apart from
  // one that was never opened or was closed with close().
  const drawerShown = useRef(false);
  const selected = selectedEmail === null ? null : rows.find((row) => row.email === selectedEmail) ?? null;
  const drawerOpen = selected !== null;
  const select = (email: string): void => {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
    setSelectedEmail(email);
  };
  // One way back for focus when the drawer goes: its opener row when that row is still there, else the filter.
  const returnFocus = useCallback((): void => {
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener !== null && opener.isConnected) opener.focus();
    else filterRef.current?.focus();
  }, []);
  const close = (): void => {
    drawerShown.current = false;
    setSelectedEmail(null);
    returnFocus();
  };
  // Decision (review LOW): the reload after Remove Access drops the advocate from the rows, so the drawer unmounts
  // without close() being called and focus is left on the body. Clear the selection too, so a later reload that
  // brings the same advocate back does not reopen the drawer unasked. Return focus the same way close() does, but
  // only when the drawer held it (the unmounted element leaves focus on the body): an admin who moved focus
  // elsewhere keeps it.
  useEffect(() => {
    if (drawerOpen) {
      drawerShown.current = true;
      return;
    }
    if (!drawerShown.current) return;
    drawerShown.current = false;
    setSelectedEmail(null);
    if (focusIsFree(null)) returnFocus();
    else openerRef.current = null;
  }, [drawerOpen, returnFocus]);
  return (
    <div className="admin-advocates-panel">
      <div className="admin-advocates__tools">
        <label className="admin-field" htmlFor="admin-find-email">
          <span>Find by email or note</span>
          <input
            ref={filterRef}
            id="admin-find-email"
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </label>
        <button
          type="button"
          className="admin-btn"
          aria-pressed={blockedOnly}
          onClick={() => {
            setBlockedOnly((was) => !was);
          }}
        >
          Blocked now
        </button>
        <AddAdvocate client={client} onAdded={reload} />
      </div>
      <AdvocateTable
        rows={rows}
        query={query}
        blockedOnly={blockedOnly}
        selectedEmail={selectedEmail}
        onSelect={select}
      />
      <AdvocateDrawer
        row={selected}
        client={client}
        onClose={close}
        onChanged={reload}
        laterClient={laterClient}
      />
    </div>
  );
};

/** The renderAdvocates slot W2's AdminApp expects, given the page's client and later client. */
export const advocatesRenderer = (
  client: AdminClient,
  laterClient?: AdminLaterClient,
): (o: AdminAdvocatesSlot) => ReactNode => {
  const render = ({ rows, reload }: AdminAdvocatesSlot) => (
    <AdminAdvocates client={client} rows={rows} reload={reload} laterClient={laterClient} />
  );
  return render;
};

export interface AdminRootProps {
  page: AdminPage;
  /** AdminApp from AdminApp.tsx; null while that module is absent (the page then shows a plain sign-in button). */
  App: ComponentType<AdminAppProps & AdminAppLaterProps> | null;
}

export const AdminMessage = ({ text }: { text: string }) => (
  <main className="admin-message">
    <h1>Arzi Admin</h1>
    <p>{text}</p>
  </main>
);

export const AdminRoot = ({ page, App }: AdminRootProps) => {
  const current = useSyncExternalStore(page.subscribe, page.snapshot, page.snapshot);
  // Decision (admin page v1, AWR): the not-available screen is the message alone: the spec checks that the
  // "Arzi Admin" heading is hidden once a 404 has cleared the token.
  if (current.gone) {
    return (
      <main className="admin-message" role="alert">
        <p>{ADMIN_NOT_AVAILABLE}</p>
      </main>
    );
  }
  // Signed out: the sign-in button, never AdminApp. The same plain screen stands in while AdminApp is absent.
  if (current.token === null || App === null) {
    return (
      <main className="admin-message">
        <h1>Arzi Admin</h1>
        {current.token === null ? (
          <>
            <p>Sign in with the admin Google account to continue.</p>
            <button
              type="button"
              onClick={() => {
                void page.signIn();
              }}
            >
              Sign in with Google
            </button>
          </>
        ) : (
          <p>Signed in.</p>
        )}
        {current.notice !== null && <p role="status">{current.notice}</p>}
      </main>
    );
  }
  return (
    <App
      client={page.client}
      onSignOut={page.signOut}
      renderAdvocates={advocatesRenderer(page.client, page.laterClient)}
      laterClient={page.laterClient}
    />
  );
};

// ---- the browser entry ----------------------------------------------------------------------------------------

interface AdminAppModule {
  AdminApp?: ComponentType<AdminAppProps & AdminAppLaterProps>;
}

// The glob resolves to nothing until AdminApp.tsx (piece W2) exists, so this piece type checks and runs alone.
const adminAppModules = import.meta.glob<AdminAppModule>('./AdminApp.tsx');

export const loadAdminApp = async (): Promise<ComponentType<AdminAppProps & AdminAppLaterProps> | null> => {
  const loader = adminAppModules['./AdminApp.tsx'];
  if (loader === undefined) return null;
  try {
    const mod = await loader();
    return typeof mod.AdminApp === 'function' ? mod.AdminApp : null;
  } catch {
    return null;
  }
};

const browserEnv = (): AdminEnv => ({
  // Read through window on every call: a browser that blocks site data throws here, inside the callers' try blocks.
  sessionStorage: {
    getItem: (key) => window.sessionStorage.getItem(key),
    setItem: (key, value) => window.sessionStorage.setItem(key, value),
    removeItem: (key) => window.sessionStorage.removeItem(key),
  },
  location: {
    hash: window.location.hash,
    origin: window.location.origin,
    pathname: window.location.pathname,
    search: window.location.search,
  },
  replaceUrl: (url) => window.history.replaceState(null, '', url),
  assign: (url) => window.location.assign(url),
  fetchImpl: (...args) => fetch(...args),
});

const rootElement = typeof document === 'undefined' ? null : document.getElementById('root');

if (rootElement !== null) {
  const configResult = readAdminConfig();
  if (!configResult.ok) {
    createRoot(rootElement).render(<AdminMessage text={configResult.message} />);
  } else {
    const page = createAdminPage(configResult.config, browserEnv());
    page.start();
    void loadAdminApp().then((App) => {
      createRoot(rootElement).render(<AdminRoot page={page} App={App} />);
    });
  }
}
