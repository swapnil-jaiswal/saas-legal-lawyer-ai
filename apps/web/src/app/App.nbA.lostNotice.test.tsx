// NB-A fix: the lost-change notice is kept per account in memory, names the draft whose last change was not kept,
// clears only on a save of that draft (or Dismiss), and survives sign-out to appear on the same account's next
// sign-in in this tab. Made-up titles only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftStore } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

const TITLE = 'Invented bail plea';
const LOST = `The last change to the draft "${TITLE}" was not kept.`;

const hooks = vi.hoisted(() => ({
  saved: new Set<(event: { store: DraftStore; draftId: string }) => void>(),
  lost: new Set<(event: { store: DraftStore; draftId: string; title: string }) => void>(),
  store: null as DraftStore | null,
}));

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  return {
    MatterWorkspace: (p: { store: DraftStore }) => {
      hooks.store = p.store;
      return React.createElement('div', { 'data-testid': 'matter-workspace' }, 'Matter workspace');
    },
  };
});

vi.mock('./useMatterAutosave', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useMatterAutosave')>();
  return {
    ...actual,
    subscribeAutosaveSaved: (listener: (event: { store: DraftStore; draftId: string }) => void) => {
      hooks.saved.add(listener);
      return () => { hooks.saved.delete(listener); };
    },
    subscribeAutosaveLost: (listener: (event: { store: DraftStore; draftId: string; title: string }) => void) => {
      hooks.lost.add(listener);
      return () => { hooks.lost.delete(listener); };
    },
  };
});

const approvalStore = () => {
  const allowed = new Map([[sessionA.sub, '1'], [sessionB.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (openStore: ((key: string) => Promise<DraftStore>) | null = null) => {
  const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={openStore ?? (async () => fake.store)}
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
  return { fake, auth, emit };
};

const openDraft = async (): Promise<DraftStore> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: TITLE }));
  await screen.findByTestId('matter-workspace');
  if (hooks.store === null) throw new Error('workspace received no store');
  return hooks.store;
};

const emitLost = (store: DraftStore, draftId = 'd1', title = TITLE): void => {
  act(() => {
    for (const listener of [...hooks.lost]) listener({ store, draftId, title });
  });
};

const emitSaved = (store: DraftStore, draftId: string): void => {
  act(() => {
    for (const listener of [...hooks.saved]) listener({ store, draftId });
  });
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  hooks.saved.clear();
  hooks.lost.clear();
  hooks.store = null;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('NB-A lost-change notice', () => {
  it('names the draft and clears only when that draft saves, not when another draft does', async () => {
    renderApp();
    const store = await openDraft();
    emitLost(store);
    expect(await screen.findByText(LOST)).toBeTruthy();

    emitSaved(store, 'd2');
    expect(screen.queryByText(LOST)).toBeTruthy();

    emitSaved(store, 'd1');
    expect(screen.queryByText(LOST)).toBeNull();
  }, 20_000);

  it('has a Dismiss button that removes the notice', async () => {
    renderApp();
    const store = await openDraft();
    emitLost(store);
    expect(await screen.findByText(LOST)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(LOST)).toBeNull();
  }, 20_000);

  it('uses its own sentence when the draft has no title', async () => {
    renderApp();
    const store = await openDraft();
    emitLost(store, 'd1', '');
    expect(await screen.findByText('The last change to a draft with no name was not kept.')).toBeTruthy();
    expect(screen.queryByText(/the draft a draft with no name/i)).toBeNull();
  }, 20_000);

  // NB3-A M2: a direct A-to-B switch (no signed-out render between) must still attribute A's store to A, so a
  // late loss from it is never shown to B.
  it('never shows A\'s lost draft title to B on a direct account switch', async () => {
    const a = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const b = fakeStore([record({ id: 'd2', title: 'Invented reply' }, {})]);
    const { emit } = renderApp(async (key) => (key === sessionA.sub ? a.store : b.store));
    const store = await openDraft();

    act(() => { emit(sessionB); });
    await screen.findByText('Invented reply');
    emitLost(store, 'd1', TITLE);
    expect(screen.queryByText(LOST)).toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();

    // The loss belongs to A and comes back for A alone.
    act(() => { emit(null); });
    await screen.findByRole('heading', { name: 'Sign in to Arzi' });
    act(() => { emit(sessionA); });
    await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    expect(await screen.findByText(LOST)).toBeTruthy();
  }, 20_000);

  it('keeps a loss reported while signed out for the same account next sign-in, not another account', async () => {
    const { emit } = renderApp();
    const store = await openDraft();

    act(() => { emit(null); });
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    emitLost(store);
    expect(screen.queryByText(LOST)).toBeNull();

    act(() => { emit(sessionA); });
    await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    expect(await screen.findByText(LOST)).toBeTruthy();

    act(() => { emit(null); });
    await screen.findByRole('heading', { name: 'Sign in to Arzi' });
    act(() => { emit(sessionB); });
    await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    expect(screen.queryByText(LOST)).toBeNull();
  }, 20_000);
});
