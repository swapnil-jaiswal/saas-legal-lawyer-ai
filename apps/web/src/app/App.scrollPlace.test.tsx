// The page's scroll place on closing a draft: opening a draft from a list remembers where the list was, closing it
// puts the page back there and returns the keyboard to the row that opened it without moving the page, and a later
// draft opened by Continue (after the first was folded away by a press on a view) starts its close at the top.
// Runs the real App; only the store, Drive, sign-in and the clock are fakes (appFakes.ts). All data is invented.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const FIRST = 'Invented first plea';
const SECOND = 'Invented second plea';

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

const nav = () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};

let scrollTo: ReturnType<typeof vi.spyOn>;
let pageY = 0;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  pageY = 0;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => pageY });
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  Reflect.deleteProperty(window, 'scrollY');
  localStorage.clear();
});

describe("a draft's close puts the page back where the list was left", () => {
  it('puts the list back at its scroll place with the focus on its row, and a later Continue close starts at the top', async () => {
    const fake = fakeStore([
      record({ id: 'd1', title: FIRST, dueDate: null, updatedAt: '2026-12-01T10:00:00.000Z' }),
      record({ id: 'd2', title: SECOND, dueDate: null, updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    await screen.findByRole('button', { name: 'Connect Google Drive' });

    // A long Drafts list, scrolled down to its sixth screen line.
    pageY = 600;
    await goTo('Drafts');
    const opener = await screen.findByRole('button', { name: FIRST });
    await userEvent.click(opener);
    await screen.findByLabelText('Bare facts');

    const focusOnOpener = vi.spyOn(opener, 'focus');
    await userEvent.click(screen.getByRole('button', { name: /^Back to/ }));
    await screen.findByRole('heading', { name: 'Drafts' });
    // The page goes back to where the list was left, and the focus returns without moving it again.
    expect(scrollTo).toHaveBeenLastCalledWith(0, 600);
    expect(opener).toHaveFocus();
    expect(focusOnOpener).toHaveBeenCalledWith({ preventScroll: true });

    // Open it again from the list at the same place, then press a view: the draft is folded, not closed, and the Due
    // view starts at its first line.
    await userEvent.click(opener);
    await screen.findByLabelText('Bare facts');
    await goTo('Dates due');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);

    // Continue opens the other draft; closing it returns to Dates due at its first line, not at the old Drafts place.
    await userEvent.click(await screen.findByRole('button', { name: 'Continue · Brief' }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('button', { name: /^Back to/ }));
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });
});
