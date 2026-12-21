// Backup export and import carry the report order, and an import applies it only after a complete restore for the
// account that is still open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type { BackupPayload } from '@arzi/core/types';
import type { CitationReport } from '@arzi/core/citations';
import { REPORT_ORDER_DEFAULT } from '@arzi/core/reportOrder';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { readReportOrder, REPORT_ORDER_STORAGE_KEY } from '../features/settings/reportOrderStore';

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn((payload, password, opts) =>
      actual.encryptBackup(payload, password, opts ?? { iterations: 1000 })),
  };
});

const PASSWORD = 'invented-pass';
const PREFERRED: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC'];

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

const goToBackup = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
};

const importBackup = async (payload: BackupPayload): Promise<void> => {
  const backup = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  await goToBackup();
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

describe('report order in backup files', () => {
  it('exports the report order saved on this device', async () => {
    window.localStorage.setItem(REPORT_ORDER_STORAGE_KEY, JSON.stringify(PREFERRED));
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    renderApp();
    await goToBackup();
    await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    const payload = await decryptBackup(JSON.parse(await (created[0] as Blob).text()), PASSWORD);
    expect(payload.settings?.reportOrder).toEqual(PREFERRED);
  });

  it('restores the report order from an imported backup', async () => {
    renderApp();
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [], settings: { reportOrder: PREFERRED } });
    expect(readReportOrder()).toEqual(PREFERRED);
    expect(JSON.parse(window.localStorage.getItem(REPORT_ORDER_STORAGE_KEY) ?? 'null')).toEqual(PREFERRED);
  });

  it('leaves the current order untouched when an older backup has no settings', async () => {
    window.localStorage.setItem(REPORT_ORDER_STORAGE_KEY, JSON.stringify(PREFERRED));
    renderApp();
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [] });
    expect(readReportOrder()).toEqual(PREFERRED);
  });

  it('leaves the current order untouched when the draft restore fails', async () => {
    const fake = fakeStore([record({ id: 'd1' })]);
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    renderApp(fake.store);
    await importBackup({
      schemaVersion: 1,
      exportedAt: NOW,
      drafts: [record({ id: 'd2', title: 'Invented backup draft' })],
      settings: { reportOrder: PREFERRED },
    });
    await vi.waitFor(() => expect(fake.store.replaceIf).toHaveBeenCalled());
    expect(readReportOrder()).toEqual([...REPORT_ORDER_DEFAULT]);
  });
});
