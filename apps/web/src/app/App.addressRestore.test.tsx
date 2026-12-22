// A first-load address (#/draft/<id>/<tab>) reopens that draft once the list is in. If the advocate picks a view
// before the list has loaded, that choice stands: the late restore must not pull the draft back in front.
// Runs the real App; only the store, Drive, sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

const TITLE = 'Invented bail plea';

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
    // The list read is held back: while it waits the restore of #/draft/d1/brief is pending.
    let release: (() => void) | null = null;
    const rows = [...fake.rows.values()].map((r) => r.meta);
    fake.store.list.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(rows); }));
    window.history.replaceState(null, '', '/#/draft/d1/brief');
    renderApp(fake);

    await screen.findByRole('navigation', { name: 'Main' });
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();

    // The advocate picks Due while the list is still loading.
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Due' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Due' })).toBeVisible());

    // The list arrives: the late restore must not open the draft or switch the view.
    expect(release).not.toBeNull();
    await act(async () => {
      release?.();
      await settle(60);
    });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Due' })).toBeVisible());
    expect(screen.queryByRole('heading', { level: 1, name: TITLE })).toBeNull();
    expect(document.getElementById('workspace-heading')).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/due'));
  });

  it('with no view chosen, the held list still opens the draft named in the address when it arrives', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    let release: (() => void) | null = null;
    const rows = [...fake.rows.values()].map((r) => r.meta);
    fake.store.list.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(rows); }));
    window.history.replaceState(null, '', '/#/draft/d1/brief');
    renderApp(fake);

    await screen.findByRole('navigation', { name: 'Main' });
    expect(release).not.toBeNull();
    await act(async () => {
      release?.();
      await settle(60);
    });
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  });
});
