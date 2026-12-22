// NB-A fixes: an export holds the checked payload (bad dates cleared), Sign out anyway signs out even when the save
// still fails and Go back keeps the draft, and a draft whose record is a tombstone is treated as missing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type { DraftRecord } from '@arzi/core/types';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const PASSWORD = 'invented-pass';
const SIGN_OUT_NOTICE = 'Your last change could not be saved on this device. Go back to keep working, '
  + 'or sign out anyway and lose that change.';
const TITLE = 'Invented bail plea';

const captured = vi.hoisted(() => ({ exports: [] as { drafts: DraftRecord[] }[] }));

vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return {
    ...actual,
    encryptBackup: vi.fn(async (payload, password, opts) => {
      captured.exports.push(payload as { drafts: DraftRecord[] });
      return actual.encryptBackup(payload, password, opts ?? { iterations: 1000 });
    }),
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake = fakeStore([record({ id: 'd1', title: TITLE }, {})])) => {
  const { auth } = fakeAuth(sessionA);
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
  return { fake, auth };
};

const openDraft = async (title = TITLE): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  captured.exports.length = 0;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('NB-A fixes', () => {
  it('exports an old draft without paperSize without adding A4, clears a bad date and names it at export time', async () => {
    const paperless: DraftRecord = record({ id: 'd1', title: 'Invented bad date draft', dueDate: '2026-02-30' }, {});
    delete (paperless.meta as unknown as Record<string, unknown>).paperSize;
    const fake = fakeStore([paperless]);
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    const payload = await decryptBackup(JSON.parse(await (created[0] as Blob).text()), PASSWORD);
    expect(payload.drafts).toHaveLength(1);
    expect(payload.drafts[0]?.meta.dueDate).toBeNull();
    // The payload handed to the cipher keeps the old draft without a paperSize key, so a later import still says A4
    // was used instead of claiming the file chose A4. The cleared date is null in the file itself.
    const raw = captured.exports.at(-1);
    expect(raw?.drafts[0]?.meta.dueDate).toBeNull();
    expect(raw?.drafts[0]?.meta).not.toHaveProperty('paperSize');
    const notice = await screen.findByText(/not a real date/i);
    expect(notice).toHaveTextContent('"Invented bad date draft"');
    // The note says the date was left out of the file and that the draft on this device is unchanged.
    expect(notice).toHaveTextContent(/left out of the backup file/i);
    expect(notice).toHaveTextContent(/draft on this device is unchanged/i);
  }, 20_000);

  it('leaves out a year below 1000 from the file too, names the live draft and skips a tombstone', async () => {
    const old = record({ id: 'd1', title: 'Invented old year draft', dueDate: '0002-12-12' }, {});
    const gone = record({ id: 'd2', title: 'Invented deleted draft', dueDate: '0002-01-01', deleted: true }, {});
    const fake = fakeStore([old, gone]);
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    const payload = await decryptBackup(JSON.parse(await (created[0] as Blob).text()), PASSWORD);
    expect(payload.drafts.map((draft) => draft.meta.dueDate)).toEqual([null, null]);
    const notice = await screen.findByText(/not a real date/i);
    expect(notice).toHaveTextContent('"Invented old year draft"');
    expect(notice).not.toHaveTextContent('Invented deleted draft');
  }, 20_000);

  it('a clean export does not wipe the restore notice left by an import', async () => {
    const bad = record({ id: 'd1', title: 'Invented restored draft', dueDate: '2026-02-30' }, {});
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [bad] }, PASSWORD,
      { iterations: 1000 });
    const fake = fakeStore([]);
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'),
      new File([JSON.stringify(file)], 'arzi.backup.json'));
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
    const restoreNote = await screen.findByText(/was not a real date, so it was cleared/i);
    expect(restoreNote).toHaveTextContent('Invented restored draft');

    // The imported draft now has its bad date cleared, so this export is clean and must leave the notice alone.
    await userEvent.type(screen.getByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    expect(screen.queryByText(/was not a real date, so it was cleared/i)).toBeTruthy();
  }, 20_000);

  it('importing an exported paperless draft still shows the A4 note naming it', async () => {
    const paperless: DraftRecord = record({ id: 'd1', title: 'Invented old petition' }, {});
    delete (paperless.meta as unknown as Record<string, unknown>).paperSize;
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [paperless] }, PASSWORD,
      { iterations: 1000 });
    const fake = fakeStore([]);
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'),
      new File([JSON.stringify(file)], 'arzi.backup.json'));
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Invented old petition');
    expect(status).toHaveTextContent('A4');
  }, 20_000);

  it('Sign out anyway signs out even when the store never recovers', async () => {
    const { fake, auth } = renderApp();
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts' } });
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(auth.signOut).toHaveBeenCalled();
  }, 20_000);

  it('Go back on the sign-out not-saved notice keeps the draft and stays signed in', async () => {
    const { fake, auth } = renderApp();
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented facts' } });
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(SIGN_OUT_NOTICE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(SIGN_OUT_NOTICE)).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  }, 20_000);

  it('treats a record with meta.deleted as missing when a draft is opened', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const realGet = fake.store.get.getMockImplementation()!;
    fake.store.get.mockImplementation(async (id: string) => {
      const row = await realGet(id);
      return row === null ? null : { ...row, meta: { ...row.meta, deleted: true } } as DraftRecord;
    });
    renderApp(fake);
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    expect(await screen.findByText('This draft is no longer here.')).toBeTruthy();
  }, 20_000);
});
