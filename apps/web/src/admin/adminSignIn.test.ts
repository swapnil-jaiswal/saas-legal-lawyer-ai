import { describe, expect, it, vi } from 'vitest';
import { ADMIN_SIGNIN_KEY, finishAdminSignIn, startAdminSignIn } from './adminSignIn';

const CLIENT_ID = 'admin-client-test.apps.example.com';
const REDIRECT = 'https://arzi.example/admin.html';
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

const makeStorage = (options: { fail?: 'get' | 'set' | 'remove'; drops?: boolean; readsOther?: boolean } = {}) => {
  const store = new Map<string, string>();
  let writes = 0;
  const storage = {
    getItem: vi.fn((key: string): string | null => {
      if (options.fail === 'get') throw new Error('storage blocked');
      if (options.readsOther === true && writes > 0) return 'something else';
      return store.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string): void => {
      if (options.fail === 'set') throw new Error('storage blocked');
      writes += 1;
      if (options.drops === true) return;
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string): void => {
      if (options.fail === 'remove') throw new Error('storage blocked');
      store.delete(key);
    }),
  };
  return { storage, store };
};

const start = (
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  randomState?: () => string,
) => {
  const go = vi.fn();
  startAdminSignIn({
    clientId: CLIENT_ID,
    redirectUri: REDIRECT,
    nonce: 'nonce-1',
    storage,
    go,
    ...(randomState === undefined ? {} : { randomState }),
  });
  return go;
};

const paramsOf = (url: string): URLSearchParams => {
  expect(url.startsWith(`${AUTH_ENDPOINT}?`)).toBe(true);
  return new URL(url).searchParams;
};

describe('startAdminSignIn', () => {
  it('keeps the state and nonce in session storage and leaves for Google', () => {
    const { storage, store } = makeStorage();
    const go = start(storage, () => 'state-1');
    const params = paramsOf(go.mock.calls[0]?.[0] as string);
    expect(params.get('client_id')).toBe(CLIENT_ID);
    expect(params.get('redirect_uri')).toBe(REDIRECT);
    expect(params.get('response_type')).toBe('id_token');
    expect(params.get('scope')).toBe('openid email');
    expect(params.get('state')).toBe('state-1');
    expect(params.get('nonce')).toBe('nonce-1');
    expect(params.get('prompt')).toBe('select_account');
    expect(JSON.parse(store.get(ADMIN_SIGNIN_KEY) ?? 'null')).toEqual({ state: 'state-1', nonce: 'nonce-1' });
  });

  it('makes a fresh random state by default, base64url of 32 bytes', () => {
    const { storage } = makeStorage();
    const first = paramsOf(start(storage).mock.calls[0]?.[0] as string).get('state');
    const second = paramsOf(start(storage).mock.calls[0]?.[0] as string).get('state');
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('does not leave the page when storage refuses the write', () => {
    const { storage } = makeStorage({ fail: 'set' });
    expect(() => start(storage, () => 'state-1')).toThrow('storage_blocked');
  });

  it('does not leave the page when storage silently drops the value', () => {
    const { storage } = makeStorage({ drops: true });
    expect(() => start(storage, () => 'state-1')).toThrow('storage_blocked');
  });

  it('does not leave the page when the read back gives another value', () => {
    const { storage } = makeStorage({ readsOther: true });
    expect(() => start(storage, () => 'state-1')).toThrow('storage_blocked');
  });
});

describe('finishAdminSignIn', () => {
  const finish = (hash: string, stored: string | null, fail?: 'get' | 'remove') => {
    const { storage } = makeStorage();
    if (stored !== null) storage.setItem(ADMIN_SIGNIN_KEY, stored);
    if (fail === 'get') storage.getItem.mockImplementation(() => { throw new Error('storage blocked'); });
    if (fail === 'remove') storage.removeItem.mockImplementation(() => { throw new Error('storage blocked'); });
    const replaceUrl = vi.fn();
    const result = finishAdminSignIn({
      location: { hash },
      storage,
      replaceUrl,
    });
    return { result, replaceUrl, storage };
  };

  it('is none on a plain load and leaves the address alone', () => {
    const { result, replaceUrl } = finish('', null);
    expect(result).toEqual({ kind: 'none' });
    expect(replaceUrl).not.toHaveBeenCalled();
  });

  it('is none for a fragment that is not a sign-in return', () => {
    const { result, replaceUrl } = finish('#section-two', null);
    expect(result).toEqual({ kind: 'none' });
    expect(replaceUrl).not.toHaveBeenCalled();
  });

  it('returns the token, strips the fragment and removes the stored nonce', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result, replaceUrl, storage } = finish(
      '#state=state-1&id_token=token-abc&token_type=Bearer&expires_in=3599',
      stored,
    );
    expect(result).toEqual({ kind: 'token', idToken: 'token-abc' });
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(replaceUrl).toHaveBeenCalledWith('');
    expect(storage.getItem(ADMIN_SIGNIN_KEY)).toBeNull();
  });

  it('accepts a hash without the leading mark', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result } = finish('state=state-1&id_token=token-abc', stored);
    expect(result).toEqual({ kind: 'token', idToken: 'token-abc' });
  });

  it('refuses a return whose state is not the stored one', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result, replaceUrl, storage } = finish('#state=state-2&id_token=token-abc', stored);
    expect(result).toEqual({ kind: 'mismatch' });
    expect(replaceUrl).toHaveBeenCalledWith('');
    expect(storage.getItem(ADMIN_SIGNIN_KEY)).toBeNull();
  });

  it('refuses a return with no stored request', () => {
    const { result, replaceUrl } = finish('#state=state-1&id_token=token-abc', null);
    expect(result).toEqual({ kind: 'mismatch' });
    expect(replaceUrl).toHaveBeenCalledWith('');
  });

  it('refuses a damaged stored request', () => {
    const { result } = finish('#state=state-1&id_token=token-abc', '{not json');
    expect(result).toEqual({ kind: 'mismatch' });
  });

  it('refuses a return with no state', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result } = finish('#id_token=token-abc', stored);
    expect(result).toEqual({ kind: 'mismatch' });
  });

  it('is refused when Google sent an error with the stored state', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result, replaceUrl, storage } = finish('#error=access_denied&state=state-1', stored);
    expect(result).toEqual({ kind: 'refused' });
    expect(replaceUrl).toHaveBeenCalledWith('');
    expect(storage.getItem(ADMIN_SIGNIN_KEY)).toBeNull();
  });

  it('is a mismatch when Google sent an error with another state', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result } = finish('#error=access_denied&state=state-2', stored);
    expect(result).toEqual({ kind: 'mismatch' });
  });

  it('is a mismatch when the matching state carries no token and no error', () => {
    const stored = JSON.stringify({ state: 'state-1', nonce: 'nonce-1' });
    const { result } = finish('#state=state-1', stored);
    expect(result).toEqual({ kind: 'mismatch' });
  });

  it('is a mismatch when storage refuses to read, but still strips the fragment', () => {
    const { result, replaceUrl } = finish('#state=state-1&id_token=token-abc', null, 'get');
    expect(result).toEqual({ kind: 'mismatch' });
    expect(replaceUrl).toHaveBeenCalledWith('');
  });

  it('reads a stored request only once', () => {
    const { storage } = makeStorage();
    storage.setItem(ADMIN_SIGNIN_KEY, JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }));
    const first = finishAdminSignIn({
      location: { hash: '#state=state-1&id_token=token-abc' },
      storage,
      replaceUrl: vi.fn(),
    });
    const second = finishAdminSignIn({
      location: { hash: '#state=state-1&id_token=token-abc' },
      storage,
      replaceUrl: vi.fn(),
    });
    expect(first).toEqual({ kind: 'token', idToken: 'token-abc' });
    expect(second).toEqual({ kind: 'mismatch' });
  });
});
