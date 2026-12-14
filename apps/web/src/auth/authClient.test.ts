import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthClient } from './authClient';

const BASE = 'https://relay.example';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const validAnswer = (overrides: Record<string, unknown> = {}) => ({
  idToken: 'fake-id-token-1',
  drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: 3600 },
  needsConsent: false,
  ...overrides,
});

const initOf = (fetchImpl: ReturnType<typeof vi.fn>): RequestInit => (fetchImpl.mock.calls[0]?.[1] ?? {}) as RequestInit;
const urlOf = (fetchImpl: ReturnType<typeof vi.fn>): string => String(fetchImpl.mock.calls[0]?.[0]);
const headerOf = (fetchImpl: ReturnType<typeof vi.fn>, name: string): string | null =>
  new Headers(initOf(fetchImpl).headers).get(name);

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

  it('answers null when the relay does not answer or fails', async () => {
    const failing = vi.fn(async () => jsonResponse(500, { error: { code: 'internal', message: 'no' } }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: failing }).oneSignIn()).resolves.toBeNull();
    const unauthorized = vi.fn(async () => jsonResponse(401, {}));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: unauthorized }).oneSignIn()).resolves.toBeNull();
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
  it('posts the code and verifier as JSON without a token', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, validAnswer()));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const result = await client.code('fake-code-1', 'fake-verifier-1');
    expect(result).toEqual({ ok: true, data: validAnswer() });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/code`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Content-Type')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Accept')).toBe('application/json');
    expect(headerOf(fetchImpl, 'Authorization')).toBeNull();
    expect(JSON.parse(String(initOf(fetchImpl).body))).toEqual({ code: 'fake-code-1', codeVerifier: 'fake-verifier-1' });
  });

  it('accepts a null idToken and a Drive answer that is off', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { idToken: null, drive: { state: 'off' }, needsConsent: true }));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.code('fake-code-1', 'fake-verifier-1')).resolves.toEqual({
      ok: true,
      data: { idToken: null, drive: { state: 'off' }, needsConsent: true },
    });
  });

  it('answers unavailable for every field that is damaged', async () => {
    const damaged = [
      undefined,
      null,
      'text',
      [],
      { drive: { state: 'off' }, needsConsent: false },
      validAnswer({ idToken: 5 }),
      validAnswer({ idToken: '' }),
      validAnswer({ needsConsent: 'no' }),
      validAnswer({ drive: null }),
      validAnswer({ drive: { state: 'other' } }),
      validAnswer({ drive: { state: 'granted', accessToken: '', expiresInSeconds: 3600 } }),
      validAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1' } }),
      validAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: '3600' } }),
      validAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: 0 } }),
      validAnswer({ drive: { state: 'granted', accessToken: 'fake-drive-token-1', expiresInSeconds: -5 } }),
    ];
    for (const body of damaged) {
      const fetchImpl = vi.fn(async () => jsonResponse(200, body));
      const client = createAuthClient({ baseUrl: BASE, fetchImpl });
      await expect(client.code('fake-code-1', 'fake-verifier-1')).resolves.toEqual({ ok: false, reason: 'unavailable' });
    }
    const broken = vi.fn(async () => new Response('not json', { status: 200 }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: broken }).code('fake-code-1', 'fake-verifier-1')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('maps 401 to refused, 403 to not_allowed and the rest to unavailable', async () => {
    const statuses: Array<[number, 'refused' | 'not_allowed' | 'unavailable']> = [
      [401, 'refused'],
      [403, 'not_allowed'],
      [400, 'unavailable'],
      [404, 'unavailable'],
      [500, 'unavailable'],
      [503, 'unavailable'],
    ];
    for (const [status, reason] of statuses) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, { error: { code: 'x', message: 'y' } }));
      const client = createAuthClient({ baseUrl: BASE, fetchImpl });
      await expect(client.code('fake-code-1', 'fake-verifier-1')).resolves.toEqual({ ok: false, reason });
    }
  });

  it('answers unavailable when the network fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.code('fake-code-1', 'fake-verifier-1')).resolves.toEqual({ ok: false, reason: 'unavailable' });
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
    const pending = client.code('fake-code-1', 'fake-verifier-1');
    await vi.advanceTimersByTimeAsync(20000);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
    resolveFetch(jsonResponse(200, validAnswer()));
    await Promise.resolve();
    await expect(pending).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('createAuthClient renew and disconnect', () => {
  it('posts renew with the id token and checks the answer field by field', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, validAnswer({ idToken: null })));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.renew('fake-id-token-1')).resolves.toEqual({
      ok: true,
      data: validAnswer({ idToken: null }),
    });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/renew`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Authorization')).toBe('Bearer fake-id-token-1');
    expect(initOf(fetchImpl).body).toBeUndefined();

    const broken = vi.fn(async () => jsonResponse(200, { idToken: null, drive: { state: 'off' } }));
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: broken }).renew('fake-id-token-1')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('maps renew failures', async () => {
    for (const [status, reason] of [
      [401, 'refused'],
      [403, 'not_allowed'],
      [500, 'unavailable'],
    ] as Array<[number, 'refused' | 'not_allowed' | 'unavailable']>) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, {}));
      await expect(createAuthClient({ baseUrl: BASE, fetchImpl }).renew('fake-id-token-1')).resolves.toEqual({
        ok: false,
        reason,
      });
    }
    const thrown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: thrown }).renew('fake-id-token-1')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('posts disconnect with the id token and needs disconnected true', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { disconnected: true }));
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    await expect(client.disconnect('fake-id-token-1')).resolves.toEqual({ ok: true, data: null });
    expect(urlOf(fetchImpl)).toBe(`${BASE}/v1/auth/disconnect`);
    expect(initOf(fetchImpl).method).toBe('POST');
    expect(headerOf(fetchImpl, 'Authorization')).toBe('Bearer fake-id-token-1');

    for (const body of [{ disconnected: false }, {}, null, { disconnected: 'true' }]) {
      const broken = vi.fn(async () => jsonResponse(200, body));
      await expect(createAuthClient({ baseUrl: BASE, fetchImpl: broken }).disconnect('fake-id-token-1')).resolves.toEqual({
        ok: false,
        reason: 'unavailable',
      });
    }
  });

  it('maps disconnect failures', async () => {
    for (const [status, reason] of [
      [401, 'refused'],
      [403, 'not_allowed'],
      [400, 'unavailable'],
      [503, 'unavailable'],
    ] as Array<[number, 'refused' | 'not_allowed' | 'unavailable']>) {
      const fetchImpl = vi.fn(async () => jsonResponse(status, {}));
      await expect(createAuthClient({ baseUrl: BASE, fetchImpl }).disconnect('fake-id-token-1')).resolves.toEqual({
        ok: false,
        reason,
      });
    }
    const thrown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(createAuthClient({ baseUrl: BASE, fetchImpl: thrown }).disconnect('fake-id-token-1')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('keeps two calls made at once apart', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/code')) return jsonResponse(200, validAnswer());
      if (url.endsWith('/v1/auth/renew')) return jsonResponse(401, {});
      return jsonResponse(500, {});
    });
    const client = createAuthClient({ baseUrl: BASE, fetchImpl });
    const [renewed, coded] = await Promise.all([
      client.renew('fake-id-token-1'),
      client.code('fake-code-1', 'fake-verifier-1'),
    ]);
    expect(renewed).toEqual({ ok: false, reason: 'refused' });
    expect(coded).toEqual({ ok: true, data: validAnswer() });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});