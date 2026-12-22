// NB-A fixes: an export holds the checked payload (bad dates cleared), Sign out anyway signs out even when the save
// still fails and Go back keeps the draft, and a draft whose record is a tombstone is treated as missing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup } from '@arzi/core/backup';
import type { DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'invented-pass';
const SIGN_OUT_NOTICE = 'Your last change could not be saved on this device. Go back to keep working, '
  + 'or sign out anyway and lose that change.';
const TITLE = 'Invented bail plea';

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake = fakeStore([record({ id: 'd1', title: TITLE }, {})])) => {
  const { auth } = fakeAuth(sessionA);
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
        fetchImpl: fakeFetch,
      }}
    />,
  );
  return { fake, auth };
};

const openDraft = async (title = TITLE): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('NB-A fixes', () => {
  it('exports the checked payload so a bad due date is null in the file', async () => {
    const fake = fakeStore([record({ id: 'd1', title: 'Invented bad date draft', dueDate: '2026-02-30' }, {})]);
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    const payload = await decryptBackup(JSON.parse(await (created[0] as Blob).text()), PASSWORD);
    expect(payload.drafts).toHaveLength(1);
    expect(payload.drafts[0]?.meta.dueDate).toBeNull();
  }, 20_000);

  it('Sign out anyway signs out even when the store never recovers', async () => {
    const { fake, auth } = renderApp();
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts' } });
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(auth.signOut).toHaveBeenCalled();
  }, 20_000);

  it('Go back on the sign-out not-saved notice keeps the draft and stays signed in', async () => {
    const { fake, auth } = renderApp();
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts' } });
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  }, 20_000);

  it('treats a record with meta.deleted as missing when a draft is opened', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const realGet = fake.store.get.getMockImplementation()!;
    fake.store.get.mockImplementation(async (id: string) => {
      const row = await realGet(id);
      return row === null ? null : { ...row, meta: { ...row.meta, deleted: true } } as DraftRecord;
    });
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    expect(await screen.findByText('This draft is no longer here.')).toBeTruthy();
  }, 20_000);
});
