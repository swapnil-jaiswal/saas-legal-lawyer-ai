// A saved damaged file belongs to the account that saved it: another account in the same tab is not offered to
// hide its own record, and a fresh sign-in of the same account starts without the offer. Made-up names only.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA, sessionB } from './appFakes';

const SAVE = 'Save its words as a file';
const KEEP = 'I have the file: stop showing this';
const sharedRecord = { meta: { id: 'd1', title: 'Invented A' }, body: { bareFacts: 'words' } };
const damagedA = { key: 'unreadable:d1', title: 'Invented A', updatedAt: null, record: sharedRecord };
const damagedB = { key: 'unreadable:d1', title: 'Invented B', updatedAt: null, record: sharedRecord };

const storeFor = (held: typeof damagedA[]) => {
  const fake = fakeStore([]);
  return Object.assign(fake.store, { unreadable: async () => held });
};

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('does not offer another account its record after one account saved a file', async () => {
  const stores: Record<string, ReturnType<typeof storeFor>> = {
    'sub-0001': storeFor([damagedA]),
    'sub-0002': storeFor([damagedB]),
  };
  const { auth, emit } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async (key) => stores[key] as ReturnType<typeof fakeStore>['store']}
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
  expect(await screen.findByText('Invented A')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: SAVE }));
  expect(screen.getByRole('button', { name: KEEP })).toBeInTheDocument();

  await act(async () => { emit(sessionB); });
  expect(await screen.findByText('Invented B')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: KEEP })).toBeNull();

  await act(async () => { emit(sessionA); });
  await waitFor(() => expect(screen.getByText('Invented A')).toBeInTheDocument());
  expect(screen.queryByRole('button', { name: KEEP })).toBeNull();
});
