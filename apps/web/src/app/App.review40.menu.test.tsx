// The delete question is cleared when the "Draft actions" menu closes (review of PR 40, item 3). The workspace is
// stubbed here so the test speaks directly to the optional `onMenuClosed` prop App passes: the real workspace calls it
// on every close of its menu once that prop exists, and this proves the app-side wiring.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  type StubProps = { headerActions?: unknown; onMenuClosed?: () => void };
  return {
    MatterWorkspace: (p: StubProps) =>
      React.createElement(
        'div',
        null,
        React.createElement('button', { type: 'button', onClick: () => p.onMenuClosed?.() }, 'Close the actions menu'),
        p.headerActions as never,
      ),
  };
});

const TITLE = 'Invented bail plea';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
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
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
      }}
    />,
  );
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the delete question and the Draft actions menu', () => {
  it('clears the question when the menu closes, so opening it again starts at "Delete this draft"', async () => {
    renderApp();
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));

    const deleteButton = await screen.findByRole('button', { name: 'Delete this draft' });
    await userEvent.click(deleteButton);
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeVisible();
    expect(document.getElementById('delete-question')).not.toBeNull();

    // The menu closes from outside the question: the question is cleared with it.
    await userEvent.click(screen.getByRole('button', { name: 'Close the actions menu' }));
    await waitFor(() => expect(document.getElementById('delete-question')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete this draft' })).toBeVisible();
  });
});
