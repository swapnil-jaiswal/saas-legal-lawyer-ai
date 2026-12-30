// A first-load address (#/draft/<id>/<tab>) reopens that draft once the list is in. If the advocate picks a view
// before the list has loaded, that choice stands: the late restore must not pull the draft back in front.
// Runs the real App; only the store, Drive, sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftMeta } from '@arzi/core/types';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

const TITLE = 'Invented bail plea';
const OTHER_TITLE = 'Invented reply';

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

const renderApp = (fake: ReturnType<typeof fakeStore>, sync = fakeStartSync()) =>
  render(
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

describe('a view chosen while the first-load address restore is still pending', () => {
  it('the chosen view stays in front when the list arrives and the draft is not pulled back in', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    // Every list read is held back: while they wait the restore of #/draft/d1/brief is pending, and a second
    // list call cannot make the restore happen early.
    let release: (() => void) | null = null;
    const held: Promise<DraftMeta[]> = new Promise((resolve) => {
      release = () => resolve([...fake.rows.values()].map((r) => r.meta));
    });
    fake.store.list.mockImplementation(() => held);
    window.history.replaceState(null, '', '/#/draft/d1/brief');
    renderApp(fake);

    await screen.findByRole('navigation', { name: 'Main' });
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    await waitFor(() => expect(release).not.toBeNull());

    // The advocate picks Due while the list is still loading.
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Dates due' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Dates due' })).toBeVisible());

    // The list arrives: the late restore must not open the draft or switch the view.
    await act(async () => {
      release?.();
      await settle(60);
    });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Dates due' })).toBeVisible());
    expect(screen.queryByRole('heading', { level: 1, name: TITLE })).toBeNull();
    expect(document.getElementById('workspace-heading')).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
  });

  it('with no view chosen, the held list still opens the draft named in the address when it arrives', async () => {
    const fake = fakeStore([
      record({ id: 'd1', title: TITLE }, {}),
      record({ id: 'd2', title: OTHER_TITLE }, {}),
    ]);
    let release: (() => void) | null = null;
    const held: Promise<DraftMeta[]> = new Promise((resolve) => {
      release = () => resolve([...fake.rows.values()].map((r) => r.meta));
    });
    fake.store.list.mockImplementation(() => held);
    window.history.replaceState(null, '', '/#/draft/d1/brief');
    renderApp(fake);

    await screen.findByRole('navigation', { name: 'Main' });
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    await waitFor(() => expect(release).not.toBeNull());
    // Before the list arrives the draft in the address is not open yet.
    expect(screen.queryByRole('heading', { level: 1, name: TITLE })).toBeNull();
    expect(document.getElementById('workspace-heading')).toBeNull();

    await act(async () => {
      release?.();
      await settle(60);
    });
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    expect(screen.queryByRole('heading', { level: 1, name: OTHER_TITLE })).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
  });
});
