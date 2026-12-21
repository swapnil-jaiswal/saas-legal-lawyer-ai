// Importing a real backup file holding an old draft with no paperSize through the App: the draft is restored on A4
// and the backup screen shows the note naming it. Made-up names only; the password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encryptBackup } from '@arzi/core/backup';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'correct ' + 'horse 1';

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn((payload, password, opts) =>
      actual.encryptBackup(payload, password, opts ?? { iterations: 1000 })),
  };
});

const approvalStore = (): ApprovalStore => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (store = fakeStore().store) => {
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
  return { store };
};

const paperless = (id: string, title: string): DraftRecord => {
  const one = record({ id, title, createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 1 }, revision: 1 });
  delete (one.meta as unknown as Record<string, unknown>).paperSize;
  return one;
};

const importBackup = async (payload: BackupPayload): Promise<void> => {
  const backup = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
  await userEvent.upload(await screen.findByLabelText('Backup file'),
    new File([JSON.stringify(backup)], 'arzi.backup.json'));
  await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
  await vi.waitFor(() => expect(screen.getByLabelText('Backup password')).toHaveValue(''));
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe('restoring an old paperless draft through the backup screen', () => {
  it('restores it on A4 and shows the note naming it and where to change the size', async () => {
    const fake = fakeStore();
    renderApp(fake.store);
    const old = paperless('d-old', 'Invented old petition');
    const stay = record({ id: 'd-stay', title: 'Invented old stay', createdAt: NOW, updatedAt: NOW });
    stay.meta = { ...stay.meta, paperSize: 'legal' };

    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [old, stay] });

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Invented old petition');
    expect(status).toHaveTextContent('A4');
    expect(status).toHaveTextContent('Check and download');
    expect(status).toHaveTextContent(/change/i);
    expect(status).not.toHaveTextContent('{titles}');

    expect(fake.rows.get('d-old')?.meta.paperSize).toBe('A4');
    expect(fake.rows.get('d-stay')?.meta.paperSize).toBe('legal');
    // The original record handed to the backup was not mutated.
    expect(old.meta).not.toHaveProperty('paperSize');
  });
});
