// Review finding (Opus #3, Sol #13): an import applies the defect checks in the file only after every draft was
// restored for the account that is still open. A failed restore leaves this device's own checks as they are.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encryptBackup } from '@arzi/core/backup';
import { emptyCase } from '@arzi/core/caseEntries';
import { translate } from '@arzi/core/i18n';
import type { BackupPayload } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { ComponentProps } from 'react';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { readReportOrder } from '../features/settings/reportOrderStore';
import { addOwnCheck, emptyDefectSettings } from '@arzi/core/defectSettings';
import { getDefectSettings, resetDefectSettingsCache, saveDefectSettings } from '../lib/defectSettingsStore';

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn((payload, password, opts) =>
      actual.encryptBackup(payload, password, opts ?? { iterations: 1000 })),
  };
});

const PASSWORD = 'invented-pass';
const PREFERRED = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC'] as const;
const ON_DEVICE = addOwnCheck(emptyDefectSettings(), { id: 'dev-1', title: 'Invented device check', description: 'Kept on this device.' });
const IN_FILE = addOwnCheck(emptyDefectSettings(), { id: 'file-1', title: 'Invented file check', description: 'Came with the file.' });

const approvalStore = (): ApprovalStore => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (store = fakeStore().store, extra: Partial<ComponentProps<typeof App>> = {}) => {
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
      {...extra}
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

const goToBackup = async (lang: 'en' | 'hi'): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: translate(lang, 'nav.backup') }));
};

const importBackup = async (payload: BackupPayload, lang: 'en' | 'hi' = 'en'): Promise<void> => {
  const word = (key: string): string => translate(lang, key);
  const backup = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  await goToBackup(lang);
  await userEvent.upload(await screen.findByLabelText(word('backup.file_label')),
    new File([JSON.stringify(backup)], 'arzi.backup.json'));
  await userEvent.type(screen.getByLabelText(word('backup.import_password_label')), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: word('backup.import_button') }));
  await userEvent.click(await screen.findByRole('button', { name: word('backup.import_yes') }));
  await vi.waitFor(() => expect(screen.getByLabelText(word('backup.import_password_label'))).toHaveValue(''));
};

beforeEach(() => {
  window.localStorage.clear();
  resetDefectSettingsCache();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
  resetDefectSettingsCache();
  vi.clearAllMocks();
});

describe('defect checks in backup files', () => {
  it('applies the defect checks of the file after a complete restore', async () => {
    saveDefectSettings(ON_DEVICE);
    renderApp();
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [], defectChecks: IN_FILE });
    await vi.waitFor(() => expect(getDefectSettings()).toEqual(IN_FILE));
    expect(await screen.findByText('Your registry defect checks were taken from the backup.')).toBeVisible();
  });

  it('says nothing about settings when the file holds the same ones', async () => {
    saveDefectSettings(ON_DEVICE);
    renderApp();
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [], defectChecks: ON_DEVICE });
    expect(await screen.findByText('Imported 0 drafts.')).toBeVisible();
    expect(screen.queryByText('Your registry defect checks were taken from the backup.')).toBeNull();
  });

  it('leaves this device\'s defect checks untouched when the draft restore fails', async () => {
    saveDefectSettings(ON_DEVICE);
    const fake = fakeStore([record({ id: 'd1' })]);
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    renderApp(fake.store);
    await importBackup({
      schemaVersion: 1,
      exportedAt: NOW,
      drafts: [record({ id: 'd2', title: 'Invented backup draft' })],
      defectChecks: IN_FILE,
      settings: { reportOrder: [...PREFERRED] },
    });
    await vi.waitFor(() => expect(fake.store.replaceIf).toHaveBeenCalled());
    expect(getDefectSettings()).toEqual(ON_DEVICE);
    expect(readReportOrder()).not.toEqual([...PREFERRED]);
  });

  it('says it wholly in Hindi on a Hindi screen when the case registers could not be restored', async () => {
    window.localStorage.setItem('arzi.uiLang', 'hi');
    saveDefectSettings(ON_DEVICE);
    renderApp(undefined, { caseRegister: { openStore: async () => { throw new Error('invented store failure'); } } });
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [], defectChecks: IN_FILE, 
      cases: [emptyCase('c1', 'Invented case', { at: NOW, device: DEVICE, newId: () => 'n1' })] }, 'hi');
    const line = await screen.findByText(/रजिस्ट्री दोषों की जाँचें बैकअप से ली गईं/);
    expect(line.textContent).not.toMatch(/The backup was restored/);
  });

  it('leaves this device\'s defect checks untouched when an older backup has none', async () => {
    saveDefectSettings(ON_DEVICE);
    renderApp();
    await importBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [] });
    expect(getDefectSettings()).toEqual(ON_DEVICE);
  });
});
