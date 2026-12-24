// A file that is not JSON at all (a foreign file, or one cut short before its JSON closed) is named as not an Arzi
// backup, not sent back to the password. Made-up data only; the password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

describe('a foreign or cut-short JSON file on the backup screen', () => {
  it('names a foreign file as not an Arzi backup, not as a password to check', async () => {
    const alert = await importText('invented words, not a backup');
    expect(alert).toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });

  it('names a file cut short inside its JSON as not an Arzi backup, not as a password to check', async () => {
    const alert = await importText('{"format":"arzi-backup","version":1');
    expect(alert).toHaveTextContent(/not an Arzi backup/i);
    expect(alert).not.toHaveTextContent(/password/i);
  });
});
