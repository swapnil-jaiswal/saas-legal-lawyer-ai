// Review 20 (major 2) on the real App with a stubbed workspace that uses the real unsaved-edits guard: while the
// unsaved-words question is open, a browser Back is refused before the app does anything of its own. No place is held,
// the browser returns to the entry of the stage still shown, a line beside the open question says to answer it first,
// and once that question is answered the address follows the stage again.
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
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void };
  return {
    MatterWorkspace: (p: P) => {
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      return React.createElement('div', null,
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => p.onStage('draft') }, 'Go to the Draft stage'),
        // A stage change the workspace asks about first, as its own stage strip does.
        React.createElement('button', { type: 'button', onClick: () => guard(() => p.onStage('authorities')) },
          'Ask to go to Authorities'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits }, React.createElement(Editor)),
        choice);
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, {})]);
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
      }}
    />,
  );
};

async function pop(action: () => void): Promise<void> {
  const fired = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    action();
    await fired;
  });
}

const CHOICE = 'You have an unfinished edit.';
const FIRST = 'Answer the open question first.';
// The visible line beside the open question (the announcer reads the same words, hidden).
const LINE = '[data-open-question-first]';
const nav = () => screen.getByRole('navigation', { name: 'Main' });

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('browser Back while the unsaved-words question is open (review 20, major 2)', () => {
  it('holds no place: the address returns to the stage shown, then follows later stage changes', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to the Draft stage' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    // The workspace's own question opens first.
    fireEvent.click(screen.getByRole('button', { name: 'Ask to go to Authorities' }));
    await screen.findByRole('group', { name: CHOICE });
    expect(screen.queryByText(FIRST, { selector: LINE })).toBeNull();

    // Back while it is open: refused. The browser is back on the entry of the stage shown, one question stays, and
    // a line beside it says why nothing happened.
    await pop(() => window.history.back());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    expect(screen.getAllByRole('group', { name: CHOICE })).toHaveLength(1);
    expect(await screen.findByText(FIRST, { selector: LINE })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeVisible();

    // Answering the first question runs its own action, and the address follows it: no place was held for the Back.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: CHOICE })).toBeNull());
    expect(screen.queryByText(FIRST, { selector: LINE })).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to the Draft stage' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
  });

  it('Keep editing on the first question leaves the address following the stage too', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to the Draft stage' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask to go to Authorities' }));
    await screen.findByRole('group', { name: CHOICE });
    await pop(() => window.history.back());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: CHOICE })).toBeNull());
    // Nothing was held for the refused Back, so a press to another view reaches the address at once.
    fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
  });
});