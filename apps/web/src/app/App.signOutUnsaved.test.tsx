// Scan finding C: Sign out with an open draft that holds an unfinished paragraph edit asks the workspace's unsaved
// question first (Save changes, Keep editing or Discard changes), never dropping the edit without a question. A
// forced sign-out stays as it is.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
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
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      const registerFlush = p.registerFlush;
      React.useEffect(() => {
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

const renderApp = (dictation = false) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, {})]);
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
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
});

describe('Sign out anyway with dictated words waiting and a save that never settles', () => {
  // The advocate's answer to "Dictated text has not been put in the draft." accepted dropping those waiting words;
  // the draft's save that never answers must not sign out silently past a typed change, so after the limit the
  // not-saved notice stands and its own bounded "Sign out anyway" is what signs out.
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

  it('shows the signing-out state during the wait and bounds the second save after the first answers true', async () => {
    const { auth } = renderApp(true);
    await openDraft();
    await leaveDictatedWordsWaiting();

    // First save answers true; signOutLeave's own second save stalls. It is bounded by the same limit.
    let calls = 0;
    workspaceSpy.flush = vi.fn(() => {
      calls += 1;
      return calls === 1 ? Promise.resolve(true) : new Promise<boolean>(() => undefined);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
        await Promise.resolve();
        await Promise.resolve();
      });
      // The second save is in hand: the state says so while its limit runs.
      expect(screen.getByText('Signing out…')).toBeTruthy();
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(4999);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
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
    await leaveDictatedWordsWaiting();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await askSignOutAnyway();
      expect(screen.getByText('Signing out…')).toBeTruthy();
      // A fresh Sign out opens the question again; Go back is the advocate's answer to stay.
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
      expect(screen.queryByText('Signing out…')).toBeNull();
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
