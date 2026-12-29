// Entry point: reads the build settings, creates the real pieces and hands them to
// App. Nothing here touches Google, Drive or the relay until the advocate acts.
import './app/trySwitch';
import { createRoot } from 'react-dom/client';
import type { IsoDateTime, DeviceId } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DriveTokenSource, StartSync } from './contract';
import { App } from './app/App';
import type { AppWorkspace } from './app/App';
import { getDeviceId } from './app/deviceId';
import { readConfig } from './app/config';
import { createGoogleAuth } from './auth/googleAuth';
import { createOauthRedirect } from './auth/oauthRedirect';
import { createAuthClient } from './auth/authClient';
import { createOneSignIn } from './auth/oneSignIn';
import { safeStorage } from './auth/safeStorage';
import { createRelayClient } from './lib/relayClient';
import { openDraftStore } from './storage/draftStore';
import { openCaseStore } from './storage/caseStore';
import { openNameChoicesStore } from './storage/nameChoicesStore';
import { createCaseDriveApi } from './sync/caseDrive';
import { createNameChoicesDriveApi } from './sync/nameChoicesDrive';
import { readCaseRegisterSetting } from './app/caseRegisterSetting';
import type { CaseRegisterDeps } from './contractCaseRegister';
import type { NameChoicesDeps } from './app/useNameChoices';
import { requestPersistentStorage } from './storage/persist';
import { createSyncSession } from './app/syncSession';
import { createDriveApi } from './sync/drive';
import { createDriveTokenSource } from './sync/driveToken';
import { syncDrafts } from './sync/sync';
import { todayIso } from './today';
import { COURT_TEMPLATES } from '@arzi/core/template';
import './app/global.css';

const nowIso = (): IsoDateTime => new Date().toISOString();

const newId = (): string => crypto.randomUUID();

const loadScript = (src: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('The Google sign-in script could not be loaded')));
    document.head.append(script);
  });

const newBrowserId = (): string => {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const rootElement = document.getElementById('root');

const showFatal = (message: string): void => {
  if (rootElement === null) return;
  const main = document.createElement('main');
  main.className = 'sign-in';
  const heading = document.createElement('h1');
  heading.textContent = 'Arzi cannot start';
  const body = document.createElement('p');
  body.textContent = message;
  main.append(heading, body);
  rootElement.replaceChildren(main);
};

// A page that comes back from the browser's back/forward store loads again, so nothing stays stuck loading.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

const configResult = readConfig();

if (!configResult.ok) {
  showFatal(configResult.message);
} else if (rootElement !== null) {
  const config = configResult.config;

  const older = createGoogleAuth({
    loadScript,
    nowMs: () => Date.now(),
    getGoogle: () => (globalThis as { google?: unknown }).google,
  });

  // One sign-in: one Google consent for who the advocate is and, unless they choose otherwise, their hidden
  // Drive folder. The older button stays underneath for a relay that does not offer it.
  const local = safeStorage('local');
  const session = safeStorage('session');
  const redirect = createOauthRedirect({
    clientId: config.googleClientId,
    storage: session,
    location: window.location,
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    go: (url) => window.location.assign(url),
    nowMs: () => Date.now(),
  });
  const authClient = createAuthClient({ baseUrl: config.relayUrl });
  const auth = createOneSignIn({
    older,
    redirect,
    client: authClient,
    storage: local,
    nowMs: () => Date.now(),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    onWake: (run) => {
      // Renewal and a silent sign-in wake are asked again when the page is shown or the connection returns.
      window.addEventListener('focus', run);
      window.addEventListener('online', run);
      window.addEventListener('pageshow', run);
      // Another tab of this browser signed out or signed in as somebody else.
      window.addEventListener('storage', run);
      const onVisibility = (): void => {
        if (document.visibilityState === 'visible') run();
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.removeEventListener('focus', run);
        window.removeEventListener('online', run);
        window.removeEventListener('pageshow', run);
        window.removeEventListener('storage', run);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    },
    isOnline: () => navigator.onLine,
    reload: () => window.location.reload(),
    newBrowserId,
  });

  const relay = createRelayClient({
    baseUrl: config.relayUrl,
    getIdToken: () => auth.current()?.idToken ?? null,
  });

  // One Drive token source per sync session, so signing out can revoke exactly that token.
  const startSync: StartSync = (options) =>
    createSyncSession({
      ...options,
      openDrive: (loginHint) => {
        // One sign-in in redirect mode hands out the Drive token of this session, renewed through the relay. The
        // older button path keeps asking Google for a pop-up token.
        const tokens: DriveTokenSource = auth.mode() === 'redirect'
          ? auth.driveTokens()
          : createDriveTokenSource({
              clientId: config.googleClientId,
              loginHint,
              getGoogle: () => (globalThis as { google?: unknown }).google,
              nowMs: () => Date.now(),
            });
        // This session's own signal: revoking the token (sign-out, an account change, a refused account) aborts it,
        // so no request leaves the browser after the session that started it has ended.
        const session = new AbortController();
        // expectedEmail: the signed-in address, so a token for another account is refused.
        const drive = createDriveApi({
          getAccessToken: () => tokens.getAccessToken(),
          expectedEmail: loginHint,
          signal: session.signal,
        });
        return {
          drive,
          revoke: () => {
            session.abort();
            tokens.revoke();
          },
        };
      },
      syncDrafts,
      merge: mergeDrafts,
      now: nowIso,
      newId,
    });

  const deviceIdFor = (accountKey: string, storeIsEmpty: boolean): DeviceId =>
    getDeviceId(local, accountKey, newId, storeIsEmpty);

  // The case register opens only when its build switch is on. Off: nothing of it is built, opened, synced or read.
  const caseRegister: (CaseRegisterDeps & { nameChoices?: NameChoicesDeps }) | undefined = readCaseRegisterSetting().enabled
    ? {
        openStore: openCaseStore,
        openDrive: (loginHint) => {
          const tokens: DriveTokenSource = auth.mode() === 'redirect'
            ? auth.driveTokens()
            : createDriveTokenSource({
                clientId: config.googleClientId,
                loginHint,
                getGoogle: () => (globalThis as { google?: unknown }).google,
                nowMs: () => Date.now(),
              });
          const session = new AbortController();
          const drive = createCaseDriveApi({
            getAccessToken: () => tokens.getAccessToken(),
            expectedEmail: loginHint,
            signal: session.signal,
          });
          return {
            drive,
            revoke: () => {
              session.abort();
              tokens.revoke();
            },
          };
        },
        nameChoices: {
          openStore: openNameChoicesStore,
          openDrive: (loginHint) => {
            const tokens: DriveTokenSource = auth.mode() === 'redirect'
              ? auth.driveTokens()
              : createDriveTokenSource({
                  clientId: config.googleClientId,
                  loginHint,
                  getGoogle: () => (globalThis as { google?: unknown }).google,
                  nowMs: () => Date.now(),
                });
            const session = new AbortController();
            const drive = createNameChoicesDriveApi({
              getAccessToken: () => tokens.getAccessToken(),
              expectedEmail: loginHint,
              signal: session.signal,
            });
            return {
              drive,
              revoke: () => {
                session.abort();
                tokens.revoke();
              },
            };
          },
        },
      }
    : undefined;

  // Template data. Stage 2 ships the default template only; a draft whose templateId is
  // unknown (or absent) is shown in it, and no template value is written in a component.
  const workspace: AppWorkspace = {
    templates: COURT_TEMPLATES,
    relayBaseUrl: config.relayUrl,
    getIdToken: () => auth.current()?.idToken ?? null,
    fetchImpl: (...args) => fetch(...args),
  };

  createRoot(rootElement).render(
    <App
      auth={auth}
      relay={relay}
      openStore={openDraftStore}
      deviceIdFor={deviceIdFor}
      startSync={startSync}
      clientId={config.googleClientId}
      today={todayIso}
      now={nowIso}
      newId={newId}
      requestPersistence={requestPersistentStorage}
      workspace={workspace}
      {...(caseRegister === undefined ? {} : { caseRegister })}
    />,
  );
}
