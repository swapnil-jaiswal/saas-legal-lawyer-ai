// NB-A fix: "Sign out anyway" must not wait forever on a save that never settles (a stalled database). The wait is
// bounded and then signs out, while a save that answers in time still signs out at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

const TITLE = 'Invented bail plea';
const SIGN_OUT_NOTICE = 'Your last change could not be saved on this device. Go back to keep working, '
  + 'or sign out anyway and lose that change.';

const workspaceSpy = vi.hoisted(() => ({ flush: null as (() => Promise<boolean>) | null }));

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  return {
    MatterWorkspace: (p: { registerFlush?: (flush: (() => Promise<boolean>) | null) => void }) => {
      const registerFlush = p.registerFlush;
      React.useLayoutEffect(() => {
        if (registerFlush === undefined) return undefined;
        registerFlush(() => {
          const flush = workspaceSpy.flush;
          return flush === null ? Promise.resolve(true) : flush();
        });
        return () => registerFlush(null);
      }, [registerFlush]);
      return React.createElement('div', { 'data-testid': 'matter-workspace' }, 'Matter workspace');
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

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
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
  return { fake, auth, emit };
};

const openDraft = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: TITLE }));
  await screen.findByTestId('matter-workspace');
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  workspaceSpy.flush = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('NB-A sign out anyway', () => {
  it('signs out after about five seconds when the save never settles', async () => {
    const { auth } = renderApp();
    await openDraft();
    workspaceSpy.flush = vi.fn(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();

    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText('Signing out…')).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(4999);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('does not sign out another account that signed in while the wait ran', async () => {
    const { auth, emit } = renderApp();
    await openDraft();
    workspaceSpy.flush = vi.fn(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();

    workspaceSpy.flush = vi.fn(() => new Promise<boolean>(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
      expect(screen.getByText('Signing out…')).toBeTruthy();
      act(() => { emit(sessionB); });
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
      });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByText('Signing out…')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);
});
