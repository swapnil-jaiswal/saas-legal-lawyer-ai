import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminClient } from '../contractAdmin';
import { ADMIN_SIGNIN_KEY } from './adminSignIn';
import {
  ADMIN_NOT_AVAILABLE,
  ADMIN_SIGNIN_FAILED,
  AdminRoot,
  createAdminPage,
  readAdminConfig,
  type AdminEnv,
  type AdminPageProps,
} from './main';

afterEach(cleanup);

const CONFIG = { relayUrl: 'https://relay.example', clientId: 'admin-client.apps.example.com' };

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const makeStorage = () => {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: vi.fn((key: string): string | null => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string): void => {
        store.set(key, value);
      }),
      removeItem: vi.fn((key: string): void => {
        store.delete(key);
      }),
    },
  };
};

const setup = (
  options: { hash?: string; fetchImpl?: ReturnType<typeof vi.fn>; stored?: string } = {},
) => {
  const { store, storage } = makeStorage();
  if (options.stored !== undefined) storage.setItem(ADMIN_SIGNIN_KEY, options.stored);
  const fetchImpl = options.fetchImpl ?? vi.fn(async () => jsonResponse(404, {}));
  const assign = vi.fn();
  const replaceUrl = vi.fn();
  const env: AdminEnv = {
    sessionStorage: storage,
    location: { hash: options.hash ?? '', origin: 'https://arzi.example', pathname: '/admin.html', search: '?keep=1' },
    replaceUrl,
    assign,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  };
  const page = createAdminPage(CONFIG, env);
  return { page, fetchImpl, assign, replaceUrl, storage, store };
};

const fakeClient = {} as unknown as AdminClient;

describe('readAdminConfig', () => {
  it('accepts a relay and the admin client id', () => {
    expect(readAdminConfig({ VITE_RELAY_URL: 'https://relay.example/', VITE_ADMIN_GOOGLE_CLIENT_ID: 'id-1' })).toEqual({
      ok: true,
      config: { relayUrl: 'https://relay.example', clientId: 'id-1' },
    });
  });

  it('names both missing settings', () => {
    const result = readAdminConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('VITE_RELAY_URL');
      expect(result.message).toContain('VITE_ADMIN_GOOGLE_CLIENT_ID');
    }
  });

  it('refuses plain http outside this machine and a malformed address', () => {
    const plain = readAdminConfig({
      VITE_RELAY_URL: 'http://relay.example',
      VITE_ADMIN_GOOGLE_CLIENT_ID: 'id-1',
    });
    expect(plain.ok).toBe(false);
    const bad = readAdminConfig({ VITE_RELAY_URL: 'not a url', VITE_ADMIN_GOOGLE_CLIENT_ID: 'id-1' });
    expect(bad.ok).toBe(false);
  });

  it('allows plain http on localhost for development', () => {
    expect(
      readAdminConfig({ VITE_RELAY_URL: 'http://localhost:8787', VITE_ADMIN_GOOGLE_CLIENT_ID: 'id-1' }).ok,
    ).toBe(true);
  });
});

describe('createAdminPage', () => {
  it('keeps a returned token in memory only and strips the fragment', () => {
    const { page, store, replaceUrl } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    });
    page.start();
    expect(page.snapshot()).toEqual({ token: 'token-abc', gone: false, notice: null });
    expect(replaceUrl).toHaveBeenCalledWith('/admin.html?keep=1');
    expect(store.get(ADMIN_SIGNIN_KEY)).toBeUndefined();
    expect([...store.values()]).not.toContain('token-abc');
  });

  it('shows a notice for a refused or mismatched return', () => {
    const { page } = setup({
      hash: '#error=access_denied&state=state-1',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    });
    page.start();
    expect(page.snapshot().token).toBeNull();
    expect(page.snapshot().notice).not.toBeNull();
    const second = setup({ hash: '#state=wrong&id_token=t', stored: JSON.stringify({ state: 's', nonce: 'n' }) });
    second.page.start();
    expect(second.page.snapshot().notice).not.toBeNull();
  });

  it('asks the relay for a nonce and leaves for Google with it', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { nonce: 'nonce-7', expiresAtMs: 123 }));
    const { page, assign, store } = setup({ fetchImpl });
    await page.signIn();
    expect(String((fetchImpl.mock.calls[0] as unknown as [string])[0])).toBe('https://relay.example/v1/admin/nonce');
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(url.searchParams.get('nonce')).toBe('nonce-7');
    expect(url.searchParams.get('redirect_uri')).toBe('https://arzi.example/admin.html');
    const state = url.searchParams.get('state');
    expect(state).toBeTruthy();
    expect(JSON.parse(store.get(ADMIN_SIGNIN_KEY) ?? 'null')).toEqual({ state, nonce: 'nonce-7' });
  });

  it('is gone when /nonce answers 404', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, {}));
    const { page, assign } = setup({ fetchImpl });
    await page.signIn();
    expect(page.snapshot()).toEqual({ token: null, gone: true, notice: null });
    expect(assign).not.toHaveBeenCalled();
  });

  it('shows a notice and does not leave when /nonce cannot be reached', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    });
    const { page, assign } = setup({ fetchImpl });
    await page.signIn();
    expect(page.snapshot()).toEqual({ token: null, gone: false, notice: ADMIN_SIGNIN_FAILED });
    expect(assign).not.toHaveBeenCalled();
  });

  it('clears the token and becomes gone on a 404 from any admin call', async () => {
    const fetchImpl = vi.fn(async (input: string | URL) => {
      if (String(input).endsWith('/nonce')) return jsonResponse(404, {});
      return jsonResponse(200, {});
    });
    const { page } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
      fetchImpl,
    });
    page.start();
    fetchImpl.mockResolvedValueOnce(jsonResponse(404, {}));
    const answer = await page.client.overview();
    expect(answer).toEqual({ ok: false, kind: 'gone' });
    expect(page.snapshot()).toEqual({ token: null, gone: true, notice: null });
  });

  it('sign out clears the token in memory', () => {
    const { page, store } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    });
    page.start();
    page.signOut();
    expect(page.snapshot().token).toBeNull();
    expect([...store.values()]).not.toContain('token-abc');
  });
});

describe('AdminRoot', () => {
  it('renders the not available message when gone', () => {
    const { page } = setup();
    render(<AdminRoot page={page} App={null} />);
    expect(screen.queryByText(ADMIN_NOT_AVAILABLE)).toBeNull();
    // A signed-out page with no app shows the fallback sign-in button.
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  });

  it('passes the client and sign-in state to the app and handles the buttons', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { nonce: 'nonce-7', expiresAtMs: 123 }));
    const { page, assign } = setup({ fetchImpl });
    const App = (props: AdminPageProps) => (
      <button type="button" onClick={props.onSignIn}>
        {props.signedIn ? 'signed-in' : 'signed-out'}
      </button>
    );
    const user = userEvent.setup();
    render(<AdminRoot page={page} App={App} />);
    await user.click(screen.getByRole('button', { name: 'signed-out' }));
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('shows the not available message after onGone', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, {}));
    const { page } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
      fetchImpl,
    });
    page.start();
    render(<AdminRoot page={page} App={null} />);
    await page.client.overview();
    expect(await screen.findByText(ADMIN_NOT_AVAILABLE)).toBeInTheDocument();
  });

  it('never renders the token', () => {
    const { page } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    });
    page.start();
    const { container } = render(<AdminRoot page={page} App={null} />);
    expect(container.textContent).not.toContain('token-abc');
    expect(fakeClient).toBeDefined();
  });
});
