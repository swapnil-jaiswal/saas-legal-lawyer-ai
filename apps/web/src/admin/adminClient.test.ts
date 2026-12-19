import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from './adminClient';

const RELAY = 'https://relay.example/';

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const setup = (options: { token?: string | null; tokenThrows?: boolean; fetchImpl?: ReturnType<typeof vi.fn> } = {}) => {
  const fetchImpl = options.fetchImpl ?? vi.fn(async () => jsonResponse(200, {}));
  const onGone = vi.fn();
  const client = createAdminClient({
    relayUrl: RELAY,
    getToken: () => {
      if (options.tokenThrows === true) throw new Error('no token');
      return options.token === undefined ? 'token-1' : options.token;
    },
    fetchImpl: fetchImpl as unknown as typeof fetch,
    onGone,
  });
  return { client, fetchImpl, onGone };
};

const initOf = (fetchImpl: ReturnType<typeof vi.fn>): { url: string; init: RequestInit } => {
  const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
  const [url, init] = calls[0] as [string, RequestInit];
  return { url, init };
};

describe('createAdminClient', () => {
  it('posts JSON with the bearer token, no credentials and no cache', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { refreshedAtMs: 1 }));
    const { client } = setup({ fetchImpl });
    const result = await client.overview();
    expect(result).toEqual({ ok: true, value: { refreshedAtMs: 1 } });
    const { url, init } = initOf(fetchImpl);
    expect(url).toBe('https://relay.example/v1/admin/overview');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(init.body).toBe('{}');
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer token-1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('sends /nonce with an empty body and no Authorization header', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { nonce: 'n1', expiresAtMs: 2 }));
    const getToken = vi.fn(() => 'token-1');
    const client = createAdminClient({
      relayUrl: RELAY,
      getToken,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onGone: vi.fn(),
    });
    await expect(client.nonce()).resolves.toEqual({ ok: true, value: { nonce: 'n1', expiresAtMs: 2 } });
    const { url, init } = initOf(fetchImpl);
    expect(url).toBe('https://relay.example/v1/admin/nonce');
    expect(init.body).toBe('{}');
    expect(new Headers(init.headers).get('Authorization')).toBeNull();
    expect(getToken).not.toHaveBeenCalled();
  });

  it('maps every method to its path and passes the body as it came', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, {}));
    const { client } = setup({ fetchImpl });
    await client.previewBonus({ email: 'advocate@example.com', kind: 'drafts', amount: 3 });
    await client.giveBonus({ email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-1' });
    await client.pause({ service: 'ik', paused: true, idempotencyId: 'id-2' });
    await client.allowAdd({ email: 'advocate@example.com', idempotencyId: 'id-3' });
    await client.allowRemove({ email: 'advocate@example.com', idempotencyId: 'id-4' });
    await client.audit({ cursor: 'c1' });
    const calls = (fetchImpl.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      String(url),
      JSON.parse(String(init.body)),
    ]);
    expect(calls).toEqual([
      ['https://relay.example/v1/admin/preview-bonus', { email: 'advocate@example.com', kind: 'drafts', amount: 3 }],
      [
        'https://relay.example/v1/admin/give-bonus',
        { email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-1' },
      ],
      ['https://relay.example/v1/admin/pause', { service: 'ik', paused: true, idempotencyId: 'id-2' }],
      ['https://relay.example/v1/admin/allow-add', { email: 'advocate@example.com', idempotencyId: 'id-3' }],
      ['https://relay.example/v1/admin/allow-remove', { email: 'advocate@example.com', idempotencyId: 'id-4' }],
      ['https://relay.example/v1/admin/audit', { cursor: 'c1' }],
    ]);
  });

  it('is gone without a request when there is no token, and does not call onGone', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, {}));
    const { client, onGone } = setup({ token: null, fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'gone' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onGone).not.toHaveBeenCalled();
  });

  it('returns gone and calls onGone on any 404', async () => {
    const fetchImpl = vi.fn(async () => new Response('not found', { status: 404 }));
    const { client, onGone } = setup({ fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'gone' });
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('calls onGone on a 404 of /nonce too', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404, { error: { code: 'not_found', message: 'Not found' } }));
    const { client, onGone } = setup({ fetchImpl });
    await expect(client.nonce()).resolves.toEqual({ ok: false, kind: 'gone' });
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('returns the status and code of a refusal', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(429, { error: { code: 'rate_limited', message: 'Slow down' } }),
    );
    const { client } = setup({ fetchImpl });
    await expect(client.giveBonus({ email: 'advocate@example.com', kind: 'drafts', amount: 1, idempotencyId: 'id-9' }))
      .resolves.toEqual({ ok: false, kind: 'refused', status: 429, code: 'rate_limited' });
  });

  it('reads bonus_cap_reached and upstream_unavailable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(409, { error: { code: 'bonus_cap_reached', message: 'Cap' } }));
    const { client } = setup({ fetchImpl });
    await expect(client.previewBonus({ email: 'advocate@example.com', kind: 'drafts', amount: 99 })).resolves.toEqual({
      ok: false,
      kind: 'refused',
      status: 409,
      code: 'bonus_cap_reached',
    });
    fetchImpl.mockResolvedValueOnce(jsonResponse(503, { error: { code: 'upstream_unavailable', message: 'Later' } }));
    await expect(client.overview()).resolves.toEqual({
      ok: false,
      kind: 'refused',
      status: 503,
      code: 'upstream_unavailable',
    });
  });

  it('uses internal for a refusal body that is missing or names an unknown code', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 500 }));
    const { client } = setup({ fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'refused', status: 500, code: 'internal' });
    fetchImpl.mockResolvedValueOnce(jsonResponse(400, { error: { code: 'made_up', message: 'x' } }));
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'refused', status: 400, code: 'internal' });
  });

  it('passes the relay\'s 409 busy code through as it came (SG7 one change in flight per email)', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(409, { error: { code: 'busy', message: 'Another change for this advocate is still finishing.' } }),
    );
    const { client } = setup({ fetchImpl });
    await expect(client.allowAdd({ email: 'advocate@example.com', idempotencyId: 'id-busy' })).resolves.toEqual({
      ok: false, kind: 'refused', status: 409, code: 'busy',
    });
  });

  it('returns network when fetch throws', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    });
    const { client } = setup({ fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'network' });
  });

  it('returns network when a 200 body is not JSON', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>', { status: 200 }));
    const { client } = setup({ fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'network' });
  });

  it('returns network when reading the token throws, with no request', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, {}));
    const { client } = setup({ tokenThrows: true, fetchImpl });
    await expect(client.overview()).resolves.toEqual({ ok: false, kind: 'network' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  // Decision (AF3, shared contract): sign out posts to /v1/admin/sign-out with the token and ignores every error.
  it('signOut posts an empty JSON body with the bearer token and ignores status errors', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(500, { error: { code: 'internal', message: 'x' } }));
    const { client, onGone } = setup({ fetchImpl });
    await expect(client.signOut()).resolves.toBeUndefined();
    const { url, init } = initOf(fetchImpl);
    expect(url).toBe('https://relay.example/v1/admin/sign-out');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token-1');
    expect(onGone).not.toHaveBeenCalled();
  });

  it('signOut ignores a 404, a network failure and a missing token', async () => {
    const notFound = vi.fn(async () => jsonResponse(404, {}));
    const a = setup({ fetchImpl: notFound });
    await expect(a.client.signOut()).resolves.toBeUndefined();
    expect(a.onGone).not.toHaveBeenCalled();
    const offline = vi.fn(async () => {
      throw new Error('offline');
    });
    const b = setup({ fetchImpl: offline });
    await expect(b.client.signOut()).resolves.toBeUndefined();
    const none = vi.fn(async () => jsonResponse(200, {}));
    const c = setup({ token: null, fetchImpl: none });
    await expect(c.client.signOut()).resolves.toBeUndefined();
    expect(none).not.toHaveBeenCalled();
  });
});
