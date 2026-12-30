// App props (chosen here; App has no contract props). App.tsx exports
//   export function App(p: AppProps)
// with these injected dependencies:
//   interface AppProps {
//     auth: GoogleAuth;          // from createGoogleAuth; App follows auth.onChange for sign-in, sign-out and account changes
//     relay: RelayClient;        // from createRelayClient
//     openStore(accountKey: string): Promise<DraftStore>; // openDraftStore; called after sign-in with session.sub
//     deviceIdFor(accountKey: string, storeIsEmpty: boolean): DeviceId; // getDeviceId(localStorage, sub, crypto.randomUUID,
//                                // storeIsEmpty) from app/deviceId.ts; storeIsEmpty: the opened store holds no record at all
//                                // (tombstones count as records)
//     startSync: StartSync;      // createSyncSession from app/syncSession.ts with Drive, syncDrafts and mergeDrafts bound
//     clientId: string;          // passed to auth.init
//     today(): IsoDate;
//     now(): IsoDateTime;
//     newId(): string;           // ids for new drafts and restore conflict copies
//   }
// Labels chosen for this test: navigation "Main" with items "Due", "Drafts" and "Backup"; header button "Sign out";
// the new-draft form uses "Title", radio "Legal" and button "Create draft"; opening a draft (its title button) shows
// the draft's own page, whose one control is the button "Delete this draft", and the question it asks carries
// "Delete draft". SyncStatus is shown whenever a store is open.
// No store is opened before sign-in; a 503 upstream_unavailable from /v1/me shows a retry message and keeps the session.
// Backup export and import use encryptBackup/decryptBackup from @arzi/core/backup on the open account's store;
// a restored record goes through mergeDrafts and store.replaceIf, never store.put, and its conflict copy is stored.
// store.put creates only (it rejects an existing id): every later change is store.replaceIf with the versions the
// editor loaded; on false App reads the record again and applies the same change to it.
// Deleting is store.remove with the versions the advocate saw; false shows the newer state and asks to delete again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftStore, DriveApi, GoogleAuth, RelayClient, StartSync, SyncDrafts } from '../contract';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createSyncSession } from './syncSession';
import { getDeviceId } from './deviceId';
import { createApprovalStore } from './approval';
import { loadMyDetails, myDetailsKey, saveMyDetails } from '../features/settings/myDetails';
import type { ApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB, settle, trackUnhandled } from './appFakes';

// Every export goes through one spy, so a test can prove that encryption never started.
vi.mock('@arzi/core/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arzi/core/backup')>();
  return { ...actual, encryptBackup: vi.fn(actual.encryptBackup) };
});

/** An approval store over an in-memory key/value map: no test shares a stored approval with another. */
const approvals = (approvedBefore: string[] = []) => {
  const allowed = new Map(approvedBefore.map((key) => [key, '1']));
  const storage = {
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  };
  return { approval: createApprovalStore(storage), allowed };
};

/** A network that answers every call with a refused relay answer: nothing here sends a draft anywhere. */
const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (o: {
  auth: GoogleAuth; relay?: RelayClient; store?: DraftStore; openStore?: (key: string) => Promise<DraftStore>;
  deviceIdFor?: (accountKey: string, storeIsEmpty: boolean) => string; startSync?: StartSync;
  approval?: ApprovalStore;
}) => {
  const store = o.store ?? fakeStore().store;
  const openStore = vi.fn(o.openStore ?? (async (_accountKey: string) => store));
  const deviceIdFor = vi.fn(o.deviceIdFor ?? ((_accountKey: string, _storeIsEmpty: boolean) => DEVICE));
  const sync = fakeStartSync();
  const fresh = approvals();
  const approval = o.approval ?? fresh.approval;
  let n = 0;
  render(
    <App
      auth={o.auth}
      relay={o.relay ?? fakeRelay({ ok: true, data: meOk })}
      openStore={openStore}
      deviceIdFor={deviceIdFor}
      startSync={o.startSync ?? sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${n++}`}
      approval={approval}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
  return { store, openStore, deviceIdFor, sync, approval };
};

const goTo = async (label: 'Dates due' | 'Drafts' | 'Backup') => {
  // The landmark's name reads in the interface language, as every other word of the frame does.
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};


/** Opens the "Dates" fold of the first draft row (decision F-D: the row is read-only until the fold opens). */
const openEditDates = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: 'Dates' }));
};

/** Opens the new-draft form when drafts exist and it is folded behind "+ New draft". */
const openNewDraftForm = async (): Promise<void> => {
  const button = screen.queryByRole('button', { name: '+ New draft' });
  if (button !== null) await userEvent.click(button);
};

/** Opens the "Draft actions" menu of the workspace header so the draft's own controls and Close are in sight. */
const openDraftActions = async (): Promise<void> => {
  // The header is drawn once the workspace has read the draft, so wait for its menu button.
  const menu = await screen.findByRole('button', { name: 'More' });
  if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
};
/** The delete control of the open draft, inside "Draft actions"; opens the menu when it is closed. */
const findDeleteButton = async (): Promise<HTMLElement> => {
  const shown = screen.queryByRole('button', { name: 'Delete this draft' });
  if (shown !== null) return shown;
  await openDraftActions();
  return screen.findByRole('button', { name: 'Delete this draft' });
};
beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('App', () => {
  it('shows the sign-in screen when signed out', async () => {
    const { auth } = fakeAuth(null);
    renderApp({ auth });
    await vi.waitFor(() => expect(auth.renderButton).toHaveBeenCalled());
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('opens no store before sign-in', async () => {
    const { auth } = fakeAuth(null);
    const { openStore, sync } = renderApp({ auth });
    await vi.waitFor(() => expect(auth.renderButton).toHaveBeenCalled());
    expect(openStore).not.toHaveBeenCalled();
    expect(sync.startSync).not.toHaveBeenCalled();
  });

  it('opens the store and device id of the signed-in account', async () => {
    const { openStore, deviceIdFor } = renderApp({ auth: fakeAuth(sessionA).auth });
    await screen.findByRole('navigation', { name: 'Main' });
    await vi.waitFor(() => expect(openStore).toHaveBeenCalledWith('sub-0001'));
    expect(openStore).not.toHaveBeenCalledWith('advocate@example.com');
    await vi.waitFor(() => expect(deviceIdFor).toHaveBeenCalledWith('sub-0001', expect.any(Boolean)));
    expect(deviceIdFor).not.toHaveBeenCalledWith('advocate@example.com', expect.anything());
  });

  it('does not sign out when sign-in keys are unavailable (503)', async () => {
    const { auth } = fakeAuth(sessionA);
    renderApp({ auth, relay: fakeRelay({ ok: false, status: 503, code: 'upstream_unavailable', message: 'Try again shortly' }) });
    await vi.waitFor(() => expect(auth.init).toHaveBeenCalled());
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument());
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('shows the not-allowed screen when /v1/me returns 403', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth, relay: fakeRelay({ ok: false, status: 403, code: 'not_allowed', message: 'Not allowed' }) });
    expect(await screen.findByText(/This account is not on the approved list/)).toBeInTheDocument();
  });

  it('shows the layout, the quiet saved line and due list on open, and the usage meter in Settings', async () => {
    const { store } = fakeStore([record({})]);
    renderApp({ auth: fakeAuth(sessionA).auth, store });
    const navigation = await screen.findByRole('navigation', { name: 'Main' });
    expect(navigation).toBeInTheDocument();
    // Final polish: Due carries one quiet line under the work and no usage words while more than 2 drafts remain.
    expect(await screen.findByRole('link', { name: 'Back up' })).toBeInTheDocument();
    expect(screen.queryByText(/drafts used/)).toBeNull();
    // Review 20: the Continue card shows the newest draft's title too, so the draft's row is found by its button.
    expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);
    await userEvent.click(within(navigation).getByRole('button', { name: 'Settings' }));
    expect(await screen.findByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
  });

  it('says the list is loading while the store is read, and never that there are no drafts', async () => {
    const { store } = fakeStore([record({})]);
    let release: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      release = resolve;
    });
    const list = store.list.getMockImplementation();
    if (!list) throw new Error('fake store has no list');
    store.list.mockImplementation(async () => {
      await late;
      return list();
    });
    renderApp({ auth: fakeAuth(sessionA).auth, store });
    // The store itself answers at once, so the account is open while its list is still being read.
    await vi.waitFor(() => expect(store.list).toHaveBeenCalled());
    expect(await screen.findByText('Loading drafts…')).toBeInTheDocument();
    expect(screen.queryByText('Nothing due')).not.toBeInTheDocument();
    await goTo('Drafts');
    expect(screen.getByText('Loading drafts…')).toBeInTheDocument();
    expect(screen.queryByText('No drafts yet')).not.toBeInTheDocument();

    release();
    expect(await screen.findByText('Invented bail plea')).toBeInTheDocument();
    expect(screen.queryByText('Loading drafts…')).not.toBeInTheDocument();
  });

  it('creates a draft with the chosen paper size and lists it', async () => {
    const { store } = fakeStore();
    const rendered = renderApp({ auth: fakeAuth(sessionA).auth, store });
    // Sync runs under the same device id the account's saves count on.
    await vi.waitFor(() => expect(rendered.sync.started).toHaveLength(1));
    expect(rendered.sync.last().opts.deviceId).toBe(DEVICE);
    await goTo('Drafts');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented appeal');
    // Item 12 of the phone review: "More choices" starts closed, so the paper radio is opened first.
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Legal (F.S.)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await vi.waitFor(() =>
      expect(store.put).toHaveBeenCalledWith(
        expect.objectContaining({
          meta: expect.objectContaining({ title: 'Invented appeal', paperSize: 'legal', versions: { [DEVICE]: 1 }, revision: 1 }),
        }),
      ),
    );
    expect(await screen.findByText('Invented appeal')).toBeInTheDocument();
  });

  it('signs out when /v1/me returns 401', async () => {
    const { auth } = fakeAuth(sessionA);
    renderApp({ auth, relay: fakeRelay({ ok: false, status: 401, code: 'unauthenticated', message: 'Expired' }) });
    await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    await vi.waitFor(() => expect(auth.renderButton).toHaveBeenCalled());
  });

  it('clears My details when /v1/me returns 401', async () => {
    saveMyDetails(sessionA.sub, { name: 'Zorvan Quillfeather', enrolment: '', address: '', place: '',
      phone: '', court: 'Delhi High Court', bench: '' });
    const { auth } = fakeAuth(sessionA);
    renderApp({ auth, relay: fakeRelay({ ok: false, status: 401, code: 'unauthenticated', message: 'Expired' }) });
    await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(window.localStorage.getItem(myDetailsKey(sessionA.sub))).toBeNull();
    expect(loadMyDetails(sessionA.sub).name).toBe('');
  });

  describe('editing drafts', () => {
    const bumped = { versions: { [DEVICE]: 2 }, revision: 2, updatedAt: NOW };

    it.each([
      ['status', async () => userEvent.selectOptions(screen.getByLabelText('Status'), 'filed')],
      ['due date', async () => fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-20' } })],
      ['note', async () => userEvent.type(screen.getByLabelText('Note'), 'x')],
      ['urgent', async () => userEvent.click(screen.getByLabelText('Urgent'))],
      ['next date', async () => fireEvent.change(screen.getByLabelText('Next date'), { target: { value: '2026-12-21' } })],
    ])('bumps the version on this device when the %s changes', async (_field, edit) => {
      const { store, rows } = fakeStore([record({})]);
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await openEditDates();
      await edit();
      await vi.waitFor(() => expect(rows.get('d1')?.meta).toMatchObject(bumped));
      // Every change after creation goes through replaceIf with the versions the editor loaded, never put.
      expect(store.put).not.toHaveBeenCalled();
      expect(store.replaceIf).toHaveBeenCalledWith('d1', { [DEVICE]: 1 }, expect.anything());
    });

    it('applies an edit that meets a changed record to the fresh record instead of losing either', async () => {
      const { store, rows } = fakeStore([record({})]);
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await openEditDates();
      // Another tab or a sync changes d1 after App loaded it; App's list still shows the old record.
      const fresh = record({ title: 'Invented synced title', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2,
        updatedAt: '2026-12-11T10:00:00.000Z' });
      rows.set('d1', fresh);
      await userEvent.selectOptions(screen.getByLabelText('Status'), 'filed');
      await vi.waitFor(() =>
        expect(rows.get('d1')?.meta).toMatchObject({
          status: 'filed',
          title: 'Invented synced title',
          versions: { [DEVICE]: 2, 'device-other': 1 },
          revision: 3,
        }),
      );
      // The stale write was refused, then the edit was applied to the record read again.
      const results = await Promise.all(store.replaceIf.mock.results.map((r) => r.value as Promise<boolean>));
      expect(results).toContain(false);
      expect(store.put).not.toHaveBeenCalled();
    });

    it('deletes a draft as a tombstone bumped on this device', async () => {
      const { store, rows } = fakeStore([record({})]);
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
      // One press asks the question; the delete is the second press.
      await userEvent.click(await findDeleteButton());
      await userEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
      await vi.waitFor(() => expect(store.remove).toHaveBeenCalledWith('d1', { [DEVICE]: 1 }, DEVICE, NOW));
      await expect(store.remove.mock.results[0]?.value).resolves.toBe(true);
      expect(rows.get('d1')?.meta).toMatchObject({ deleted: true, versions: { [DEVICE]: 2 } });
      // A deleted draft leaves the drafts view, which is where the advocate lands.
      await goTo('Drafts');
      await vi.waitFor(() => expect(screen.queryByText('Invented bail plea')).not.toBeInTheDocument());
    });
  });

  describe('backup', () => {
    const password = 'invented-pass'; // at least 10 characters, invented

    it("exports every draft of the signed-in account's store", async () => {
      const { store } = fakeStore([record({})]);
      const created: Blob[] = [];
      URL.createObjectURL = vi.fn((b: Blob) => {
        created.push(b);
        return 'blob:test';
      });
      URL.revokeObjectURL = vi.fn();
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Backup');
      await userEvent.type(await screen.findByLabelText('Password'), password);
      await userEvent.type(screen.getByLabelText('Confirm password'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
      await vi.waitFor(() => expect(store.all).toHaveBeenCalled());
      await vi.waitFor(() => expect(created).toHaveLength(1));
      const payload = await decryptBackup(JSON.parse(await (created[0] as Blob).text()), password);
      expect(payload.drafts.map((d) => d.meta.id)).toEqual(['d1']);
    });

    it('restores through mergeDrafts and replaceIf, keeping newer and different local drafts', async () => {
      // d1: this device has a newer save than the backup. d2: both sides saved concurrently.
      const { store, rows } = fakeStore([
        record({ id: 'd1', title: 'Invented local newer', versions: { [DEVICE]: 3 }, revision: 3 }),
        record({ id: 'd2', title: 'Invented local edit', versions: { [DEVICE]: 2 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z' }),
      ]);
      const backup = await encryptBackup(
        {
          schemaVersion: 1,
          exportedAt: NOW,
          drafts: [
            record({ id: 'd1', title: 'Invented backup older', versions: { [DEVICE]: 1 }, revision: 1 }),
            record({ id: 'd2', title: 'Invented backup edit', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2 }),
          ],
        },
        password,
        { iterations: 1000 },
      );
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Backup');
      await userEvent.upload(await screen.findByLabelText('Backup file'), new File([JSON.stringify(backup)], 'arzi.backup.json'));
      await userEvent.type(screen.getByLabelText('Backup password'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
      await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
      await vi.waitFor(() => expect(store.replaceIf).toHaveBeenCalled());
      await vi.waitFor(() => {
        const copy = [...rows.values()].find((r) => !['d1', 'd2'].includes(r.meta.id));
        expect(copy?.meta.title).toMatch(/^Invented backup edit/);
      });
      expect(store.put).not.toHaveBeenCalled();
      expect(rows.get('d1')?.meta.title).toBe('Invented local newer');
      expect(rows.get('d2')?.meta.title).toBe('Invented local edit');
      expect(rows.size).toBe(3);
    });
  });

  describe('sync and account changes', () => {
    it('shows SyncStatus and asks for Drive only after the advocate clicks', async () => {
      const { sync } = renderApp({ auth: fakeAuth(sessionA).auth });
      const connect = await screen.findByRole('button', { name: 'Connect Google Drive' });
      await vi.waitFor(() => expect(sync.startSync).toHaveBeenCalledTimes(1));
      expect(sync.last().opts.email).toBe('advocate@example.com');
      expect(sync.last().session.connect).not.toHaveBeenCalled();
      await userEvent.click(connect);
      expect(sync.last().session.connect).toHaveBeenCalledTimes(1);
    });

    it('shows sync progress and reloads the list after a sync', async () => {
      const { store, rows } = fakeStore([]);
      const { sync } = renderApp({ auth: fakeAuth(sessionA).auth, store });
      await screen.findByRole('button', { name: 'Connect Google Drive' });
      sync.last().opts.onChange({ state: 'idle', lastSyncedAt: null, message: null });
      await userEvent.click(await screen.findByRole('button', { name: 'Sync now' }));
      expect(sync.last().session.syncNow).toHaveBeenCalled();
      rows.set('d7', record({ id: 'd7', title: 'Invented synced draft' }));
      sync.last().opts.onSynced();
      expect(await screen.findByText('Invented synced draft', { selector: 'button' })).toBeInTheDocument();
    });

    it('shows the refusal message when Drive belongs to another account', async () => {
      const { sync } = renderApp({ auth: fakeAuth(sessionA).auth });
      await screen.findByRole('button', { name: 'Connect Google Drive' });
      sync.last().opts.onChange({ state: 'not_connected', lastSyncedAt: null, message: 'Google Drive is signed in with a different account.' });
      expect(await screen.findByText(/different account/)).toBeInTheDocument();
    });

    it('signing out closes the drafts and stops the sync', async () => {
      const { auth } = fakeAuth(sessionA);
      const { store } = fakeStore([record({})]);
      const { sync } = renderApp({ auth, store });
      await screen.findByText('Invented bail plea', { selector: 'button' });
      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(auth.signOut).toHaveBeenCalled();
      await vi.waitFor(() => expect(screen.queryByText('Invented bail plea')).not.toBeInTheDocument());
      expect(sync.last().session.stop).toHaveBeenCalled();
      expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    });

    it("never shows the first account's drafts after a switch, even when its store answers late", async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const a = fakeStore([record({ id: 'a1', title: 'Invented first account draft' })]).store;
      const b = fakeStore([record({ id: 'b1', title: 'Invented second account draft' })]).store;
      let releaseA: () => void = () => undefined;
      const aLate = new Promise<void>((r) => { releaseA = r; });
      const openStore = async (key: string) => {
        if (key === 'sub-0001') {
          await aLate;
          return a;
        }
        return b;
      };
      renderApp({ auth, openStore });
      await screen.findByRole('navigation', { name: 'Main' });
      emit(sessionB);
      expect(await screen.findByText('Invented second account draft', { selector: 'button' })).toBeInTheDocument();
      releaseA();
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByText('Invented first account draft')).not.toBeInTheDocument();
      expect(screen.getByText('Invented second account draft', { selector: 'button' })).toBeInTheDocument();
    });

    it("writes to the account that is signed in, not to one left while its store was being read", async () => {
      const { auth, emit } = fakeAuth(sessionA);
      // A third account on the same browser; only the sub differs.
      const sessionC = { ...sessionA, idToken: 'fake-id-token-c', sub: 'sub-0003' };
      const a = fakeStore([record({ id: 'a1', title: 'Invented first account draft' })]);
      const b = fakeStore([record({ id: 'b1', title: 'Invented second account draft' })]);
      const c = fakeStore();
      // B's store opens at once but its first read answers late, after the advocate has left B.
      let releaseB: () => void = () => undefined;
      const bLate = new Promise<void>((resolve) => {
        releaseB = resolve;
      });
      const bAll = b.store.all.getMockImplementation();
      if (!bAll) throw new Error('fake store has no all');
      b.store.all.mockImplementation(async () => {
        await bLate;
        return bAll();
      });
      const stores: Record<string, DraftStore> = { 'sub-0001': a.store, 'sub-0002': b.store, 'sub-0003': c.store };
      renderApp({ auth, openStore: async (key) => stores[key] as DraftStore });
      await goTo('Drafts');
      await screen.findByText('Invented first account draft');

      emit(sessionB);
      await vi.waitFor(() => expect(b.store.all).toHaveBeenCalled());
      emit(sessionC);
      // C's own list is read and shown before B's read answers.
      await vi.waitFor(() => expect(c.store.list).toHaveBeenCalled());
      // An empty list shows the New draft form at once as the screen itself: no dialog and no Cancel.
      expect(await screen.findByRole('textbox', { name: 'Case title' })).toBeVisible();
      expect(screen.queryByRole('dialog', { name: 'New draft' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
      expect(screen.queryByText('Invented first account draft')).not.toBeInTheDocument();

      // B's read of its store answers now, long after the advocate left B.
      releaseB();
      await settle();

      await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented draft for the third account');
      await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await vi.waitFor(() => expect(c.store.put).toHaveBeenCalledTimes(1));
      expect(b.store.put).not.toHaveBeenCalled();
      expect(a.store.put).not.toHaveBeenCalled();
      expect(screen.queryByText('Invented second account draft')).not.toBeInTheDocument();
      expect(await screen.findByText('Invented draft for the third account')).toBeInTheDocument();
    });

    it("stops the first account's sync when the account changes", async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const a = fakeStore([record({ id: 'a1', title: 'Invented first account draft' })]).store;
      const b = fakeStore([]).store;
      const { sync } = renderApp({ auth, openStore: async (key) => (key === 'sub-0001' ? a : b) });
      await screen.findByText('Invented first account draft', { selector: 'button' });
      const first = sync.last();
      emit(sessionB);
      await vi.waitFor(() => expect(first.session.stop).toHaveBeenCalled());
      await vi.waitFor(() => expect(sync.started).toHaveLength(2));
      expect(sync.last().opts.store).toBe(b);
      await vi.waitFor(() => expect(screen.queryByText('Invented first account draft')).not.toBeInTheDocument());
    });
  });

  // Third round: the relay approves an account before its drafts are opened, and an
  // account approved before on this device opens without waiting for the network.
  describe('approval before the workspace', () => {
    const health = vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } }));
    const deferred = () => {
      let release: () => void = () => undefined;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { promise, release };
    };

    it('shows nothing of a new account until the relay approves it, and opens the store only then', async () => {
      const { auth } = fakeAuth(sessionA);
      const gate = deferred();
      const me = vi.fn<RelayClient['me']>(async () => {
        await gate.promise;
        return { ok: true, data: meOk };
      });
      const { openStore } = renderApp({ auth, relay: { health, me } });

      expect(await screen.findByText('Checking your account…')).toBeInTheDocument();
      await settle();
      // The store of an account that is not yet approved is never opened.
      expect(openStore).not.toHaveBeenCalled();
      expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();

      gate.release();
      expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
      await vi.waitFor(() => expect(openStore).toHaveBeenCalledWith('sub-0001'));
    });

    it('opens at once for an account approved before on this device, also offline, and checks it in the background', async () => {
      const { store } = fakeStore([record({})]);
      const me = vi.fn<RelayClient['me']>(async () => {
        throw new Error('invented network failure');
      });
      const { approval } = approvals(['arzi-approved:sub-0001']);
      renderApp({ auth: fakeAuth(sessionA).auth, store, relay: { health, me }, approval });

      // The drafts are on screen before any answer from the relay, and the flag carries no address.
      expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
      expect(screen.queryByText('Checking your account…')).not.toBeInTheDocument();
      await vi.waitFor(() => expect(me).toHaveBeenCalled());
      await settle();
      // The relay could not be reached: the account approved here stays open.
      expect(screen.getByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
    });

    it('closes the workspace, the store and the sync session and forgets the flag when the relay refuses the account', async () => {
      const { auth } = fakeAuth(sessionA);
      const { store, rows } = fakeStore([record({})]);
      const { approval, allowed } = approvals(['arzi-approved:sub-0001']);
      const refusal = deferred();
      const me = vi.fn<RelayClient['me']>(async () => {
        await refusal.promise;
        return { ok: false, status: 403, code: 'not_allowed', message: 'Not allowed' };
      });
      const { sync } = renderApp({ auth, store, relay: { health, me }, approval });

      // Approved before on this device, so the drafts are open while the check runs.
      expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
      await vi.waitFor(() => expect(me).toHaveBeenCalled());

      refusal.release();
      expect(await screen.findByText(/This account is not on the approved list/)).toBeInTheDocument();
      await vi.waitFor(() => expect(sync.last().session.stop).toHaveBeenCalled());
      expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
      expect(allowed.size).toBe(0);
      // Nothing of the account's drafts is deleted.
      await settle();
      expect(store.remove).not.toHaveBeenCalled();
      expect(rows.get('d1')?.meta.deleted).toBe(false);
    });

    it('says the account could not be checked, with Try again, when the relay cannot be reached and the account was never approved here', async () => {
      const { auth } = fakeAuth(sessionA);
      let unreachable = true;
      const me = vi.fn<RelayClient['me']>(async () =>
        unreachable
          ? { ok: false, status: 503, code: 'network', message: 'Try again shortly' }
          : { ok: true, data: meOk },
      );
      const { openStore } = renderApp({ auth, relay: { health, me } });

      expect(await screen.findByText(/could not be checked/i)).toBeInTheDocument();
      expect(openStore).not.toHaveBeenCalled();

      unreachable = false;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.waitFor(() => expect(openStore).toHaveBeenCalledWith('sub-0001'));
      expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    });

    it('keeps the open draft and its typed words when Try again is pressed on the usage notice', async () => {
      const { auth } = fakeAuth(sessionA);
      const typed = 'Invented facts typed before the notice.';
      let reachable = true;
      const me = vi.fn<RelayClient['me']>(async () =>
        reachable
          ? { ok: true, data: meOk }
          : { ok: false, status: 503, code: 'network', message: 'Try again shortly' },
      );
      const { store } = fakeStore([record({})]);
      const { openStore } = renderApp({ auth, store, relay: { health, me } });
      await screen.findByRole('navigation', { name: 'Main' });
      await goTo('Drafts');
      await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
      const facts = await screen.findByLabelText('Bare facts');
      fireEvent.change(facts, { target: { value: typed } });
      await vi.waitFor(() => expect(me).toHaveBeenCalledTimes(1));
      expect(openStore).toHaveBeenCalledTimes(1);

      // Away for more than five minutes, then back with no connection: /v1/me fails and shows the usage notice.
      reachable = false;
      const realNow = Date.now();
      const clock = vi.spyOn(Date, 'now');
      const visibility = vi.spyOn(document, 'visibilityState', 'get');
      try {
        visibility.mockReturnValue('hidden');
        clock.mockReturnValue(realNow);
        act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
        visibility.mockReturnValue('visible');
        clock.mockReturnValue(realNow + 6 * 60_000);
        act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
      } finally {
        clock.mockRestore();
        visibility.mockRestore();
      }

      expect(await screen.findByText(/cannot check your usage/)).toBeInTheDocument();
      await vi.waitFor(() => expect(me).toHaveBeenCalledTimes(2));

      reachable = true;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

      // The relay is asked again, the draft stays mounted with its words, and the open store is not reopened.
      await vi.waitFor(() => expect(me).toHaveBeenCalledTimes(3));
      expect(screen.getByLabelText('Bare facts')).toBe(facts);
      expect((facts as HTMLTextAreaElement).value).toBe(typed);
      expect(openStore).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/cannot check your usage/)).toBeNull();
    }, 20000);
  });

  // Third round: defects found by reading the code. Each test states the behaviour the advocate should get.
  describe('restoring a backup, draft by draft', () => {
    const password = 'invented-pass'; // invented, short enough not to read as a key
    const LATER = '2026-12-11T10:00:00.000Z';

    const importFile = async (drafts: DraftRecord[]) => {
      const backup = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts }, password, { iterations: 1000 });
      await goTo('Backup');
      await userEvent.upload(await screen.findByLabelText('Backup file'), new File([JSON.stringify(backup)], 'arzi.backup.json'));
      await userEvent.type(screen.getByLabelText('Backup password'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
      await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
    };

    /** Wraps the fake store's replaceIf; `write` decides per call and may hand over to the in-memory rules. */
    const interceptWrites = (
      store: ReturnType<typeof fakeStore>['store'],
      write: (real: DraftStore['replaceIf'], ...args: Parameters<DraftStore['replaceIf']>) => Promise<boolean>,
    ) => {
      const real = store.replaceIf.getMockImplementation();
      if (!real) throw new Error('fake store has no replaceIf');
      store.replaceIf.mockImplementation(async (id, expected, next) => write(real, id, expected, next));
    };

    // d2 was edited here and in the backup at the same time; the backup's save is later, so it wins and the
    // local edit has to survive as a conflict copy.
    const localD2 = record({ id: 'd2', title: 'Invented local edit', versions: { [DEVICE]: 2 }, revision: 2 });
    const backupD2 = record({ id: 'd2', title: 'Invented backup edit', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2, updatedAt: LATER });

    it('stores the conflict copy before the merged record replaces the local draft', async () => {
      const { store, rows } = fakeStore([localD2]);
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await importFile([backupD2]);
      await vi.waitFor(() => expect(rows.get('d2')?.meta.title).toBe('Invented backup edit'));
      const copy = [...rows.values()].find((r) => r.meta.id !== 'd2');
      expect(copy?.meta.title).toMatch(/^Invented local edit/);
      const order = store.replaceIf.mock.calls.map(([id]) => id);
      expect(order.indexOf(copy?.meta.id ?? '')).toBeGreaterThanOrEqual(0);
      expect(order.indexOf(copy?.meta.id ?? '')).toBeLessThan(order.indexOf('d2'));
    });

    it('leaves the local draft unchanged when its conflict copy cannot be stored, says so, and restores the rest', async () => {
      const { store, rows } = fakeStore([localD2]);
      interceptWrites(store, async (real, id, expected, next) => {
        if (id !== 'd2' && id !== 'd3') throw new Error('invented write failure');
        return real(id, expected, next);
      });
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await importFile([backupD2, record({ id: 'd3', title: 'Invented backup only' })]);
      // Said by the page notice and by the Backup panel beside its result.
      expect(await screen.findAllByText(/not every draft/i)).toHaveLength(2);
      expect(rows.get('d2')).toEqual(localD2);
      expect(rows.get('d3')?.meta.title).toBe('Invented backup only');
    });

    it('stops a restore when the account is left while its conflict copy is stored, and says nothing on the next account', async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const { store, rows } = fakeStore([localD2]);
      const nextStore = fakeStore([record({ id: 'n1', title: 'Invented next account draft' })]).store;
      interceptWrites(store, async (real, id, expected, record) => {
        if (id === 'd2') return real(id, expected, record);
        // The conflict copy is stored, then the advocate switches account before the merged record is written.
        const stored = await real(id, expected, record);
        emit(sessionB);
        await settle();
        return stored;
      });
      const { openStore } = renderApp({ auth, store, openStore: async (key) => (key === 'sub-0001' ? store : nextStore) });
      await importFile([backupD2]);
      await vi.waitFor(() => expect(openStore).toHaveBeenCalledWith('sub-0002'));
      await settle(60);
      // The merged record of the account that was left is never written, and that account's draft is untouched.
      expect(store.replaceIf.mock.calls.some(([id]) => id === 'd2')).toBe(false);
      expect(rows.get('d2')).toEqual(localD2);
      // The restore's failure belongs to the account that was left: the next account is not told.
      expect(screen.queryByText(/not every draft/i)).not.toBeInTheDocument();
    });

    it('reads and merges a draft again when another tab saved it between the read and the write', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented local first' })]);
      let interfered = false;
      interceptWrites(store, async (real, id, expected, next) => {
        if (id === 'd1' && !interfered) {
          interfered = true;
          rows.set('d1', record({ id: 'd1', title: 'Invented other tab edit', versions: { [DEVICE]: 2 }, revision: 2 }));
        }
        return real(id, expected, next);
      });
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await importFile([record({ id: 'd1', title: 'Invented backup newer', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2, updatedAt: LATER })]);
      await vi.waitFor(() =>
        expect(rows.get('d1')?.meta).toMatchObject({ title: 'Invented backup newer', versions: { [DEVICE]: 2, 'device-other': 1 } }),
      );
      // The other tab's save is kept as a conflict copy, not overwritten.
      await vi.waitFor(() => expect([...rows.values()].some((r) => /^Invented other tab edit/.test(r.meta.title))).toBe(true));
      expect(screen.queryByText(/not every draft/i)).not.toBeInTheDocument();
    });

    it('gives up on a draft after a few refused writes, tells the advocate and still restores the others', async () => {
      const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented local first' })]);
      interceptWrites(store, async (real, id, expected, next) => (id === 'd1' ? false : real(id, expected, next)));
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await importFile([
        record({ id: 'd1', title: 'Invented backup newer', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2 }),
        record({ id: 'd2', title: 'Invented backup only' }),
      ]);
      // Said by the page notice and by the Backup panel beside its result.
      expect(await screen.findAllByText(/not every draft/i)).toHaveLength(2);
      expect(rows.get('d2')?.meta.title).toBe('Invented backup only');
      expect(rows.get('d1')?.meta.title).toBe('Invented local first');
      const tries = store.replaceIf.mock.calls.filter(([id]) => id === 'd1').length;
      expect(tries).toBeGreaterThanOrEqual(2);
      expect(tries).toBeLessThanOrEqual(10);
    });

    it('tells the advocate when a write throws and still restores the other drafts', async () => {
      const { store, rows } = fakeStore([]);
      interceptWrites(store, async (real, id, expected, next) => {
        if (id === 'd1') throw new Error('invented write failure');
        return real(id, expected, next);
      });
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await importFile([record({ id: 'd1', title: 'Invented backup first' }), record({ id: 'd2', title: 'Invented backup only' })]);
      // Said by the page notice and by the Backup panel beside its result.
      expect(await screen.findAllByText(/not every draft/i)).toHaveLength(2);
      await vi.waitFor(() => expect(rows.get('d2')?.meta.title).toBe('Invented backup only'));
      expect(rows.has('d1')).toBe(false);
    });
  });

  describe('session renewal', () => {
    const renewed = { ...sessionA, idToken: 'fake-renewed', expiresAtMs: sessionA.expiresAtMs + 3_600_000 };

    /** Signed in, on Drafts, with d1 open on its own page and a synced Drive session. */
    const openWorkspace = async (auth: GoogleAuth, openStore?: (key: string) => Promise<DraftStore>) => {
      const rendered = renderApp({ auth, store: fakeStore([record({})]).store, ...(openStore ? { openStore } : {}) });
      await goTo('Drafts');
      await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
      // The open draft is the page in front: it carries the one control that deletes it.
      await findDeleteButton();
      rendered.sync.last().opts.onChange({ state: 'idle', lastSyncedAt: NOW, message: null });
      return rendered;
    };

    it('keeps the open draft, the view and Drive when the token is renewed for the same account', async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const { openStore, sync } = await openWorkspace(auth);
      emit(renewed);
      await settle();
      expect(openStore).toHaveBeenCalledTimes(1);
      expect(sync.started).toHaveLength(1);
      expect(sync.last().session.stop).not.toHaveBeenCalled();
      // The draft is still the page in front.
      expect(await findDeleteButton()).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Drafts' })).not.toBeInTheDocument();
      // The view the advocate chose, with its Drive box, is kept behind it and comes back on one press.
      await goTo('Drafts');
      expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument();
    });

    it('still closes everything when a different account signs in', async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const b = fakeStore([]).store;
      const a = fakeStore([record({})]).store;
      const { openStore, sync } = await openWorkspace(auth, async (key) => (key === 'sub-0001' ? a : b));
      const first = sync.last();
      emit(sessionB);
      await vi.waitFor(() => expect(first.session.stop).toHaveBeenCalled());
      await vi.waitFor(() => expect(openStore).toHaveBeenCalledWith('sub-0002'));
      // The page of the draft that was open is gone with the account that owned it.
      await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Delete this draft' })).not.toBeInTheDocument());
      expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
      expect(screen.queryByText('Invented bail plea')).not.toBeInTheDocument();
    });

    it('still closes everything on sign-out after a renewal', async () => {
      const { auth, emit } = fakeAuth(sessionA);
      const { sync } = await openWorkspace(auth);
      emit(renewed);
      await settle();
      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      await vi.waitFor(() => expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument());
      for (const started of sync.started) expect(started.session.stop).toHaveBeenCalled();
      expect(screen.queryByText('Invented bail plea')).not.toBeInTheDocument();
    });
  });

  describe('storage failures', () => {
    let unhandled: ReturnType<typeof trackUnhandled>;
    beforeEach(() => {
      unhandled = trackUnhandled();
    });
    afterEach(() => {
      unhandled.stop();
    });

    /** A notice that says storage failed, without blaming another tab, and no promise left rejecting. */
    const expectStorageNotice = async () => {
      await vi.waitFor(() => {
        const texts = [...screen.queryAllByRole('status'), ...screen.queryAllByRole('alert')].map((el) => el.textContent ?? '');
        expect(texts.find((t) => /could not|couldn't|was not|wasn't|failed/i.test(t))).toBeDefined();
        expect(texts.join(' ')).not.toMatch(/another tab/i);
      });
      await settle();
      expect(unhandled.seen).toEqual([]);
    };

    it('says a new draft could not be saved when storing it fails', async () => {
      const { store } = fakeStore();
      store.put.mockRejectedValueOnce(new Error('invented quota error'));
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented appeal');
      await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await expectStorageNotice();
    });

    it('reports a list that cannot be read after creating a draft', async () => {
      const { store } = fakeStore();
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await vi.waitFor(() => expect(store.list).toHaveBeenCalled());
      store.list.mockRejectedValue(new Error('invented read error'));
      await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented appeal');
      await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await expectStorageNotice();
    });

    it.each(['get', 'replaceIf'] as const)('reports an edit whose %s fails and keeps the draft on screen', async (method) => {
      const { store, rows } = fakeStore([record({})]);
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await openEditDates();
      store[method].mockRejectedValue(new Error('invented storage error'));
      await userEvent.selectOptions(screen.getByLabelText('Status'), 'filed');
      await expectStorageNotice();
      expect(rows.get('d1')?.meta.status).toBe('in_progress');
      expect(screen.getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    });

    it('reports a delete that fails and keeps the draft open', async () => {
      const { store, rows } = fakeStore([record({})]);
      store.remove.mockRejectedValue(new Error('invented storage error'));
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await goTo('Drafts');
      await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
      await userEvent.click(await findDeleteButton());
      await userEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
      await expectStorageNotice();
      expect(rows.get('d1')?.meta.deleted).toBe(false);
      // The draft is still the page in front, so it can be asked about again.
      expect(await findDeleteButton()).toBeInTheDocument();
    });

    it('reports a list that cannot be read on open, and Try again reads it again', async () => {
      const { store } = fakeStore([record({})]);
      store.list.mockRejectedValueOnce(new Error('invented read error'));
      renderApp({ auth: fakeAuth(sessionA).auth, store });
      await expectStorageNotice();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
    });

    it('shows the storage error with Try again, and no endless loading, when the device id cannot be stored', async () => {
      const { store } = fakeStore([record({})]);
      let storeFails = true;
      const deviceIdFor = vi.fn((_accountKey: string, _storeIsEmpty: boolean) => {
        if (storeFails) throw new DOMException('invented quota error', 'QuotaExceededError');
        return DEVICE;
      });
      renderApp({ auth: fakeAuth(sessionA).auth, store, deviceIdFor });

      await expectStorageNotice();
      expect(screen.queryByText('Loading drafts…')).not.toBeInTheDocument();
      expect(store.list).not.toHaveBeenCalled();

      storeFails = false;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
    });

    it('opens the store again on Try again after it failed to open', async () => {
      const { store } = fakeStore([record({})]);
      let first = true;
      const { openStore } = renderApp({
        auth: fakeAuth(sessionA).auth,
        openStore: async () => {
          if (first) {
            first = false;
            throw new Error('invented open error');
          }
          return store;
        },
      });
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await vi.waitFor(() => expect(openStore).toHaveBeenCalledTimes(2));
      expect(await screen.findByText('Invented bail plea', { selector: 'button' })).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
    });
  });

  it('does not delete a draft that changed elsewhere after it was shown; it shows the newer state and asks again', async () => {
    const { store, rows } = fakeStore([record({})]);
    renderApp({ auth: fakeAuth(sessionA).auth, store });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    await findDeleteButton();
    // A sync or another tab saves d1 while the advocate looks at the old version.
    rows.set('d1', record({ title: 'Invented changed elsewhere', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2 }));
    await userEvent.click(await findDeleteButton());
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(await screen.findByText(/delete again/i)).toBeInTheDocument();
    // The delete went to the store with the versions the advocate saw, and the store refused it.
    expect(store.remove).toHaveBeenCalledWith('d1', { [DEVICE]: 1 }, DEVICE, NOW);
    await expect(store.remove.mock.results[0]?.value).resolves.toBe(false);
    expect(rows.get('d1')?.meta.deleted).toBe(false);
    expect((await screen.findAllByText('Invented changed elsewhere')).length).toBeGreaterThan(0);
    // The refused delete leaves the page on the draft, so the newer draft can be read and deleted again.
    await userEvent.click(await findDeleteButton());
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    await vi.waitFor(() => expect(rows.get('d1')?.meta.deleted).toBe(true));
    expect(store.remove).toHaveBeenLastCalledWith('d1', { [DEVICE]: 1, 'device-other': 1 }, DEVICE, NOW);
  });

  it('shows Delete again when the store refuses the delete because the draft changed in another tab', async () => {
    const { store, rows } = fakeStore([record({})]);
    renderApp({ auth: fakeAuth(sessionA).auth, store });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    await findDeleteButton();
    // The other tab's edit lands between any read App makes and the store's own check.
    const base = store.remove.getMockImplementation();
    store.remove.mockImplementationOnce(async (id, expected, device, now) => {
      rows.set('d1', record({ title: 'Invented edit in another tab', versions: { [DEVICE]: 2 }, revision: 2 }));
      return (await base?.(id, expected, device, now)) ?? false;
    });
    await userEvent.click(await findDeleteButton());
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(await screen.findByText(/delete again/i)).toBeInTheDocument();
    expect(rows.get('d1')?.meta.deleted).toBe(false);
    expect(rows.get('d1')?.meta.title).toBe('Invented edit in another tab');
  });

  // Third round: an edit to a draft another tab deleted is never reported as saved.
  it('says an edit was not saved when the draft was deleted in another tab, and keeps the typed note on screen', async () => {
    const { store, rows } = fakeStore([record({})]);
    renderApp({ auth: fakeAuth(sessionA).auth, store });
    await goTo('Drafts');
    await openEditDates();
    // The other tab deletes the draft; this tab still shows it.
    rows.set('d1', record({ deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Invented note the advocate typed' } });

    expect(
      await screen.findByText('This draft was deleted in another tab or on another device. Your change was not saved.'),
    ).toBeInTheDocument();
    // The typed text is still on screen, in a field the advocate can copy from.
    expect(screen.getByLabelText('Your change, not saved')).toHaveValue('Invented note the advocate typed');
    // A deleted record is never written to, and the list is refreshed to the store's state.
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(rows.get('d1')?.meta.versions).toEqual({ [DEVICE]: 2 });
    expect(screen.queryByRole('button', { name: 'Invented bail plea' })).not.toBeInTheDocument();
  });

  describe('device id and the store contents', () => {
    const withRealDeviceId = (stored: string) => {
      const items = new Map<string, string>();
      const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
      // An id this browser already holds for the account (from an earlier sign-in).
      getDeviceId(storage, sessionA.sub, () => stored, false);
      return (accountKey: string, storeIsEmpty: boolean) => getDeviceId(storage, accountKey, () => 'device-fresh', storeIsEmpty);
    };

    it('passes storeIsEmpty true for an empty store', async () => {
      const { deviceIdFor } = renderApp({ auth: fakeAuth(sessionA).auth, store: fakeStore().store });
      await vi.waitFor(() => expect(deviceIdFor).toHaveBeenCalledWith('sub-0001', true));
      expect(deviceIdFor).not.toHaveBeenCalledWith('sub-0001', false);
    });

    it('passes storeIsEmpty false when the store holds a record', async () => {
      const { deviceIdFor } = renderApp({ auth: fakeAuth(sessionA).auth, store: fakeStore([record({})]).store });
      await vi.waitFor(() => expect(deviceIdFor).toHaveBeenCalledWith('sub-0001', false));
      expect(deviceIdFor).not.toHaveBeenCalledWith('sub-0001', true);
    });

    it('passes storeIsEmpty false when the store holds only a tombstone', async () => {
      const { deviceIdFor } = renderApp({ auth: fakeAuth(sessionA).auth, store: fakeStore([record({ deleted: true })]).store });
      await vi.waitFor(() => expect(deviceIdFor).toHaveBeenCalledWith('sub-0001', false));
      expect(deviceIdFor).not.toHaveBeenCalledWith('sub-0001', true);
    });

    it('with an empty store a new device id is used even when one is stored', async () => {
      const { store } = fakeStore();
      renderApp({ auth: fakeAuth(sessionA).auth, store, deviceIdFor: withRealDeviceId('device-old') });
      await goTo('Drafts');
      await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented appeal');
      await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await vi.waitFor(() =>
        expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ versions: { 'device-fresh': 1 } }) })),
      );
    });

    it.each([
      ['a record', record({ versions: { 'device-old': 1 } })],
      ['a tombstone', record({ id: 'd0', title: 'Invented deleted plea', versions: { 'device-old': 1 }, deleted: true })],
    ])('with %s in the store the stored device id is kept', async (_label, existing) => {
      const { store } = fakeStore([existing]);
      renderApp({ auth: fakeAuth(sessionA).auth, store, deviceIdFor: withRealDeviceId('device-old') });
      await goTo('Drafts');
      await openNewDraftForm();
      await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented appeal');
      await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await vi.waitFor(() =>
        expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ versions: { 'device-old': 1 } }) })),
      );
    });
  });

  describe('not allowed (403)', () => {
    const forbidden = () => fakeRelay({ ok: false, status: 403, code: 'not_allowed', message: 'Not allowed' });

    it('lets the advocate sign out from the not-allowed screen', async () => {
      const { auth } = fakeAuth(sessionA);
      renderApp({ auth, relay: forbidden() });
      await screen.findByText(/This account is not on the approved list/);
      await userEvent.click(screen.getByRole('button', { name: /sign out/i }));
      expect(auth.signOut).toHaveBeenCalled();
      await vi.waitFor(() => expect(screen.queryByText(/This account is not on the approved list/)).not.toBeInTheDocument());
    });

    it('lets the advocate choose another Google account from the not-allowed screen', async () => {
      const { auth } = fakeAuth(sessionA);
      renderApp({ auth, relay: forbidden() });
      await screen.findByText(/This account is not on the approved list/);
      const another = screen.queryByRole('button', { name: /another account/i });
      if (another !== null) await userEvent.click(another);
      // Either way the Google button is offered again.
      await vi.waitFor(() => expect(auth.renderButton).toHaveBeenCalled());
    });
  });

  // Third round: an export belongs to the account that asked for it, and a Drive
  // check that fails leaves the way back open.
  describe('exporting a backup for the account that is signed in', () => {
    const password = 'invented-pass'; // invented, at least 10 characters

    /** Records every Blob the panel turns into a download link. */
    const trackBlobs = () => {
      const created: Blob[] = [];
      URL.createObjectURL = vi.fn((blob: Blob) => {
        created.push(blob);
        return 'blob:test';
      });
      URL.revokeObjectURL = vi.fn();
      return created;
    };

    const twoAccounts = () => {
      const { auth, emit } = fakeAuth(sessionA);
      const a = fakeStore([record({ id: 'a1', title: 'Invented first account draft' })]);
      const b = fakeStore([record({ id: 'b1', title: 'Invented second account draft' })]);
      const openStore = async (key: string) => (key === 'sub-0001' ? a.store : b.store);
      return { auth, emit, a, b, openStore };
    };

    const askForBackup = async () => {
      await goTo('Backup');
      await userEvent.type(await screen.findByLabelText('Password'), password);
      await userEvent.type(screen.getByLabelText('Confirm password'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    };

    it("makes no backup when the advocate leaves the account while its store is read", async () => {
      // Encryption is the step after the read: it must never start for an account that was left.
      const encrypt = vi.mocked(encryptBackup);
      encrypt.mockClear();
      const created = trackBlobs();
      const { auth, emit, a, b, openStore } = twoAccounts();
      renderApp({ auth, openStore });
      // The account is open with its drafts on screen, so the export really starts from it.
      await goTo('Drafts');
      expect(await screen.findByText('Invented first account draft')).toBeInTheDocument();

      // Only the export's own read of the store is held back, not the read that opened the account.
      let releaseA: () => void = () => undefined;
      const aLate = new Promise<void>((resolve) => {
        releaseA = resolve;
      });
      const allA = a.store.all.getMockImplementation();
      if (!allA) throw new Error('fake store has no all');
      a.store.all.mockImplementation(async () => {
        await aLate;
        return allA();
      });
      a.store.all.mockClear();

      await askForBackup();
      await vi.waitFor(() => expect(a.store.all).toHaveBeenCalled());

      // The advocate switches to the second account before the first account's read answers.
      emit(sessionB);
      await vi.waitFor(() => expect(b.store.list).toHaveBeenCalled());
      releaseA();
      // Long enough for the export to have encrypted and made a file if it were allowed to.
      await settle(2000);

      // Nothing of the account that was left is encrypted, and this screen offers no file.
      expect(encrypt).not.toHaveBeenCalled();
      expect(created).toHaveLength(0);
      expect(screen.queryByRole('link', { name: 'Download backup' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Your backup is ready/)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Password')).toHaveValue('');
    });

    it("makes no backup when the advocate leaves the account while the file is encrypted", async () => {
      const created = trackBlobs();
      const { auth, emit, a, b, openStore } = twoAccounts();
      renderApp({ auth, openStore });
      await askForBackup();
      // The read answers at once, so the account changes during the long encryption that follows.
      await vi.waitFor(() => expect(a.store.all).toHaveBeenCalled());
      emit(sessionB);
      await vi.waitFor(() => expect(b.store.list).toHaveBeenCalled());
      await settle(2500);

      expect(created).toHaveLength(0);
      expect(screen.queryByRole('link', { name: 'Download backup' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Your backup is ready/)).not.toBeInTheDocument();
    });

    it('does not carry a finished backup link, a typed password or a notice into the next account', async () => {
      const created = trackBlobs();
      const { auth, emit, b, openStore } = twoAccounts();
      renderApp({ auth, openStore });
      await goTo('Backup');

      // A notice from an export that did not start...
      await userEvent.type(await screen.findByLabelText('Password'), 'short');
      await userEvent.type(screen.getByLabelText('Confirm password'), 'short');
      await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/at least 10 characters/i);

      // ...then a finished export, and a password typed after it.
      await userEvent.clear(screen.getByLabelText('Password'));
      await userEvent.clear(screen.getByLabelText('Confirm password'));
      await userEvent.type(screen.getByLabelText('Password'), password);
      await userEvent.type(screen.getByLabelText('Confirm password'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
      expect(await screen.findByRole('link', { name: 'Download backup' })).toBeInTheDocument();
      expect(created).toHaveLength(1);
      await userEvent.type(screen.getByLabelText('Password'), 'left-over-pass');

      // The account changes while the panel stays at the same place in the tree.
      emit(sessionB);
      await vi.waitFor(() => expect(b.store.list).toHaveBeenCalled());
      expect(screen.getByRole('heading', { name: 'Export a backup' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Download backup' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Your backup is ready/)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Password')).toHaveValue('');
      expect(created).toHaveLength(1);
    });
  });

  describe('the Drive connection on screen', () => {
    const report = { uploaded: 0, downloaded: 0, conflictCopies: [] as string[] };

    const fakeDrive = (over: Partial<DriveApi> = {}): DriveApi => ({
      listRemote: vi.fn(async () => []),
      download: vi.fn(async () => null),
      upload: vi.fn(async () => ({ fileId: 'f1', draftId: 'd1', revision: 1, updatedAt: NOW })),
      remove: vi.fn(async () => undefined),
      accountEmail: vi.fn(async () => 'advocate@example.com'),
      ...over,
    });

    /** App wired to the real sync session: only the Drive API and syncDrafts are fakes. */
    const renderWithRealSync = (d: { drive: DriveApi; syncDrafts?: SyncDrafts }) => {
      const revoke = vi.fn();
      const startSync: StartSync = (o) =>
        createSyncSession({
          ...o,
          openDrive: () => ({ drive: d.drive, revoke }),
          syncDrafts: d.syncDrafts ?? (async () => report),
          merge: mergeDrafts,
          now: () => NOW,
          newId: () => 'copy-1',
        });
      return { revoke, syncDrafts: d.syncDrafts, ...renderApp({ auth: fakeAuth(sessionA).auth, startSync }) };
    };

    it('offers Connect again, with the reason kept, when the Drive account check fails', async () => {
      const accountEmail = vi
        .fn<DriveApi['accountEmail']>()
        .mockRejectedValueOnce(new Error('invented network failure'))
        .mockResolvedValueOnce('advocate@example.com');
      const syncDrafts = vi.fn<SyncDrafts>(async () => report);
      renderWithRealSync({ drive: fakeDrive({ accountEmail }), syncDrafts });

      await userEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
      expect(await screen.findByText(/could not be reached/i)).toBeInTheDocument();
      // The way back is open: the same button is offered, and there is no Sync now to press in vain.
      const connect = screen.getByRole('button', { name: 'Connect Google Drive' });
      expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
      expect(syncDrafts).not.toHaveBeenCalled();

      // The next press runs a new check, and it succeeds.
      await userEvent.click(connect);
      await vi.waitFor(() => expect(syncDrafts).toHaveBeenCalledTimes(1));
      expect(accountEmail).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument());
      expect(screen.queryByText(/could not be reached/i)).not.toBeInTheDocument();
    });

    it('keeps Sync now after a sync that failed, and that button runs the next sync', async () => {
      let fail = true;
      const syncDrafts = vi.fn<SyncDrafts>(async () => {
        if (fail) throw new Error('invented sync failure');
        return report;
      });
      renderWithRealSync({ drive: fakeDrive(), syncDrafts });

      await userEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/Drafts from Google Drive not fetched yet\. Press Sync now\./);
      const syncNow = screen.getByRole('button', { name: 'Sync now' });
      expect(syncNow).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).not.toBeInTheDocument();

      fail = false;
      await userEvent.click(syncNow);
      await vi.waitFor(() => expect(syncDrafts).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument();
    });
  });
});
