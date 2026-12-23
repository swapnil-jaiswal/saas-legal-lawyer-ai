import { describe, expect, it, vi } from 'vitest';
import { RENEWAL_LIFETIME_MS } from '@arzi/core/apiAuth';
import type { AuthCodeAnswer, AuthRenewAnswer, DriveAnswer } from '@arzi/core/apiAuth';
import type { GoogleAuth, GoogleSession } from '../contract';
import type { AuthResult, RedirectRequest, RedirectReturn } from '../contractAuth';
import { createOneSignIn } from './oneSignIn';

const RENEW_KEY = 'k'.repeat(43);
const HOUR = 3600_000;
const MIN = 60_000;
const DAY = 24 * HOUR;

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
    code?: (o: { code: string; codeVerifier: string; drive: boolean; browser: string }) => Promise<AuthResult<AuthCodeAnswer>>;
    reload?: () => void;
    renew?: (o: { sub: string; renewKey: string }) => Promise<AuthResult<AuthRenewAnswer>>;
    signOut?: (o: { sub: string; renewKey: string }) => Promise<void>;
    disconnect?: (idToken: string, driveToken: string | null) => Promise<AuthResult<boolean>>;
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
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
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
        (async (_o: {
          code: string;
          codeVerifier: string;
          drive: boolean;
          browser: string;
        }): Promise<AuthResult<AuthCodeAnswer>> => ({ ok: false, reason: 'unavailable' })),
    ),
    renew: vi.fn(
      opts.renew ??
        (async (_o: { sub: string; renewKey: string }): Promise<AuthResult<AuthRenewAnswer>> => ({
          ok: false,
          reason: 'unavailable',
        })),
    ),
    signOut: vi.fn(opts.signOut ?? (async (_o: { sub: string; renewKey: string }): Promise<void> => undefined)),
    disconnect: vi.fn(
      opts.disconnect ??
        (async (_idToken: string, _driveToken: string | null): Promise<AuthResult<boolean>> => ({
          ok: true,
          data: true,
        })),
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

  const codeAnswer = (
    o: {
      idToken?: string | null;
      drive?: DriveAnswer;
      renewKey?: string | null;
      needsConsent?: boolean;
    } = {},
  ): AuthResult<AuthCodeAnswer> => ({
    ok: true,
    data: {
      idToken: (o.idToken === undefined ? token() : o.idToken) as string,
      drive: o.drive ?? grantedDrive(),
      renewKey: o.renewKey === undefined ? RENEW_KEY : o.renewKey,
      needsConsent: o.needsConsent ?? false,
    },
  });

  const renewAnswer = (
    o: { idToken?: string | null; drive?: DriveAnswer } = {},
  ): AuthResult<AuthRenewAnswer> => ({
    ok: true,
    data: {
      idToken: (o.idToken === undefined ? token() : o.idToken) as string,
      drive: o.drive ?? grantedDrive('fake-drive-2'),
    },
  });

  const reload = vi.fn(opts.reload ?? (() => undefined));
  const newBrowserId = vi.fn(() => 'browserId-' + 'x'.repeat(20));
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
    reload,
    newBrowserId,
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
    reload,
    newBrowserId,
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
    codeAnswer,
    renewAnswer,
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
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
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

const signedInHarness = async (
  opts: Parameters<typeof makeHarness>[0] = {},
  codeOpts: Parameters<ReturnType<typeof makeHarness>['codeAnswer']>[0] = {},
) => {
  const h = makeHarness({ finish: codeReturn(), ...opts });
  h.client.code.mockResolvedValue(h.codeAnswer(codeOpts));
  await h.one.init('client-1');
  return h;
};

describe('oneSignIn: button mode', () => {
  it('chooses button only on a clear false and sends every GoogleAuth call to the older object', async () => {
    const h = makeHarness({ oneSignIn: async () => false });
    const early = vi.fn();
    const stateCb = vi.fn();
    h.one.onChange(early);
    h.one.onState(stateCb);
    await h.one.init('client-1');

    expect(h.one.mode()).toBe('button');
    expect(h.older.init).toHaveBeenCalledWith('client-1');
    expect(h.older.onChange).toHaveBeenCalledWith(early);
    expect(h.one.notice()).toBeNull();
    expect(h.one.needsSignIn()).toBe(false);
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveTokens()).toBe(h.one.driveTokens());
    expect(await h.one.disconnectDrive()).toBe(false);
    expect(stateCb).not.toHaveBeenCalled();
    expect(typeof h.one.onState(vi.fn())).toBe('function');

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
    expect(h.one.needsSignIn()).toBe(false);
    expect(stateCb).not.toHaveBeenCalled();

    h.one.signOut();
    expect(h.older.signOut).toHaveBeenCalled();
    expect(stateCb).not.toHaveBeenCalled();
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
  it('finishes the return first, then asks for config, then sends the code with its drive choice', async () => {
    const order: string[] = [];
    const h = makeHarness({
      finish: codeReturn(),
      oneSignIn: async () => {
        order.push('config');
        return true;
      },
      code: async () => {
        order.push('code');
        return h.codeAnswer();
      },
    });
    h.redirect.finish.mockImplementation(() => {
      order.push('finish');
      return codeReturn();
    });
    await h.one.init('client-1');
    expect(order).toEqual(['finish', 'config', 'code']);
    expect(h.client.code).toHaveBeenCalledWith({
      code: 'fake-code-1',
      codeVerifier: 'fake-verifier-1',
      drive: true,
      browser: 'browserId-' + 'x'.repeat(20),
    });
  });

  it('rejects when the relay does not answer /config, tells state listeners and a later init may try again', async () => {
    const h = makeHarness();
    const stateCb = vi.fn();
    h.one.onState(stateCb);
    h.client.oneSignIn.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    await expect(h.one.init('client-1')).rejects.toThrow();
    expect(h.redirect.finish).toHaveBeenCalledTimes(1);
    expect(h.redirect.finish.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      h.client.oneSignIn.mock.invocationCallOrder[0] ?? 0,
    );
    expect(h.one.mode()).not.toBe('button');
    expect(h.one.notice()).toBe('unavailable');
    expect(stateCb).toHaveBeenCalled();

    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(2);
    expect(h.redirect.finish).toHaveBeenCalledTimes(1);
    expect(h.one.notice()).toBeNull();
  });

  it('keeps the captured code for a retry after an unanswered config', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.oneSignIn.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    h.client.code.mockResolvedValue(h.codeAnswer());
    await expect(h.one.init('client-1')).rejects.toThrow();
    await h.one.init('client-1');
    expect(h.client.code).toHaveBeenCalledWith({
      code: 'fake-code-1',
      codeVerifier: 'fake-verifier-1',
      drive: true,
      browser: 'browserId-' + 'x'.repeat(20),
    });
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('does not send a captured code older than 10 minutes: the retry load goes on as one without a return', async () => {
    const h = makeHarness({
      finish: codeReturn(),
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    h.client.oneSignIn.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    h.client.code.mockResolvedValue(h.codeAnswer());
    await expect(h.one.init('client-1')).rejects.toThrow();
    h.setNow(h.now() + 10 * MIN + 1);
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.client.code).not.toHaveBeenCalled();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'silent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
    expect(h.one.current()).toBeNull();
    expect(h.one.notice()).toBeNull();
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
  it('starts one silent redirect when there is no return, the relay offers it, online and arzi.signin names an account', async () => {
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

  it('does not redirect when offline, when nothing is remembered or after a sign-out', async () => {
    const offline = makeHarness({
      online: false,
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    await offline.one.init('client-1');
    expect(offline.redirect.start).not.toHaveBeenCalled();

    const nothing = makeHarness();
    await nothing.one.init('client-1');
    expect(nothing.redirect.start).not.toHaveBeenCalled();

    const signedOut = makeHarness({
      initialStorage: { 'arzi.signin': JSON.stringify({ choose: true }) },
    });
    await signedOut.one.init('client-1');
    expect(signedOut.redirect.start).not.toHaveBeenCalled();
  });

  it('ignores a damaged arzi.signin value', async () => {
    const values = [
      'not json',
      'null',
      '[]',
      '{}',
      JSON.stringify({ choose: false }),
      JSON.stringify({ choose: true, sub: 'sub-0001' }),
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

  it('resolves init with storage_blocked when the silent redirect cannot store its request', async () => {
    const h = makeHarness({
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
      start: async () => {
        throw new Error('storage_blocked');
      },
    });
    const stateCb = vi.fn();
    h.one.onState(stateCb);
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('storage_blocked');
    expect(stateCb).toHaveBeenCalled();
    expect(h.one.current()).toBeNull();
  });

  it('resolves init with unavailable when the silent redirect fails for another reason', async () => {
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
  it('signs in from the code answer, saves only {sub, drive} and keeps the renewal key in memory', async () => {
    const h = await signedInHarness();
    expect(h.client.code).toHaveBeenCalledWith({
      code: 'fake-code-1',
      codeVerifier: 'fake-verifier-1',
      drive: true,
      browser: 'browserId-' + 'x'.repeat(20),
    });

    const session = h.one.current();
    expect(session).toMatchObject({ email: 'advocate@example.com', sub: 'sub-0001', idToken: expect.any(String) });
    expect(session?.expiresAtMs).toBe(Math.floor(h.now() / 1000) * 1000 + 3600_000);
    expect(h.one.driveGranted()).toBe(true);
    expect(h.one.notice()).toBeNull();
    expect(h.one.needsSignIn()).toBe(false);
    expect(h.storage.setItem).toHaveBeenCalledWith('arzi.signin', JSON.stringify({ sub: 'sub-0001', drive: true }));
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    expect([...h.storageMap.values()].join('\n')).not.toContain(RENEW_KEY);
    await expect(h.one.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
  });

  it('remembered drive is what was granted AND chosen', async () => {
    const off = await signedInHarness({}, { drive: { state: 'off' } });
    expect(off.one.driveGranted()).toBe(false);
    expect(off.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));

    const notChosen = makeHarness({ finish: codeReturn({ drive: false }) });
    notChosen.client.code.mockResolvedValue(notChosen.codeAnswer({ drive: notChosen.grantedDrive() }));
    await notChosen.one.init('client-1');
    expect(notChosen.one.driveGranted()).toBe(false);
    expect(notChosen.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(notChosen.one.driveTokens().getAccessToken()).rejects.toThrow();
  });

  it('saves drive false and grants no Drive token when the relay returned drive off', async () => {
    const h = await signedInHarness({}, { drive: { state: 'off' } });
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('maps relay failures to notices, tells state listeners and creates no session', async () => {
    const cases: Array<{ reason: 'refused' | 'not_allowed' | 'unavailable'; notice: string }> = [
      { reason: 'refused', notice: 'refused' },
      { reason: 'not_allowed', notice: 'not_allowed' },
      { reason: 'unavailable', notice: 'unavailable' },
    ];
    for (const c of cases) {
      const h = makeHarness({ finish: codeReturn() });
      h.client.code.mockResolvedValue({ ok: false, reason: c.reason });
      const cb = vi.fn();
      const stateCb = vi.fn();
      h.one.onChange(cb);
      h.one.onState(stateCb);
      await h.one.init('client-1');
      expect(h.one.notice()).toBe(c.notice);
      expect(h.one.current()).toBeNull();
      expect(cb).not.toHaveBeenCalled();
      expect(stateCb).toHaveBeenCalled();
      expect(h.storageMap.has('arzi.signin')).toBe(false);
    }
  });

  it('not_allowed removes arzi.signin so a later load does not go to Google by itself', async () => {
    const h = makeHarness({
      finish: codeReturn(),
      initialStorage: { 'arzi.signin': JSON.stringify({ sub: 'sub-0001', drive: true }) },
    });
    h.client.code.mockResolvedValue({ ok: false, reason: 'not_allowed' });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('not_allowed');
    expect(h.storageMap.has('arzi.signin')).toBe(false);
    expect(h.one.current()).toBeNull();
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
      h.client.code.mockResolvedValueOnce(h.codeAnswer({ idToken: token }));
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
    h.client.code.mockResolvedValue(h.codeAnswer({ idToken: null }));
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('unavailable');
    expect(h.one.current()).toBeNull();
  });

  it('a code answer that arrives after sign-out is dropped', async () => {
    const d = deferred<AuthResult<AuthCodeAnswer>>();
    const h = makeHarness({ finish: codeReturn(), code: () => d.promise });
    const cb = vi.fn();
    h.one.onChange(cb);
    const p = h.one.init('client-1');
    await h.flush();
    h.one.signOut();
    d.resolve(h.codeAnswer());
    await p;
    expect(h.one.current()).toBeNull();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(null);
  });

  it('a sign-in does not fail when storage refuses the write', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.storage.setItem.mockImplementation(() => {
      throw new Error('full');
    });
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('tells onChange and onState when a sign-in establishes a session', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.codeAnswer());
    const cb = vi.fn();
    const stateCb = vi.fn();
    h.one.onChange(cb);
    h.one.onState(stateCb);
    await h.one.init('client-1');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({ sub: 'sub-0001' }));
    expect(stateCb).toHaveBeenCalled();
  });
});

describe('oneSignIn: needsConsent and consent redirects', () => {
  it('starts one consent redirect after a normal request with needsConsent and stays pending', async () => {
    const h = makeHarness({ finish: codeReturn({ drive: true, asked: 'normal' }) });
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null }));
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
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null, drive: { state: 'off' } }));
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
  });

  it('never redirects after a consent request, so there is no loop', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'consent' }) });
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null }));
    await h.one.init('client-1');
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('starts one consent redirect after a choose request too, and stays pending', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'choose' }) });
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null }));
    const p = h.one.init('client-1');
    await h.flush();
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(p)).toBe(true);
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
    second.client.code.mockResolvedValue(second.codeAnswer({ needsConsent: true, renewKey: null }));
    const secondPending = second.one.init('client-1');
    await second.flush();
    expect(second.redirect.start).toHaveBeenCalledTimes(1);
    expect(second.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
    expect(await pending(secondPending)).toBe(true);

    const third = makeHarness({ initialStorage, finish: codeReturn({ asked: 'consent' }) });
    third.client.code.mockResolvedValue(third.codeAnswer({ needsConsent: true, renewKey: null }));
    await third.one.init('client-1');
    expect(third.redirect.start).not.toHaveBeenCalled();
    expect(third.one.current()?.sub).toBe('sub-0001');

    const neverReturned = makeHarness({ finish: { kind: 'quiet' }, initialStorage });
    await neverReturned.one.init('client-1');
    expect(neverReturned.redirect.start).not.toHaveBeenCalled();
  });

  it('reports storage_blocked after a consent redirect cannot start and leaves the page usable', async () => {
    const h = makeHarness({
      finish: codeReturn({ asked: 'normal' }),
      start: async () => {
        throw new Error('storage_blocked');
      },
    });
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null }));
    const stateCb = vi.fn();
    h.one.onState(stateCb);
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('storage_blocked');
    expect(stateCb).toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });
});

describe('oneSignIn: begin', () => {
  it('starts a normal redirect with the drive choice, the sub hint and never the email', async () => {
    const h = await signedInHarness();
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'normal', accountHint: 'sub-0001' });
    const request = h.redirect.start.mock.calls[0]?.[0];
    expect(JSON.stringify(request)).not.toContain('advocate@example.com');
  });

  it('keeps the refusal when a choose start fails, so a plain press still offers the account list', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'not_allowed' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    h.redirect.start.mockRejectedValueOnce(new Error('storage_blocked'));
    h.redirect.start.mockClear();
    h.one.begin({ drive: false, choose: true });
    await h.flush();
    h.redirect.start.mockClear();
    h.one.begin({ drive: false });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'choose' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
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
    h.client.code.mockResolvedValue(h.codeAnswer({ needsConsent: true, renewKey: null }));
    await h.one.init('client-1');
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('after sign-out writes choose and begins with the account list and no hint', async () => {
    const h = await signedInHarness();
    h.one.signOut();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
    expect(h.client.signOut).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    const mark = h.storageMap.get('arzi.signout');
    expect(typeof mark).toBe('string');
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'choose', mark });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
  });

  it('uses choose after a sign-out even on a fresh load that remembered choose', async () => {
    const h = makeHarness({ initialStorage: { 'arzi.signin': JSON.stringify({ choose: true }) } });
    await h.one.init('client-1');
    h.redirect.start.mockClear();
    h.one.begin({ drive: false });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'choose' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
  });

  it('uses consent after a renewal was refused', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'refused' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('uses choose without a hint after a renewal was not allowed, so another account can be picked', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'not_allowed' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    h.redirect.start.mockClear();
    h.one.begin({ drive: false });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: false, kind: 'choose' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
  });

  it('reports storage_blocked, tells state listeners and leaves the page usable when start rejects', async () => {
    const h = await signedInHarness();
    const stateCb = vi.fn();
    h.one.onState(stateCb);
    h.redirect.start.mockRejectedValueOnce(new Error('storage_blocked'));
    expect(() => h.one.begin({ drive: true })).not.toThrow();
    await h.flush();
    expect(h.one.notice()).toBe('storage_blocked');
    expect(stateCb).toHaveBeenCalled();
    // The page is still usable: the session is there and another press can start again.
    expect(h.one.current()?.sub).toBe('sub-0001');
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
  });

  it('records unavailable when the redirect cannot start for another reason', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    const stateCb = vi.fn();
    h.one.onState(stateCb);
    h.redirect.start.mockRejectedValueOnce(new Error('blocked'));
    h.one.begin({ drive: true });
    await h.flush();
    expect(h.one.notice()).toBe('unavailable');
    expect(stateCb).toHaveBeenCalled();
  });

  it('records unavailable on a synchronous throw from start', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    h.redirect.start.mockImplementation((() => {
      throw new Error('storage_blocked');
    }) as unknown as (request: RedirectRequest) => Promise<void>);
    expect(() => h.one.begin({ drive: true })).not.toThrow();
    expect(h.one.notice()).toBe('storage_blocked');
  });
});

describe('oneSignIn: renewal', () => {
  it('renews five minutes before the ID token ends with sub and renewKey and tells listeners about each renewed token', async () => {
    const h = await signedInHarness();
    const firstToken = h.one.current()?.idToken;
    h.client.code.mockClear();

    h.client.renew.mockImplementation(async () => h.renewAnswer({ idToken: h.token({ expOffsetSeconds: 3600 }) }));
    h.advance(3299_999);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.client.renew).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    const renewed = h.one.current();
    expect(renewed?.idToken).not.toBe(firstToken);
    expect(renewed?.sub).toBe('sub-0001');
    expect([...h.storageMap.values()].join('\n')).not.toContain(RENEW_KEY);
    expect(h.one.needsSignIn()).toBe(false);

    // the new token gets its own renewal five minutes before its end
    h.client.renew.mockClear();
    h.advance(3299_999);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('retries unavailable after 30 seconds, then 60, then every 2 minutes, also after the token ended', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'unavailable' });

    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.needsSignIn()).toBe(false);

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
    h.advance(1); // 58:30
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);

    h.advance(119_999);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(4);
    h.advance(1); // 60:30, past the token's end
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(5);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.needsSignIn()).toBe(false);

    h.advance(120_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(6);
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.one.notice()).toBeNull();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('renews after the token has already ended on a wake while online', async () => {
    const h = await signedInHarness();
    const fresh = h.token({ expOffsetSeconds: 3600 });
    h.client.renew.mockImplementation(async () => h.renewAnswer({ idToken: fresh }));
    h.setNow(h.now() + HOUR + 1);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.needsSignIn()).toBe(false);
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.client.renew).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    expect(h.one.current()?.idToken).toBe(fresh);
  });

  it('renews on wake only while online and when less than five minutes are left', async () => {
    const h = await signedInHarness();
    const start = h.now();
    h.client.renew.mockClear();

    h.setOnline(false);
    h.setNow(start + HOUR + 1);
    h.wake();
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();

    h.setOnline(true);
    h.setNow(start + 3300_000);
    h.wake();
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();

    h.setNow(start + 3300_001);
    h.client.renew.mockResolvedValue(h.renewAnswer());
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('treats a thrown renewal as unavailable and keeps the session', async () => {
    const h = await signedInHarness();
    h.client.renew.mockRejectedValue(new Error('network'));
    h.advance(3300_000);
    await h.flush();
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.needsSignIn()).toBe(false);
    h.advance(30_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);
  });

  it('a refused renewal makes needsSignIn true and no renewal runs afterwards', async () => {
    const h = await signedInHarness();
    const cb = vi.fn();
    const stateCb = vi.fn();
    h.one.onChange(cb);
    h.one.onState(stateCb);
    h.client.renew.mockResolvedValue({ ok: false, reason: 'refused' });
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(cb).not.toHaveBeenCalled();
    expect(stateCb).toHaveBeenCalled();
    expect(h.one.notice()).toBe('refused');

    // The Drive token in hand may still be used until it ends, then getAccessToken rejects.
    await expect(h.one.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
    h.setNow(h.now() + 5 * MIN + 1);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();

    // No more renewals: neither timers nor a wake start one.
    h.advance(2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).not.toHaveBeenCalled();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('a not_allowed renewal makes needsSignIn true, removes arzi.signin and clears Drive', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'not_allowed' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.one.notice()).toBe('not_allowed');
    expect(h.storageMap.has('arzi.signin')).toBe(false);
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    h.advance(2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('drops another account renewed token whole, its Drive token too, and counts it as refused', async () => {
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 30 } },
    );
    const mine = h.one.current()?.idToken;
    const seenBefore = h.one.driveGranted();
    h.client.renew.mockResolvedValue(
      h.renewAnswer({
        idToken: h.token({ sub: 'sub-other' }),
        drive: h.grantedDrive('fake-drive-other', 3600),
      }),
    );
    const cb = vi.fn();
    h.one.onChange(cb);
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.current()?.idToken).toBe(mine);
    expect(cb).not.toHaveBeenCalled();
    expect(seenBefore).toBe(true);
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.one.notice()).toBe('refused');
    expect(h.one.driveGranted()).toBe(true);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('drops a damaged renewed token too and counts it as refused', async () => {
    const h = await signedInHarness();
    const firstToken = h.one.current()?.idToken;
    h.client.renew.mockResolvedValue(
      h.renewAnswer({ idToken: h.token({ extra: { email_verified: false } }) }),
    );
    h.advance(3300_000);
    await h.flush();
    expect(h.one.current()?.idToken).toBe(firstToken);
    expect(h.one.needsSignIn()).toBe(true);
  });

  it('lets the session run to its end when there is no renewal key and needs no consent', async () => {
    const h = await signedInHarness({}, { renewKey: null, needsConsent: false });
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    expect(h.one.needsSignIn()).toBe(false);
    expect(h.one.current()?.sub).toBe('sub-0001');
    h.advance(300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.driveGranted()).toBe(true);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    h.advance(2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'normal', accountHint: 'sub-0001' });
  });

  it('uses consent on begin after no renewal key with needsConsent', async () => {
    const h = await signedInHarness(
      { finish: codeReturn({ asked: 'consent' }) },
      { renewKey: null, needsConsent: true },
    );
    h.advance(HOUR);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('the 7 days of renewal run from the moment /code answered', async () => {
    const d = deferred<AuthResult<AuthCodeAnswer>>();
    const h = makeHarness({ finish: codeReturn(), code: () => d.promise });
    const initDone = h.one.init('client-1');
    await h.flush();
    h.advance(HOUR);
    const answeredAt = h.now();
    d.resolve(h.codeAnswer({ idToken: h.token({ expOffsetSeconds: 30 * 24 * 3600 }) }));
    await initDone;
    expect(h.one.needsSignIn()).toBe(false);

    h.advance(7 * DAY - 1);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(false);
    h.advance(1);
    await h.flush();
    expect(h.now() - answeredAt).toBe(7 * DAY);
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.client.renew).not.toHaveBeenCalled();
    expect(h.one.current()?.sub).toBe('sub-0001');
    h.advance(2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
  });

  it('uses RENEWAL_LIFETIME_MS of exactly seven days', () => {
    expect(RENEWAL_LIFETIME_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(DAY).toBe(24 * HOUR);
  });

  it('keeps the ended session in current() in redirect mode and leaves arzi.signin alone', async () => {
    const h = await signedInHarness();
    const first = h.one.current();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'refused' });
    h.advance(3300_000);
    await h.flush();
    h.setNow(h.now() + HOUR);
    expect(h.one.current()).toBe(first);
    expect(h.one.needsSignIn()).toBe(true);
    h.advance(4000_000);
    await h.flush();
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('runs one renewal at a time when the timer, wake and drive all ask at once', async () => {
    const d = deferred<AuthResult<AuthRenewAnswer>>();
    const h = await signedInHarness();
    h.client.renew.mockImplementation(() => d.promise);
    const start = h.now();
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    h.setNow(start + 3300_000 + 5000);
    h.wake();
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    d.resolve(h.renewAnswer({ idToken: h.token() }));
    await h.flush();
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('drops a renewal answer that arrives after sign-out', async () => {
    const d = deferred<AuthResult<AuthRenewAnswer>>();
    const h = await signedInHarness();
    h.client.renew.mockImplementation(() => d.promise);
    const cb = vi.fn();
    h.one.onChange(cb);
    h.advance(3300_000);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    h.one.signOut();
    d.resolve(h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-late') }));
    await h.flush();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    h.advance(2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });
});

describe('oneSignIn: driveTokens', () => {
  it('gives the token in hand until a minute before its end, then renews through the relay', async () => {
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 120 } },
    );
    const source = h.one.driveTokens();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');
    expect(h.client.renew).not.toHaveBeenCalled();

    h.advance(59_999);
    await h.flush();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');
    expect(h.client.renew).not.toHaveBeenCalled();

    h.client.renew.mockImplementation(async () =>
      h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }),
    );
    h.advance(1);
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-2');
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.client.renew).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
  });

  it('shares one renewal between calls that arrive together', async () => {
    const d = deferred<AuthResult<AuthRenewAnswer>>();
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } },
    );
    h.client.renew.mockImplementation(() => d.promise);
    const source = h.one.driveTokens();
    const p1 = source.getAccessToken();
    const p2 = source.getAccessToken();
    expect(p2).toBe(p1);
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    d.resolve(h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }));
    await expect(p1).resolves.toBe('fake-drive-2');
    await expect(p2).resolves.toBe('fake-drive-2');
  });

  it('rejects and clears the grant when the renewal turns Drive off', async () => {
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } },
    );
    h.client.renew.mockImplementation(async () => h.renewAnswer({ drive: { state: 'off' } }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('rejects after sign-out and drops an answer still on its way', async () => {
    const d = deferred<AuthResult<AuthRenewAnswer>>();
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 10 } },
    );
    h.client.renew.mockImplementation(() => d.promise);
    const cb = vi.fn();
    h.one.onChange(cb);
    const p = h.one.driveTokens().getAccessToken();
    h.one.signOut();
    d.resolve(h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }));
    await expect(p).rejects.toThrow();
    expect(h.one.current()).toBeNull();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(null);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
  });

  it('revoke forgets the token here so the next call renews and drops an answer on its way', async () => {
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: 'fake-drive-1', expiresInSeconds: 3600 } },
    );
    const source = h.one.driveTokens();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-1');

    h.client.renew.mockImplementation(async () =>
      h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-2', 3600) }),
    );
    source.revoke();
    await expect(source.getAccessToken()).resolves.toBe('fake-drive-2');
    expect(h.client.renew).toHaveBeenCalledTimes(1);

    const d = deferred<AuthResult<AuthRenewAnswer>>();
    h.client.renew.mockImplementation(() => d.promise);
    source.revoke();
    const p = source.getAccessToken();
    source.revoke();
    d.resolve(h.renewAnswer({ idToken: h.token(), drive: h.grantedDrive('fake-drive-3', 3600) }));
    await expect(p).rejects.toThrow();
  });

  it('treats a damaged granted drive answer as off', async () => {
    const h = await signedInHarness(
      {},
      { drive: { state: 'granted', accessToken: '', expiresInSeconds: 3600 } },
    );
    expect(h.one.driveGranted()).toBe(false);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
  });

  it('rejects when not signed in', async () => {
    const h = makeHarness();
    await h.one.init('client-1');
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
  });

  it('rejects once needsSignIn is true and the Drive token has ended, but not before', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'refused' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    await expect(h.one.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
    h.setNow(h.now() + 300_000);
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
  });
});

describe('oneSignIn: sign out and end of session', () => {
  it('sign out clears memory, tells the relay, writes choose and cancels timers', async () => {
    const h = await signedInHarness();
    const cb = vi.fn();
    const stateCb = vi.fn();
    h.one.onChange(cb);
    h.one.onState(stateCb);
    h.client.renew.mockClear();

    h.one.signOut();
    expect(h.one.current()).toBeNull();
    expect(h.one.driveGranted()).toBe(false);
    expect(h.one.needsSignIn()).toBe(false);
    expect(h.one.notice()).toBeNull();
    expect(h.client.signOut).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    expect(h.storage.setItem).toHaveBeenCalledWith('arzi.signin', JSON.stringify({ choose: true }));
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
    expect(cb).toHaveBeenLastCalledWith(null);
    expect(stateCb).toHaveBeenCalled();

    h.advance(4000_000);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    expect(h.redirect.start).not.toHaveBeenCalled();
  });

  it('sign out does not fail when storage or the relay refuses', async () => {
    const h = await signedInHarness();
    h.storage.setItem.mockImplementation(() => {
      throw new Error('blocked');
    });
    h.client.signOut.mockRejectedValue(new Error('offline'));
    expect(() => h.one.signOut()).not.toThrow();
    await h.flush();
    expect(h.one.current()).toBeNull();
  });

  it('sign out without a renewal key still clears memory and writes choose', async () => {
    const h = await signedInHarness({}, { renewKey: null, needsConsent: false });
    h.one.signOut();
    expect(h.client.signOut).not.toHaveBeenCalled();
    expect(h.one.current()).toBeNull();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
  });

  it('the end of a token without a renewal key keeps the session in redirect mode and tells state listeners', async () => {
    const h = await signedInHarness({}, { renewKey: null, needsConsent: false });
    const cb = vi.fn();
    const stateCb = vi.fn();
    h.one.onChange(cb);
    h.one.onState(stateCb);
    h.advance(HOUR);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(cb).not.toHaveBeenCalled();
    expect(stateCb).toHaveBeenCalled();
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
    h.advance(1000_000);
    await h.flush();
    expect(stateCb).toHaveBeenCalledTimes(1);
  });
});

describe('oneSignIn: disconnectDrive', () => {
  it('withdraws Drive for the signed-in session with its Drive token and clears the local grant', async () => {
    const h = await signedInHarness();
    const idToken = h.one.current()?.idToken;

    await expect(h.one.disconnectDrive()).resolves.toBe(true);
    expect(h.client.disconnect).toHaveBeenCalledWith(idToken, 'fake-drive-1');
    expect(h.one.driveGranted()).toBe(false);
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'consent', accountHint: 'sub-0001' });
  });

  it('passes a null Drive token when none is held', async () => {
    const h = await signedInHarness({}, { drive: { state: 'off' } });
    const idToken = h.one.current()?.idToken;
    await expect(h.one.disconnectDrive()).resolves.toBe(true);
    expect(h.client.disconnect).toHaveBeenCalledWith(idToken, null);
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('returns false only for the relay own disconnected:false and keeps the grant', async () => {
    const h = await signedInHarness();
    h.client.disconnect.mockResolvedValue({ ok: true, data: false });
    await expect(h.one.disconnectDrive()).resolves.toBe(false);
    expect(h.one.driveGranted()).toBe(true);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));
  });

  it('rejects with the fixed words and keeps the grant when the relay did not answer or refused', async () => {
    const h = await signedInHarness();
    h.client.disconnect.mockResolvedValue({ ok: false, reason: 'unavailable' });
    await expect(h.one.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
    expect(h.one.driveGranted()).toBe(true);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: true }));

    h.client.disconnect.mockResolvedValue({ ok: false, reason: 'refused' });
    await expect(h.one.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
    expect(h.one.driveGranted()).toBe(true);

    h.client.disconnect.mockRejectedValue(new Error('network'));
    await expect(h.one.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
    expect(h.one.driveGranted()).toBe(true);
  });

  it('rejects when signed out or ended with no renewal key, and is false in button mode, with no relay call', async () => {
    const signedOut = makeHarness();
    await signedOut.one.init('client-1');
    await expect(signedOut.one.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
    expect(signedOut.client.disconnect).not.toHaveBeenCalled();

    const button = makeHarness({ oneSignIn: async () => false });
    await button.one.init('client-1');
    await expect(button.one.disconnectDrive()).resolves.toBe(false);
    expect(button.client.disconnect).not.toHaveBeenCalled();

    const ended = await signedInHarness({}, { renewKey: null, needsConsent: false });
    ended.setNow(ended.now() + HOUR);
    await expect(ended.one.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
    expect(ended.client.disconnect).not.toHaveBeenCalled();
    expect(ended.client.renew).not.toHaveBeenCalled();
  });

  it('a renewal answered changed makes needsSignIn true at once and begin reloads instead of redirecting', async () => {
    const h = await signedInHarness({}, {});
    h.client.renew.mockResolvedValue({ ok: false, reason: 'changed' });
    h.setNow(h.now() + 2 * HOUR);
    h.wake();
    await h.flush();
    expect(h.one.needsSignIn()).toBe(true);
    expect(h.setTimer).toHaveBeenCalled();
    h.one.begin({ drive: true });
    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).not.toHaveBeenCalled();
  });

  it('a code return answered changed shows the unavailable notice', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue({ ok: false, reason: 'changed' });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('unavailable');
    expect(h.one.mode()).toBe('redirect');
  });

  it('after a code return answered changed, begin reloads instead of going to Google again', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue({ ok: false, reason: 'changed' });
    await h.one.init('client-1');
    h.one.begin({ drive: true });
    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(h.redirect.start).not.toHaveBeenCalled();
  });

  it('a confirmed Disconnect ends Drive whatever a renewal answers afterwards', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.codeAnswer({ idToken: h.token({ expOffsetSeconds: 120 }), drive: h.grantedDrive('fake-drive-1', 30) }),
    );
    await h.one.init('client-1');
    let finishRenew: (v: AuthResult<AuthRenewAnswer>) => void = () => undefined;
    h.client.renew.mockImplementation(
      () => new Promise<AuthResult<AuthRenewAnswer>>((resolve) => { finishRenew = resolve; }),
    );
    h.setNow(h.now() + 30 * 1000);
    h.wake();
    const tokenPromise = h.one.driveTokens().getAccessToken().catch(() => 'rejected');
    await h.flush();
    h.client.disconnect.mockResolvedValue({ ok: true, data: true });
    await expect(h.one.disconnectDrive()).resolves.toBe(true);
    finishRenew(h.renewAnswer({ drive: h.grantedDrive('fake-drive-late') }));
    await h.flush();
    expect(await tokenPromise).toBe('rejected');
    expect(h.one.driveGranted()).toBe(false);
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ sub: 'sub-0001', drive: false }));
    await expect(h.one.driveTokens().getAccessToken()).rejects.toThrow();
  });

  it('drops a return that meets a sign-out done since it began, and signs its new session out at the relay', async () => {
    let resolveCode: (v: AuthResult<AuthCodeAnswer>) => void = () => undefined;
    const h = makeHarness({
      finish: codeReturn(),
      code: () => new Promise<AuthResult<AuthCodeAnswer>>((resolve) => { resolveCode = resolve; }),
    });
    const init = h.one.init('client-1');
    await h.flush();
    // a sign-out in another tab writes choose and a new mark
    h.storageMap.set('arzi.signin', JSON.stringify({ choose: true }));
    h.storageMap.set('arzi.signout', 'new-mark-0001');
    resolveCode(h.codeAnswer());
    await init;
    expect(h.one.current()).toBeNull();
    expect(h.client.signOut).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    expect(h.storageMap.get('arzi.signin')).toBe(JSON.stringify({ choose: true }));
  });

  it('keeps a choose request that started under {"choose":true}', async () => {
    const h = makeHarness({ finish: codeReturn({ asked: 'choose' }) });
    h.storageMap.set('arzi.signin', JSON.stringify({ choose: true }));
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.client.signOut).not.toHaveBeenCalled();
  });

  it('reads a valid browser id once, makes one when missing or damaged, and keeps it in memory when storage fails', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.storageMap.set('arzi.browser', 'storedBrowserId-' + 'a'.repeat(10));
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    expect(h.client.code).toHaveBeenCalledWith(expect.objectContaining({ browser: 'storedBrowserId-' + 'a'.repeat(10) }));
    expect(h.newBrowserId).not.toHaveBeenCalled();

    const bad = makeHarness({ finish: codeReturn() });
    bad.storageMap.set('arzi.browser', 'too-short');
    bad.client.code.mockResolvedValue(bad.codeAnswer());
    await bad.one.init('client-1');
    const made = 'browserId-' + 'x'.repeat(20);
    expect(bad.newBrowserId).toHaveBeenCalledTimes(1);
    expect(bad.client.code).toHaveBeenCalledWith(expect.objectContaining({ browser: made }));
    expect(bad.storageMap.get('arzi.browser')).toBe(made);
  });

  it('keeps the browser id in memory when storage refuses the write', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.storage.getItem.mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    h.storage.setItem.mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    const made = 'browserId-' + 'x'.repeat(20);
    expect(h.newBrowserId).toHaveBeenCalledTimes(1);
    expect(h.client.code).toHaveBeenCalledWith(expect.objectContaining({ browser: made }));
    expect(h.storageMap.get('arzi.browser')).toBeUndefined();
  });

  it('renews an ended token first and then asks with the new ID token and Drive token', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.codeAnswer({ idToken: h.token({ expOffsetSeconds: 60 }) }));
    await h.one.init('client-1');
    const oldToken = h.one.current()?.idToken;
    h.setNow(h.now() + 2 * MIN);
    const renewedToken = h.token({ expOffsetSeconds: 3600 });
    h.client.renew.mockResolvedValue(h.renewAnswer({ idToken: renewedToken }));
    h.client.disconnect.mockResolvedValue({ ok: true, data: true });

    await expect(h.one.disconnectDrive()).resolves.toBe(true);
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.client.renew).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    expect(renewedToken).not.toBe(oldToken);
    expect(h.client.disconnect).toHaveBeenCalledWith(renewedToken, 'fake-drive-2');
    expect(h.one.current()?.idToken).toBe(renewedToken);
  });
});

describe('oneSignIn: a laptop clock that is wrong', () => {
  // Decision: exp and iat are Google's clock, so exp - iat is the token's life. The session ends that much after
  // the token arrived, and the renewal timer is never closer than 30 seconds and never longer than 31 bits.
  const skewedToken = (h: ReturnType<typeof makeHarness>, skew: number, lifetimeSeconds = 3600) => {
    const realSec = Math.floor((h.now() - skew) / 1000);
    return h.token({ extra: { iat: realSec, exp: realSec + lifetimeSeconds } });
  };

  it('signs in when the laptop clock is two hours fast, timing the token from its arrival', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(h.codeAnswer({ idToken: skewedToken(h, 2 * HOUR) }));
    await h.one.init('client-1');
    expect(h.one.notice()).toBeNull();
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.one.current()?.expiresAtMs).toBe(h.now() + HOUR);
    expect(h.one.needsSignIn()).toBe(false);
  });

  it('signs in and renews once an hour when the laptop clock is 40 days slow, not in a burst', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const SKEW = 40 * DAY;
    h.client.code.mockResolvedValue(h.codeAnswer({ idToken: skewedToken(h, SKEW) }));
    h.client.renew.mockImplementation(async () => h.renewAnswer({ idToken: skewedToken(h, SKEW) }));
    await h.one.init('client-1');
    expect(h.one.current()?.expiresAtMs).toBe(h.now() + HOUR);
    h.advance(55 * MIN - 1);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    expect(h.one.current()?.expiresAtMs).toBe(h.now() + HOUR);
    h.advance(55 * MIN - 1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(2);
    expect(h.one.needsSignIn()).toBe(false);
  });

  it('never arms a renewal sooner than 30 seconds after a successful renewal, even for a 4-minute token', async () => {
    const h = makeHarness({ finish: codeReturn() });
    const realSec = Math.floor(h.now() / 1000);
    const short = h.token({ extra: { iat: realSec, exp: realSec + 240 } });
    h.client.code.mockResolvedValue(h.codeAnswer({ idToken: short }));
    await h.one.init('client-1');
    // The renew point (4 minutes - 5 minutes) is already past: the wait is held at 30 seconds instead of 0.
    expect(h.setTimer).toHaveBeenCalledWith(expect.any(Function), 30_000);
    h.advance(29_999);
    await h.flush();
    expect(h.client.renew).not.toHaveBeenCalled();
    h.advance(1);
    await h.flush();
    expect(h.client.renew).toHaveBeenCalledTimes(1);
  });

  it('cuts a wait longer than a browser timer holds at 2,147,483,647 ms and arms the rest when it fires', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue(
      h.codeAnswer({ idToken: h.token({ expOffsetSeconds: 30 * 24 * 3600 }), renewKey: null }),
    );
    await h.one.init('client-1');
    const delays = h.setTimer.mock.calls.map((call) => call[1]);
    expect(Math.max(...delays)).toBe(2_147_483_647);
    expect(delays.every((ms) => ms >= 0 && ms <= 2_147_483_647)).toBe(true);
    h.advance(2_147_483_647);
    await h.flush();
    expect(h.one.needsSignIn()).toBe(false);
    expect(h.setTimer.mock.calls.map((call) => call[1])).toContain(30 * 24 * 3600 * 1000 - 2_147_483_647);
  });
});

describe('oneSignIn: the sign-out mark and a failed code exchange', () => {
  it('writes a new random mark on every sign-out and no sign-in changes it', async () => {
    const h = await signedInHarness();
    expect(h.storageMap.get('arzi.signout')).toBeUndefined();
    h.one.signOut();
    const first = h.storageMap.get('arzi.signout');
    expect(typeof first).toBe('string');
    expect((first ?? '').length).toBeGreaterThanOrEqual(16);
    // a sign-in leaves the mark alone
    const ret: RedirectReturn = {
      kind: 'code',
      code: 'fake-code-1',
      codeVerifier: 'fake-verifier-1',
      drive: true,
      asked: 'normal',
      mark: 'kept-mark-0001',
    };
    const again = makeHarness({
      finish: ret,
      initialStorage: { 'arzi.signout': 'kept-mark-0001' },
    });
    again.client.code.mockResolvedValue(again.codeAnswer());
    await again.one.init('client-1');
    expect(again.one.current()?.sub).toBe('sub-0001');
    expect(again.storageMap.get('arzi.signout')).toBe('kept-mark-0001');

    h.one.signOut();
    expect(h.storageMap.get('arzi.signout')).not.toBe(first);
  });

  for (const asked of ['normal', 'choose', 'silent', 'consent'] as const) {
    it(`drops a ${asked} return whose mark differs from the present one and signs its new session out`, async () => {
      const d = deferred<AuthResult<AuthCodeAnswer>>();
      const ret: RedirectReturn = {
        kind: 'code',
        code: 'fake-code-1',
        codeVerifier: 'fake-verifier-1',
        drive: true,
        asked,
        mark: 'mark-left-with',
      };
      const h = makeHarness({ finish: ret, code: () => d.promise });
      const p = h.one.init('client-1');
      await h.flush();
      h.storageMap.set('arzi.signout', 'mark-now');
      d.resolve(h.codeAnswer());
      await p;
      expect(h.one.current()).toBeNull();
      expect(h.client.signOut).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
      expect(h.storageMap.get('arzi.signout')).toBe('mark-now');
    });
  }

  it('keeps a return whose mark equals the present one', async () => {
    const ret: RedirectReturn = {
      kind: 'code',
      code: 'fake-code-1',
      codeVerifier: 'fake-verifier-1',
      drive: true,
      asked: 'normal',
      mark: 'same-mark-0001',
    };
    const h = makeHarness({ finish: ret, initialStorage: { 'arzi.signout': 'same-mark-0001' } });
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
    expect(h.client.signOut).not.toHaveBeenCalled();
  });

  it('no mark on both sides is no difference when storage refuses', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.storage.getItem.mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    h.client.code.mockResolvedValue(h.codeAnswer());
    await h.one.init('client-1');
    expect(h.one.current()?.sub).toBe('sub-0001');
  });

  it('a wake that finds another mark signs this tab out with its own key', async () => {
    const h = await signedInHarness();
    h.storageMap.set('arzi.signout', 'another-mark-0001');
    h.wake();
    await h.flush();
    expect(h.one.current()).toBeNull();
    expect(h.client.signOut).toHaveBeenCalledWith({ sub: 'sub-0001', renewKey: RENEW_KEY });
    expect(h.storageMap.get('arzi.signout')).toBe('another-mark-0001');
  });

  it('a sign-in request carries the present mark', async () => {
    const h = makeHarness({ initialStorage: { 'arzi.signout': 'present-mark-0001' } });
    await h.one.init('client-1');
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith(
      expect.objectContaining({ drive: true, kind: 'normal', mark: 'present-mark-0001' }),
    );
  });

  it('after /code answers unavailable the next init asks /config again and sends no code twice', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue({ ok: false, reason: 'unavailable' });
    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(1);
    expect(h.client.code).toHaveBeenCalledTimes(1);
    expect(h.one.notice()).toBe('unavailable');
    h.setFinish({ kind: 'none' });
    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(2);
    expect(h.client.code).toHaveBeenCalledTimes(1);
    expect(h.one.notice()).toBeNull();
  });

  it('after /code answers changed the next init asks /config and a clear false brings the older button', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue({ ok: false, reason: 'changed' });
    await h.one.init('client-1');
    expect(h.one.mode()).toBe('redirect');
    h.setFinish({ kind: 'none' });
    h.client.oneSignIn.mockResolvedValueOnce(false);
    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(2);
    expect(h.client.code).toHaveBeenCalledTimes(1);
    expect(h.one.mode()).toBe('button');
    expect(h.older.init).toHaveBeenCalledWith('client-1');
  });

  it('a successful init is not run again by a later init call', async () => {
    const h = await signedInHarness();
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(1);
    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(1);
    expect(h.client.code).toHaveBeenCalledTimes(1);
  });

  it('after changed, a later init that /config answers true clears the reload and the next press goes to Google', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValue({ ok: false, reason: 'changed' });
    await h.one.init('client-1');
    expect(h.one.mode()).toBe('redirect');
    h.setFinish({ kind: 'none' });
    await h.one.init('client-1');
    expect(h.client.oneSignIn).toHaveBeenCalledTimes(2);
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.reload).not.toHaveBeenCalled();
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'normal' });
  });

  it('after not_allowed, a failed start keeps the refusal so the next press still chooses without a hint', async () => {
    const h = await signedInHarness();
    h.client.renew.mockResolvedValue({ ok: false, reason: 'not_allowed' });
    h.advance(3300_000);
    await h.flush();
    expect(h.one.notice()).toBe('not_allowed');
    h.redirect.start.mockRejectedValueOnce(new Error('storage_blocked'));
    h.one.begin({ drive: false });
    await h.flush();
    expect(h.one.notice()).toBe('storage_blocked');
    h.redirect.start.mockClear();
    h.one.begin({ drive: false });
    expect(h.redirect.start).toHaveBeenCalledTimes(1);
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');
    expect(h.redirect.start.mock.calls[0]?.[0]?.kind).toBe('choose');
  });

  it('a code return answered not_allowed keeps the refusal across a failed start and a choose start', async () => {
    const h = makeHarness({ finish: codeReturn() });
    h.client.code.mockResolvedValueOnce({ ok: false, reason: 'not_allowed' });
    await h.one.init('client-1');
    expect(h.one.notice()).toBe('not_allowed');
    h.redirect.start.mockRejectedValueOnce(new Error('storage_blocked'));
    h.one.begin({ drive: true });
    await h.flush();
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start.mock.calls[0]?.[0]).toEqual({ drive: true, kind: 'choose' });
    expect(h.redirect.start.mock.calls[0]?.[0] ?? {}).not.toHaveProperty('accountHint');

    h.redirect.start.mockClear();
    h.one.begin({ drive: true, choose: true });
    expect(h.redirect.start.mock.calls[0]?.[0]?.kind).toBe('choose');
    h.redirect.start.mockClear();
    h.one.begin({ drive: true });
    expect(h.redirect.start).toHaveBeenCalledWith({ drive: true, kind: 'choose' });
  });
});
