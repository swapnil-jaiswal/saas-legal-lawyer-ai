// The New draft panel says aria-modal, so it is a true modal on the real App: the navigation bar is inert while it is
// open, the live region keeps speaking, and Cancel and Escape still close it with the focus back on "+ New draft".
// Only the store, Drive, sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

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

describe('New draft panel: a true modal', () => {
  it('makes the navigation inert while open, keeps the live region, and closes on Cancel and Escape', async () => {
    renderApp(fakeStore([record({ id: 'd1', title: 'Invented bail plea' })]));
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await screen.findByRole('button', { name: 'Invented bail plea' });
    const open = screen.getByRole('button', { name: '+ New draft' });
    await userEvent.click(open);
    expect(screen.getByRole('dialog', { name: 'New draft' })).toHaveAttribute('aria-modal', 'true');
    expect(nav.closest('[inert]')).not.toBeNull();
    expect(document.getElementById('app-announcer')?.closest('[inert]') ?? null).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(nav.closest('[inert]')).toBeNull();

    await userEvent.click(open);
    expect(nav.closest('[inert]')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(nav.closest('[inert]')).toBeNull();
  });

  it('keeps the bar inert when the window crosses 640 px with the panel open, and frees it on close', async () => {
    // A window whose width the test sets: wide (rail before the page) or narrow (bar after the page).
    let wide = true;
    const listeners = new Set<() => void>();
    const had = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const fakeMatchMedia = (query: string) => ({
      get matches() { return query.includes('640px') ? wide : false; },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
      removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    });
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: fakeMatchMedia });
    const resize = async (next: boolean): Promise<void> => {
      wide = next;
      await act(async () => { for (const listener of [...listeners]) listener(); });
    };
    try {
      renderApp(fakeStore([record({ id: 'd1', title: 'Invented bail plea' })]));
      const before = await screen.findByRole('navigation', { name: 'Main' });
      await userEvent.click(within(before).getByRole('button', { name: 'Drafts' }));
      await screen.findByRole('button', { name: 'Invented bail plea' });
      const open = screen.getByRole('button', { name: '+ New draft' });
      await userEvent.click(open);
      expect(before.closest('[inert]')).not.toBeNull();

      await resize(false);
      const narrow = document.querySelector('nav.app-layout__nav');
      if (!(narrow instanceof HTMLElement)) throw new Error('no bar after the resize');
      // The frame drew a new bar after the page: it is inert too, and so is every button in it.
      expect(narrow).not.toBe(before);
      expect(narrow.closest('[inert]')).not.toBeNull();
      expect(screen.getByRole('dialog', { name: 'New draft' })).toHaveAttribute('aria-modal', 'true');

      await resize(true);
      const back = document.querySelector('nav.app-layout__nav');
      expect(back?.closest('[inert]') ?? null).not.toBeNull();

      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(open));
      const after = document.querySelector('nav.app-layout__nav');
      if (!(after instanceof HTMLElement)) throw new Error('no bar after closing');
      expect(after.closest('[inert]')).toBeNull();
    } finally {
      if (had === undefined) delete (window as { matchMedia?: unknown }).matchMedia;
      else Object.defineProperty(window, 'matchMedia', had);
    }
  });
});
