// Scan 23 fixes: Sign out saves the open draft before leaving and stays signed in with the not-saved notice when the
// save fails; Delete right after typing is not refused because the save of that typing is this tab's own.
// Everything runs on the real App and the real MatterWorkspace; only the network, Drive, Google sign-in and the clock
// are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';
const TYPED = 'Invented facts typed just before leaving.';
const SAVE_NOTICE = 'Your last change could not be saved on this device. Go back to keep working, or sign out anyway and lose that change.';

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

const renderApp = (fake = fakeStore([record({ id: 'd1', title: TITLE }, {})])) => {
  const { auth, emit } = fakeAuth(sessionA);
  const sync = fakeStartSync();
  render(
    <App
      auth={auth}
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
  return { fake, auth, emit };
};

const openDraft = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: TITLE }));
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

describe('Sign out saves the open draft first', () => {
  it('stays signed in with the notice when the save fails, then signs out with the words stored once recovered', async () => {
    const { fake, auth } = renderApp();
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });

    const real = fake.store.replaceIf.getMockImplementation()!;
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByText(SAVE_NOTICE)).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bare facts')).toBeVisible();

    // The store works again: Sign out anyway saves once more first and signs out with the typed words stored.
    fake.store.replaceIf.mockImplementation(real);
    await userEvent.click(screen.getAllByRole('button', { name: 'Sign out anyway' }).at(-1) as HTMLElement);
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(auth.signOut).toHaveBeenCalled();
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe(TYPED);
  }, 20_000);
});

describe('Delete right after typing', () => {
  it('deletes the open draft on the second press without a refusal', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp(fake);
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });

    const menu = await screen.findByRole('button', { name: 'More' });
    if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this draft' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));

    await waitFor(() => expect(fake.store.remove).toHaveBeenCalled());
    expect(fake.rows.get('d1')?.meta.deleted).toBe(true);
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByText(/then delete again/i)).toBeNull();
  }, 20_000);
});

describe('Delete when another tab has deleted the draft and the words went on in a copy', () => {
  const pressDelete = async (): Promise<void> => {
    const menu = await screen.findByRole('button', { name: 'More' });
    if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this draft' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
  };

  it('opens the copy and asks again, and only then deletes the copy', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp(fake);
    await openDraft();
    const held = fake.rows.get('d1') as DraftRecord;
    fake.rows.set('d1', { ...held, meta: { ...held.meta, deleted: true, versions: { 'dev-other': 9 }, revision: 9 } });
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });
    await waitFor(() => expect(fake.rows.get('new-1')?.body.bareFacts).toBe(TYPED), { timeout: 5_000 });

    await pressDelete();
    expect(await screen.findByText(/Look at the new version, then delete again/)).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText('Bare facts')).toHaveValue(TYPED));
    expect(fake.rows.get('new-1')?.meta.deleted).toBe(false);
    expect(fake.store.remove).not.toHaveBeenCalled();

    await pressDelete();
    await waitFor(() => expect(fake.rows.get('new-1')?.meta.deleted).toBe(true));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
  }, 20_000);
});
