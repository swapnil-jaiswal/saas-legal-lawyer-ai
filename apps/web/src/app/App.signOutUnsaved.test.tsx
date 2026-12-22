// Scan finding C: Sign out with an open draft that holds an unfinished paragraph edit asks the workspace's unsaved
// question first (Save changes, Keep editing or Discard changes), never dropping the edit without a question. A
// forced sign-out stays as it is.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  const unsaved = await import('./unsavedEdits');
  const entry = { save: () => true, discard: () => undefined };
  const Editor = () => {
    const [typed, setTyped] = React.useState(false);
    unsaved.useReportUnsaved('paragraph:facts:p7', typed ? entry : null, 'Facts, paragraph 7');
    return React.createElement('button', { type: 'button', onClick: () => setTyped(true) }, 'Type in paragraph 7');
  };
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void;
    onClose: () => void; backTo?: string };
  return {
    MatterWorkspace: (p: P) => {
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      return React.createElement('div', { 'data-back-to': p.backTo ?? '' },
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => guard(p.onClose) }, 'Close the draft'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits },
          React.createElement(Editor)),
        choice);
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

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, {})]);
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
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
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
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
