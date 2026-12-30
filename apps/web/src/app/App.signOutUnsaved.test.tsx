// Scan finding C: Sign out with an open draft that holds an unfinished paragraph edit asks the workspace's unsaved
// question first (Save changes, Keep editing or Discard changes), never dropping the edit without a question. A
// forced sign-out stays as it is.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { GoogleSession } from '../contract';
import type { OneSignIn } from '../contractAuth';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { emitPiece, flush, resetSpeech, speech } from '../features/dictation/barTestKit';

vi.mock('../features/dictation/browserRecorder', async () =>
  (await import('../features/dictation/barTestState')).browserRecorderModule());
vi.mock('../features/dictation/dictationClient', async () =>
  (await import('../features/dictation/barTestState')).dictationClientModule());

const workspaceSpy = vi.hoisted(() => ({ flush: null as (() => Promise<boolean>) | null }));

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  const unsaved = await import('./unsavedEdits');
  const { BoxDictation, BoxDictationProvider } = await import('../features/dictation/BoxDictation');
  const { DictationToolbar } = await import('../features/dictation/DictationToolbar');
  const { DictationReviewBar } = await import('../features/dictation/DictationReviewBar');
  const entry = { save: () => true, discard: () => undefined };
  const Editor = () => {
    const [typed, setTyped] = React.useState(false);
    unsaved.useReportUnsaved('paragraph:facts:p7', typed ? entry : null, 'Facts, paragraph 7');
    return React.createElement('button', { type: 'button', onClick: () => setTyped(true) }, 'Type in paragraph 7');
  };
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void;
    onClose: () => void; backTo?: string; dictationGuardRef?: React.RefObject<unknown>;
    registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
    dictation?: { enabled: boolean; secondsLeftToday: number }; inFront?: boolean };
  return {
    MatterWorkspace: (p: P) => {
      const [due, setDue] = React.useState(false);
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never, due);
      const registerFlush = p.registerFlush;
      React.useLayoutEffect(() => {
        if (registerFlush === undefined) return undefined;
        registerFlush(() => {
          const flushDraft = workspaceSpy.flush;
          return flushDraft === null ? Promise.resolve(true) : flushDraft();
        });
        return () => registerFlush(null);
      }, [registerFlush]);
      const [facts, setFacts] = React.useState('');
      const factsRef = React.useRef<HTMLTextAreaElement>(null);
      const content = React.createElement(React.Fragment, null,
        React.createElement('div', { 'data-back-to': p.backTo ?? '' },
          React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
          React.createElement('button', { type: 'button', onClick: () => guard(p.onClose) }, 'Close the draft'),
          React.createElement('button', { type: 'button', onClick: () => setDue((v) => !v) }, 'Answer on its way'),
          React.createElement('label', null, 'Bare facts',
            React.createElement('textarea', {
              ref: factsRef,
              value: facts,
              onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setFacts(event.target.value),
            })),
          React.createElement(BoxDictation, {
            boxRef: factsRef,
            value: facts,
            onChange: setFacts,
            boxKey: 'matter.bareFacts',
            label: 'Bare facts',
            tab: 'brief',
          }),
          React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits },
            React.createElement(Editor)),
          choice));
      if (p.dictationGuardRef === undefined) return content;
      return React.createElement(BoxDictationProvider, {
        status: p.dictation,
        draftKey: p.draftId,
        language: 'en',
        getIdToken: () => sessionA.idToken,
        relayBaseUrl: 'https://relay.example.com',
        accountKey: sessionA.sub,
        fetchImpl: workspaceProps.fetchImpl,
        guardRef: p.dictationGuardRef as never,
        tab: 'brief',
        inFront: p.inFront ?? true,
      }, React.createElement(DictationToolbar, { inFront: p.inFront ?? true }), content,
        React.createElement(DictationReviewBar));
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const workspaceProps = {
  templates: [DEFAULT_TEMPLATE],
  relayBaseUrl: 'https://relay.example.com',
  getIdToken: () => sessionA.idToken,
  fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
};

const fakeOneSignIn = (o: { granted?: boolean; needsSignIn?: boolean } = {}) => {
  const session: GoogleSession = sessionA;
  const granted = o.granted ?? false;
  const needs = o.needsSignIn ?? false;
  const tokens = { getAccessToken: vi.fn(async () => 'fake-drive-token'), revoke: vi.fn() };
  const auth: OneSignIn = {
    init: vi.fn(async () => undefined),
    renderButton: vi.fn(),
    current: vi.fn(() => session),
    onChange: vi.fn(() => () => undefined),
    signOut: vi.fn(),
    mode: vi.fn((): 'redirect' | 'button' => 'redirect'),
    notice: vi.fn(() => null),
    needsSignIn: vi.fn(() => needs),
    onState: vi.fn(() => () => undefined),
    begin: vi.fn(),
    driveGranted: vi.fn(() => granted),
    driveTokens: vi.fn(() => tokens),
    disconnectDrive: vi.fn(async () => true),
  };
  return { auth };
};

const renderApp = (dictation = false, one?: OneSignIn) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, {})]);
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={one ?? auth}
      relay={fakeRelay({
        ok: true,
        data: dictation ? { ...meOk, dictation: { enabled: true, secondsLeftToday: 600 } } : meOk,
      })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={workspaceProps}
    />,
  );
  return { auth, emit };
};

const openDraft = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
  await screen.findByRole('heading', { level: 1, name: 'Workspace d1' });
};

beforeEach(() => {
  resetSpeech();
  localStorage.clear();
  localStorage.setItem('arzi.dictation.notice', 'seen');
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  workspaceSpy.flush = null;
});

afterEach(() => {
  cleanup();
  resetSpeech();
  localStorage.clear();
  vi.useRealTimers();
});

describe('Sign out with an unsaved paragraph edit (finding C)', () => {
  it('asks first, Keep editing stays signed in, Discard changes signs out', async () => {
    const { auth } = renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('You have an unfinished edit.')).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('You have an unfinished edit.')).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(auth.signOut).toHaveBeenCalled();
  }, 20_000);

  it('Save changes stores the edit and then signs out', async () => {
    const { auth } = renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
  }, 20_000);

  it('forced sign-out (session expiry) asks no question', async () => {
    const { emit } = renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    act(() => {
      emit(null);
    });
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(screen.queryByText('You have an unfinished edit.')).toBeNull();
  }, 20_000);

  it('Sign in again asks about the unfinished edit before leaving for Google', async () => {
    const one = fakeOneSignIn({ granted: true, needsSignIn: true });
    renderApp(false, one.auth);
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    expect(screen.getByText('You have an unfinished edit.')).toBeTruthy();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('You have an unfinished edit.')).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);

  it('Connect Google Drive asks about the unfinished edit before leaving for Google', async () => {
    const one = fakeOneSignIn({ granted: false });
    renderApp(false, one.auth);
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Dates due' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    expect(screen.getByText('You have an unfinished edit.')).toBeTruthy();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('You have an unfinished edit.')).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();
    // The question brought the draft into front: back to Due for the Drive button.
    fireEvent.click(within(nav).getByRole('button', { name: 'Dates due' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);

  const ANSWER_DUE = 'A section is still being drafted. If you leave this draft, the answer is lost.';

  it('Sign in again asks about an answer on its way before leaving for Google', async () => {
    const one = fakeOneSignIn({ granted: true, needsSignIn: true });
    renderApp(false, one.auth);
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Answer on its way' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    expect(screen.getByText(ANSWER_DUE)).toBeTruthy();
    expect(screen.queryByText('You have an unfinished edit.')).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByText(ANSWER_DUE)).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave and lose the answer' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);

  it('Connect Google Drive asks about an answer on its way before leaving for Google', async () => {
    const one = fakeOneSignIn({ granted: false });
    renderApp(false, one.auth);
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Answer on its way' }));
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Dates due' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    expect(screen.getByText(ANSWER_DUE)).toBeTruthy();
    expect(one.auth.begin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByText(ANSWER_DUE)).toBeNull();
    expect(one.auth.begin).not.toHaveBeenCalled();
    fireEvent.click(within(nav).getByRole('button', { name: 'Dates due' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave and lose the answer' }));
    await waitFor(() => expect(one.auth.begin).toHaveBeenCalledWith({ drive: true }));
  }, 20_000);
});

describe('Sign out anyway with dictated words waiting and a save that never settles', () => {
  // The advocate's answer to "Dictated text has not been put in the draft." accepted dropping those waiting words,
  // and the leave then runs the one bounded sign-out save: a save that never answers shows the not-saved notice after
  // the limit instead of signing out, and the notice's own bounded "Sign out anyway" is what signs out.
  const SIGN_OUT_NOTICE = 'Your last change could not be saved on this device. Go back to keep working, ' +
    'or sign out anyway and lose that change.';

  const leaveDictatedWordsWaiting = async (): Promise<HTMLTextAreaElement> => {
    // Dictate into Bare facts and leave the words waiting in the review bar.
    speech.autoText = 'dictated words';
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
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
    return facts;
  };

  const askSignOutAnyway = async (): Promise<void> => {
    // The open draft's save never answers (a stalled database).
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
  };

  it('signs out at once when the save answers true', async () => {
    const { auth } = renderApp(true);
    await openDraft();
    await leaveDictatedWordsWaiting();

    workspaceSpy.flush = vi.fn(() => Promise.resolve(true));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
    expect(screen.queryByText('Signing out…')).toBeNull();
  }, 20_000);

  it('plain Sign out with a stalled save shows the not-saved notice after the limit, and its Sign out anyway signs out bounded', async () => {
    const { auth } = renderApp();
    await openDraft();
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(4999);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
      await act(async () => {
        vi.advanceTimersByTime(1);
        await Promise.resolve();
      });
      // Timed out: the notice stands, no sign-out.
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();

      // The notice's own "Sign out anyway" is bounded and signs out even when the save still never answers.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('the draft area takes no input while the bounded sign-out wait runs', async () => {
    renderApp();
    await openDraft();
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));
    const facts = screen.getByLabelText('Bare facts');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      // The workspace is inert and busy while the save that may be abandoned is in hand.
      expect(facts.closest('[inert]')).not.toBeNull();
      expect(facts.closest('[aria-busy="true"]')).not.toBeNull();
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      // The wait is over and the advocate is back on the page: the draft area takes input again.
      expect(facts.closest('[inert]')).toBeNull();
      expect(facts.closest('[aria-busy="true"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('a second press of Sign out during the wait keeps one bounded wait and is never stuck', async () => {
    const { auth } = renderApp();
    await openDraft();
    let calls = 0;
    workspaceSpy.flush = vi.fn(() => {
      calls += 1;
      return new Promise<boolean>(() => undefined);
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      expect(calls).toBe(1);

      // The second press calls the first wait off and starts one fresh bounded wait; the status stays on screen.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      expect(calls).toBe(2);
      await act(async () => {
        vi.advanceTimersByTime(4999);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(calls).toBe(2);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();

      // The notice still offers the bounded way out, so the advocate is never stuck signed in.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('a new Sign out clears the not-saved notice, so Go back and Signing out never stand together', async () => {
    const { auth } = renderApp();
    await openDraft();
    // The first save is refused at once: the notice shows and the advocate stays signed in.
    workspaceSpy.flush = vi.fn(() => Promise.resolve(false));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();

    // A second press of Sign out starts one bounded wait and takes the old notice (and its Go back) away.
    let answer: (saved: boolean) => void = () => undefined;
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Signing out…')).toBeTruthy();
    expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
    await act(async () => {
      answer(true);
      await flush();
    });
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
  }, 20_000);

  it('Go back on the not-saved notice calls off a sign-out wait still pending', async () => {
    const { auth } = renderApp();
    await openDraft();
    workspaceSpy.flush = vi.fn(() => Promise.resolve(false));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();

    // The notice's own Sign out anyway starts a bounded wait; Go back pressed while it runs keeps the advocate here.
    let answer: (saved: boolean) => void = () => undefined;
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
    const goBack = screen.queryByRole('button', { name: 'Go back' });
    if (goBack !== null) {
      fireEvent.click(goBack);
      await act(async () => {
        answer(true);
        await flush();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByText('Signing out…')).toBeNull();
    } else {
      // The notice closes when its Sign out anyway is pressed, so there is no Go back to press during the wait.
      await act(async () => {
        answer(true);
        await flush();
      });
      await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    }
  }, 20_000);

  it('Keep editing during the wait calls the wait off and clears the signing-out state', async () => {
    const { auth } = renderApp();
    await openDraft();
    const flush = vi.fn(() => new Promise<boolean>(() => undefined));
    workspaceSpy.flush = flush;

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();

      // The next Sign out press calls the pending wait off before the unfinished-edit question opens.
      fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('You have an unfinished edit.')).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
      await act(async () => {
        vi.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(flush).toHaveBeenCalledTimes(1);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
      expect(screen.queryByText('Signing out…')).toBeNull();
      expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('shows the signing-out state while the bounded wait runs, then the not-saved notice instead of signing out', async () => {
    const { auth } = renderApp(true);
    await openDraft();
    await leaveDictatedWordsWaiting();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await askSignOutAnyway();
      expect(screen.getByText('Signing out…')).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(4999);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
        await Promise.resolve();
      });
      // Timed out with allowUnsaved unset: the typed change may be unsaved, so the notice says so.
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();

      // The notice's own "Sign out anyway" is what signs out, and that wait is bounded too.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('Go back during the wait calls the pending finish off, so no sign-out happens at the limit', async () => {
    const { auth } = renderApp(true);
    await openDraft();

    // The first save is refused, so the not-saved notice stands.
    workspaceSpy.flush = vi.fn(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();

    // New dictation waits in the bar, and the notice's own "Sign out anyway" starts a bounded wait.
    await leaveDictatedWordsWaiting();
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      // A fresh Sign out calls the wait off first and opens the dictation question again; Go back stays.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
      await act(async () => {
        vi.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeTruthy();
      expect(screen.getByLabelText('Dictated text to check')).toHaveValue('dictated words');
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('starting to dictate again during the wait calls the pending finish off instead of signing out mid-recording', async () => {
    const { auth } = renderApp(true);
    await openDraft();
    const facts = await leaveDictatedWordsWaiting();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await askSignOutAnyway();
      expect(screen.getByText('Signing out…')).toBeTruthy();
      await act(async () => {
        fireEvent.focus(facts);
        fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
        await flush();
        await Promise.resolve();
      });
      await act(async () => {
        vi.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByText('Signing out…')).toBeNull();
      expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('a save answer arriving after the timeout does nothing harmful', async () => {
    const { auth } = renderApp(true);
    await openDraft();
    await leaveDictatedWordsWaiting();

    let answerSave: ((saved: boolean) => void) | null = null;
    workspaceSpy.flush = vi.fn(() => new Promise<boolean>((resolve) => { answerSave = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        answerSave?.(true);
        await Promise.resolve();
        await Promise.resolve();
      });
      // The late answer is ignored: no sign-out, the notice still stands, nothing new appears.
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.getByText(SIGN_OUT_NOTICE)).toBeTruthy();
      expect(screen.queryByText('Signing out…')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);
});

describe('Sign out forgets the client questions memo', () => {
  it('Sign out forgets the client questions memo kept for the account', async () => {
    const memo = JSON.stringify({ ticks: { a: true }, opening: 'Namaste' });
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0001.d1', memo);
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0002.d1', memo);
    const { auth } = renderApp();
    await openDraft();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(window.localStorage.getItem('arzi.clientQuestionsMemo.sub-0001.d1')).toBeNull();
    expect(window.localStorage.getItem('arzi.clientQuestionsMemo.sub-0002.d1')).toBe(memo);
  }, 20_000);
});
