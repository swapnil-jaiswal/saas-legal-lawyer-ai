// Scan finding B: Sign in again and Connect Google Drive first run the dictation check Close runs, so dictated
// words still waiting to be written are never dropped when the page leaves. Finding C: Sign out asks the same
// check with its own "Sign out anyway" choice; forced sign-outs are unchanged.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { GoogleAuth, GoogleSession } from '../contract';
import type { OneSignIn } from '../contractAuth';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { emitPiece, flush, resetSpeech, speech } from '../features/dictation/barTestKit';

vi.mock('../features/dictation/browserRecorder', async () => (await import('../features/dictation/barTestState')).browserRecorderModule());
vi.mock('../features/dictation/dictationClient', async () => (await import('../features/dictation/barTestState')).dictationClientModule());

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

/** A OneSignIn fake in redirect mode: one session, one grant, one needsSignIn flag, and a record of begin(). */
const fakeOneSignIn = (o: {
  granted?: boolean;
  current?: GoogleSession | null;
  needsSignIn?: boolean;
} = {}) => {
  let session = o.current ?? null;
  const granted = o.granted ?? false;
  const needs = o.needsSignIn ?? false;
  const listeners = new Set<(s: GoogleSession | null) => void>();
  const stateListeners = new Set<() => void>();
  const emit = (next: GoogleSession | null): void => {
    session = next;
    for (const listener of listeners) listener(next);
  };
  const tokens = { getAccessToken: vi.fn(async () => 'fake-drive-token'), revoke: vi.fn() };
  const auth: OneSignIn = {
    init: vi.fn(async () => undefined),
    renderButton: vi.fn(),
    current: vi.fn(() => session),
    onChange: vi.fn((cb: (s: GoogleSession | null) => void) => {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    }),
    signOut: vi.fn(() => emit(null)),
    mode: vi.fn((): 'redirect' | 'button' => 'redirect'),
    notice: vi.fn(() => null),
    needsSignIn: vi.fn(() => needs),
    onState: vi.fn((cb: () => void) => {
      stateListeners.add(cb);
      return () => { stateListeners.delete(cb); };
    }),
    begin: vi.fn(),
    driveGranted: vi.fn(() => granted),
    driveTokens: vi.fn(() => tokens),
    disconnectDrive: vi.fn(async () => true),
  };
  return { auth, emit };
};

const renderApp = (auth: GoogleAuth = fakeAuth(sessionA).auth, fake = fakeStore([
  record({ id: 'd1', title: 'Invented first draft' }, {}),
])) => {
  const sync = fakeStartSync();
  const view = render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: { ...meOk, dictation: { enabled: true, secondsLeftToday: 600 } } })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
  return { fake, ...view };
};

const goTo = async (label: string): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  fireEvent.click(within(nav).getByRole('button', { name: label }));
};

const openDraft = async (): Promise<void> => {
  await goTo('Drafts');
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
  await screen.findByLabelText('Bare facts');
};

/** Dictates into the focused Bare facts box; 'dictated words' waits in the review bar, not yet inserted. */
const startPendingDictation = async (): Promise<void> => {
  speech.autoText = 'dictated words';
  const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
  await waitFor(() => {
    fireEvent.focus(facts);
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy();
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    await flush();
  });
  await emitPiece();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await flush();
  });
  expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words');
};

beforeEach(() => {
  resetSpeech();
  localStorage.clear();
  localStorage.setItem('arzi.dictation.notice', 'seen');
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  resetSpeech();
  localStorage.clear();
});

describe('Sign in again with dictation waiting (finding B)', () => {
  it('stays on the page and asks the Close question; Go back keeps it and Close anyway leaves', async () => {
    const one = fakeOneSignIn({ granted: true, current: sessionA, needsSignIn: true });
    renderApp(one.auth);
    await openDraft();
    await startPendingDictation();

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bare facts')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);

  it('goes as today when nothing is waiting', async () => {
    const one = fakeOneSignIn({ granted: true, current: sessionA, needsSignIn: true });
    renderApp(one.auth);
    await openDraft();

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
  }, 20_000);
});

describe('Connect Google Drive with dictation waiting (finding B)', () => {
  it('stays on the page and asks the Close question; Go back keeps it and Close anyway leaves', async () => {
    const one = fakeOneSignIn({ granted: false, current: sessionA });
    renderApp(one.auth);
    await openDraft();
    await startPendingDictation();
    await goTo('Dates due');

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);

  it('goes as today when nothing is waiting', async () => {
    const one = fakeOneSignIn({ granted: false, current: sessionA });
    renderApp(one.auth);
    await openDraft();
    await goTo('Dates due');

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
  }, 20_000);
});

describe('the browser leave-page question (finding B)', () => {
  it('asks while dictation is waiting and stays quiet when nothing is waiting', async () => {
    renderApp();
    await openDraft();
    const quietBefore = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quietBefore);
    expect(quietBefore.defaultPrevented).toBe(false);

    await startPendingDictation();
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
  }, 20_000);

  it('is quiet after Close anyway drops the waiting words', async () => {
    const one = fakeOneSignIn({ granted: true, current: sessionA, needsSignIn: true });
    renderApp(one.auth);
    await openDraft();
    await startPendingDictation();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
  }, 20_000);
});

describe('Sign out with dictation waiting (finding C)', () => {
  it('asks with Sign out anyway; Go back keeps the session and Sign out anyway signs out', async () => {
    const { auth } = fakeAuth(sessionA);
    renderApp(auth);
    await openDraft();
    await startPendingDictation();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out anyway' })).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('button', { name: 'Sign out anyway' })).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bare facts')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out anyway' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(auth.signOut).toHaveBeenCalled();
  }, 20_000);

  it('forced sign-out (session expiry) asks no question and loses nothing to a dialog', async () => {
    const { auth, emit } = fakeAuth(sessionA);
    renderApp(auth);
    await openDraft();
    await startPendingDictation();

    act(() => {
      emit(null);
    });
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sign out anyway' })).toBeNull();
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull();
  }, 20_000);
});
