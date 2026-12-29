// A second device: Drive is chosen but slow. Until Google Drive has answered, the screen must not say the drafts are
// only here, offer to connect, or invite a first draft. Real App, sync session and screens; only Google is faked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mergeDrafts } from '@arzi/core/drafts';
import { DriveAccountError, type DraftStore, type DriveApi, type SyncDrafts } from '../contract';
import type { DraftRecord } from '@arzi/core/types';
import type { OneSignIn } from '../contractAuth';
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

const INVITE = /Start your first draft|पहला ड्राफ़्ट/;
const CHECKING = /Drafts from your other devices will appear/;

const open = (o: { granted?: boolean; rows?: DraftRecord[] } = {}) => {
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
  const syncDrafts = (async (store: DraftStore) => {
    await run.promise;
    for (const one of arriving) await store.put(one);
  }) as unknown as SyncDrafts;
  const allowed = new Map<string, string>();
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={(options) => createSyncSession({
        ...options,
        openDrive: () => ({ drive: { accountEmail: () => email.promise } as unknown as DriveApi, revoke: () => {} }),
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

const goTo = async (label: RegExp) => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};
const ready = async () => {
  await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await act(async () => { await settle(); });
};

const expectChecking = () => {
  expect(screen.getByText(CHECKING)).toBeTruthy();
  expect(screen.queryByText(INVITE)).toBeNull();
  expect(screen.queryByText('Saved on this device only')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).toBeNull();
};
const expectOver = () => expect(screen.queryByText(CHECKING)).toBeNull();

describe('the first sync on a second device', () => {
  it('says Drive is being checked, on Due and Drafts and Settings, until the drafts arrive', async () => {
    const drive = open();
    await ready();
    expectChecking();
    await goTo(/^Drafts$/);
    expectChecking();
    await goTo(/^Settings$/);
    expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).toBeNull();
    await goTo(/^Drafts$/);
    await drive.answerEmail();
    // The account is confirmed; the drafts are still on their way.
    expect(screen.getByText(CHECKING)).toBeTruthy();
    await drive.finish([record({})]);
    expectOver();
    expect(screen.getByRole('button', { name: 'Invented bail plea' })).toBeTruthy();
  });

  it('invites the first draft only after Drive is found to hold none', async () => {
    const drive = open();
    await ready();
    await drive.answerEmail();
    expectChecking();
    await drive.finish();
    expectOver();
    expect(screen.getByRole('button', { name: INVITE })).toBeTruthy();
  });

  it.each([
    ['another account', new DriveAccountError('mismatch')],
    ['a refused token', new DriveAccountError('unauthorized')],
    ['offline', new TypeError('invented offline')],
  ])('ends when the check fails: %s', async (_name, error) => {
    const drive = open();
    await ready();
    expectChecking();
    await drive.refuse(error);
    expectOver();
    expect(screen.getByRole('button', { name: INVITE })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeTruthy();
  });

  it('ends when the first sync fails', async () => {
    const drive = open();
    await ready();
    await drive.answerEmail();
    await drive.fail();
    expectOver();
    expect(screen.getByRole('button', { name: INVITE })).toBeTruthy();
  });

  it('says nothing of Drive when it was not chosen', async () => {
    open({ granted: false });
    await ready();
    expectOver();
    expect(screen.getByRole('button', { name: INVITE })).toBeTruthy();
    expect(screen.getByText('Saved on this device only')).toBeTruthy();
  });

  it('keeps the drafts already here in sight while Drive is checked', async () => {
    open({ rows: [record({})] });
    await ready();
    expectOver();
    await goTo(/^Drafts$/);
    expect(screen.getByRole('button', { name: 'Invented bail plea' })).toBeTruthy();
    expect(screen.queryByText('Saved on this device only')).toBeNull();
  });

  it('starts afresh after signing out in the middle, for whichever account comes next', async () => {
    const drive = open();
    await ready();
    expectChecking();
    await drive.signOut();
    expectOver();
    await drive.signInAgain();
    await ready();
    expectChecking();
  });

  it('says it in Hindi', async () => {
    localStorage.setItem('arzi.uiLang', 'hi');
    const drive = open();
    await ready();
    expect(screen.getByText(/दूसरे डिवाइसों के ड्राफ़्ट यहाँ दिखाई देंगे/)).toBeTruthy();
    expect(screen.queryByText(INVITE)).toBeNull();
    await drive.answerEmail();
    await drive.finish();
    expect(screen.queryByText(/दूसरे डिवाइसों के ड्राफ़्ट/)).toBeNull();
  });
});
