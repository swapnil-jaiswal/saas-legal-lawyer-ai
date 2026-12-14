import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthClient } from './authClient';

const BASE = 'https://relay.example';
const RENEW_KEY = 'a'.repeat(43);
const BROWSER = 'browser-id-' + 'b'.repeat(20);

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const validDrive = { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: 3600 };

const validCodeAnswer = (overrides: Record<string, unknown> = {}) => ({
  idToken: 'fake-id-token-1',
  drive: validDrive,
  renewKey: RENEW_KEY,
  needsConsent: false,
  ...overrides,
});

const validRenewAnswer = (overrides: Record<string, unknown> = {}) => ({
  idToken: 'fake-id-token-2',
  drive: validDrive,
  ...overrides,
});

const initOf = (fetchImpl: ReturnType<typeof vi.fn>): RequestInit => (fetchImpl.mock.calls[0]?.[1] ?? {}) as RequestInit;
const urlOf = (fetchImpl: ReturnType<typeof vi.fn>): string => String(fetchImpl.mock.calls[0]?.[0]);
const headerOf = (fetchImpl: ReturnType<typeof vi.fn>, name: string): string | null =>
  new Headers(initOf(fetchImpl).headers).get(name);
const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>): unknown => JSON.parse(String(initOf(fetchImpl).body));

afterEach(() => {
  vi.useRealTimers();
});

describe('createAuthClient oneSignIn', () => {
  it('answers true and false only from a well-formed config answer', async () => {
    const yes = vi.fn(async () => jsonResponse(200, { oneSignIn: true }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: yes }).oneSignIn()).resolves.toBe(true);
    expect(urlOf(yes)).toBe(`${BASE}/v1/auth/config`);
    expect(initOf(yes).method).toBe('GET');
    expect(headerOf(yes, 'Accept')).toBe('application/json');
    expect(headerOf(yes, 'Authorization')).toBeNull();

    const no = vi.fn(async () => jsonResponse(200, { oneSignIn: false }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: no }).oneSignIn()).resolves.toBe(false);
  });

  it('answers false for a 404 from an older relay', async () => {
    const fetchImpl = vi.fn(async () => new Response('Not found', { status: 404 }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl }).oneSignIn()).resolves.toBe(false);
  });

  it('answers null for any other status that is not a clear config answer', async () => {
    for (const status of [400, 401, 403, 500, 503]) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, { error: { code: 'not_found', message: 'no' } }));
      await expect(createAuthClient({ baseUrl: BASE, fetchImpl }).oneSignIn(), String(status)).resolves.toBeNull();
    }
  });

  it('answers null for a damaged or missing config answer', async () => {
    const bodies: unknown[] = [undefined, null, [], {}, { oneSignIn: 'yes' }, { oneSignIn: 1 }, { oneSignIn: null }];
    for (const body of bodies) {
      const fetchImpl = vi.fn(async () => jsonResponse(200, body));
      await expect(createAuthClient({ baseUrl: BASE, fetchImpl }).oneSignIn()).resolves.toBeNull();
    }
    const broken = vi.fn(async () => new Response('{oops', { status: 200 }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: broken }).oneSignIn()).resolves.toBeNull();
    const empty = vi.fn(async () => new Response('', { status: 200 }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: empty }).oneSignIn()).resolves.toBeNull();
  });

  it('answers null when the relay does not answer', async () => {
    const thrown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: thrown }).oneSignIn()).resolves.toBeNull();
  });

  it('strips a trailing slash from the base URL', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { oneSignIn: true }));
    await createAuthClient({ baseUrl: `${BASE}/`, fetchImpl }).oneSignIn();
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/config`);
  });

  it('answers null after the timeout and drops a late answer', async () => {
    vi.useFakeTimers();
    let resolveFetch: (response: Response) => void = () => {};
    const fetchImpl = vi.fn(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const pending = client.oneSignIn();
    await vi.advanceTimersByTimeAsync(20000);
    await expect(pending).resolves.toBeNull();
    resolveFetch(jsonResponse(200, { oneSignIn: true }));
    await Promise.resolve();
    await expect(pending).resolves.toBeNull();
  });
});

describe('createAuthClient code', () => {
  it('posts the code, verifier and drive choice as JSON without a token', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, validCodeAnswer()));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const result = await client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: true, browser: BROWSER });
    expect(result).toEqual({ ok: true, data: validCodeAnswer() });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/code`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Content-Type')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Accept')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Authorization')).toBeNull();
    expect(bodyOf(fetchImpl)).toEqual({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: true, browser: BROWSER });

    const off = vi.fn(async () => jsonResponse(200, validCodeAnswer({ drive: { state: 'off' }, renewKey: null })));
    await createAuthClient({ baseUrl: BASE, fetchImpl: off }).code({
      code: 'fake-code-2',
      codeVerifier: 'fake-verifier-2',
      drive: false,
      browser: BROWSER,
    });
    expect(bodyOf(off)).toEqual({ code: 'fake-code-2', codeVerifier: 'fake-verifier-2', drive: false, browser: BROWSER });
  });

  it('accepts a null renewKey and a Drive answer that is off or granted', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { idToken: 'fake-id-token-1', drive: { state: 'off' }, renewKey: null, needsConsent: true }),
    );
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: false, browser: BROWSER })).resolves.toEqual({
      ok: true,
      data: { idToken: 'fake-id-token-1', drive: { state: 'off' }, renewKey: null, needsConsent: true },
    });
  });

  it('answers unavailable for every field that is damaged', async () => {
    const damaged = [
      undefined,
      null,
      'text',
      [],
      { drive: { state: 'off' }, renewKey: null, needsConsent: false },
      validCodeAnswer({ idToken: null }),
      validCodeAnswer({ idToken: 5 }),
      validCodeAnswer({ idToken: '' }),
      validCodeAnswer({ needsConsent: 'no' }),
      validCodeAnswer({ renewKey: 5 }),
      validCodeAnswer({ renewKey: '' }),
      validCodeAnswer({ renewKey: 'a'.repeat(42) }),
      validCodeAnswer({ renewKey: 'a'.repeat(44) }),
      validCodeAnswer({ renewKey: `${'a'.repeat(42)}+` }),
      validCodeAnswer({ renewKey: `${'a'.repeat(42)}/` }),
      validCodeAnswer({ renewKey: `${'a'.repeat(42)}=` }),
      validCodeAnswer({ renewKey: `${'a'.repeat(42)}.` }),
      validCodeAnswer({ renewKey: `${'a'.repeat(42)} ` }),
      validCodeAnswer({ drive: null }),
      validCodeAnswer({ drive: { state: 'other' } }),
      validCodeAnswer({ drive: { state: 'granted', accessToken: '', expiresInSeconds: 3600 } }),
      validCodeAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1' } }),
      validCodeAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: '3600' } }),
      validCodeAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: 0 } }),
      validCodeAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: -5 } }),
    ];
    for (const body of damaged) {
      const fetchImpl = vi.fn(async () => jsonResponse(200, body));
      const client = createAuthClient({ baseUrl: BASE, fetchImpl });
      await expect(
        client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: true, browser: BROWSER }),
        JSON.stringify(body),
      ).resolves.toEqual({ ok: false, reason: 'unavailable' });
    }
    const broken = vi.fn(async () => new Response('not json', { status: 200 }));
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: broken }).code({
        code: 'fake-code-1',
        codeVerifier: 'fake-verifier-1',
        drive: false,
      browser: BROWSER,
      }),
    ).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('maps 401 to refused, 403 not_allowed only with that code, and the rest to unavailable', async () => {
    const cases: Array<[number, unknown, 'refused' | 'not_allowed' | 'unavailable' | 'changed']> = [
      [401, { error: { code: 'unauthenticated', message: 'no' } }, 'refused'],
      [401, {}, 'refused'],
      [403, { error: { code: 'not_allowed', message: 'no' } }, 'not_allowed'],
      [403, { error: { code: 'origin_not_allowed', message: 'no' } }, 'unavailable'],
      [403, { error: { code: 'other', message: 'no' } }, 'unavailable'],
      [403, {}, 'unavailable'],
      [403, null, 'unavailable'],
      [400, { error: { code: 'not_allowed', message: 'no' } }, 'unavailable'],
      [404, { error: { code: 'not_found', message: 'no' } }, 'changed'],
      [503, { error: { code: 'not_configured', message: 'no' } }, 'changed'],
      [429, { error: { code: 'rate_limited', message: 'no' } }, 'unavailable'],
      [500, { error: { code: 'internal', message: 'no' } }, 'unavailable'],
      [503, { error: { code: 'upstream_unavailable', message: 'no' } }, 'unavailable'],
    ];
    for (const [status, body, reason] of cases) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, body));
      const client = createAuthClient({ baseUrl: BASE, fetchImpl });
      await expect(
        client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: false, browser: BROWSER }),
        `${status} ${JSON.stringify(body)}`,
      ).resolves.toEqual({ ok: false, reason });
    }
  });

  it('answers unavailable when the network fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: false, browser: BROWSER })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('covers reading the body with the time limit', async () => {
    vi.useFakeTimers();
    const stalledBody = {
      ok: true,
      status: 200,
      text: () => new Promise<string>(() => undefined),
    } as unknown as Response;
    const fetchImpl = vi.fn(async () => stalledBody);
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const pending = client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: false, browser: BROWSER });
    await vi.advanceTimersByTimeAsync(19999);
    let settled = false;
    void pending.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('answers unavailable after the timeout and drops a late answer', async () => {
    vi.useFakeTimers();
    let resolveFetch: (response: Response) => void = () => {};
    const fetchImpl = vi.fn(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const pending = client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: false, browser: BROWSER });
    await vi.advanceTimersByTimeAsync(20000);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
    resolveFetch(jsonResponse(200, validCodeAnswer()));
    await Promise.resolve();
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('createAuthClient renew', () => {
  it('posts sub and renewKey without an Authorization header and checks the answer', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, validRenewAnswer()));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY })).resolves.toEqual({
      ok: true,
      data: validRenewAnswer(),
    });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/renew`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Content-Type')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Accept')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Authorization')).toBeNull();
    expect(bodyOf(fetchImpl)).toEqual({ sub: 'fake-sub-1', renewKey: RENEW_KEY });
  });

  it('accepts a Drive answer that is off', async () => {
    const answer = { idToken: 'fake-id-token-2', drive: { state: 'off' } };
    const fetchImpl = vi.fn(async () => jsonResponse(200, answer));
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl }).renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toEqual({ ok: true, data: answer });
  });

  it('answers unavailable for a renew answer that is damaged field by field', async () => {
    const damaged = [
      undefined,
      null,
      [],
      {},
      { drive: { state: 'off' } },
      { idToken: null, drive: { state: 'off' } },
      { idToken: '', drive: { state: 'off' } },
      { idToken: 5, drive: { state: 'off' } },
      { idToken: 'fake-id-token-2' },
      validRenewAnswer({ drive: null }),
      validRenewAnswer({ drive: { state: 'other' } }),
      validRenewAnswer({ drive: { state: 'granted', accessToken: '', expiresInSeconds: 10 } }),
      validRenewAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: 0 } }),
    ];
    for (const body of damaged) {
      const fetchImpl = vi.fn(async () => jsonResponse(200, body));
      await expect(
        createAuthClient({ baseUrl: BASE, fetchImpl }).renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
        JSON.stringify(body),
      ).resolves.toEqual({ ok: false, reason: 'unavailable' });
    }
  });

  it('maps renew failures', async () => {
    const cases: Array<[number, unknown, 'refused' | 'not_allowed' | 'unavailable' | 'changed']> = [
      [401, { error: { code: 'unauthenticated', message: 'no' } }, 'refused'],
      [403, { error: { code: 'not_allowed', message: 'no' } }, 'not_allowed'],
      [403, { error: { code: 'origin_not_allowed', message: 'no' } }, 'unavailable'],
      [404, { error: { code: 'not_found', message: 'no' } }, 'changed'],
      [500, {}, 'unavailable'],
      [503, {}, 'unavailable'],
      [503, { error: { code: 'not_configured', message: 'no' } }, 'changed'],
    ];
    for (const [status, body, reason] of cases) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, body));
      await expect(
        createAuthClient({ baseUrl: BASE, fetchImpl }).renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
      ).resolves.toEqual({ ok: false, reason });
    }
    const thrown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: thrown }).renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('createAuthClient signOut', () => {
  it('posts sub and renewKey with keepalive and no Authorization header', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { signedOut: true }));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.signOut({ sub: 'fake-sub-1', renewKey: RENEW_KEY })).resolves.toBeUndefined();
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/signout`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(initOf(fetchImpl).keepalive).toBe(true);
    expect(headerOf(fetchImpl, 'Content-Type')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Accept')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Authorization')).toBeNull();
    expect(bodyOf(fetchImpl)).toEqual({ sub: 'fake-sub-1', renewKey: RENEW_KEY });
  });

  it('never throws and does not wait for the relay', async () => {
    const status = vi.fn(async () => jsonResponse(503, {}));
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: status }).signOut({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toBeUndefined();

    const rejected = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: rejected }).signOut({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toBeUndefined();

    const throws = vi.fn(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: throws }).signOut({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toBeUndefined();

    let resolveFetch: (response: Response) => void = () => {};
    const hanging = vi.fn(
      () => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: hanging }).signOut({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
    ).resolves.toBeUndefined();
    expect(hanging).toHaveBeenCalledTimes(1);
    resolveFetch(jsonResponse(200, {}));
    await Promise.resolve();
  });
});

describe('createAuthClient disconnect', () => {
  it('posts the drive token with the id token and answers true or false', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { disconnected: true }));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.disconnect('fake-id-token-1', 'fake-drive-token-1')).resolves.toEqual({ ok: true, data: true });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/disconnect`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Authorization')).toBe('Bearer fake-id-token-1');
    expect(headerOf(fetchImpl, 'Content-Type')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Accept')).toBe('application/json');
    expect(bodyOf(fetchImpl)).toEqual({ driveToken: 'fake-drive-token-1' });

    const none = vi.fn(async () => jsonResponse(200, { disconnected: false }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: none }).disconnect('fake-id-token-1', null)).resolves.toEqual({
      ok: true,
      data: false,
    });
    expect(bodyOf(none)).toEqual({ driveToken: null });
    expect(headerOf(none, 'Authorization')).toBe('Bearer fake-id-token-1');
  });

  it('answers unavailable for a damaged disconnect answer', async () => {
    for (const body of [undefined, null, [], {}, { disconnected: 'true' }, { disconnected: 1 }, { disconnected: null }]) {
      const fetchImpl = vi.fn(async () => jsonResponse(200, body));
      await expect(
        createAuthClient({ baseUrl: BASE, fetchImpl }).disconnect('fake-id-token-1', 'fake-drive-token-1'),
        JSON.stringify(body),
      ).resolves.toEqual({ ok: false, reason: 'unavailable' });
    }
    const broken = vi.fn(async () => new Response('not json', { status: 200 }));
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: broken }).disconnect('fake-id-token-1', null),
    ).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('maps disconnect failures', async () => {
    const cases: Array<[number, unknown, 'refused' | 'not_allowed' | 'unavailable' | 'changed']> = [
      [401, { error: { code: 'unauthenticated', message: 'no' } }, 'refused'],
      [403, { error: { code: 'not_allowed', message: 'no' } }, 'not_allowed'],
      [403, { error: { code: 'origin_not_allowed', message: 'no' } }, 'unavailable'],
      [400, {}, 'unavailable'],
      [404, { error: { code: 'not_found', message: 'no' } }, 'changed'],
      [503, { error: { code: 'upstream_unavailable', message: 'no' } }, 'unavailable'],
      [503, { error: { code: 'not_configured', message: 'no' } }, 'changed'],
    ];
    for (const [status, body, reason] of cases) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, body));
      await expect(
        createAuthClient({ baseUrl: BASE, fetchImpl }).disconnect('fake-id-token-1', 'fake-drive-token-1'),
      ).resolves.toEqual({ ok: false, reason });
    }
    const thrown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      createAuthClient({ baseUrl: BASE, fetchImpl: thrown }).disconnect('fake-id-token-1', null),
    ).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('answers unavailable after the timeout', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(
      () => new Promise<Response>(() => {
        // Never answers.
      }),
    );
    const pending = createAuthClient({ baseUrl: BASE, fetchImpl }).disconnect('fake-id-token-1', null);
    await vi.advanceTimersByTimeAsync(20000);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('createAuthClient concurrent calls', () => {
  it('keeps two calls made at once apart', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/code')) return jsonResponse(200, validCodeAnswer());
      if (url.endsWith('/v1/auth/renew')) return jsonResponse(401, {});
      return jsonResponse(500, {});
    });
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const [renewed, coded] = await Promise.all([
      client.renew({ sub: 'fake-sub-1', renewKey: RENEW_KEY }),
      client.code({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1', drive: true, browser: BROWSER }),
    ]);
    expect(renewed).toEqual({ ok: false, reason: 'refused' });
    expect(coded).toEqual({ ok: true, data: validCodeAnswer() });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});