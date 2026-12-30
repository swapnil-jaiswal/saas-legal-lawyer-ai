// Second review of PR 40, app side: Back and Forward go through the same guarded, flushed path as a press in the
// list, keep the current draft and place when the flush is refused, and a fallback from a ghost draft entry replaces
// that entry so Back can leave. Everything runs on the real App and the real MatterWorkspace; only the network, Drive,
// Google sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';
const OTHER = 'Invented reply draft';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake: ReturnType<typeof fakeStore>) => {
  const sync = fakeStartSync();
  return render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });

const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};

/** Goes Back or Forward once and lets the popstate event and the app's answer settle. */
const historyGo = async (direction: 'back' | 'forward'): Promise<void> => {
  await act(async () => {
    if (direction === 'back') window.history.back();
    else window.history.forward();
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
};

let scrollTo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  localStorage.clear();
});

describe('Back across drafts goes through the same path as a press in the list', () => {
  it('keeps the current draft, its words and its place when Back asks for another draft and the flush is refused', async () => {
    const fake = fakeStore([
      record({ id: 'd1', title: TITLE }, {}),
      record({ id: 'd2', title: OTHER }, {}),
    ]);
    renderApp(fake);
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));

    await goTo('Drafts');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    await userEvent.click(await screen.findByRole('button', { name: OTHER }));
    await screen.findByRole('heading', { level: 1, name: OTHER });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));

    // The store refuses every write that carries the typed words, so the flush that Back waits for fails. (The retry
    // that follows is refused too; the test ends before the autosave can spin on it.)
    const realReplace = fake.store.replaceIf.getMockImplementation()!;
    fake.store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (JSON.stringify(next.body).includes('cannot be stored')) throw new Error('invented refusal');
      return realReplace(id, expected, next);
    });
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'words that cannot be stored' } });

    // Back to #/drafts keeps draft 2 open behind the list; Back again asks for draft 1.
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    await historyGo('back');

    // The current draft and place stay: the Drafts view remains in front, draft 2 is still the open draft behind it
    // and the address is put back on the place shown instead of staying on draft 1.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Drafts' })).toBeVisible());
    expect(window.location.hash).toBe('#/drafts');
    expect(screen.getByText(`Still open: ${OTHER}`)).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Back to the draft' }));
    expect(await screen.findByRole('heading', { level: 1, name: OTHER })).toBeVisible();
    expect(screen.getByLabelText('Bare facts')).toHaveValue('words that cannot be stored');
  }, 20_000);

  it('lets Back leave after Back lands on a ghost draft entry: the fallback replaces #/drafts instead of pushing it', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp(fake);
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await goTo('Settings');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));

    // The draft is deleted elsewhere; the Drafts view reads the list again.
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }, {}));
    await goTo('Drafts');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));

    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();

    // The ghost entry was replaced, not pushed on top: Back can leave to the entry before it, and then to the page's
    // own first address (which shows Due again), never bouncing onto the ghost entry again.
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(await screen.findByRole('heading', { name: 'Dates due' })).toBeVisible();
  });

  it('hides the Still open bar on Drafts once the open draft was deleted in another tab', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp(fake);
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await goTo('Settings');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));

    // The draft is deleted in another tab; the Drafts view reads the list again.
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }, {}));
    await goTo('Drafts');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the draft' })).toBeNull();
  }, 20_000);
});
