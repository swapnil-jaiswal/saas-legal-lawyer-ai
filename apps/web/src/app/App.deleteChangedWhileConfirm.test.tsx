// Delete confirmation stands for the versions shown when it opened: a draft edited on another device (a Drive read
// arrives while the confirmation is open) is not deleted by the old confirmation; the advocate is told and asked again.
// A draft deleted on another device meanwhile is not treated as deleted by this confirmation either.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';
const CHANGED = 'This draft was changed on another device. Nothing was deleted; look at the version, then delete again.';

const approvals = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const sync = fakeStartSync();
  render(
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
  return { fake, sync };
};

const openDraft = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: TITLE }));
  await screen.findByLabelText('Bare facts');
};

const askDelete = async (): Promise<void> => {
  const menu = await screen.findByRole('button', { name: 'More' });
  if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
  await userEvent.click(await screen.findByRole('button', { name: 'Delete this draft' }));
  expect(screen.getByRole('button', { name: 'Delete draft' })).toBeVisible();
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

describe('Delete confirmation after a Drive read while it was open', () => {
  it('deletes nothing when the draft changed on another device meanwhile, says so, and asks again', async () => {
    const { fake, sync } = renderApp();
    await openDraft();
    await askDelete();
    const held = fake.rows.get('d1') as DraftRecord;
    fake.rows.set('d1', { ...held, meta: { ...held.meta, versions: { [DEVICE]: 1, 'dev-other': 1 } } });
    await act(async () => { sync.last().opts.onSynced(); });
    await waitFor(() => expect(fake.store.list.mock.calls.length).toBeGreaterThanOrEqual(2));

    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));

    expect(await screen.findByText(CHANGED)).toBeVisible();
    expect(fake.rows.get('d1')?.meta.deleted).toBe(false);
    // Asked again: the confirmation is offered afresh for the newer version.
    await askDelete();
  }, 20_000);

  it('does not treat a draft deleted on another device meantime as deleted by this confirmation', async () => {
    const { fake, sync } = renderApp();
    await openDraft();
    await askDelete();
    const held = fake.rows.get('d1') as DraftRecord;
    fake.rows.set('d1', { ...held, meta: { ...held.meta, deleted: true, versions: { [DEVICE]: 1, 'dev-other': 1 } } });
    await act(async () => { sync.last().opts.onSynced(); });
    await waitFor(() => expect(fake.store.list.mock.calls.length).toBeGreaterThanOrEqual(2));

    // The confirmation is gone with the draft: nothing of it can be deleted, and the advocate is told it went.
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();
    expect(await screen.findByText(/deleted in another tab or on another device/i)).toBeVisible();
    expect(fake.store.remove).not.toHaveBeenCalled();
  }, 20_000);
});
