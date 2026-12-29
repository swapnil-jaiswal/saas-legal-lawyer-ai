// A new device whose first sync fails: the screen says the drafts were not fetched, never that they are safe here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { mergeDrafts } from '@arzi/core/drafts';
import { DriveAccountError, type DraftStore, type DriveApi, type SyncDrafts } from '../contract';
import type { DraftRecord } from '@arzi/core/types';
import type { OneSignIn } from '../contractAuth';
import { syncDrafts as realSync } from '../sync/sync';
import { App } from './App';
import { createApprovalStore } from './approval';
import { createSyncSession } from './syncSession';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStore, meOk, record, sessionA, sessionB, settle } from './appFakes';

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = ''; });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

const INVITE = /Start your first draft|अपना पहला मसौदा बनाएँ/;

const open = (o: { granted?: boolean; rows?: DraftRecord[]; real?: SyncDrafts; drive?: Partial<DriveApi> } = {}) => {
  const email = deferred<string>();
  const run = deferred<void>();
  const fake = fakeStore(o.rows ?? []);
  const google = fakeAuth(sessionA);
  const base = google.auth;
  const auth: OneSignIn = {
    ...base,
    mode: () => 'redirect',
    notice: () => null,
    needsSignIn: () => false,
    onState: () => () => {},
    begin: vi.fn(),
    driveGranted: () => o.granted ?? true,
    driveTokens: () => ({ getAccessToken: async () => 'fake-token', revoke: () => {} }),
    disconnectDrive: async () => true,
  };
  let arriving: DraftRecord[] = [];
  const syncDrafts = o.real ?? ((async (store: DraftStore) => {
    await run.promise;
    for (const one of arriving) await store.put(one);
  }) as unknown as SyncDrafts);
  const allowed = new Map<string, string>();
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={(options) => createSyncSession({
        ...options,
        openDrive: () => ({ drive: { accountEmail: () => email.promise, ...o.drive } as unknown as DriveApi, revoke: () => {} }),
        syncDrafts,
        merge: mergeDrafts,
        now: () => NOW,
        newId: () => 'conflict-1',
      })}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={createApprovalStore({
        getItem: (key) => allowed.get(key) ?? null,
        setItem: (key, value) => void allowed.set(key, value),
        removeItem: (key) => void allowed.delete(key),
      })}
    />,
  );
  const answer = async (step: () => void) => { await act(async () => { step(); await settle(); }); };
  return {
    signOut: () => answer(() => google.emit(null)),
    signInAgain: () => answer(() => google.emit(sessionB)),
    answerEmail: () => answer(() => email.resolve(sessionA.email)),
    refuse: (error: unknown) => answer(() => email.reject(error)),
    finish: (rows: DraftRecord[] = []) => answer(() => { arriving = rows; run.resolve(); }),
    fail: () => answer(() => run.reject(new Error('invented'))),
  };
};

const ready = async () => {
  await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await act(async () => { await settle(); });
};
const text = () => document.body.textContent ?? '';
const files = (ids: string[]) => ids.map((id) => ({ fileId: `f-${id}`, draftId: id }));
const broken = (ids: string[], good: string[] = []): Partial<DriveApi> => ({
  listRemote: async () => files([...ids, ...good]),
  download: async (fileId: string) => {
    if (good.includes(fileId.slice(2))) { const r = record({}); return { ...r, meta: { ...r.meta, id: fileId.slice(2) } }; }
    throw new Error('invented unreadable');
  },
  upload: async () => { throw new Error('invented'); },
  remove: async () => {},
} as unknown as Partial<DriveApi>);

describe('a new device whose first sync brings nothing', () => {
  it.each(['en', 'hi'])('says the drafts were not fetched, and still lets a draft be started (%s)', async (lang) => {
    localStorage.setItem('arzi.uiLang', lang);
    const drive = open();
    await ready();
    await drive.answerEmail();
    await drive.fail();
    expect(text()).toContain(lang === 'en' ? 'not fetched yet. Press Sync now' : 'अभी नहीं आए');
    expect(text()).not.toMatch(/safe on this device|सुरक्षित/);
    expect(screen.getByRole('button', { name: INVITE })).toBeTruthy();
  });

  it('keeps the reason when the account check cannot reach Drive', async () => {
    const drive = open();
    await ready();
    await drive.refuse(new TypeError('invented offline'));
    expect(text()).toContain('Google Drive could not be reached.');
  });

  it('keeps the reason when Google does not answer the account check', async () => {
    const drive = open();
    await ready();
    await drive.refuse(new DriveAccountError('check_failed'));
    expect(text()).toContain('Google Drive could not be checked for this account.');
  });

  it.each([[['a'], [] as string[], 1], [['a', 'b'], ['c'], 2]])('says how many could not be fetched', async (bad, good, count) => {
    const drive = open({ real: realSync, drive: broken(bad, good) });
    await ready();
    await drive.answerEmail();
    await act(async () => { await settle(); });
    expect(text()).toContain(`Drafts not fetched from Google Drive: ${count}.`);
    expect(text()).not.toContain('safe on this device');
  });

  it('keeps the older words where drafts are already on this device', async () => {
    const drive = open({ rows: [record({})] });
    await ready();
    await drive.answerEmail();
    await drive.fail();
    expect(text()).toContain('Sync failed. Your drafts are safe on this device.');
    expect(text()).not.toContain('fetched');
  });
});
