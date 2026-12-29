// Drive permission taken away: Google answers 403. Real App, sync session, sync, Drive client, token source and
// screens; only Google is faked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mergeDrafts } from '@arzi/core/drafts';
import type { OneSignIn } from '../contractAuth';
import { createDriveApi } from '../sync/drive';
import { createDriveTokenSource } from '../sync/driveToken';
import { syncDrafts } from '../sync/sync';
import { App } from './App';
import { createApprovalStore } from './approval';
import { createSyncSession } from './syncSession';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStore, meOk, record, sessionA, settle } from './appFakes';

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = ''; });

const forbidden = {
  error: {
    code: 403,
    message: 'Request had insufficient authentication scopes.',
    status: 'PERMISSION_DENIED',
    errors: [{ reason: 'insufficientPermissions' }],
  },
};

const open = (mode: 'button' | 'redirect') => {
  const draft = record({});
  const fake = fakeStore([draft]);
  const drive = { allowed: false, uploads: 0 };
  const fetchImpl = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/about')) return Response.json({ user: { emailAddress: sessionA.email } });
    if (url.pathname.startsWith('/upload/')) {
      if (!drive.allowed) return Response.json(forbidden, { status: 403 });
      drive.uploads += 1;
      return Response.json({ id: 'file-1', appProperties: { draftId: 'd1', revision: '1', updatedAt: NOW } });
    }
    if (init?.method === 'GET') return Response.json({ files: [] });
    throw new Error('unexpected request');
  }) as unknown as typeof fetch;
  // The pop-up of the older sign-in path: each token asked for is one more question put to Google.
  const asked = vi.fn();
  const revoked = vi.fn();
  const google = {
    accounts: {
      oauth2: {
        initTokenClient: (config: { callback(r: unknown): void }) => ({
          requestAccessToken: () => { asked(); config.callback({ access_token: `token-${asked.mock.calls.length}`, expires_in: 3600 }); },
        }),
        revoke: revoked,
      },
    },
  };
  const base = fakeAuth(sessionA).auth;
  const begin = vi.fn();
  const oneSignIn: OneSignIn = {
    ...base,
    mode: () => 'redirect',
    notice: () => null,
    needsSignIn: () => false,
    onState: () => () => {},
    begin,
    driveGranted: () => true,
    driveTokens: () => ({ getAccessToken: async () => 'fake-token', revoke: () => {} }),
    disconnectDrive: async () => true,
  };
  const allowed = new Map<string, string>();
  render(
    <App
      auth={mode === 'redirect' ? oneSignIn : base}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={(options) => createSyncSession({
        ...options,
        openDrive: (loginHint) => {
          const tokens = mode === 'redirect'
            ? oneSignIn.driveTokens()
            : createDriveTokenSource({ clientId: 'test-client-id', loginHint, getGoogle: () => google, nowMs: () => 0 });
          return {
            drive: createDriveApi({ getAccessToken: tokens.getAccessToken, expectedEmail: loginHint, fetchImpl }),
            revoke: tokens.revoke,
          };
        },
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
  return { drive, fake, draft, asked, revoked, begin };
};

const wait = () => act(async () => { await settle(100); });
const settings = async () => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  await wait();
  await userEvent.click(within(nav).getByRole('button', { name: /^Settings$/ }));
};
const connect = () => screen.queryByRole('button', { name: 'Connect Google Drive' });

describe('Drive answers 403 for missing permission after the account check', () => {
  it('offers Connect again, asks Google again, and then saves the untouched draft', async () => {
    const app = open('button');
    await settings();
    await userEvent.click(connect()!);
    await wait();

    expect(connect()).not.toBeNull();
    expect(app.revoked).toHaveBeenCalledWith('token-1');
    expect(app.fake.rows.get('d1')).toEqual(app.draft);
    expect(app.fake.store.replaceIf).not.toHaveBeenCalled();

    app.drive.allowed = true;
    await userEvent.click(connect()!);
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(2);
    expect(app.drive.uploads).toBe(1);
    expect(connect()).toBeNull();
  });

  it('with one sign-in, Connect leaves for Google to ask for Drive', async () => {
    const app = open('redirect');
    await settings();
    await wait();
    expect(connect()).not.toBeNull();
    await userEvent.click(connect()!);
    await wait();
    expect(app.begin).toHaveBeenCalledWith({ drive: true });
    expect(app.fake.rows.get('d1')).toEqual(app.draft);
  });
});
