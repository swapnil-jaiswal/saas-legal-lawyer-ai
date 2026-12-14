// Piece P7: the one-button sign-in wired into the app. The screen, the SyncStatus line and DisconnectDrive are
// replaced here by small recorders, because their own pieces build them: this file proves what App hands them and
// what App does with a OneSignIn fake. A plain GoogleAuth fake (the older button, and every other test) takes the
// old path and is checked here too.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftStore, GoogleAuth, GoogleSession, RelayClient } from '../contract';
import type { OneSignIn, OneSignInScreenProps, SignInNotice, SyncLineProps } from '../contractAuth';
import { App } from './App';
import { createApprovalStore } from './approval';
import type { ApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

const signInSpy = vi.hoisted(() => ({
  latest: null as (OneSignInScreenProps & {
    status: string; message?: string; onSignOut?: () => void;
    renderGoogleButton(el: HTMLElement): void;
  }) | null,
}));

vi.mock('../auth/SignInScreen', () => ({
  SignInScreen: (p: OneSignInScreenProps & {
    status: string; message?: string; onSignOut?: () => void;
    renderGoogleButton(el: HTMLElement): void;
  }) => {
    signInSpy.latest = p;
    return (
      <main>
        <p>{`status:${p.status}`}</p>
        {p.message ? <p>{p.message}</p> : null}
        {p.status === 'signed_out' && p.oneSignIn ? (
          <>
            <button type="button" onClick={() => p.oneSignIn?.onBegin(true)}>Continue with Google</button>
            <button type="button" onClick={() => p.oneSignIn?.onBegin(false)}>Save on this device only</button>
            <button type="button" onClick={() => p.oneSignIn?.onChoose()}>Use another Google account</button>
            {p.oneSignIn.notice ? <p role="alert">{`notice:${p.oneSignIn.notice}`}</p> : null}
          </>
        ) : null}
        {p.status === 'not_allowed' ? (
          <>
            <p>This account is not on the approved list</p>
            {p.oneSignIn ? (
              <button type="button" onClick={() => p.oneSignIn?.onChoose()}>Use another Google account</button>
            ) : null}
          </>
        ) : null}
        {p.status === 'error' && p.onRetry ? (
          <button type="button" onClick={p.onRetry}>Try again</button>
        ) : null}
      </main>
    );
  },
}));

const syncSpy = vi.hoisted(() => ({
  latest: null as (SyncLineProps & { state: string; onConnect(): void }) | null,
}));

vi.mock('../ui/SyncStatus', () => ({
  SyncStatus: (p: SyncLineProps & { state: string; lastSyncedAt: string | null; onSyncNow(): void; onConnect(): void }) => {
    syncSpy.latest = p;
    return (
      <div>
        <span>{`line:${p.line === true ? 'yes' : 'no'}`}</span>
        <button type="button" onClick={p.onConnect}>Connect Google Drive</button>
      </div>
    );
  },
}));

vi.mock('../features/settings/DisconnectDrive', () => ({
  DisconnectDrive: (p: { onDisconnect(): Promise<boolean> }) => (
    <button type="button" onClick={() => void p.onDisconnect()}>Disconnect Google Drive</button>
  ),
}));

/** An approval store over an in-memory map, so one test never shares an approval with another. */
const approvalStore = (): ApprovalStore => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

/** A OneSignIn fake: one session, one mode, one grant, one notice. Nothing touches the network. */
const fakeOneSignIn = (o: {
  mode?: 'redirect' | 'button';
  granted?: boolean;
  notice?: SignInNotice;
  current?: GoogleSession | null;
  initFails?: number;
} = {}) => {
  let session = o.current ?? null;
  let mode = o.mode ?? 'redirect';
  let granted = o.granted ?? false;
  const notice: SignInNotice = o.notice ?? null;
  let failures = o.initFails ?? 0;
  const listeners = new Set<(s: GoogleSession | null) => void>();
  const emit = (next: GoogleSession | null): void => {
    session = next;
    for (const listener of listeners) listener(next);
  };
  const tokens = {
    getAccessToken: vi.fn(async () => 'fake-drive-token'),
    revoke: vi.fn(),
  };
  const auth: OneSignIn = {
    init: vi.fn(async () => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('invented sign-in start failure');
      }
    }),
    renderButton: vi.fn(),
    current: vi.fn(() => session),
    onChange: vi.fn((cb: (s: GoogleSession | null) => void) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    }),
    signOut: vi.fn(() => emit(null)),
    mode: vi.fn(() => mode),
    notice: vi.fn(() => notice),
    begin: vi.fn(),
    driveGranted: vi.fn(() => granted),
    driveTokens: vi.fn(() => tokens),
    disconnectDrive: vi.fn(async () => true),
  };
  return {
    auth, emit, tokens,
    setMode: (next: 'redirect' | 'button'): void => { mode = next; },
    setGranted: (next: boolean): void => { granted = next; },
  };
};

const renderApp = (o: {
  auth?: GoogleAuth;
  store?: ReturnType<typeof fakeStore>;
  openStore?: (key: string) => Promise<DraftStore>;
  relay?: RelayClient;
} = {}) => {
  const fake = o.store ?? fakeStore([record({})]);
  const sync = fakeStartSync();
  const relay = o.relay ?? fakeRelay({ ok: true, data: meOk });
  const openStore = vi.fn(o.openStore ?? (async (_key: string) => fake.store));
  render(
    <App
      auth={o.auth ?? fakeAuth(sessionA).auth}
      relay={relay}
      openStore={openStore}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
    />,
  );
  return { store: fake, sync, relay, openStore };
};

const goTo = async (label: string) => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

const openDraftAndStepBack = async () => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
  await screen.findByRole('button', { name: 'Delete this draft' });
  // A view in front of the open draft is where SyncStatus is shown; the draft itself stays mounted behind it.
  await goTo('Due');
};

describe('one sign-in at the sign-in screen', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('hands the screen one sign-in, its notice and the two choices', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', notice: 'mismatch' });
    renderApp({ auth: one.auth });
    await screen.findByText('status:signed_out');
    expect(signInSpy.latest?.oneSignIn).toBeDefined();
    expect(screen.getByRole('alert')).toHaveTextContent('notice:mismatch');

    await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(one.auth.begin).toHaveBeenCalledWith({ drive: true });
    await userEvent.click(screen.getByRole('button', { name: 'Save on this device only' }));
    expect(one.auth.begin).toHaveBeenLastCalledWith({ drive: false });
  });

  it('asks for another account through the chooser on the not-allowed screen', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', current: sessionA });
    renderApp({
      auth: one.auth,
      relay: fakeRelay({ ok: false, status: 403, code: 'not_allowed', message: 'Not allowed' }),
    });
    await screen.findByText('status:not_allowed');
    await userEvent.click(screen.getByRole('button', { name: 'Use another Google account' }));
    expect(one.auth.begin).toHaveBeenCalledWith({ drive: true, choose: true });
  });

  it('gives the error screen a Try again that runs init again, and the second try signs in', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', current: sessionA, initFails: 1 });
    renderApp({ auth: one.auth });
    await screen.findByText('status:error');
    expect(signInSpy.latest?.onRetry).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(one.auth.init).toHaveBeenCalledTimes(2);
  });

  it('leaves a plain GoogleAuth screen as it was: no one sign-in props and no Try again', async () => {
    const { auth } = fakeAuth(null);
    renderApp({ auth });
    await screen.findByText('status:signed_out');
    expect(signInSpy.latest?.oneSignIn).toBeUndefined();
    expect(signInSpy.latest?.onRetry).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });
});

describe('the SyncStatus line and the auto start of Drive', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('gives SyncStatus the small line in redirect mode only', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    renderApp({ auth: one.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(syncSpy.latest?.line).toBe(true));

    cleanup();
    syncSpy.latest = null;
    const plain = fakeAuth(sessionA).auth;
    renderApp({ auth: plain });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(syncSpy.latest).not.toBeNull());
    expect(syncSpy.latest as SyncLineProps | null).not.toHaveProperty('line', true);

    cleanup();
    syncSpy.latest = null;
    const button = fakeOneSignIn({ mode: 'button', current: sessionA });
    renderApp({ auth: button.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(syncSpy.latest).not.toBeNull());
    expect(syncSpy.latest as SyncLineProps | null).not.toHaveProperty('line', true);
  });

  it('starts Drive once by itself only after the account is approved and its store is open, with a grant', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const fake = fakeStore([record({})]);
    const { sync } = renderApp({
      auth: one.auth,
      store: fake,
      openStore: async () => {
        await gate;
        return fake.store;
      },
    });

    // The account is approved, but its store is not open yet: Drive has not started.
    await screen.findByRole('navigation', { name: 'Main' });
    await settle();
    expect(sync.startSync).not.toHaveBeenCalled();
    expect(sync.started).toHaveLength(0);

    release();
    await vi.waitFor(() => expect(sync.started).toHaveLength(1));
    await vi.waitFor(() => expect(sync.last().session.connect).toHaveBeenCalledTimes(1));
    // A renewed token of the same account starts nothing a second time.
    one.emit({ ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 });
    await settle();
    expect(sync.last().session.connect).toHaveBeenCalledTimes(1);
    expect(sync.started).toHaveLength(1);
  });

  it('starts no Drive by itself without the grant', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { sync } = renderApp({ auth: one.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(sync.started).toHaveLength(1));
    await settle();
    expect(sync.last().session.connect).not.toHaveBeenCalled();
  });
});

describe('Connect Google Drive without a grant', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('checks the open draft is saved, then leaves for Google with the Drive permission', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { store, sync } = renderApp({ auth: one.auth });
    await openDraftAndStepBack();
    store.store.get.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await vi.waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
    // The open draft was read back from its store first, and no Drive pop-up was asked for.
    expect(store.store.get).toHaveBeenCalledWith('d1');
    const savedAt = store.store.get.mock.invocationCallOrder.at(-1) ?? 0;
    expect(savedAt).toBeLessThan(vi.mocked(one.auth.begin).mock.invocationCallOrder[0] ?? 0);
    expect(sync.last().session.connect).not.toHaveBeenCalled();
  });

  it('stays on the page with the notice and calls no begin when the open draft cannot be saved', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { store, sync } = renderApp({ auth: one.auth });
    await openDraftAndStepBack();
    store.store.get.mockRejectedValueOnce(new Error('invented store failure'));

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(await screen.findByText(/open draft could not be saved/i)).toBeInTheDocument();
    await settle();
    expect(one.auth.begin).not.toHaveBeenCalled();
    expect(sync.last().session.connect).not.toHaveBeenCalled();

    // The way back is open: with the store answering, the same press leaves for Google.
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await vi.waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  });
});

describe('a renewed token, sign out and disconnecting Drive', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('keeps the open draft, the store, the sync session and the approval on a renewed token of the same sub', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { openStore, sync, relay } = renderApp({ auth: one.auth });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    await screen.findByRole('button', { name: 'Delete this draft' });
    await vi.waitFor(() => expect(sync.started).toHaveLength(1));
    const meCalls = vi.mocked(relay.me).mock.calls.length;

    one.emit({ ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 });
    await settle();

    expect(openStore).toHaveBeenCalledTimes(1);
    expect(sync.started).toHaveLength(1);
    expect(sync.last().session.stop).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete this draft' })).toBeInTheDocument();
    expect(screen.queryByText(/Checking your account/)).not.toBeInTheDocument();
    expect(vi.mocked(relay.me)).toHaveBeenCalledTimes(meCalls);
  });

  it('sign out stops the sync session and never withdraws the permission at Google', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { sync } = renderApp({ auth: one.auth });
    await screen.findByText('Invented bail plea');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(one.auth.signOut).toHaveBeenCalled();
    await vi.waitFor(() => expect(sync.last().session.stop).toHaveBeenCalled());
    expect(one.auth.disconnectDrive).not.toHaveBeenCalled();
    expect(one.auth.driveTokens().revoke).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument());
  });

  it('offers Disconnect Google Drive in settings only in redirect mode while the grant is held', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    renderApp({ auth: one.auth });
    await goTo('Settings');
    const disconnect = await screen.findByRole('button', { name: 'Disconnect Google Drive' });
    await userEvent.click(disconnect);
    expect(one.auth.disconnectDrive).toHaveBeenCalledTimes(1);

    // The grant is gone after a renewed token reports it: the control leaves the settings screen.
    one.setGranted(false);
    one.emit({ ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 });
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Disconnect Google Drive' })).not.toBeInTheDocument(),
    );
  });

  it('keeps Disconnect Google Drive out of settings for a plain GoogleAuth and for button mode', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth });
    await goTo('Settings');
    expect(screen.queryByRole('button', { name: 'Disconnect Google Drive' })).not.toBeInTheDocument();

    cleanup();
    const button = fakeOneSignIn({ mode: 'button', granted: true, current: sessionA });
    renderApp({ auth: button.auth });
    await goTo('Settings');
    expect(screen.queryByRole('button', { name: 'Disconnect Google Drive' })).not.toBeInTheDocument();
  });
});
