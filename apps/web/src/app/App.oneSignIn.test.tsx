// Piece P7: the one-button sign-in wired into the app. The screen, the SyncStatus line, DisconnectDrive and the
// workspace are replaced here by small recorders, because their own pieces build them: this file proves what App
// hands them and what App does with a OneSignIn fake. A plain GoogleAuth fake (the older button, and every other
// test) takes the old path and is checked here too.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftStore, GoogleAuth, GoogleSession, RelayClient, RelayResult } from '../contract';
import type { MeResponse } from '@arzi/core/api';
import type { OneSignIn, OneSignInScreenProps, SignInNotice, SyncLineProps } from '../contractAuth';
import { detailGaps, factDetailCacheSize } from '@arzi/core/factDetails';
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

const disconnectSpy = vi.hoisted(() => ({
  latest: null as { drive?: boolean; onDisconnect(): Promise<boolean> } | null,
}));

vi.mock('../features/settings/DisconnectDrive', () => ({
  DisconnectDrive: (p: { drive?: boolean; onDisconnect(): Promise<boolean> }) => {
    disconnectSpy.latest = p;
    return (
      <button type="button" onClick={() => void p.onDisconnect()}>
        {p.drive === false ? 'Disconnect Google' : 'Disconnect Google Drive'}
      </button>
    );
  },
}));

// The workspace's own autosave is tested in its own files: here it only registers a flush the test controls.
const workspaceSpy = vi.hoisted(() => ({
  flush: null as (() => Promise<boolean>) | null,
  onRelayCall: null as (() => void) | null,
}));

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  return {
    MatterWorkspace: (p: {
      registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
      onRelayCall: () => void;
      headerActions?: unknown;
    }) => {
      workspaceSpy.onRelayCall = p.onRelayCall;
      const registerFlush = p.registerFlush;
      React.useLayoutEffect(() => {
        if (registerFlush === undefined) return undefined;
        registerFlush(() => {
          const flush = workspaceSpy.flush;
          return flush === null ? Promise.resolve(true) : flush();
        });
        return () => registerFlush(null);
      }, [registerFlush]);
      return React.createElement('div', { 'data-testid': 'matter-workspace' }, 'Matter workspace', p.headerActions as React.ReactNode);
    },
  };
});

/** An approval store over an in-memory map, so one test never shares an approval with another. */
const approvalStore = (): ApprovalStore => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

/** A OneSignIn fake: one session, one mode, one grant, one notice, one needsSignIn flag. Nothing touches the network. */
const fakeOneSignIn = (o: {
  mode?: 'redirect' | 'button';
  granted?: boolean;
  notice?: SignInNotice;
  current?: GoogleSession | null;
  initFails?: number;
  needsSignIn?: boolean;
} = {}) => {
  let session = o.current ?? null;
  let mode = o.mode ?? 'redirect';
  let granted = o.granted ?? false;
  let notice: SignInNotice = o.notice ?? null;
  let needs = o.needsSignIn ?? false;
  let failures = o.initFails ?? 0;
  const listeners = new Set<(s: GoogleSession | null) => void>();
  const stateListeners = new Set<() => void>();
  const emit = (next: GoogleSession | null): void => {
    session = next;
    for (const listener of listeners) listener(next);
  };
  const emitState = (): void => {
    for (const listener of [...stateListeners]) listener();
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
    needsSignIn: vi.fn(() => needs),
    onState: vi.fn((cb: () => void) => {
      stateListeners.add(cb);
      return () => {
        stateListeners.delete(cb);
      };
    }),
    begin: vi.fn(),
    driveGranted: vi.fn(() => granted),
    driveTokens: vi.fn(() => tokens),
    disconnectDrive: vi.fn(async () => true),
  };
  return {
    auth, emit, tokens, emitState,
    stateSubscribers: (): number => stateListeners.size,
    setMode: (next: 'redirect' | 'button'): void => { mode = next; },
    setGranted: (next: boolean): void => { granted = next; },
    setNeeds: (next: boolean): void => { needs = next; emitState(); },
    setNotice: (next: SignInNotice): void => { notice = next; emitState(); },
  };
};

const renderApp = (o: {
  auth?: GoogleAuth;
  store?: ReturnType<typeof fakeStore>;
  openStore?: (key: string) => Promise<DraftStore>;
  relay?: RelayClient;
  routed?: boolean;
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
      {...(o.routed === true ? {
        workspace: { templates: [], relayBaseUrl: 'https://relay.example.invalid', getIdToken: () => null, fetchImpl: fetch },
      } : {})}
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
  await findDeleteButton();
  // A view in front of the open draft is where SyncStatus is shown; the draft itself stays mounted behind it.
  await goTo('Dates due');
};

const openDraftInFront = async () => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
  await findDeleteButton();
};

const dispatchOnline = async () => {
  await act(async () => {
    window.dispatchEvent(new Event('online'));
  });
};


/** Opens the "Draft actions" menu of the workspace header when that piece is present, so the delete control is in sight. */
const openDraftActions = async (): Promise<void> => {
  const menu = screen.queryByRole('button', { name: 'More' });
  if (menu !== null && menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
};
/** The delete control of the open draft, inside "Draft actions"; opens the menu when it is closed. */
const findDeleteButton = async (): Promise<HTMLElement> => {
  const shown = screen.queryByRole('button', { name: 'Delete this draft' });
  if (shown !== null) return shown;
  await openDraftActions();
  return screen.findByRole('button', { name: 'Delete this draft' });
};
// Each test starts with a clean address, and so does each fresh page load inside a test.
beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('one sign-in at the sign-in screen', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
    workspaceSpy.flush = null;
    workspaceSpy.onRelayCall = null;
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

  it('gives the screen no one sign-in props when mode() is button, so Google older button is drawn', async () => {
    const one = fakeOneSignIn({ mode: 'button' });
    renderApp({ auth: one.auth });
    await screen.findByText('status:signed_out');
    expect(signInSpy.latest?.oneSignIn).toBeUndefined();
    expect(signInSpy.latest?.renderGoogleButton).toBe(one.auth.renderButton);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save on this device only' })).not.toBeInTheDocument();
  });

  it('shows the not-approved screen with Use another Google account when there is no session and notice is not_allowed', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', notice: 'not_allowed' });
    renderApp({ auth: one.auth });
    await screen.findByText('status:not_allowed');
    expect(screen.getByText('This account is not on the approved list')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use another Google account' }));
    expect(one.auth.begin).toHaveBeenCalledWith({ drive: true, choose: true });
  });
});

describe('the online event while the sign-in service is unreachable', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('runs init again once for each online event while the error screen is shown, and not after', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', current: null, initFails: 2 });
    renderApp({ auth: one.auth });
    await screen.findByText('status:error');
    expect(one.auth.init).toHaveBeenCalledTimes(1);

    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(2));
    await screen.findByText('status:error');

    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(3));
    await screen.findByText('status:signed_out');

    await dispatchOnline();
    await settle();
    expect(one.auth.init).toHaveBeenCalledTimes(3);
  });

  it('runs init again on an online event while the notice says the service could not be reached', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', current: null, notice: 'unavailable' });
    renderApp({ auth: one.auth });
    await screen.findByText('status:signed_out');
    expect(screen.getByRole('alert')).toHaveTextContent('notice:unavailable');
    expect(one.auth.init).toHaveBeenCalledTimes(1);

    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(2));
    // Wait for the retry to finish and the screen to be ready again, so the online listener is back in place.
    await screen.findByText('status:signed_out');
    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(3));
  });

  it('runs no init on an online event while the screen is signed in', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', current: sessionA });
    renderApp({ auth: one.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    expect(one.auth.init).toHaveBeenCalledTimes(1);
    await dispatchOnline();
    await settle();
    expect(one.auth.init).toHaveBeenCalledTimes(1);
  });

  it('runs init again once per online event in the older button mode as well', async () => {
    const one = fakeOneSignIn({ mode: 'button', current: null, initFails: 2 });
    renderApp({ auth: one.auth });
    await screen.findByText('status:error');
    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(2));
    await screen.findByText('status:error');
    await dispatchOnline();
    await vi.waitFor(() => expect(one.auth.init).toHaveBeenCalledTimes(3));
    await screen.findByText('status:signed_out');
  });
});

describe('the Sign in again bar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
    workspaceSpy.flush = null;
    workspaceSpy.onRelayCall = null;
  });

  it('is shown in redirect mode while needsSignIn() is true, and its press keeps the Drive choice', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA, needsSignIn: true });
    renderApp({ auth: one.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    expect(await screen.findByText('Your Google sign-in has ended. Your draft stays open.'))
      .toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(one.auth.begin).toHaveBeenCalledWith({ drive: true });

    cleanup();
    const device = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA, needsSignIn: true });
    renderApp({ auth: device.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(device.auth.begin).toHaveBeenCalledWith({ drive: false });
  });

  it('is not shown in button mode or for a plain GoogleAuth', async () => {
    const button = fakeOneSignIn({ mode: 'button', granted: true, current: sessionA, needsSignIn: true });
    renderApp({ auth: button.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    expect(screen.queryByRole('button', { name: 'Sign in again' })).not.toBeInTheDocument();

    cleanup();
    renderApp({ auth: fakeAuth(sessionA).auth });
    await screen.findByRole('navigation', { name: 'Main' });
    expect(screen.queryByRole('button', { name: 'Sign in again' })).not.toBeInTheDocument();
  });

  it('flushes the open draft, leaves for Google only on true, and says so on false or a rejection', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA, needsSignIn: true });
    renderApp({ auth: one.auth, routed: true });
    await openDraftAndStepBack();
    const flush = vi.fn(async () => false);
    workspaceSpy.flush = flush;

    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    await vi.waitFor(() => expect(flush).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your open draft could not be saved. Try again.');
    expect(one.auth.begin).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in again' })).toBeInTheDocument();

    workspaceSpy.flush = vi.fn(async () => {
      throw new Error('invented flush failure');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    await vi.waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(one.auth.begin).not.toHaveBeenCalled();

    workspaceSpy.flush = vi.fn(async () => true);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    await vi.waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  });

  it('subscribes to onState and unsubscribes, and a state report asks the relay nothing again', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { relay } = renderApp({ auth: one.auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(one.stateSubscribers()).toBe(1));
    const meCalls = vi.mocked(relay.me).mock.calls.length;

    one.setNeeds(true);
    expect(await screen.findByRole('button', { name: 'Sign in again' })).toBeInTheDocument();
    expect(vi.mocked(relay.me)).toHaveBeenCalledTimes(meCalls);

    cleanup();
    expect(one.stateSubscribers()).toBe(0);
  });
});

describe('the SyncStatus line and the auto start of Drive', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
  });

  it('shows the small SyncStatus line in the status row of Due and the full card in Settings, in every mode', async () => {
    const modes: { auth: GoogleAuth; label: string }[] = [
      { auth: fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA }).auth, label: 'redirect' },
      { auth: fakeAuth(sessionA).auth, label: 'plain' },
      { auth: fakeOneSignIn({ mode: 'button', current: sessionA }).auth, label: 'button' },
    ];
    for (const mode of modes) {
      cleanup();
      window.history.replaceState(null, '', '/');
      syncSpy.latest = null;
      renderApp({ auth: mode.auth });
      await screen.findByRole('navigation', { name: 'Main' });
      // Due carries the quiet status row, whose SyncStatus is the small line.
      await vi.waitFor(() => expect(syncSpy.latest?.line, mode.label).toBe(true));
      // Settings carries the full card, with no line.
      await goTo('Settings');
      await vi.waitFor(() => expect(syncSpy.latest as SyncLineProps | null, mode.label).not.toHaveProperty('line', true));
    }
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
    workspaceSpy.flush = null;
    workspaceSpy.onRelayCall = null;
  });

  it('flushes the open draft through the workspace and then leaves for Google with the Drive permission', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { store, sync } = renderApp({ auth: one.auth, routed: true });
    await openDraftAndStepBack();
    store.store.get.mockClear();
    const flush = vi.fn(async () => true);
    workspaceSpy.flush = flush;

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await vi.waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
    expect(flush).toHaveBeenCalledTimes(1);
    const flushedAt = flush.mock.invocationCallOrder[0] ?? 0;
    expect(flushedAt).toBeLessThan(vi.mocked(one.auth.begin).mock.invocationCallOrder[0] ?? 0);
    // No longer a plain read of the store in place of the workspace's own flush.
    expect(store.store.get).not.toHaveBeenCalled();
    expect(sync.last().session.connect).not.toHaveBeenCalled();
  });

  it('stays on the page with the notice and calls no begin when the flush answers false or rejects', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { sync } = renderApp({ auth: one.auth, routed: true });
    await openDraftAndStepBack();
    workspaceSpy.flush = vi.fn(async () => false);

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(await screen.findByText(/open draft could not be saved/i)).toBeInTheDocument();
    await settle();
    expect(one.auth.begin).not.toHaveBeenCalled();
    expect(sync.last().session.connect).not.toHaveBeenCalled();

    workspaceSpy.flush = vi.fn(async () => {
      throw new Error('invented flush failure');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await settle();
    expect(one.auth.begin).not.toHaveBeenCalled();

    // The way back is open: with the flush answering true, the same press leaves for Google.
    workspaceSpy.flush = vi.fn(async () => true);
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await vi.waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  });

  it('leaves the older button mode Connect Google Drive exactly as before: no flush and no begin', async () => {
    const one = fakeOneSignIn({ mode: 'button', granted: false, current: sessionA });
    const { sync } = renderApp({ auth: one.auth, routed: true });
    await openDraftAndStepBack();
    const flush = vi.fn(async () => true);
    workspaceSpy.flush = flush;

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await vi.waitFor(() => expect(sync.last().session.connect).toHaveBeenCalledTimes(1));
    expect(flush).not.toHaveBeenCalled();
    expect(one.auth.begin).not.toHaveBeenCalled();
  });
});

describe('a renewed token, an ended token, sign out and disconnecting Drive', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    signInSpy.latest = null;
    syncSpy.latest = null;
    workspaceSpy.flush = null;
    workspaceSpy.onRelayCall = null;
  });

  it('keeps the open draft, the store, the sync session and the approval on a renewed token of the same sub', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { openStore, sync, relay } = renderApp({ auth: one.auth, routed: true });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    await findDeleteButton();
    await vi.waitFor(() => expect(sync.started).toHaveLength(1));
    const meCalls = vi.mocked(relay.me).mock.calls.length;

    one.emit({ ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 });
    await settle();

    expect(openStore).toHaveBeenCalledTimes(1);
    expect(sync.started).toHaveLength(1);
    expect(sync.last().session.stop).not.toHaveBeenCalled();
    expect(await findDeleteButton()).toBeInTheDocument();
    expect(screen.queryByText(/Checking your account/)).not.toBeInTheDocument();
    expect(vi.mocked(relay.me)).toHaveBeenCalledTimes(meCalls);
  });

  it('keeps an ended token and its open draft on the screen: no relay question again, no sign-out', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { relay, openStore, sync } = renderApp({ auth: one.auth, routed: true });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    await findDeleteButton();
    await vi.waitFor(() => expect(sync.started).toHaveLength(1));
    const meCalls = vi.mocked(relay.me).mock.calls.length;

    // The token ran out: the session object stays on the screen and the bar appears through onState.
    one.emit({ ...sessionA, expiresAtMs: 1 });
    one.setNeeds(true);
    await settle();

    expect(await screen.findByRole('button', { name: 'Sign in again' })).toBeInTheDocument();
    expect(one.auth.signOut).not.toHaveBeenCalled();
    expect(await findDeleteButton()).toBeInTheDocument();
    expect(openStore).toHaveBeenCalledTimes(1);
    expect(vi.mocked(relay.me)).toHaveBeenCalledTimes(meCalls);
  });

  it('keeps the open draft when /v1/me refuses a dead token in redirect mode, and signs out in the older path', async () => {
    let answer: RelayResult<MeResponse> = { ok: true, data: meOk };
    const relay: RelayClient = {
      health: vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } })),
      me: vi.fn(async () => answer),
    };
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    renderApp({ auth: one.auth, relay, routed: true });
    await openDraftInFront();
    await vi.waitFor(() => expect(workspaceSpy.onRelayCall).not.toBeNull());

    answer = { ok: false, status: 401, code: 'unauthenticated', message: 'Unauthenticated' };
    await act(async () => {
      workspaceSpy.onRelayCall?.();
    });
    await vi.waitFor(() => expect(vi.mocked(relay.me)).toHaveBeenCalledTimes(2));
    await settle();
    expect(one.auth.signOut).not.toHaveBeenCalled();
    expect(await findDeleteButton()).toBeInTheDocument();

    // The older button path still signs out on a refused token, exactly as before.
    cleanup();
    answer = { ok: true, data: meOk };
    const button = fakeOneSignIn({ mode: 'button', granted: true, current: sessionA });
    renderApp({ auth: button.auth, relay, routed: true });
    await openDraftInFront();
    await vi.waitFor(() => expect(workspaceSpy.onRelayCall).not.toBeNull());
    answer = { ok: false, status: 401, code: 'unauthenticated', message: 'Unauthenticated' };
    await act(async () => {
      workspaceSpy.onRelayCall?.();
    });
    await vi.waitFor(() => expect(button.auth.signOut).toHaveBeenCalled());

    cleanup();
    answer = { ok: true, data: meOk };
    const plain = fakeAuth(sessionA);
    renderApp({ auth: plain.auth, relay, routed: true });
    await openDraftInFront();
    await vi.waitFor(() => expect(workspaceSpy.onRelayCall).not.toBeNull());
    answer = { ok: false, status: 401, code: 'unauthenticated', message: 'Unauthenticated' };
    await act(async () => {
      workspaceSpy.onRelayCall?.();
    });
    await vi.waitFor(() => expect(plain.auth.signOut).toHaveBeenCalled());
  });

  it('forgets the kept fact texts when a refused token signs the advocate out', async () => {
    let answer: RelayResult<MeResponse> = { ok: true, data: meOk };
    const relay: RelayClient = {
      health: vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } })),
      me: vi.fn(async () => answer),
    };
    const plain = fakeAuth(sessionA);
    renderApp({ auth: plain.auth, relay, routed: true });
    await openDraftInFront();
    await vi.waitFor(() => expect(workspaceSpy.onRelayCall).not.toBeNull());
    detailGaps({ facts: [{ id: 'f1', text: 'Shri Zorvan Quillfeather lives in village Exampur.', status: 'confirmed' }],
      draft: 'The petitioner lives nearby.' });
    expect(factDetailCacheSize()).toBeGreaterThan(0);
    answer = { ok: false, status: 401, code: 'unauthenticated', message: 'Unauthenticated' };
    await act(async () => {
      workspaceSpy.onRelayCall?.();
    });
    await vi.waitFor(() => expect(plain.auth.signOut).toHaveBeenCalled());
    await vi.waitFor(() => expect(factDetailCacheSize()).toBe(0));
  });

  it('sign out stops the sync session and never withdraws the permission at Google', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    const { sync } = renderApp({ auth: one.auth });
    // Review 20: the Continue card shows the title too, so the draft's row is found by its button.
    await screen.findByText('Invented bail plea', { selector: 'button' });
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(one.auth.signOut).toHaveBeenCalled();
    await vi.waitFor(() => expect(sync.last().session.stop).toHaveBeenCalled());
    expect(one.auth.disconnectDrive).not.toHaveBeenCalled();
    expect(one.auth.driveTokens().revoke).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument());
  });

  it('offers Disconnect Google Drive in settings in redirect mode while the grant is held, and keeps it after it goes', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: true, current: sessionA });
    renderApp({ auth: one.auth });
    await goTo('Settings');
    const disconnect = await screen.findByRole('button', { name: 'Disconnect Google Drive' });
    await userEvent.click(disconnect);
    expect(one.auth.disconnectDrive).toHaveBeenCalledTimes(1);

    // The grant is gone: the control stays on the page, now with the device-session words.
    one.setGranted(false);
    one.emit({ ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 });
    one.emitState();
    expect(await screen.findByRole('button', { name: 'Disconnect Google' })).toBeInTheDocument();
    expect(disconnectSpy.latest?.drive).toBe(false);
  });

  it('offers Disconnect Google to a Save on this device only session, and stops sync and says device only after it', async () => {
    const one = fakeOneSignIn({ mode: 'redirect', granted: false, current: sessionA });
    const { sync } = renderApp({ auth: one.auth });
    await goTo('Settings');
    expect(await screen.findByRole('button', { name: 'Disconnect Google' })).toBeInTheDocument();
    expect(disconnectSpy.latest?.drive).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    await vi.waitFor(() => expect(one.auth.disconnectDrive).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(sync.last().session.stop).toHaveBeenCalled());
    await vi.waitFor(() => expect(syncSpy.latest?.state).toBe('not_connected'));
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
