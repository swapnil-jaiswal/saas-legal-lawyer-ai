// Finding 5 (review 2) on the real App with a stubbed workspace that fills the unsaved-edits guard: a question queued
// for one account or draft while the browser returns to the shown entry must never run after the account or draft
// it was queued for has changed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB, settle }
  from './appFakes';

const guardCalls = vi.hoisted(() => [] as string[]);

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  type P = {
    draftId: string;
    unsavedGuardRef: React.RefObject<{ guard(action: () => void): boolean; isAsking(): boolean; dropLeaving(): void; pending(): readonly string[] } | null>;
    onStage: (stage: string) => void;
    onClose: () => void;
  };
  return {
    MatterWorkspace: (p: P) => {
      React.useEffect(() => {
        const handle = {
          guard: (action: () => void): boolean => {
            guardCalls.push(p.draftId);
            void action;
            return true;
          },
          isAsking: (): boolean => false,
          dropLeaving: (): void => undefined,
          pending: (): readonly string[] => ['paragraph:facts:p7'],
        };
        p.unsavedGuardRef.current = handle;
        return () => { if (p.unsavedGuardRef.current === handle) p.unsavedGuardRef.current = null; };
      }, [p]);
      return React.createElement('div', null,
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => p.onStage('authorities') }, 'Go to Authorities'),
        React.createElement('button', { type: 'button', onClick: () => p.onClose() }, 'Close the draft'));
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const renderApp = () => {
  const storeA = fakeStore([
    record({ id: 'd1', title: 'Invented first draft', updatedAt: '2026-12-03T10:00:00.000Z' }, {}),
  ]);
  const storeB = fakeStore([
    record({ id: 'd2', title: 'Invented B draft', updatedAt: '2026-12-02T10:00:00.000Z' }, {}),
  ]);
  const fakeAuthA = fakeAuth(sessionA);
  render(
    <App
      auth={fakeAuthA.auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async (key: string) => (key === sessionB.sub ? storeB.store : storeA.store)}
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
        getIdToken: () => fakeAuthA.auth.current()?.idToken ?? null,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
      }}
    />,
  );
  return fakeAuthA;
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

const nav = () => screen.getByRole('navigation', { name: 'Main' });

const openDraftAndQueue = async (): Promise<void> => {
  await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Invented first draft' }));
  await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
  fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
  await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
  // Back goes to Brief, whose place is asked about through the guard; the return to the shown entry never lands.
  vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
  await pop(() => window.history.back());
  await settle(40);
  expect(guardCalls).toEqual([]);
};

const waitOutTheMove = async (): Promise<void> => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1150)); });
  await settle(30);
};

beforeEach(() => {
  guardCalls.length = 0;
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('a queued question never runs for another account or draft (finding 5)', () => {
  it('drops the queued question when another account takes over before the move lands', async () => {
    const { emit } = renderApp();
    await openDraftAndQueue();
    await act(async () => {
      emit(sessionB);
      await settle(80);
    });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Workspace d1' })).toBeNull());
    await waitOutTheMove();
    expect(guardCalls).toEqual([]);
  });

  it('drops the queued question when its draft is closed before the move lands', async () => {
    renderApp();
    await openDraftAndQueue();
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Workspace d1' })).toBeNull());
    await waitOutTheMove();
    expect(guardCalls).toEqual([]);
  });
});
