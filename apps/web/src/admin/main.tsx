// Admin page v1, piece W1: the entry point of admin.html.
// It reads the build settings, turns a return from Google into a token in memory, creates the client and mounts the
// admin app (AdminApp.tsx, piece W2). Any 404 from the relay shows "This page is not available." and clears the token.
import { useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import type { AdminClient } from '../contractAdmin';
import { createAdminClient } from './adminClient';
import { finishAdminSignIn, startAdminSignIn } from './adminSignIn';

export const ADMIN_NOT_AVAILABLE = 'This page is not available.';
export const ADMIN_SIGNIN_FAILED = 'The admin service could not be reached. Try again.';
export const ADMIN_SIGNIN_BLOCKED = 'This browser is blocking site data. Allow it for this page and try again.';
export const ADMIN_APP_MISSING = 'The admin page could not be loaded.';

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

/** What AdminApp (W2) receives. The token itself is never passed on: the client holds it in memory. */
export interface AdminPageProps {
  client: AdminClient;
  signedIn: boolean;
  onSignIn(): void;
  onSignOut(): void;
}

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

  const client = createAdminClient({
    relayUrl: config.relayUrl,
    getToken: () => snap.token,
    fetchImpl: env.fetchImpl,
    onGone: () => set({ token: null, gone: true, notice: null }),
  });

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
    set({ token: null, gone: false, notice: null });
  };

  return {
    client,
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

export interface AdminRootProps {
  page: AdminPage;
  /** AdminApp from AdminApp.tsx; null while that module is absent (the page then shows a plain sign-in button). */
  App: ComponentType<AdminPageProps> | null;
}

export const AdminMessage = ({ text }: { text: string }) => (
  <main className="admin-message">
    <h1>Arzi Admin</h1>
    <p>{text}</p>
  </main>
);

export const AdminRoot = ({ page, App }: AdminRootProps) => {
  const current = useSyncExternalStore(page.subscribe, page.snapshot, page.snapshot);
  if (current.gone) return <AdminMessage text={ADMIN_NOT_AVAILABLE} />;
  if (App === null) {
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
      signedIn={current.token !== null}
      onSignIn={() => {
        void page.signIn();
      }}
      onSignOut={page.signOut}
    />
  );
};

// ---- the browser entry ----------------------------------------------------------------------------------------

interface AdminAppModule {
  AdminApp?: ComponentType<AdminPageProps>;
}

// The glob resolves to nothing until AdminApp.tsx (piece W2) exists, so this piece type checks and runs alone.
const adminAppModules = import.meta.glob<AdminAppModule>('./AdminApp.tsx');

export const loadAdminApp = async (): Promise<ComponentType<AdminPageProps> | null> => {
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
