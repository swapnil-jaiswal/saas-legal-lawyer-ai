// The damaged drafts named beside a backup belong to the account that made the file: an account change clears the list
// so the next account's backup screen never carries the previous account's count or titles. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import type { ApprovalStore } from './approval';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';
import type { BackupPanelProps } from '../contract';

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn((payload, password, opts) =>
      actual.encryptBackup(payload, password, opts ?? { iterations: 1000 })),
  };
});

vi.mock('../features/backup/BackupPanel', () => ({
  BackupPanel: (props: BackupPanelProps) => (
    <div>
      <button type="button" onClick={() => { void props.onExport('correct horse 1'); }}>stub export</button>
      <span data-testid="unreadable-count">{String(props.unreadableInFile)}</span>
      <span data-testid="unreadable-titles">{(props.unreadableTitles ?? []).join('|')}</span>
    </div>
  ),
}));

const approvalStore = (): ApprovalStore => createApprovalStore({
  getItem: () => '1',
  setItem: () => undefined,
  removeItem: () => undefined,
});

const DAMAGED = { key: 'unreadable:x', title: 'Invented damaged', updatedAt: null, record: {} };

const storeWith = (unreadable?: unknown[]) => {
  const fake = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
  if (unreadable !== undefined) Object.assign(fake.store, { unreadable: vi.fn(async () => unreadable) });
  return fake;
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe('the damaged drafts named on the backup screen', () => {
  it('are cleared when the account changes', async () => {
    const a = storeWith([DAMAGED]);
    const b = storeWith();
    const auth = fakeAuth(sessionA);
    const sync = fakeStartSync();
    render(
      <App
        auth={auth.auth}
        relay={fakeRelay({ ok: true, data: meOk })}
        openStore={async (key) => (key === sessionA.sub ? a.store : b.store)}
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
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'stub export' }));
    await vi.waitFor(() => expect(screen.getByTestId('unreadable-count')).toHaveTextContent('1'));
    expect(screen.getByTestId('unreadable-titles')).toHaveTextContent('Invented damaged');

    auth.emit(sessionB);
    await vi.waitFor(() => expect(screen.getByTestId('unreadable-count')).toHaveTextContent('0'));
    expect(screen.getByTestId('unreadable-titles')).toHaveTextContent('');
  });
});
