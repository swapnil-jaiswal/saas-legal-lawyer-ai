// Review 23 on the real App with a stubbed workspace that uses the real unsaved-edits guard. While the unsaved-words
// question is open, every second action is refused before the App changes anything of its own:
// - a refused history move never becomes the move the first question replays, and writes no history entry (major 2);
// - a refused list press never changes the list the first question's draft switch returns to (major 3);
// - with the question still on screen but its pending edit gone, a list press is refused too, not run at once (M1).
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
    return React.createElement(React.Fragment, null,
      React.createElement('button', { type: 'button', onClick: () => setTyped(true) }, 'Type in paragraph 7'),
      // The words go (emptied, or saved elsewhere) while a question may still be on screen.
      React.createElement('button', { type: 'button', onClick: () => setTyped(false) }, 'Empty paragraph 7'));
  };
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void;
    onClose: () => void; backTo?: string };
  return {
    MatterWorkspace: (p: P) => {
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      return React.createElement('div', { 'data-back-to': p.backTo ?? '' },
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => guard(() => p.onStage('draft')) }, 'Go to Draft'),
        React.createElement('button', { type: 'button', onClick: () => guard(() => p.onStage('authorities')) },
          'Go to Authorities'),
        React.createElement('button', { type: 'button', onClick: () => guard(p.onClose) }, 'Close the draft'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits }, React.createElement(Editor)),
        choice);
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const FIRST_TITLE = 'Invented first draft';
const SECOND_TITLE = 'Invented second draft';
const workspaceProps = {
  templates: [DEFAULT_TEMPLATE],
  relayBaseUrl: 'https://relay.example.com',
  getIdToken: () => sessionA.idToken,
  fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
};

const renderApp = () => {
  const fake = fakeStore([
    record({ id: 'd1', title: FIRST_TITLE, updatedAt: '2026-12-03T10:00:00.000Z' }, {}),
    record({ id: 'd2', title: SECOND_TITLE, updatedAt: '2026-12-01T10:00:00.000Z' }, {}),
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
      workspace={workspaceProps}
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
const settle = async (ms = 40): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};

const CHOICE = 'You have an unfinished edit.';
const FIRST = 'Answer the open question first.';
const LINE = '[data-open-question-first]';
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const workspaceOf = (id: string) => screen.queryByRole('heading', { level: 1, name: `Workspace ${id}`, hidden: true });
// A list row's button (the Continue card names the newest draft in a line of its own, not a button).
const rowButton = async (title: string) => screen.findByRole('button', { name: title });

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('a refused history move keeps the first question\'s replay target (review 23, major 2)', () => {
  it('Discard replays the first Back, not a later refused jump, and the Forward trail stays', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    const entries = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    // Back asks to go to Draft: the question opens and the browser goes back to the Authorities entry.
    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    await settle();

    // Two entries back (Brief) while that question is open: refused, and the browser returns to Authorities.
    await pop(() => window.history.go(-2));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    await settle();
    expect(screen.getAllByRole('group', { name: CHOICE })).toHaveLength(1);
    expect(screen.getByText(FIRST, { selector: LINE })).toBeVisible();

    // Discard answers the first question: its own move (one back, to Draft) runs, not the refused jump to Brief.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    await settle();
    expect(window.location.hash).toBe('#/draft/d1/draft');
    // No entry was written: the Forward trail to Authorities is still there.
    expect(window.history.length).toBe(entries);
    await pop(() => window.history.forward());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    expect(window.history.length).toBe(entries);
  });
});

describe('a refused list press keeps the first switch\'s origin (review 23, major 3)', () => {
  it('a press from Due while the Drafts question is open changes nothing; the switch returns to Drafts', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(workspaceOf('d1')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    // From Drafts, ask to open the second draft: the question opens on the first draft, brought in front.
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await screen.findByRole('group', { name: CHOICE });

    // Due in front, and its row of the second draft pressed while the question is open: refused.
    fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
    await screen.findByRole('heading', { name: 'Dates due' });
    fireEvent.click(await rowButton(SECOND_TITLE));
    await settle();
    // Nothing of the App moved: Due is still in front (the draft was not brought in front), the first draft is open.
    expect(screen.getByRole('heading', { name: 'Dates due' })).toBeVisible();
    expect(workspaceOf('d1')).not.toBeNull();
    expect(workspaceOf('d2')).toBeNull();

    // Back to the first draft and Discard: the first switch runs, and returns where it was asked from (Drafts).
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    await waitFor(() => expect(screen.getByRole('group', { name: CHOICE })).toBeVisible());
    expect(screen.getByText(FIRST, { selector: LINE })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(workspaceOf('d2')).not.toBeNull());
    const page = workspaceOf('d2')?.closest('[data-back-to]');
    expect(page?.getAttribute('data-back-to')).toBe('drafts');
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Dates due' })).toBeNull();
  });
});

describe('the App refuses before its empty-pending shortcut (review 23, M1)', () => {
  it('a list press is refused while the question is on screen, even with no edit pending any more', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await screen.findByRole('group', { name: CHOICE });
    // The words go while the question stays on screen.
    fireEvent.click(screen.getByRole('button', { name: 'Empty paragraph 7' }));
    expect(screen.getByRole('group', { name: CHOICE })).toBeVisible();

    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await settle();
    // Refused: the first draft and its question stay; the second draft never opens and the address never names it.
    expect(workspaceOf('d1')).not.toBeNull();
    expect(workspaceOf('d2')).toBeNull();
    expect(window.location.hash).not.toContain('d2');
    expect(screen.getAllByRole('group', { name: CHOICE, hidden: true })).toHaveLength(1);
    expect(screen.getByText(FIRST, { selector: LINE })).toBeInTheDocument();
  });
});