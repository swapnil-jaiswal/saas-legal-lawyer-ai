// The Order of law reports setting is reachable from the Settings screen, and moving a report there changes the
// citation order shown in the Authorities tab of an open draft at once.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const join = (...parts: (string | number)[]): string => parts.map(String).join(' ');
const scc = join('(2031)', 5, 'SCC', 123);
const online = join(2031, 'SCC', 'OnLine', 'SC', 456);

const approvalStore = () => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = () => {
  const citation = `${scc}; ${online}`;
  const fake = fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition' }, {
    ...emptyMatter(),
    authorities: [{
      source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found', passages: [],
      authority: { id: 'a1', ikDocId: '99', title: 'Quillfeather v. State', citation, court: 'Test Court',
        date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
    }],
  })]);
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
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as typeof fetch,
      }}
    />,
  );
  return fake;
};

const goTo = async (label: 'Drafts' | 'Settings'): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('report order from the Settings screen', () => {
  it('moves a report in Settings and updates the authorities display of the open draft', async () => {
    renderApp();
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented petition' }));
    await screen.findByRole('heading', { level: 1, name: 'Invented petition' });
    await userEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
    const list = await screen.findByRole('list', { name: 'Authorities' });
    expect(within(list).getByText(`${scc}; ${online} · Test Court`)).toBeInTheDocument();

    await goTo('Settings');
    await screen.findByRole('heading', { name: 'Order of law reports' });
    await userEvent.click(screen.getByRole('button', { name: 'Move SCC OnLine up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to the draft' }));

    expect(within(screen.getByRole('list', { name: 'Authorities' }))
      .getByText(`${online}; ${scc} · Test Court`)).toBeInTheDocument();
  });
});
