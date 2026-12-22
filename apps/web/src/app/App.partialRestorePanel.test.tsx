// A partial restore through the App: the Backup panel shows the failure next to its import result and the page notice
// still shows as before. Made-up names only; the password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encryptBackup } from '@arzi/core/backup';
import type { DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftStore } from '../contract';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'correct ' + 'horse 1';
const PART = /restored only in part/;

const approvalStore = (): ApprovalStore => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (store: DraftStore) => {
  const sync = fakeStartSync();
  let n = 0;
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${(n += 1)}`}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as typeof fetch,
      }}
    />,
  );
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
});

describe('a partial restore through the backup screen', () => {
  it('shows the failure in the Backup panel as well as on the page', async () => {
    const fake = fakeStore();
    // One draft's write fails, so the restore is only in part.
    const store: DraftStore = {
      ...fake.store,
      replaceIf: async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
        if (id === 'd-bad') throw new Error('invented write failure');
        return fake.store.replaceIf(id, expected, next);
      },
    };
    renderApp(store);
    const good = record({ id: 'd-good', title: 'Invented good petition', createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 1 }, revision: 1 });
    const bad = record({ id: 'd-bad', title: 'Invented bad petition', createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 1 }, revision: 1 });

    const backup = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [good, bad] }, PASSWORD, { iterations: 1000 });
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'), new File([JSON.stringify(backup)], 'arzi.backup.json'));
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(PART);
    const result = screen.getByText(/^Imported 1 draft\./);
    expect(result).toHaveClass('callout--warn');
    expect(result).not.toHaveClass('callout--ok');
    // The page notice is still there, so the same sentence shows twice: once in the panel and once on the page.
    expect(screen.getAllByText(PART)).toHaveLength(2);
    expect(fake.rows.get('d-good')?.meta.deleted).toBe(false);
  });
});
