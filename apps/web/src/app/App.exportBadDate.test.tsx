// Exporting a backup when one draft on this device holds a date with a five-digit year: the file is still made, that
// one date is left out of it with a note naming the draft, every other date and field stays, and the draft on this
// device keeps its stored value. Made-up names only; the password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup } from '@arzi/core/backup';
import type { BackupFileV1, DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'correct ' + 'horse 1';
let exportedBlob: Blob | null = null;

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn((payload, password, opts) =>
      actual.encryptBackup(payload, password, opts ?? { iterations: 1000 })),
  };
});

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };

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

const exportBackup = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
  await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
  await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
  await screen.findByText('Your backup is ready.');
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  exportedBlob = null;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    exportedBlob = blob;
    return 'blob:fake';
  });
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  window.localStorage.clear();
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
  vi.clearAllMocks();
});

describe('exporting a backup with a bad date in the store', () => {
  it('leaves that one date out of the file with a note and keeps the good draft intact', async () => {
    const bad = record({
      id: 'd-bad', title: 'Invented bad date draft', dueDate: '20266-01-05' as never, nextDate: '2027-01-05',
      createdAt: NOW, updatedAt: NOW,
    });
    const good = record({ id: 'd-good', title: 'Invented good draft', dueDate: '2026-12-20', createdAt: NOW, updatedAt: NOW });
    const fake = fakeStore([bad, good]);
    renderApp(fake.store);

    await exportBackup();

    expect(exportedBlob).not.toBeNull();
    const file = JSON.parse(await exportedBlob!.text()) as BackupFileV1;
    const payload = await decryptBackup(file, PASSWORD);
    const byId = new Map(payload.drafts.map((d: DraftRecord) => [d.meta.id, d]));
    expect(byId.get('d-bad')?.meta.dueDate).toBeNull();
    expect(byId.get('d-bad')?.meta.nextDate).toBe('2027-01-05');
    expect(byId.get('d-good')?.meta.dueDate).toBe('2026-12-20');
    expect(JSON.stringify(payload)).not.toContain('20266');

    // The note names the draft whose date was left out, and the draft on this device is unchanged.
    expect(screen.getByText(/was left out of the backup file/)).toHaveTextContent('Invented bad date draft');
    expect(fake.rows.get('d-bad')?.meta.dueDate).toBe('20266-01-05');
  });

  it('exports an old draft with no dueDate or nextDate key, writing both as null with a note naming it', async () => {
    const old = record({ id: 'd-old', title: 'Invented keyless draft', createdAt: NOW, updatedAt: NOW });
    const meta = old.meta as unknown as Record<string, unknown>;
    delete meta.dueDate;
    delete meta.nextDate;
    const fake = fakeStore([old]);
    renderApp(fake.store);

    await exportBackup();

    expect(exportedBlob).not.toBeNull();
    const file = JSON.parse(await exportedBlob!.text()) as BackupFileV1;
    const payload = await decryptBackup(file, PASSWORD);
    const saved = payload.drafts.find((d: DraftRecord) => d.meta.id === 'd-old');
    expect(saved?.meta.dueDate).toBeNull();
    expect(saved?.meta.nextDate).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(saved?.meta, 'dueDate')).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(saved?.meta, 'nextDate')).toBe(true);
    expect(screen.getByText(/was left out of the backup file/)).toHaveTextContent('Invented keyless draft');
    expect(Object.prototype.hasOwnProperty.call(fake.rows.get('d-old')?.meta, 'dueDate')).toBe(false);
  });

  it('says nothing about dates when every stored date is real', async () => {
    const good = record({ id: 'd-good', title: 'Invented good draft', dueDate: '2026-12-20', createdAt: NOW, updatedAt: NOW });
    renderApp(fakeStore([good]).store);

    await exportBackup();

    expect(screen.queryByText(/was left out of the backup file/)).toBeNull();
  });
});
