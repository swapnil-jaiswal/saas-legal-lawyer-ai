// Entry point: reads the build settings, creates the real pieces and hands them to
// App. Nothing here touches Google, Drive or the relay until the advocate acts.
import { createRoot } from 'react-dom/client';
import type { IsoDate, IsoDateTime, DeviceId } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { StartSync } from './contract';
import { App } from './app/App';
import type { AppWorkspace } from './app/App';
import { getDeviceId } from './app/deviceId';
import { readConfig } from './app/config';
import { createGoogleAuth } from './auth/googleAuth';
import { createRelayClient } from './lib/relayClient';
import { openDraftStore } from './storage/draftStore';
import { requestPersistentStorage } from './storage/persist';
import { createSyncSession } from './app/syncSession';
import { createDriveApi } from './sync/drive';
import { createDriveTokenSource } from './sync/driveToken';
import { syncDrafts } from './sync/sync';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import './app/global.css';

const nowIso = (): IsoDateTime => new Date().toISOString();

/** Local calendar day, so a due date matches the day the advocate sees. */
const todayIso = (): IsoDate => {
  const at = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
};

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

const configResult = readConfig();

if (!configResult.ok) {
  showFatal(configResult.message);
} else if (rootElement !== null) {
  const config = configResult.config;

  const auth = createGoogleAuth({
    loadScript,
    nowMs: () => Date.now(),
    getGoogle: () => (globalThis as { google?: unknown }).google,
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
        const tokens = createDriveTokenSource({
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
    getDeviceId(localStorage, accountKey, newId, storeIsEmpty);

  // Template data. Stage 2 ships the default template only; a draft whose templateId is
  // unknown (or absent) is shown in it, and no template value is written in a component.
  const workspace: AppWorkspace = {
    templates: [DEFAULT_TEMPLATE],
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
    />,
  );
}
