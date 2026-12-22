// A backup that deletes a draft this device still shows: the Backup panel names the removed draft in its import result,
// in the warning style, and the draft is gone from the device as sync would make it. Made-up names only; the password
// is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encryptBackup } from '@arzi/core/backup';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'correct ' + 'horse 1';
const TITLE = 'Invented live petition';

const approvalStore = (): ApprovalStore => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (store: ReturnType<typeof fakeStore>['store']) => {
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

describe('a backup that removes a live draft, through the backup screen', () => {
  it('names the removed draft in the Backup panel result, in the warning style', async () => {
    const live = record({ id: 'd-live', title: TITLE, createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 1 }, revision: 1 });
    const gone = record({ id: 'd-live', title: TITLE, createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 2 }, revision: 2, deleted: true });
    const fake = fakeStore([live]);
    renderApp(fake.store);

    const backup = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [gone] }, PASSWORD, { iterations: 1000 });
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'), new File([JSON.stringify(backup)], 'arzi.backup.json'));
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));

    const status = await screen.findByText(/was removed because the backup holds a later deletion of it/);
    expect(status).toHaveTextContent(`"${TITLE}".`);
    expect(status).toHaveClass('callout--warn');
    expect(status).not.toHaveClass('callout--ok');
    expect(fake.rows.get('d-live')?.meta.deleted).toBe(true);
  });
});
