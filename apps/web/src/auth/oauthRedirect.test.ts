import { describe, expect, it, vi } from 'vitest';
import { DRIVE_APPDATA_SCOPE, IDENTITY_SCOPES } from '@arzi/core/apiAuth';
import type { OauthRedirect } from '../contractAuth';
import { createOauthRedirect } from './oauthRedirect';

const KEY = 'arzi.signin.request';
const CLIENT_ID = 'client-test-1';
const ORIGIN = 'https://arzi.example';

const b64url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64url = (value: string): Uint8Array => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const s256 = async (verifier: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
};

const setup = (
  options: {
    now?: number;
    fail?: 'get' | 'set' | 'remove';
    /** A storage that silently does nothing or gives back something else on the read after the write. */
    startStorage?: 'drops' | 'reads-null' | 'reads-other' | 'reads-throw';
  } = {},
) => {
  const store = new Map<string, string>();
  const writes: string[] = [];
  const storage = {
    getItem: vi.fn((key: string): string | null => {
      if (options.fail === 'get') throw new Error('storage blocked');
      if (options.startStorage === 'reads-throw' && writes.length > 0) throw new Error('storage blocked');
      if (options.startStorage === 'reads-null' && writes.length > 0) return null;
      if (options.startStorage === 'reads-other' && writes.length > 0) return 'something else';
      return store.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string): void => {
      if (options.fail === 'set') throw new Error('storage blocked');
      writes.push(key);
      if (options.startStorage === 'drops') return;
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string): void => {
      if (options.fail === 'remove') throw new Error('storage blocked');
      store.delete(key);
    }),
  };
  const location = { origin: ORIGIN, pathname: '/', search: '', hash: '' };
  const replaceUrl = vi.fn();
  const go = vi.fn();
  let now = options.now ?? 1_000_000;
  const redirect: OauthRedirect = createOauthRedirect({
    clientId: CLIENT_ID,
    storage,
    location,
    replaceUrl,
    go,
    nowMs: () => now,
  });
  return {
    redirect,
    storage,
    location,
    replaceUrl,
    go,
    now: () => now,
    setNow: (value: number) => {
      now = value;
    },
    entry: () => store.get(KEY) ?? null,
    putEntry: (value: string) => store.set(KEY, value),
  };
};

const startUrl = (go: ReturnType<typeof vi.fn>): URL => new URL(go.mock.calls[0]?.[0] as string);

const startAndReturn = async (t: ReturnType<typeof setup>, search: string, hash = '') => {
  await t.redirect.start({ drive: true, kind: 'normal' });
  const params = startUrl(t.go).searchParams;
  const state = params.get('state') as string;
  t.location.search = search.replace('STATE', encodeURIComponent(state));
  t.location.hash = hash;
  return { state, verifier: (JSON.parse(t.entry() as string) as { verifier: string }).verifier };
};

describe('createOauthRedirect start', () => {
  it('builds the authorization address with identity scope and PKCE S256', async () => {
    const t = setup({ now: 2_000_000 });
    await t.redirect.start({ drive: false, kind: 'normal' });
    expect(t.go).toHaveBeenCalledTimes(1);
    const url = startUrl(t.go);
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const params = url.searchParams;
    expect(params.get('client_id')).toBe(CLIENT_ID);
    expect(params.get('redirect_uri')).toBe(`${ORIGIN}/`);
    expect(params.get('response_type')).toBe('code');
    expect(params.get('scope')).toBe(IDENTITY_SCOPES);
    expect(params.get('access_type')).toBe('offline');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('include_granted_scopes')).toBeNull();
    expect(params.get('prompt')).toBeNull();
    expect(params.get('login_hint')).toBeNull();

    const stored = JSON.parse(t.entry() as string) as Record<string, unknown>;
    expect(stored).toEqual({
      state: params.get('state'),
      verifier: stored['verifier'],
      drive: false,
      asked: 'normal',
      startedAt: 2_000_000,
    });
    const state = params.get('state') as string;
    const verifier = stored['verifier'] as string;
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fromB64url(state)).toHaveLength(32);
    expect(fromB64url(verifier)).toHaveLength(32);
    expect(params.get('code_challenge')).toBe(await s256(verifier));
  });

  it('asks for the Drive scope only when drive is true', async () => {
    const t = setup();
    await t.redirect.start({ drive: true, kind: 'normal' });
    expect(startUrl(t.go).searchParams.get('scope')).toBe(`${IDENTITY_SCOPES} ${DRIVE_APPDATA_SCOPE}`);
    const scope = startUrl(t.go).searchParams.get('scope') as string;
    expect(scope.split(' ')).toContain(DRIVE_APPDATA_SCOPE);
  });

  it('sends the prompt only for choose, consent and silent', async () => {
    const cases: Array<[ 'normal' | 'choose' | 'consent' | 'silent', string | null]> = [
      ['normal', null],
      ['choose', 'select_account'],
      ['consent', 'consent'],
      ['silent', 'none'],
    ];
    for (const [kind, prompt] of cases) {
      const t = setup();
      await t.redirect.start({ drive: false, kind });
      expect(startUrl(t.go).searchParams.get('prompt')).toBe(prompt);
    }
  });

  it('carries the account id as login_hint and leaves it out when absent', async () => {
    const first = setup();
    await first.redirect.start({ drive: false, kind: 'choose', accountHint: 'sub-0001' });
    expect(startUrl(first.go).searchParams.get('login_hint')).toBe('sub-0001');

    const second = setup();
    await second.redirect.start({ drive: false, kind: 'choose' });
    expect(startUrl(second.go).searchParams.get('login_hint')).toBeNull();
  });

  it('stores the request before leaving the page and keeps one entry', async () => {
    const t = setup();
    let storedWhenLeaving: string | null = null;
    t.go.mockImplementation(() => {
      storedWhenLeaving = t.entry();
    });
    await t.redirect.start({ drive: false, kind: 'normal' });
    expect(storedWhenLeaving).not.toBeNull();
    expect(t.storage.setItem).toHaveBeenCalledTimes(1);
    expect(t.storage.setItem).toHaveBeenCalledWith(KEY, expect.any(String));

    const before = JSON.parse(t.entry() as string) as { state: string; verifier: string };
    await t.redirect.start({ drive: true, kind: 'silent' });
    const after = JSON.parse(t.entry() as string) as { state: string; verifier: string };
    expect(after.state).not.toBe(before.state);
    expect(after.verifier).not.toBe(before.verifier);
    expect(t.storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('rejects with storage_blocked and stays on the page when storage throws', async () => {
    const t = setup({ fail: 'set' });
    await expect(t.redirect.start({ drive: false, kind: 'normal' })).rejects.toThrow(new Error('storage_blocked'));
    await expect(t.redirect.start({ drive: false, kind: 'normal' })).rejects.toThrow(/^storage_blocked$/);
    expect(t.go).not.toHaveBeenCalled();
  });

  it('rejects with storage_blocked and stays on the page when the stored request cannot be read back', async () => {
    for (const startStorage of ['drops', 'reads-null', 'reads-other', 'reads-throw'] as const) {
      const t = setup({ startStorage });
      await expect(t.redirect.start({ drive: true, kind: 'normal' })).rejects.toThrow(
        new Error('storage_blocked'),
      );
      expect(t.go).not.toHaveBeenCalled();
    }
  });
});

describe('createOauthRedirect finish', () => {
  it('returns the code, verifier and request details and cleans the address', async () => {
    const t = setup();
    const { state, verifier } = await startAndReturn(
      t,
      '?code=fake-code-1&state=STATE&scope=openid&error_description=none&error_subtype=sub' +
        '&error_uri=https%3A%2F%2Fexample.test%2Fe&iss=https%3A%2F%2Faccounts.google.com' +
        '&authuser=0&hd=example.test&prompt=consent&session_state=abc&utm_source=test',
      '#top',
    );
    const result = t.redirect.finish();
    expect(result).toEqual({
      kind: 'code',
      code: 'fake-code-1',
      codeVerifier: verifier,
      drive: true,
      asked: 'normal',
    });
    expect(t.replaceUrl).toHaveBeenCalledTimes(1);
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?utm_source=test#top`);
    expect(t.entry()).toBeNull();
    expect(t.storage.removeItem).toHaveBeenCalledWith(KEY);
    expect(state).not.toBe('');
  });

  it('cleans the address even when nothing is left', async () => {
    const t = setup();
    await startAndReturn(t, '?code=fake-code-1&state=STATE');
    t.redirect.finish();
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
  });

  it('answers quiet for the four silent errors after a silent request', async () => {
    const quiet = ['interaction_required', 'login_required', 'consent_required', 'account_selection_required'];
    for (const error of quiet) {
      const t = setup();
      await t.redirect.start({ drive: false, kind: 'silent' });
      const state = startUrl(t.go).searchParams.get('state') as string;
      t.location.search = `?state=${encodeURIComponent(state)}&error=${error}`;
      expect(t.redirect.finish()).toEqual({ kind: 'quiet' });
      expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
      expect(t.entry()).toBeNull();
    }
  });

  it('answers refused for the same silent errors after any other request', async () => {
    for (const kind of ['normal', 'choose', 'consent'] as const) {
      const t = setup();
      await t.redirect.start({ drive: false, kind });
      const state = startUrl(t.go).searchParams.get('state') as string;
      t.location.search = `?state=${encodeURIComponent(state)}&error=login_required`;
      expect(t.redirect.finish()).toEqual({ kind: 'refused' });
    }
  });

  it('answers refused for any other error, also after a silent request', async () => {
    for (const error of ['access_denied', 'invalid_request', 'invalid_grant']) {
      const t = setup();
      await t.redirect.start({ drive: false, kind: 'silent' });
      const state = startUrl(t.go).searchParams.get('state') as string;
      t.location.search = `?state=${encodeURIComponent(state)}&error=${error}&error_description=secret-text`;
      expect(t.redirect.finish()).toEqual({ kind: 'refused' });
      expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
    }
  });

  it('cleans the address and forgets the request on a state mismatch', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    t.location.search = '?code=fake-code-1&state=another-state&keep=1';
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?keep=1`);
    expect(t.entry()).toBeNull();
  });

  it('answers mismatch when no request was stored', async () => {
    const t = setup();
    t.location.search = '?code=fake-code-1&state=some-state';
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
  });

  it('answers mismatch when the stored request is older than 10 minutes', async () => {
    const t = setup({ now: 1_000_000 });
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.setNow(1_600_001);
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}`;
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.entry()).toBeNull();
  });

  it('accepts a stored request at exactly 10 minutes', async () => {
    const t = setup({ now: 1_000_000 });
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.setNow(1_600_000);
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}`;
    expect(t.redirect.finish()).toMatchObject({ kind: 'code', code: 'fake-code-1' });
  });

  it('answers mismatch for a damaged stored request', async () => {
    const damaged = [
      'not-json',
      'null',
      '[]',
      '{}',
      JSON.stringify({ state: 's', verifier: 'v', drive: 'yes', asked: 'normal', startedAt: 1 }),
      JSON.stringify({ state: 's', verifier: 'v', drive: true, asked: 'other', startedAt: 1 }),
      JSON.stringify({ state: 's', verifier: 'v', drive: true, asked: 'normal', startedAt: '1' }),
      JSON.stringify({ state: '', verifier: 'v', drive: true, asked: 'normal', startedAt: 1 }),
      JSON.stringify({ state: 's', verifier: '', drive: true, asked: 'normal', startedAt: 1 }),
      JSON.stringify({ state: 's', verifier: 'v', drive: true, asked: 'normal', startedAt: null }),
    ];
    for (const raw of damaged) {
      const t = setup();
      t.putEntry(raw);
      t.location.search = '?code=fake-code-1&state=s';
      expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
      expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
      expect(t.entry()).toBeNull();
    }
  });

  it('is none when the address is not a return', async () => {
    const searches = [
      '',
      '?keep=1',
      '?code=fake-code-1',
      '?code=fake-code-1&keep=1',
      '?error=access_denied',
      '?scope=openid',
      '?iss=https%3A%2F%2Faccounts.google.com',
      '?authuser=0',
      '?prompt=consent&hd=example.test',
    ];
    for (const search of searches) {
      const t = setup();
      await t.redirect.start({ drive: false, kind: 'normal' });
      t.location.search = search;
      expect(t.redirect.finish(), search).toEqual({ kind: 'none' });
      expect(t.replaceUrl, search).not.toHaveBeenCalled();
      expect(t.entry(), search).not.toBeNull();
      expect(t.storage.removeItem, search).not.toHaveBeenCalled();
    }
  });

  it('counts state alone as a return and answers mismatch without a code', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.location.search = `?state=${encodeURIComponent(state)}&keep=1`;
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?keep=1`);
    expect(t.entry()).toBeNull();
  });

  it('counts code with scope, iss or authuser as a return without a state', async () => {
    for (const extra of ['scope=openid', 'iss=https%3A%2F%2Faccounts.google.com', 'authuser=0']) {
      const t = setup();
      t.location.search = `?code=fake-code-1&${extra}&keep=1`;
      expect(t.redirect.finish(), extra).toEqual({ kind: 'mismatch' });
      expect(t.replaceUrl, extra).toHaveBeenCalledWith(`${ORIGIN}/?keep=1`);
    }
  });

  it('answers mismatch when iss is present and is not Google', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}&iss=https%3A%2F%2Fevil.example&keep=1`;
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?keep=1`);
    expect(t.entry()).toBeNull();

    for (const iss of ['', 'accounts.google.com', 'https://accounts.google.com/', 'HTTP://accounts.google.com']) {
      const other = setup();
      await other.redirect.start({ drive: false, kind: 'normal' });
      const otherState = startUrl(other.go).searchParams.get('state') as string;
      other.location.search = `?code=fake-code-1&state=${encodeURIComponent(otherState)}&iss=${encodeURIComponent(iss)}`;
      expect(other.redirect.finish(), iss).toEqual({ kind: 'mismatch' });
      expect(other.entry(), iss).toBeNull();
    }
  });

  it('accepts iss when it is Google', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}&iss=${encodeURIComponent('https://accounts.google.com')}`;
    expect(t.redirect.finish()).toMatchObject({ kind: 'code', code: 'fake-code-1' });
  });

  it('cleans iss, authuser, hd, prompt and session_state and keeps other parameters', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.location.search =
      `?state=${encodeURIComponent(state)}&code=fake-code-1&iss=https%3A%2F%2Faccounts.google.com` +
      '&authuser=0&hd=example.test&prompt=none&session_state=abc&utm_source=test';
    t.location.hash = '#top';
    expect(t.redirect.finish()).toMatchObject({ kind: 'code' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?utm_source=test#top`);
  });

  it('answers none on a second finish and reads the address only once', async () => {
    const t = setup();
    const { state } = await startAndReturn(t, '?code=fake-code-1&state=STATE');
    expect(t.redirect.finish()).toMatchObject({ kind: 'code' });
    expect(t.replaceUrl).toHaveBeenCalledTimes(1);

    t.location.search = `?code=fake-code-2&state=${encodeURIComponent(state)}`;
    expect(t.redirect.finish()).toEqual({ kind: 'none' });
    expect(t.replaceUrl).toHaveBeenCalledTimes(1);
  });

  it('answers mismatch when storage throws on a return and still cleans the address', async () => {
    for (const fail of ['get', 'remove'] as const) {
      const t = setup({ fail });
      t.putEntry(JSON.stringify({ state: 's', verifier: 'v', drive: false, asked: 'normal', startedAt: t.now() }));
      t.location.search = '?code=fake-code-1&state=s&keep=1';
      expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
      expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/?keep=1`);
    }
  });

  it('is none when storage throws but the address is not a return', () => {
    const t = setup({ fail: 'get' });
    t.location.search = '?keep=1';
    expect(t.redirect.finish()).toEqual({ kind: 'none' });
    expect(t.replaceUrl).not.toHaveBeenCalled();
    expect(t.storage.getItem).toHaveBeenCalled();
    expect(t.storage.removeItem).not.toHaveBeenCalled();
  });

  it('removes a stored request older than 10 minutes at every start, even without a callback', async () => {
    const t = setup();
    await t.redirect.start({ drive: false, kind: 'normal' });
    t.setNow(t.now() + 10 * 60 * 1000);
    expect(t.redirect.finish()).toEqual({ kind: 'none' });
    expect(t.entry()).not.toBeNull();

    const old = setup();
    await old.redirect.start({ drive: false, kind: 'normal' });
    old.setNow(old.now() + 10 * 60 * 1000 + 1);
    expect(old.redirect.finish()).toEqual({ kind: 'none' });
    expect(old.entry()).toBeNull();
  });

  it('keeps the place in the stored request and puts it back when the state matches', async () => {
    const t = setup();
    t.location.hash = '#/draft/draft-1/authorities';
    await t.redirect.start({ drive: true, kind: 'silent' });
    expect(startUrl(t.go).href).not.toContain('draft-1');
    expect(JSON.parse(t.entry() as string)).toMatchObject({ hash: '#/draft/draft-1/authorities' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    // Google's return address is the origin and "/", so the hash is gone and only the stored copy is left.
    t.location.hash = '';
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}&scope=openid`;
    const ret = t.redirect.finish();
    expect(ret).toMatchObject({ kind: 'code', code: 'fake-code-1' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/#/draft/draft-1/authorities`);
  });

  it('does not put a stored place back when the state does not match', async () => {
    const t = setup();
    t.location.hash = '#/draft/draft-1/authorities';
    await t.redirect.start({ drive: false, kind: 'normal' });
    t.location.hash = '';
    t.location.search = '?code=fake-code-1&state=another-state';
    expect(t.redirect.finish()).toEqual({ kind: 'mismatch' });
    expect(t.replaceUrl).toHaveBeenCalledWith(`${ORIGIN}/`);
  });

  it('stores only a plain place hash, never one with other text in it', async () => {
    for (const hash of ['#/draft/draft-1/authorities?text=secret', '#top', '#/draft/a/b/c/d', '#/draft/a/बी']) {
      const t = setup();
      t.location.hash = hash;
      await t.redirect.start({ drive: false, kind: 'normal' });
      expect(JSON.parse(t.entry() as string), hash).not.toHaveProperty('hash');
      const state = startUrl(t.go).searchParams.get('state') as string;
      t.location.hash = '';
      t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}`;
      expect(t.redirect.finish(), hash).toMatchObject({ kind: 'code' });
      expect(t.replaceUrl, hash).toHaveBeenCalledWith(`${ORIGIN}/`);
    }
  });

  it('keeps the sign-out mark with the stored request and returns it with the code, never in the address', async () => {
    const t = setup();
    await t.redirect.start({ drive: true, kind: 'normal', mark: 'mark-1' });
    expect(startUrl(t.go).href).not.toContain('mark-1');
    expect(JSON.parse(t.entry() as string)).toMatchObject({ mark: 'mark-1' });
    const state = startUrl(t.go).searchParams.get('state') as string;
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}`;
    const ret = t.redirect.finish();
    expect(ret).toMatchObject({ kind: 'code', mark: 'mark-1' });
  });

  it('has no mark when the request carried none', async () => {
    const t = setup();
    const { state } = await startAndReturn(t, '?code=fake-code-1&state=STATE');
    t.location.search = `?code=fake-code-1&state=${encodeURIComponent(state)}`;
    const ret = t.redirect.finish();
    expect(ret.kind).toBe('code');
    expect(ret).not.toHaveProperty('mark');
  });
});
