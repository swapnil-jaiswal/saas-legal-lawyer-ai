import { describe, expect, it, vi } from 'vitest';
import { createGoogleAuth } from './googleAuth';

// Fake Google Identity Services object. The fake ID token is built at runtime.
const GIS_URL = 'https://accounts.google.com/gsi/client';

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const fakeJwt = (email: string, expSeconds: number) =>
  [b64url({ alg: 'RS256', typ: 'JWT' }), b64url({ email, email_verified: true, exp: expSeconds, sub: 'sub-0001' }), 'sig'].join('.');

const setup = () => {
  let callback: ((r: { credential: string }) => void) | null = null;
  const id = {
    initialize: vi.fn((cfg: { callback: (r: { credential: string }) => void }) => {
      callback = cfg.callback;
    }),
    renderButton: vi.fn(),
    prompt: vi.fn(),
    disableAutoSelect: vi.fn(),
  };
  const google = { accounts: { id } };
  let now = 1_000_000_000_000;
  const loadScript = vi.fn(async () => undefined);
  const auth = createGoogleAuth({ loadScript, nowMs: () => now, getGoogle: () => google });
  return {
    auth,
    id,
    loadScript,
    setNow: (n: number) => {
      now = n;
    },
    now: () => now,
    sendCredential: (credential: string) => callback?.({ credential }),
  };
};

describe('createGoogleAuth', () => {
  it('loads the GIS script once when init is called twice', async () => {
    const { auth, loadScript } = setup();
    await auth.init('client-1');
    await auth.init('client-1');
    expect(loadScript).toHaveBeenCalledTimes(1);
    expect(loadScript).toHaveBeenCalledWith(GIS_URL);
  });

  it('forgets a failed script load so the next init loads it again', async () => {
    const t = setup();
    t.loadScript.mockRejectedValueOnce(new Error('offline'));
    await expect(t.auth.init('client-1')).rejects.toThrow();
    await expect(t.auth.init('client-1')).resolves.toBeUndefined();
    expect(t.loadScript).toHaveBeenCalledTimes(2);
  });

  it('sets the session from the credential callback and fires onChange', async () => {
    const t = setup();
    await t.auth.init('client-1');
    const cb = vi.fn();
    t.auth.onChange(cb);
    const exp = Math.floor(t.now() / 1000) + 3600;
    t.sendCredential(fakeJwt('advocate@example.com', exp));
    expect(t.auth.current()?.email).toBe('advocate@example.com');
    expect(t.auth.current()?.sub).toBe('sub-0001');
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ email: 'advocate@example.com' }));
  });

  it('times the session from the token lifetime, so a laptop clock that is fast still signs in', async () => {
    const t = setup();
    await t.auth.init('client-1');
    const realSec = Math.floor(t.now() / 1000);
    t.setNow(t.now() + 2 * 3600_000);
    const credential = [
      b64url({ alg: 'RS256', typ: 'JWT' }),
      b64url({ email: 'advocate@example.com', email_verified: true, sub: 'sub-0001', iat: realSec, exp: realSec + 3600 }),
      'sig',
    ].join('.');
    const cb = vi.fn();
    t.auth.onChange(cb);
    t.sendCredential(credential);
    expect(t.auth.current()?.email).toBe('advocate@example.com');
    expect(t.auth.current()?.expiresAtMs).toBe(t.now() + 3600_000);
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ email: 'advocate@example.com' }));
  });

  it('returns null once the token has expired', async () => {
    const t = setup();
    await t.auth.init('client-1');
    const exp = Math.floor(t.now() / 1000) + 3600;
    t.sendCredential(fakeJwt('advocate@example.com', exp));
    t.setNow((exp + 1) * 1000);
    expect(t.auth.current()).toBeNull();
  });

  it('clears the session and disables auto select on signOut', async () => {
    const t = setup();
    await t.auth.init('client-1');
    t.sendCredential(fakeJwt('advocate@example.com', Math.floor(t.now() / 1000) + 3600));
    t.auth.signOut();
    expect(t.auth.current()).toBeNull();
    expect(t.id.disableAutoSelect).toHaveBeenCalled();
  });

  it('stops calling a callback after unsubscribe', async () => {
    const t = setup();
    await t.auth.init('client-1');
    const cb = vi.fn();
    const unsubscribe = t.auth.onChange(cb);
    unsubscribe();
    t.sendCredential(fakeJwt('advocate@example.com', Math.floor(t.now() / 1000) + 3600));
    expect(cb).not.toHaveBeenCalled();
  });
});
