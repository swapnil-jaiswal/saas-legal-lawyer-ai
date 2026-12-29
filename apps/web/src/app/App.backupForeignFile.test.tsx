// A foreign file keeps its own message, while a real backup cut off or damaged says so in words:
// damaged or incomplete, drafts on this device unchanged, try another copy. Made-up data only.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encryptBackup } from '@arzi/core/backup';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

const PASSWORD = 'invented-pass';

const approvalStore = (): ApprovalStore => {
  const allowed = new Map([[sessionA.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = () => {
  const sync = fakeStartSync();
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fakeStore().store}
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
};

const importText = async (contents: string): Promise<HTMLElement> => {
  renderApp();
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
  await userEvent.upload(await screen.findByLabelText('Backup file'), new File([contents], 'invented-file.json'));
  await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
  return screen.findByRole('alert');
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
});

const realBackupText = async (): Promise<string> => {
  const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [] }, PASSWORD, { iterations: 1000 });
  return JSON.stringify(file);
};

describe('a foreign, cut-short or damaged JSON file on the backup screen', () => {
  it('names a foreign file as not an Arzi backup, not as a password to check', async () => {
    const alert = await importText('invented words, not a backup');
    expect(alert).toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });

  it('names a real backup cut in half as damaged or incomplete, saying the drafts here are unchanged', async () => {
    const whole = await realBackupText();
    const alert = await importText(whole.slice(0, Math.floor(whole.length / 2)));
    expect(alert).toHaveTextContent(/damaged or incomplete/i);
    expect(alert).toHaveTextContent(/drafts on this device are unchanged/i);
    expect(alert).toHaveTextContent(/try another copy/i);
    expect(alert).not.toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });

  it('names a file with a valid start and broken JSON as damaged or incomplete, not as not a backup', async () => {
    const alert = await importText('{"format":"arzi-backup","version":1,"kdf":{"name":"PBKDF2"');
    expect(alert).toHaveTextContent(/damaged or incomplete/i);
    expect(alert).toHaveTextContent(/drafts on this device are unchanged/i);
    expect(alert).toHaveTextContent(/try another copy/i);
    expect(alert).not.toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });

  it('names a backup whose inside is damaged as damaged or incomplete, not as not a backup', async () => {
    const damaged = JSON.stringify({
      format: 'arzi-backup', version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1000, salt: 'not base64!!' },
      cipher: { name: 'AES-GCM', iv: 'AAAA' }, data: 'AAAA',
    });
    const alert = await importText(damaged);
    expect(alert).toHaveTextContent(/damaged or incomplete/i);
    expect(alert).toHaveTextContent(/drafts on this device are unchanged/i);
    expect(alert).toHaveTextContent(/try another copy/i);
    expect(alert).not.toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });
});
