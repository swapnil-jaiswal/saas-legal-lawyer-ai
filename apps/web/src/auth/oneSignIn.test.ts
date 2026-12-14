import { describe, expect, it, vi } from 'vitest';
import type { AuthAnswer, DriveAnswer } from '@arzi/core/apiAuth';
import type { GoogleAuth, GoogleSession } from '../contract';
import type { AuthResult, RedirectRequest, RedirectReturn } from '../contractAuth';
import { createOneSignIn } from './oneSignIn';

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const makeHarness = (
  opts: {
    finish?: RedirectReturn;
    oneSignIn?: () => Promise<boolean | null>;
    code?: (code: string, codeVerifier: string) => Promise<AuthResult<AuthAnswer>>;
    renew?: (idToken: string) => Promise<AuthResult<AuthAnswer>>;
    disconnect?: (idToken: string) => Promise<AuthResult<null>>;
    online?: boolean;
    initialStorage?: Record<string, string>;
    start?: (request: RedirectRequest) => Promise<void>;
  } = {},
) => {
  let now = 1_700_000_000_000;
  let nextTimerId = 1;
  const timers = new Map<number, { id: number; at: number; run: () => void }>();
  const setTimer = vi.fn((run: () => void, ms: number) => {
    const id = nextTimerId++;
    timers.set(id, { id, at: now + ms, run });
    return id;
  });
  const clearTimer = vi.fn((handle: unknown) => {
    timers.delete(handle as number);
  });

  const advance = (ms: number) => {
    const target = now + ms;
    let safety = 0;
    for (;;) {
      let next: { id: number; at: number; run: () => void } | null = null;
      for (const timer of timers.values()) {
        if (timer.at > target) continue;
        if (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id)) next = timer;
      }
      if (!next) break;
      timers.delete(next.id);
      now = Math.max(now, next.at);
      next.run();
      if (++safety > 10_000) throw new Error('timer loop');
    }
    now = target;
  };

  const flush = async () => {
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
  };

  const wakeRunners = new Set<() => void>();
  const onWake = vi.fn((run: () => void) => {
    wakeRunners.add(run);
    return () => {
      wakeRunners.delete(run);
    };
  });
  const wake = () => {
    for (const run of [...wakeRunners]) run();
  };

  let online = opts.online ?? true;
  const initial = opts.initialStorage ?? {};
  const storageMap = new Map<string, string>(Object.entries(initial));
  const storage = {
    getItem: vi.fn((key: string) => (storageMap.has(key) ? (storageMap.get(key) as string) : null)),
    setItem: vi.fn((key: string, value: string) => {
      storageMap.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      storageMap.delete(key);
    }),
  };

  const olderListeners = new Set<(s: GoogleSession | null) => void>();
  let olderSession: GoogleSession | null = null;
  const older: GoogleAuth = {
    init: vi.fn(async (_clientId: string): Promise<void> => undefined),
    renderButton: vi.fn((_el: HTMLElement): void => undefined),
    current: vi.fn((): GoogleSession | null => olderSession),
    onChange: vi.fn((cb: (s: GoogleSession | null) => void): (() => void) => {
      olderListeners.add(cb);
      return () => {
        olderListeners.delete(cb);
      };
    }),
    signOut: vi.fn((): void => {
      olderSession = null;
      for (const cb of [...olderListeners]) cb(null);
    }),
  };
  const emitOlder = (s: GoogleSession | null) => {
    olderSession = s;
    for (const cb of [...olderListeners]) cb(s);
  };

  let finishValue: RedirectReturn = opts.finish ?? { kind: 'none' };
  const redirect = {
    start: vi.fn(opts.start ?? (async (_request: RedirectRequest): Promise<void> => undefined)),
    finish: vi.fn((): RedirectReturn => finishValue),
  };
  const setFinish = (value: RedirectReturn) => {
    finishValue = value;
  };

  const client = {
    oneSignIn: vi.fn(opts.oneSignIn ?? (async (): Promise<boolean | null> => true)),
    code: vi.fn(
      opts.code ??
        (async (_code: string, _codeVerifier: string): Promise<AuthResult<AuthAnswer>> => ({
          ok: false,
          reason: 'unavailable',
        })),
    ),
    renew: vi.fn(
      opts.renew ??
        (async (_idToken: string): Promise<AuthResult<AuthAnswer>> => ({ ok: false, reason: 'unavailable' })),
    ),
    disconnect: vi.fn(
      opts.disconnect ?? (async (_idToken: string): Promise<AuthResult<null>> => ({ ok: true, data: null })),
    ),
  };

  const token = (
    o: { expOffsetSeconds?: number; sub?: string; email?: string; extra?: Record<string, unknown> } = {},
  ): string => {
    const exp = Math.floor(now / 1000) + (o.expOffsetSeconds ?? 3600);
    const payload: Record<string, unknown> = {
      email: o.email ?? 'advocate@example.com',
      email_verified: true,
      sub: o.sub ?? 'sub-0001',
      exp,
      ...o.extra,
    };
    return [b64url({ alg: 'RS256', typ: 'JWT' }), b64url(payload), 'sig'].join('.');
  };

  const grantedDrive = (accessToken = 'fake-drive-1', expiresInSeconds = 3600): DriveAnswer => ({
    state: 'granted',
    accessToken,
    expiresInSeconds,
  });

  const okAnswer = (
    o: { idToken?: string | null; drive?: DriveAnswer; needsConsent?: boolean } = {},
  ): AuthResult<AuthAnswer> => ({
    ok: true,
    data: {
      idToken: o.idToken === undefined ? token() : o.idToken,
      drive: o.drive ?? grantedDrive(),
      needsConsent: o.needsConsent ?? false,
    },
  });

  const one = createOneSignIn({
    older,
    redirect,
    client,
    storage,
    nowMs: () => now,
    setTimer,
    clearTimer,
    onWake,
    isOnline: () => online,
  });

  return {
    one,
    older,
    redirect,
    client,
    storage,
    storageMap,
    setTimer,
    clearTimer,
    advance,
    flush,
    wake,
    onWake,
    setFinish,
    setOnline: (value: boolean) => {
      online = value;
    },
    setNow: (value: number) => {
      now = value;
    },
    now: () => now,
    token,
    grantedDrive,
    okAnswer,
    emitOlder,
    setOlderSession: (s: GoogleSession | null) => {
      olderSession = s;
    },
  };
};

const pending = async (p: Promise<unknown>) => {
  let settled = false;
  void p.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
  return !settled;
};

const codeReturn = (o: Partial<{ drive: boolean; asked: 'normal' | 'choose' | 'consent' | 'silent' }> = {}) =>
  ({
    kind: 'code',
    code: 'fake-code-1',
    codeVerifier: 'fake-verifier-1',
    drive: o.drive ?? true,
    asked: o.asked ?? 'normal',
  }) as RedirectReturn;

describe('oneSignIn: button mode', () => {
  it('chooses button only on a clear false and sends every GoogleAuth call to the older object', async () => {
    const h = makeHarness({ oneSignIn: async () => false });
    const early = vi.fn();
    h.one.onChange(early);
    await h.one.init('client-1');

    expect(h.one.mode()).toBe('button');
    expect(h.older.init).toHaveBeenCalledWith('client-1');
    expect(h.older.onChange).toHaveBeenCalledWith(early);
    expect(h.one.notice()).toBeNull();
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveTokens()).toBe(h.one.driveTokens());
    expect(await h.one.disconnectDrive()).toBe(false);

    const olderSession = { idToken: 'fake-id-1', email: 'advocate@example.com', sub: 'sub-0001', expiresAtMs: 9e12 };
    h.setOlderSession(olderSession);
    expect(h.one.current()).toBe(olderSession);
    const el = {} as HTMLElement;
    h.one.renderButton(el);
    expect(h.older.renderButton).toHaveBeenCalledWith(el);

    h.emitOlder(olderSession);
    expect(early).toHaveBeenCalledWith(olderSession);

    const late = vi.fn();
    h.one.onChange(late);
    expect(h.older.onChange).toHaveBeenCalledWith(late);
    h.emitOlder(null);
    expect(late).toHaveBeenCalledWith(null);

    h.one.begin({ drive: true });
    expect(h.redirect.start).not.toHaveBeenCalled();

    h.one.signOut();
    expect(h.older.signOut).toHaveBeenCalled();
  });

  it('never uses the older object or loads anything in redirect mode', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    expect(h.one.mode()).toBe('redirect');
    expect(h.older.init).not.toHaveBeenCalled();
    expect(h.older.onChange).not.toHaveBeenCalled();
    h.one.renderButton({} as HTMLElement);
    expect(h.older.renderButton).not.toHaveBeenCalled();
    h.one.signOut();
    expect(h.older.signOut).not.toHaveBeenCalled();
  });

  it('never sends a return code to the relay in button mode', async () => {
    const h = makeHarness({ oneSignIn: async () => false, finish: codeReturn() });
    await h.one.init('client-1');
    expect(h.client.code).not.toHaveBeenCalled();
    expect(h.one.current()).toBeNull();
  });
});

describe('oneSignIn: init and the order of work', () => {
  it('finishes the return first, then asks for config, then sends the code', async () => {
    const order: string[] = [];
    const h = makeHarness({
      finish: codeReturn(),
      oneSignIn: async () => {
        order.push('config');
        return true;
      },
      code: async () => {
        order.push('code');
        return h.okAnswer();
      },
    });
    h.redirect.finish.mockImplementation(() => {
      order.push('finish');
      return codeReturn();
    });
    await h.one.init('client-1');
    expect(order).toEqual(['finish', 'config', 'code']);
  });

  it('rejects when the relay does not answer /config and a later init may try again', async () => {
    const h = makeHarness();
    h.client.oneSignIn.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    await expect(h.one.init('client-1')).rejects.toThrow();
    expect(h.redirect.finish).toHaveBeenCalledTimes(1);
    expect(h.redirect.finish.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      h.client.oneSignIn.mock.invocationCallOrder[0] ?? 0,
    );
    expect(h.one.mode()).not.toBe('button');
    expect(h.one.notice()).toBe('unavailable');

    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(2);
    expect(h.redirect.finish).toHaveBeenCalledTimes(1);
    expect(h.one.notice()).toBeNull();
  });

  it('keeps the captured code for a retry after an unanswered config', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.oneSignIn.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    h.client.code.mockResolvedValue(h.okAnswer());
    await expect(h.one.init('client-1')).rejects.toThrow();
    await h.one.init('client-1');
    expect(h.client.code).toHaveBeenCalledWith('fake-code-1', 'fake-verifier-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('treats a thrown config call like an unanswered one', async () => {
    const h = makeHarness();
    h.client.oneSignIn.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true);
    await expect(h.one.init('client-1')).rejects.toThrow();
    await h.one.init('client-1');
    expect(h.one.mode()).toBe('redirect');
  });

  it('two init calls at once share one finish and one config call', async () => {
    const d = deferred<boolean | null>();
    const h = makeHarness({ oneSignIn: () => d.promise });
    const p1 = h.one.init('client-1');
    const p2 = h.one.init('client-1');
    expect(p1).toBe(p2);
    expect(h.redirect.finish).toHaveBeenCalledTimes(1);
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(1);
    d.resolve(true);
    await p1;
    await p2;
    expect(h.one.mode()).toBe('redirect');
  });

  it('does not repeat a mismatch or refused return and never calls the relay for it', async () => {
    const mismatch = makeHarness({ finish: { kind: 'mismatch' } });
    await mismatch.one.init('client-1');
    expect(mismatch.one.notice()).toBe('mismatch');
    expect(mismatch.client.code).not.toHaveBeenCalled();
    expect(mismatch.one.current()).toBeNull();

    const refused = makeHarness({ finish: { kind: 'refused' } });
    await refused.one.init('client-1');
    expect(refused.one.notice()).toBe('refused');
    expect(refused.client.code).not.toHaveBeenCalled();
  });

  it('reads a damaged return as a mismatch and calls nothing', async () => {
    const h = makeHarness({ finish: { kind: 'weird' } as unknown as RedirectReturn });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('mismatch');
    expect(h.client.code).not.toHaveBeenCalled();
  });

  it('treats a thrown finish as a mismatch', async () => {
    const h = makeHarness({ finish: { kind: 'mismatch' } });
    h.redirect.finish.mockImplementation(() => {
      throw new Error('damaged address');
    });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('mismatch');
  });
});

describe('oneSignIn: silent restore', () => {
  it('starts one silent redirect when there is no return, the relay offers it, online and arzi.signin present', async () => {
    const h = makeHarness({
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'silent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
  });

  it('uses the drive choice remembered for that account', async () => {
    const h = makeHarness({
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: false }) },
    });
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'silent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
  });

  it('does not redirect when offline or when no sign-in is remembered', async () => {
    const offline = makeHarness({
      online: false,
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    await offline.one.init('client-1');
    expect(offline.redirect.start).not.toHaveBeenCalled();

    const nothing = makeHarness();
    await nothing.one.init('client-1');
    expect(nothing.redirect.start).not.toHaveBeenCalled();
  });

  it('ignores a damaged arzi.signin value', async () => {
    const values = [
      'not json',
      'null',
      '[]',
      '{}',
      JSON.stringify({ sub: '', drive: true }),
      JSON.stringify({ sub: 7, drive: true }),
      JSON.stringify({ sub: 'sub-0001', drive: 'yes' }),
      JSON.stringify({ sub: 'sub-0001' }),
      JSON.stringify({ sub: 'sub-0001', drive: true, idToken: 'fake-id-1' }),
    ];
    for (const value of values) {
      const h = makeHarness({ initialStorage: { 'arzi.signin': value } });
      await h.one.init('client-1');
      expect(h.redirect.start).not.toHaveBeenCalled();
      expect(h.one.current()).toBeNull();
    }
  });

  it('does not throw when storage cannot be read', async () => {
    const h = makeHarness();
    h.storage.getItem.mockImplementation(() => {
      throw new Error('blocked');
    });
    await h.one.init('client-1');
    expect(h.redirect.start).not.toHaveBeenCalled();
  });

  it('a quiet return is not repeated on that load and shows no error', async () => {
    const h = makeHarness({
      finish: { kind: 'quiet' },
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    await h.one.init('client-1');
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.notice()).toBeNull();
    expect(h.one.current()).toBeNull();
  });

  it('resolves init with unavailable when the silent redirect cannot start', async () => {
    const h = makeHarness({
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
      start: async () => {
        throw new Error('no session storage');
      },
    });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('unavailable');
  });
});

describe('oneSignIn: code return', () => {
  it('signs in from the code answer, saves only {sub, drive} and tells listeners', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');

    expect(h.client.code).toHaveBeenCalledWith('fake-code-1', 'fake-verifier-1');
    const session = h.one.current();
    expect(session).toMatchObject({ email: 'advocate@example.com', sub: 'sub-0001', idToken: expect.any(String) });
    expect(session?.expiresAtMs).toBe(Math.floor(h.now() / 1000) * 1000 + 3600_000);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({ sub: 'sub-0001' }));
    expect(h.one.driveGranted()).toBe(true);
    expect(h.one.notice()).toBeNull();
    expect(h.storage.setItem).toHaveBeenCalledWith('arzi.signin', JSON.stringify({ sub: 'sub-0001', drive: true }));
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    await expect(h.one.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
  });

  it('saves drive false and grants no Drive token when the relay returned drive off', async () => {
    const h = makeHarness({ finish: codeReturn({ drive: false }) });
    h.client.code.mockResolvedValue(h.okAnswer({ drive: { state: 'off' } }));
    await h.one.init('client-1');
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('maps relay failures to notices and creates no session', async () => {
    const cases: Array<{ reason: 'refused' | 'not_allowed' | 'unavailable'; notice: string }> = [
      { reason: 'refused', notice: 'refused' },
      { reason: 'not_allowed', notice: 'not_allowed' },
      { reason: 'unavailable', notice: 'unavailable' },
    ];
    for (const c of cases) {
      const h = makeHarness({ finish: codeReturn() });
      h.client.code.mockResolvedValue({ ok: false, reason: c.reason });
      const cb = vi.fn();
      h.one.onChange(cb);
      await h.one.init('client-1');
      expect(h.one.notice()).toBe(c.notice);
      expect(h.one.current()).toBeNull();
      expect(cb).not.toHaveBeenCalled();
      expect(h.storageMap.has('arzi.signin')).toBe(false);
    }
  });

  it('treats a thrown code call as unavailable', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockRejectedValue(new Error('network'));
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('unavailable');
    expect(h.one.current()).toBeNull();
  });

  it('accepts no damaged ID token as a session', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const bad = [
      'garbage',
      h.token({ extra: { email_verified: false } }),
      h.token({ extra: { email: undefined } }),
      h.token({ extra: { sub: '' } }),
      h.token({ extra: { exp: 'later' } }),
      h.token({ expOffsetSeconds: -10 }),
    ];
    for (const token of bad) {
      h.client.code.mockResolvedValueOnce(h.okAnswer({ idToken: token }));
      const cb = vi.fn();
      h.one.onChange(cb);
      await h.one.init('client-1');
      expect(h.one.current()).toBeNull();
      expect(cb).not.toHaveBeenCalled();
      expect(h.one.notice()).toBe('unavailable');
      expect(h.storageMap.has('arzi.signin')).toBe(false);
    }
  });

  it('treats a code answer with a null ID token as unavailable', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer({ idToken: null }));
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('unavailable');
    expect(h.one.current()).toBeNull();
  });

  it('a code answer that arrives after sign-out is dropped', async () => {
    const d = deferred<AuthResult<AuthAnswer>>();
    const h = makeHarness({ finish: codeReturn(), code: () => d.promise });
    const cb = vi.fn();
    h.one.onChange(cb);
    const p = h.one.init('client-1');
    await h.flush();
    h.one.signOut();
    d.resolve(h.okAnswer());
    await p;
    expect(h.one.current()).toBeNull();
    expect(h.storageMap.has('arzi.signin')).toBe(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(null);
  });

  it('a sign-in does not fail when storage refuses the write', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.storage.setItem.mockImplementation(() => {
      throw new Error('full');
    });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
  });
});

describe('oneSignIn: needsConsent and consent redirects', () => {
  it('starts one consent redirect after a normal request with needsConsent and stays pending', async () => {
    const h = makeHarness({ finish: codeReturn({ drive: true, asked: 'normal' }) });
    h.client.code.mockResolvedValue(h.okAnswer({ needsConsent: true }));
    const cb = vi.fn();
    h.one.onChange(cb);
    const p = h.one.init('client-1');
    await h.flush();
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ sub: 'sub-0001' }));
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
    void h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
  });

  it('starts one consent redirect after a silent request with needsConsent', async () => {
    const h = makeHarness({ finish: codeReturn({ drive: false, asked: 'silent' }) });
    h.client.code.mockResolvedValue(h.okAnswer({ needsConsent: true, drive: { state: 'off' } }));
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
  });

  it('never redirects after a consent request, so there is no loop', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'consent' }) });
    h.client.code.mockResolvedValue(h.okAnswer({ needsConsent: true }));
    await h.one.init('client-1');
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('does not redirect after a choose request either', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'choose' }) });
    h.client.code.mockResolvedValue(h.okAnswer({ needsConsent: true }));
    await h.one.init('client-1');
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('a sequence of loads can make at most one redirect by itself per load and cannot loop', async () => {
    const initialStorage = { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) };
    const first = makeHarness({ initialStorage });
    const firstPending = first.one.init('client-1');
    await first.flush();
    expect(first.redirect.start).toHaveBeenCalledTimes(1);
    expect(first.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'silent', accountHint: 'sub-0001' });
    expect(await pending(firstPending)).toBe(true);

    const second = makeHarness({ initialStorage, finish: codeReturn({ asked: 'silent' }) });
    second.client.code.mockResolvedValue(second.okAnswer({ needsConsent: true }));
    const secondPending = second.one.init('client-1');
    await second.flush();
    expect(second.redirect.start).toHaveBeenCalledTimes(1);
    expect(second.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(secondPending)).toBe(true);

    const third = makeHarness({ initialStorage, finish: codeReturn({ asked: 'consent' }) });
    third.client.code.mockResolvedValue(third.okAnswer({ needsConsent: true }));
    await third.one.init('client-1');
    expect(third.redirect.start).not.toHaveBeenCalled();
    expect(third.one.current()?.sub).toBe('sub-0001');

    const neverReturned = makeHarness({ finish: { kind: 'quiet' }, initialStorage });
    await neverReturned.one.init('client-1');
    expect(neverReturned.redirect.start).not.toHaveBeenCalled();
  });
});

describe('oneSignIn: begin', () => {
  it('starts a normal redirect with the drive choice, the sub hint and never the email', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'normal', accountHint: 'sub-0001' });
    const request = h.redirect.start.mock.calls[0]?.[0];
    expect(JSON.stringify(request)).not.toContain('advocate@example.com');
  });

  it('uses choose without a hint for another account', async () => {
    const h = makeHarness({ initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) } });
    h.setFinish({ kind: 'quiet' });
    await h.one.init('client-1');
    h.redirect.start.mockClear();
    h.one.begin({ drive: false, choose: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'choose' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
  });

  it('uses consent when the last answer said needsConsent', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'consent' }) });
    h.client.code.mockResolvedValue(h.okAnswer({ needsConsent: true }));
    await h.one.init('client-1');
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('after sign-out begins normal with no hint', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    h.one.signOut();
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'normal' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
  });

  it('records unavailable when the redirect cannot start', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    h.redirect.start.mockRejectedValueOnce(new Error('blocked'));
    h.one.begin({ drive: true });
    await h.flush();
    expect(h.one.notice()).toBe('unavailable');
  });
});

describe('oneSignIn: renewal', () => {
  it('renews five minutes before the ID token ends and tells listeners about each renewed token', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const firstToken = h.token();
    h.client.code.mockResolvedValue(h.okAnswer({ idToken: firstToken }));
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.client.code.mockClear();

    h.client.renew.mockImplementation(async () => h.okAnswer({ idToken: h.token({ expOffsetSeconds: 3600 }) }));
    h.advance(3299_999);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.client.renew).toHaveBeenCalledWith(firstToken);
    const renewed = h.one.current();
    expect(renewed?.idToken).not.toBe(firstToken);
    expect(renewed?.sub).toBe('sub-0001');
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({ idToken: renewed?.idToken }));

    // the new token gets its own renewal five minutes before its end
    h.client.renew.mockClear();
    h.advance(3299_999);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('retries a failed renewal after 30 seconds, then 60, then every 2 minutes until the token ends', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    h.client.renew.mockResolvedValue({ ok: false, reason: 'unavailable' });
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');

    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.sub).toBe('sub-0001');

    h.advance(29_999);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);

    h.advance(59_999);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(3);

    h.advance(119_999);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(3);
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);

    h.advance(89_999);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(cb).toHaveBeenCalledTimes(2);

    h.advance(600_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.notice()).toBeNull();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('treats a thrown renewal as a failed renewal and keeps the session', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    h.client.renew.mockRejectedValue(new Error('network'));
    await h.one.init('client-1');
    h.advance(3300_000);
    await h.flush();
    expect(h.one.current()?.sub).toBe('sub-0001');
    h.advance(30_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);
  });

  it('lets the session run to its end when the relay answers with no new ID token', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const firstToken = h.token();
    h.client.code.mockResolvedValue(h.okAnswer({ idToken: firstToken }));
    h.client.renew.mockResolvedValue(
      h.okAnswer({ idToken: null, drive: { state: 'off' }, needsConsent: true }),
    );
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.idToken).toBe(firstToken);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));

    h.advance(60_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.idToken).toBe(firstToken);

    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });

    h.advance(2400_000);
    await h.flush();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
  });

  it('drops a renewed token of another account and retries', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const firstToken = h.token();
    h.client.code.mockResolvedValue(h.okAnswer({ idToken: firstToken }));
    h.client.renew.mockImplementation(async () => h.okAnswer({ idToken: h.token({ sub: 'sub-other' }) }));
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');

    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.current()?.idToken).toBe(firstToken);
    expect(cb).toHaveBeenCalledTimes(1);

    h.advance(30_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);
  });

  it('drops a damaged renewed token too', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const firstToken = h.token();
    h.client.code.mockResolvedValue(h.okAnswer({ idToken: firstToken }));
    h.client.renew.mockImplementation(async () => h.okAnswer({ idToken: h.token({ extra: { email_verified: false } }) }));
    await h.one.init('client-1');
    h.advance(3300_000);
    await h.flush();
    expect(h.one.current()?.idToken).toBe(firstToken);
  });

  it('renews on wake only when less than five minutes are left', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    const start = h.now();
    h.client.renew.mockClear();

    h.setNow(start + 3300_000);
    h.wake();
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();

    h.setNow(start + 3300_001);
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('runs one renewal at a time when the timer, wake and drive all ask at once', async () => {
    const d = deferred<AuthResult<AuthAnswer>>();
    const h = makeHarness({ finish: codeReturn(), renew: () => d.promise });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    const start = h.now();
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    h.setNow(start + 3300_000 + 5000);
    h.wake();
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    d.resolve(h.okAnswer({ idToken: h.token() }));
    await h.flush();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('ends the session on wake when the token has already ended', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.setNow(h.now() + 3600_001);
    h.wake();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('current() ends an expired session and tells listeners once', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.setNow(h.now() + 3600_001);
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(h.one.current()).toBeNull();
    expect(h.one.driveGranted()).toBe(false);
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

describe('oneSignIn: driveTokens', () => {
  it('gives the token in hand until a minute before its end, then renews through the relay', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 120 } }),
    );
    await h.one.init('client-1');
    const source = h.one.driveTokens();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');
    expect(h.client.renew).not.toHaveBeenCalled();

    h.advance(59_999);
    await h.flush();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');
    expect(h.client.renew).not.toHaveBeenCalled();

    h.client.renew.mockImplementation(async () =>
      h.okAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }),
    );
    h.advance(1);
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-2');
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('shares one renewal between calls that arrive together', async () => {
    const d = deferred<AuthResult<AuthAnswer>>();
    const h = makeHarness({ finish: codeReturn(), renew: () => d.promise });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } }),
    );
    await h.one.init('client-1');
    const source = h.one.driveTokens();
    const p1 = source.getAccessToken();
    const p2 = source.getAccessToken();
    expect(p2).toBe(p1);
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    d.resolve(h.okAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }));
    await expect(p1).resolves.toBe('fake-drive-2');
    await expect(p2).resolves.toBe('fake-drive-2');
  });

  it('rejects and clears the grant when the renewal turns Drive off', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } }),
    );
    await h.one.init('client-1');
    h.client.renew.mockImplementation(async () =>
      h.okAnswer({ idToken: h.token(), drive: { state: 'off' }, needsConsent: true }),
    );
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('rejects after sign-out and drops an answer still on its way', async () => {
    const d = deferred<AuthResult<AuthAnswer>>();
    const h = makeHarness({ finish: codeReturn(), renew: () => d.promise });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } }),
    );
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    const p = h.one.driveTokens().getAccessToken();
    h.one.signOut();
    d.resolve(h.okAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }));
    await expect(p).rejects.toThrow();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith(null);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.has('arzi.signin')).toBe(false);
  });

  it('revoke forgets the token here so the next call renews and drops an answer on its way', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 3600 } }),
    );
    await h.one.init('client-1');
    const source = h.one.driveTokens();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');

    h.client.renew.mockImplementation(async () =>
      h.okAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }),
    );
    source.revoke();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-2');
    expect(h.client.renew).toHaveBeenCalledTimes(1);

    const d = deferred<AuthResult<AuthAnswer>>();
    h.client.renew.mockImplementation(() => d.promise);
    source.revoke();
    const p = source.getAccessToken();
    source.revoke();
    d.resolve(h.okAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-3', 3600) }));
    await expect(p).rejects.toThrow();
  });

  it('treats a damaged granted drive answer as off', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.okAnswer({ drive: { state: 'granted', accessToken: '', expiresInSeconds: 3600 } }),
    );
    await h.one.init('client-1');
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
  });

  it('rejects when not signed in', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
  });
});

describe('oneSignIn: sign out and end of session', () => {
  it('sign out clears memory and arzi.signin, tells listeners and cancels timers', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.client.renew.mockClear();

    h.one.signOut();
    expect(h.one.current()).toBeNull();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storage.removeItem).toHaveBeenCalledWith('arzi.signin');
    expect(h.storageMap.has('arzi.signin')).toBe(false);
    expect(cb).toHaveBeenLastCalledWith(null);

    h.advance(4000_000);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    expect(h.redirect.start).not.toHaveBeenCalled();
  });

  it('end of session tells listeners once and keeps arzi.signin for the next load', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    const cb = vi.fn();
    h.one.onChange(cb);
    await h.one.init('client-1');
    h.advance(3600_000);
    await h.flush();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    h.advance(1000_000);
    await h.flush();
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('sign out does not fail when storage refuses removal', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    h.storage.removeItem.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => h.one.signOut()).not.toThrow();
    expect(h.one.current()).toBeNull();
  });
});

describe('oneSignIn: disconnectDrive', () => {
  it('withdraws Drive for the signed-in session and clears the local grant', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    const idToken = h.one.current()?.idToken;

    await expect(h.one.disconnectDrive()).resolves.toBe(true);
    expect(h.client.disconnect).toHaveBeenCalledWith(idToken);
    expect(h.one.driveGranted()).toBe(false);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('returns false and keeps the grant when the relay did not confirm', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.okAnswer());
    await h.one.init('client-1');
    h.client.disconnect.mockResolvedValue({ ok: false, reason: 'unavailable' });
    await expect(h.one.disconnectDrive()).resolves.toBe(false);
    expect(h.one.driveGranted()).toBe(true);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));

    h.client.disconnect.mockRejectedValue(new Error('network'));
    await expect(h.one.disconnectDrive()).resolves.toBe(false);
    expect(h.one.driveGranted()).toBe(true);
  });

  it('returns false when signed out or in button mode, with no relay call', async () => {
    const signedOut = makeHarness();
    await signedOut.one.init('client-1');
    await expect(signedOut.one.disconnectDrive()).resolves.toBe(false);
    expect(signedOut.client.disconnect).not.toHaveBeenCalled();

    const button = makeHarness({ oneSignIn: async () => false });
    await button.one.init('client-1');
    await expect(button.one.disconnectDrive()).resolves.toBe(false);
    expect(button.client.disconnect).not.toHaveBeenCalled();
  });
});
