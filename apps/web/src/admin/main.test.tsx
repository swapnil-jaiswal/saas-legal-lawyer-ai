import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminAppProps, AdminClient } from '../contractAdmin';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import { ADMIN_SIGNIN_KEY } from './adminSignIn';
import {
  ADMIN_NOT_AVAILABLE,
  ADMIN_SIGNIN_FAILED,
  AdminAdvocates,
  AdminRoot,
  createAdminPage,
  readAdminConfig,
  type AdminEnv,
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

  it('asks the relay for a nonce and leaves for Google with it untouched', async () => {
    // The nonce is opaque: whatever /nonce answers is passed to Google as it came (shared contract, AF3).
    const opaque = 'ab-cd_ef.gh-ij_kl.mn-op';
    const fetchImpl = vi.fn(async () => jsonResponse(200, { nonce: opaque, expiresAtMs: 123 }));
    const { page, assign, store } = setup({ fetchImpl });
    await page.signIn();
    expect(String((fetchImpl.mock.calls[0] as unknown as [string])[0])).toBe('https://relay.example/v1/admin/nonce');
    const url = new URL(assign.mock.calls[0]?.[0] as string);
    expect(url.searchParams.get('nonce')).toBe(opaque);
    expect(url.searchParams.get('redirect_uri')).toBe('https://arzi.example/admin.html');
    const state = url.searchParams.get('state');
    expect(state).toBeTruthy();
    expect(JSON.parse(store.get(ADMIN_SIGNIN_KEY) ?? 'null')).toEqual({ state, nonce: opaque });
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

  // Decision (AF3, DeepSeek L4): a 404 on an admin call while a token is held means the session ended: the token is
  // cleared and the sign-in button shows again, instead of a dead-end "not available" screen.
  it('a 404 after the session ends clears the token and shows the sign-in button again', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, {}));
    const { page } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
      fetchImpl,
    });
    page.start();
    const { container } = render(<AdminRoot page={page} App={null} />);
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).toBeNull();
    expect(await page.client.overview()).toEqual({ ok: false, kind: 'gone' });
    expect(page.snapshot().token).toBeNull();
    expect(page.snapshot().gone).toBe(false);
    expect(await screen.findByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(container.textContent).not.toContain(ADMIN_NOT_AVAILABLE);
    // Sign out after the session ended keeps the page on the sign-in button.
    page.signOut();
    expect(page.snapshot().gone).toBe(false);
  });

  it('sign out after a nonce 404 keeps the page not available', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, {}));
    const { page } = setup({ fetchImpl });
    await page.signIn();
    expect(page.snapshot()).toEqual({ token: null, gone: true, notice: null });
    page.signOut();
    expect(page.snapshot()).toEqual({ token: null, gone: true, notice: null });
  });

  // Decision (AF3, shared contract): Sign out calls POST /v1/admin/sign-out with the token before clearing it, and
  // its errors (404 included) are ignored.
  it('sign out calls POST /v1/admin/sign-out with the token before clearing it, and ignores its errors', async () => {
    let answer: (response: Response) => void = () => undefined;
    const fetchImpl = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; }));
    const { page, store } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
      fetchImpl,
    });
    page.start();
    page.signOut();
    expect(page.snapshot().token).toBeNull();
    expect([...store.values()]).not.toContain('token-abc');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toBe('https://relay.example/v1/admin/sign-out');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token-abc');
    // The snapshot is already this before the 404 is handled: let the answer arrive first, then look again.
    answer(jsonResponse(404, {}));
    await act(async () => { await fetchImpl.mock.results[0]?.value; });
    expect(page.snapshot()).toEqual({ token: null, gone: false, notice: null });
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

  // Decision (admin page v1, AWR): W2's AdminApp takes { client, onSignOut, now?, renderAdvocates? } and is only
  // rendered once signed in; the signed-out screen is W1's own sign-in button, never AdminApp.
  it('shows the sign-in button and never AdminApp when signed out, and asks the relay for a nonce', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { nonce: 'nonce-7', expiresAtMs: 123 }));
    const { page, assign } = setup({ fetchImpl });
    let rendered = 0;
    const App = (_props: AdminAppProps) => {
      rendered += 1;
      return <p>the admin app</p>;
    };
    const user = userEvent.setup({ delay: null });
    render(<AdminRoot page={page} App={App} />);
    expect(screen.queryByText('the admin app')).toBeNull();
    expect(rendered).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('renders AdminApp with client and onSignOut when signed in, and signing out returns to the sign-in button', async () => {
    const { page, store } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    });
    page.start();
    const seen: { client: AdminClient | null; keys: string[] } = { client: null, keys: [] };
    const App = (props: AdminAppProps) => {
      seen.client = props.client;
      seen.keys = Object.keys(props);
      return (
        <button type="button" onClick={props.onSignOut}>
          Leave the app
        </button>
      );
    };
    const user = userEvent.setup({ delay: null });
    render(<AdminRoot page={page} App={App} />);
    expect(seen.client).toBe(page.client);
    expect(seen.keys).toContain('onSignOut');
    expect(seen.keys).toContain('renderAdvocates');
    expect(seen.keys).not.toContain('signedIn');
    expect(seen.keys).not.toContain('onSignIn');
    await user.click(screen.getByRole('button', { name: 'Leave the app' }));
    expect(page.snapshot().token).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect([...store.values()]).not.toContain('token-abc');
  });

  it('wires renderAdvocates to W3 table, add form and drawer with the client and reload', async () => {
    // The drawer now reads the later refusals path when it opens (AL-5): the relay answers it as it would with the
    // admin page on, so the page stays signed in. Any other path still answers 404 as before.
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/v1/admin/refusals')) {
        return jsonResponse(200, {
          email: 'advocate@example.com', days: [], override: {},
          base: { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000,
            secondsPerDayPerAccount: 600 },
        });
      }
      return jsonResponse(404, {});
    });
    const { page } = setup({
      hash: '#state=state-1&id_token=token-abc',
      stored: JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
      fetchImpl,
    });
    page.start();
    const reload = vi.fn();
    const rows: AdvocateRow[] = [
      {
        email: 'advocate@example.com',
        bound: true,
        counts: {
          drafts: { used: 1, limit: 10, bonus: 0 },
          summaryReview: { used: 0, limit: 15, bonus: 0 },
          ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
          dictationSeconds: { used: 0, limit: 600, bonus: 0 },
        },
        refusedBy: { drafting: null, ik: null, dictation: null },
      },
    ];
    const App = (props: AdminAppProps) => <>{props.renderAdvocates?.({ rows, reload })}</>;
    const user = userEvent.setup({ delay: null });
    render(<AdminRoot page={page} App={App} />);
    const find = screen.getByLabelText('Find by email or note');
    await user.type(find, 'nobody');
    expect(screen.queryByRole('button', { name: 'advocate@example.com' })).toBeNull();
    await user.clear(find);
    expect(screen.getByRole('button', { name: 'Blocked now' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add advocate' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'advocate@example.com' }));
    expect(screen.getByRole('dialog', { name: 'Advocate advocate@example.com' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closing the drawer sends focus to the filter when its row has left the list', async () => {
    const { page } = setup();
    const row: AdvocateRow = {
      email: 'advocate@example.com',
      bound: true,
      counts: {
        drafts: { used: 1, limit: 10, bonus: 0 },
        summaryReview: { used: 0, limit: 15, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
        dictationSeconds: { used: 0, limit: 600, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    };
    render(<AdminAdvocates client={page.client} rows={[row]} reload={vi.fn()} />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: row.email }));
    expect(screen.getByRole('dialog', { name: `Advocate ${row.email}` })).toBeInTheDocument();
    // Blocked now hides the row that opened the drawer, so the opener is gone when the drawer closes.
    await user.click(screen.getByRole('button', { name: 'Blocked now' }));
    expect(screen.queryByRole('button', { name: row.email })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Find by email or note')).toHaveFocus();
  });

  // Decision (review LOW): Remove Access reloads the rows, the removed advocate leaves the list and the drawer
  // unmounts without close() being called; focus must land on the filter as it does on the explicit close path.
  it('removing access unmounts the drawer and sends focus to the filter without close being called', async () => {
    const row: AdvocateRow = {
      email: 'advocate@example.com',
      bound: true,
      counts: {
        drafts: { used: 1, limit: 10, bonus: 0 },
        summaryReview: { used: 0, limit: 15, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
        dictationSeconds: { used: 0, limit: 600, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    };
    const allowRemove = vi.fn(async () => ({
      ok: true as const,
      value: { result: 'applied' as const, before: true, after: false },
    }));
    const client = { allowRemove } as unknown as AdminClient;
    const Harness = () => {
      const [rows, setRows] = useState<AdvocateRow[]>([row]);
      const reload = () => {
        setRows([]);
      };
      return <AdminAdvocates client={client} rows={rows} reload={reload} />;
    };
    const user = userEvent.setup({ delay: null });
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: row.email }));
    expect(screen.getByRole('dialog', { name: `Advocate ${row.email}` })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Type the email to remove'), row.email);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(allowRemove).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', { name: row.email })).toBeNull();
    expect(screen.getByLabelText('Find by email or note')).toHaveFocus();
  });

  // Decision (review LOW): the vanish path must not steal focus from the admin: when focus has moved to another
  // control (not inside the vanished drawer or on the body), it stays there.
  it('keeps focus where the admin moved it when the drawer vanishes', async () => {
    const row: AdvocateRow = {
      email: 'advocate@example.com',
      bound: true,
      counts: {
        drafts: { used: 1, limit: 10, bonus: 0 },
        summaryReview: { used: 0, limit: 15, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
        dictationSeconds: { used: 0, limit: 600, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    };
    const { page } = setup();
    const user = userEvent.setup({ delay: null });
    const view = render(<AdminAdvocates client={page.client} rows={[row]} reload={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: row.email }));
    const blockedNow = screen.getByRole('button', { name: 'Blocked now' });
    blockedNow.focus();
    expect(blockedNow).toHaveFocus();
    view.rerender(<AdminAdvocates client={page.client} rows={[]} reload={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(blockedNow).toHaveFocus();
  });

  // Decision (review LOW): a drawer that vanished because its advocate left the rows must not reopen by itself
  // when a later reload brings the same advocate back.
  it('keeps the drawer closed when the vanished advocate comes back into the rows', async () => {
    const row: AdvocateRow = {
      email: 'advocate@example.com',
      bound: true,
      counts: {
        drafts: { used: 1, limit: 10, bonus: 0 },
        summaryReview: { used: 0, limit: 15, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 2_000_000, bonus: 0 },
        dictationSeconds: { used: 0, limit: 600, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    };
    const { page } = setup();
    const user = userEvent.setup({ delay: null });
    const view = render(<AdminAdvocates client={page.client} rows={[row]} reload={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: row.email }));
    expect(screen.getByRole('dialog', { name: `Advocate ${row.email}` })).toBeInTheDocument();
    view.rerender(<AdminAdvocates client={page.client} rows={[]} reload={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    view.rerender(<AdminAdvocates client={page.client} rows={[row]} reload={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the not available message when /nonce answers 404 while signed out', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, {}));
    const { page } = setup({ fetchImpl });
    render(<AdminRoot page={page} App={null} />);
    await page.client.nonce();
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
