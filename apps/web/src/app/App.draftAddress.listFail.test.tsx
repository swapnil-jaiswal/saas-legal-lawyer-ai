// A first-load address names the draft the advocate had open. A list read that fails for the moment is not a draft
// that is gone: the address and the pending open are kept, and Try again opens the draft named there.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';
const NOTICE = 'The drafts on this device could not be read. Try again.';

const approvals = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake: ReturnType<typeof fakeStore>) =>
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
        fetchImpl: fakeFetch,
      }}
    />,
  );

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('a draft address on first load when the list read fails for the moment', () => {
  it('keeps the address and opens the draft when the list is read again', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const list = fake.store.list.getMockImplementation();
    let failed = false;
    fake.store.list.mockImplementation(async () => {
      if (!failed) {
        failed = true;
        throw new Error('invented store busy');
      }
      return list === undefined ? [...fake.rows.values()].map((r) => r.meta) : list();
    });
    window.history.replaceState(null, '', '/#/draft/d1/brief');
    renderApp(fake);

    const notice = await screen.findByText(NOTICE);
    expect(notice).toBeVisible();
    // The address still names the draft that was open; the failed read did not rewrite it.
    expect(window.location.hash).toBe('#/draft/d1/brief');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
  });
});
