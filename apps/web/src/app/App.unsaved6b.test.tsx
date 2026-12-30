// Review 6b (piece K1) on the real App with a stubbed workspace that uses the real unsaved-edits guard: asking about
// unfinished work during a Back or Forward with a VIEW in front keeps the committed history for both answers (opus N1,
// sol Major 1); a Back to another stage of the same draft asks too (opus m3); an open phone sheet closes before the
// question (opus m4); and Keep editing on a list press puts the keyboard on the workspace heading (deepseek new 1).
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
  const Sheet = () => {
    const [open, setOpen] = React.useState(false);
    if (!open) return React.createElement('button', { type: 'button', onClick: () => setOpen(true) }, 'Open the sheet');
    return React.createElement('div', { className: 'side-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Invented sheet' },
      React.createElement('button', { type: 'button', className: 'side-sheet__close', onClick: () => setOpen(false) }, 'Close'));
  };
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void };
  return {
    MatterWorkspace: (p: P) => {
      const { edits, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      return React.createElement('div', null,
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => p.onStage('draft') }, 'Go to the Draft stage'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits }, React.createElement(Editor)),
        React.createElement(Sheet),
        choice);
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const renderApp = () => {
  const fake = fakeStore([
    record({ id: 'd1', title: 'Invented first draft' }, {}),
    record({ id: 'd2', title: 'Invented second draft' }, {}),
  ]);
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
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const openRow = async (title: string, id: string) => {
  fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: title }));
  await waitFor(() => expect(window.location.hash).toBe(`#/draft/${id}/brief`));
};

// Drafts(1) -> B(2) -> Drafts(3) -> A(4, with an unfinished paragraph) -> Due(5); then Back three times to B's entry
// with the Drafts view in front.
const toTheQuestion = async () => {
  renderApp();
  await screen.findByRole('navigation', { name: 'Main' });
  await openRow('Invented second draft', 'd2');
  await openRow('Invented first draft', 'd1');
  fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
  fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
  await waitFor(() => expect(window.location.hash).toBe('#/due'));
  await pop(() => window.history.back());
  await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
  await pop(() => window.history.back());
  await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
  expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
  await pop(() => window.history.back());
  await screen.findByRole('group', { name: CHOICE });
  // The browser is back on the entry of the view still shown, and the choice names the edit.
  await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
  expect(screen.getByText('Unsaved: Facts, paragraph 7')).toBeInTheDocument();
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('a question about unfinished work during Back keeps the history (opus N1, sol Major 1)', () => {
  it('Keep editing: the Drafts view and its entry stay, and Forward still reaches A and Due', async () => {
    await toTheQuestion();
    const push = vi.spyOn(window.history, 'pushState');
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: CHOICE })).toBeNull());
    expect(window.location.hash).toBe('#/drafts');
    expect(push).not.toHaveBeenCalled();
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
    push.mockRestore();
  });

  it('Discard changes: B opens on its own entry, and Forward still reaches Drafts, A and Due', async () => {
    await toTheQuestion();
    const push = vi.spyOn(window.history, 'pushState');
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByRole('heading', { level: 1, name: 'Workspace d2' });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    expect(push).not.toHaveBeenCalled();
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
    push.mockRestore();
  });
});

describe('Back to another stage of the same draft asks first (opus m3)', () => {
  it('Keep editing leaves the browser on the stage still shown', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    await openRow('Invented first draft', 'd1');
    fireEvent.click(screen.getByRole('button', { name: 'Go to the Draft stage' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: CHOICE })).toBeNull());
    expect(window.location.hash).toBe('#/draft/d1/draft');
    // Back again, answered with Save: the Brief stage shows on its own entry.
    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
  });
});

describe('the same draft pressed again in a list asks first (opus m3)', () => {
  it('shows the choice, and Keep editing keeps the draft in front', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    await openRow('Invented first draft', 'd1');
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
    await screen.findByRole('group', { name: CHOICE });
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: CHOICE })).toBeNull());
    expect(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })).toBeVisible();
  });
});

describe('a list press with unfinished work (opus m4, deepseek new 1)', () => {
  it('closes an open phone sheet before asking, and Keep editing focuses the workspace heading', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    await openRow('Invented first draft', 'd1');
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the sheet' }));
    expect(screen.getByRole('dialog', { name: 'Invented sheet' })).toBeInTheDocument();
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    const row = await screen.findByRole('button', { name: 'Invented second draft' });
    row.focus();
    fireEvent.click(row);
    await screen.findByRole('group', { name: CHOICE });
    expect(screen.queryByRole('dialog', { name: 'Invented sheet' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Workspace d1' })));
  });
});