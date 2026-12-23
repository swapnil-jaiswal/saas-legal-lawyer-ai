// What /v1/me said for one account never reaches the very first render under the next account. Made-up names only.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { MeResponse } from '@arzi/core/api';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import type { RelayClient, RelayResult } from '../contract';
import { DEVICE, NOW, fakeAuth, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

const ANNOUNCEMENT = { id: '12345678', text: 'Invented notice for one account' };
const seen = vi.hoisted(() => ({ announcements: [] as unknown[] }));
vi.mock('../ui/AnnouncementLine', () => ({
  AnnouncementLine: (props: { announcement?: { id: string; text: string } }) => {
    seen.announcements.push(props.announcement ?? null);
    return props.announcement === undefined ? null : <p role="status">{props.announcement.text}</p>;
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  seen.announcements = [];
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

it('renders nothing of the first account on the first render under the second', async () => {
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
  const { auth, emit } = fakeAuth(sessionA);
  const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
  render(
    <App
      auth={auth}
      relay={relay}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={createApprovalStore({ getItem: () => '1', setItem: () => undefined, removeItem: () => undefined })}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
      }}
    />,
  );
  expect(await screen.findByText(ANNOUNCEMENT.text)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Credits' })).toBeInTheDocument();

  seen.announcements = [];
  await act(async () => { emit(sessionB); });
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  expect(seen.announcements.length).toBeGreaterThan(0);
  expect(seen.announcements.every((entry) => entry === null)).toBe(true);
  expect(screen.queryByText(ANNOUNCEMENT.text)).toBeNull();
});
