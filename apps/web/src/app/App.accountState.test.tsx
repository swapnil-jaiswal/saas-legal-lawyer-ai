// What /v1/me said for one account (its announcement, its Indian Kanoon setup) is not carried into the next account
// while the next account's own answer is still on its way. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { MeResponse } from '@arzi/core/api';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import type { RelayClient, RelayResult } from '../contract';
import { DEVICE, NOW, fakeAuth, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

const ANNOUNCEMENT = { id: '12345678', text: 'Invented notice for one account' };

const approvalStore = (): ApprovalStore => createApprovalStore({
  getItem: () => '1',
  setItem: () => undefined,
  removeItem: () => undefined,
});

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe('the previous account /v1/me answer', () => {
  it('is cleared on an account change before the next answer arrives', async () => {
    const firstAnswer: RelayResult<MeResponse> = {
      ok: true,
      data: { ...meOk, ikConnected: true, announcement: ANNOUNCEMENT },
    };
    const pending = new Promise<RelayResult<MeResponse>>(() => undefined);
    const me = vi.fn().mockResolvedValueOnce(firstAnswer).mockReturnValue(pending);
    const relay: RelayClient = {
      health: vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } })),
      me,
    };
    const auth = fakeAuth(sessionA);
    const sync = fakeStartSync();
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    render(
      <App
        auth={auth.auth}
        relay={relay}
        openStore={async () => store}
        deviceIdFor={() => DEVICE}
        startSync={sync.startSync}
        clientId="test-client-id"
        today={() => '2026-12-12'}
        now={() => NOW}
        newId={() => 'new-1'}
        approval={approvalStore()}
        workspace={{
          templates: [DEFAULT_TEMPLATE],
          relayBaseUrl: 'https://relay.example.com',
          getIdToken: () => sessionA.idToken,
          fetchImpl: (async () => new Response('{}', { status: 500 })) as typeof fetch,
        }}
      />,
    );
    expect(await screen.findByText(ANNOUNCEMENT.text)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Credits' })).toBeInTheDocument();

    await act(async () => { auth.emit(sessionB); });
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(ANNOUNCEMENT.text)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Credits' })).toBeNull();
  });
});
