// Drive REST client under the request limit: a request or a body that never answers fails after the limit as an
// ordinary failed request, a sign-out still stops a request in flight, and a normal request leaves no timer behind.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DriveAccountError } from '../contract';
import { createDriveApi } from './drive';
import { createDriveTokenSource } from './driveToken';

const LIMIT = 1000;
const EXPECTED = 'advocate@example.com';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const fileResource = (id: string) => ({
  id,
  name: 'draft-d1.json',
  appProperties: { draftId: 'd1', revision: '3', updatedAt: '2026-12-02T10:00:00.000Z' },
});

const isAbout = (url: string) => url.includes('/drive/v3/about');
const urlOf = (input: RequestInfo | URL) => (input instanceof Request ? input.url : String(input));

/** The account check answers at once; every other request goes to `work`, which gets the request's own init. */
const fetchWith = (work: (init: RequestInit | undefined) => Promise<Response> | Response) =>
  vi.fn<typeof fetch>(async (input, init) => {
    if (isAbout(urlOf(input))) return json({ user: { emailAddress: EXPECTED } });
    return work(init);
  });

const withLimit = (fetchImpl: Mock<typeof fetch>, signal?: AbortSignal) =>
  createDriveApi({
    getAccessToken: async () => 'drive-tok',
    expectedEmail: EXPECTED,
    fetchImpl,
    requestTimeoutMs: LIMIT,
    ...(signal === undefined ? {} : { signal }),
  });

describe('createDriveApi request limit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fails a request that never answers after the limit, and the next request works', async () => {
    let calls = 0;
    const fetchImpl = fetchWith(() => {
      calls += 1;
      return calls === 1 ? new Promise<Response>(() => undefined) : json({ files: [fileResource('f1')] });
    });
    const drive = withLimit(fetchImpl);

    const first = drive.listRemote();
    const failed = expect(first).rejects.toThrow(`Drive request timed out after ${LIMIT} ms`);
    await vi.advanceTimersByTimeAsync(LIMIT);
    await failed;

    await expect(drive.listRemote()).resolves.toEqual([
      { fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fails a body that never ends after the limit, and the next request works', async () => {
    let calls = 0;
    const fetchImpl = fetchWith(() => {
      calls += 1;
      return calls === 1 ? new Response(new ReadableStream({ start: () => undefined }), { status: 200 }) : json({ files: [] });
    });
    const drive = withLimit(fetchImpl);

    const first = drive.listRemote();
    const failed = expect(first).rejects.toThrow(`Drive request timed out after ${LIMIT} ms`);
    await vi.advanceTimersByTimeAsync(LIMIT);
    await failed;

    await expect(drive.listRemote()).resolves.toEqual([]);
  });

  it('fails a token wait that never answers after the limit, leaves nothing behind, and the next sync works', async () => {
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, 'addEventListener');
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    let tokenCalls = 0;
    const drive = createDriveApi({
      getAccessToken: () => {
        tokenCalls += 1;
        return tokenCalls === 1 ? new Promise<string>(() => undefined) : Promise.resolve('drive-tok');
      },
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [fileResource('f1')] })),
      requestTimeoutMs: LIMIT,
      signal: controller.signal,
    });

    const first = drive.listRemote();
    const failed = expect(first).rejects.toThrow(`Drive request timed out after ${LIMIT} ms`);
    await vi.advanceTimersByTimeAsync(LIMIT);
    await failed;

    expect(vi.getTimerCount()).toBe(0);
    expect(removed).toHaveBeenCalledTimes(added.mock.calls.length);
    for (const [type, listener] of added.mock.calls) expect(removed).toHaveBeenCalledWith(type, listener);

    await expect(drive.listRemote()).resolves.toEqual([
      { fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
  });

  it('cancels a hung silent token request at the limit so the next sync asks again and succeeds', async () => {
    let now = 1_000_000_000_000;
    let requests = 0;
    let pendingConfig:
      | { callback: (r: { access_token?: string; expires_in?: number }) => void }
      | undefined;
    const initTokenClient = vi.fn((cfg: { callback: (r: { access_token?: string; expires_in?: number }) => void }) => {
      pendingConfig = cfg;
      return {
        requestAccessToken: () => {
          requests += 1;
          if (requests === 2) return; // The silent refresh hangs and never calls back.
          cfg.callback({ access_token: `tok-${requests}`, expires_in: 3600 });
        },
      };
    });
    const google = { accounts: { oauth2: { initTokenClient, revoke: vi.fn() } } };
    const source = createDriveTokenSource({
      clientId: 'client-1',
      loginHint: EXPECTED,
      getGoogle: () => google,
      nowMs: () => now,
    });
    expect(await source.getAccessToken()).toBe('tok-1');
    now += 3600 * 1000 + 1;
    expect(pendingConfig).toBeDefined();

    const drive = createDriveApi({
      getAccessToken: () => source.getAccessToken(),
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [fileResource('f1')] })),
      requestTimeoutMs: LIMIT,
    });

    const first = drive.listRemote();
    const failed = expect(first).rejects.toThrow(`Drive request timed out after ${LIMIT} ms`);
    await vi.advanceTimersByTimeAsync(LIMIT);
    await failed;
    expect(requests).toBe(2);

    // The hung request was cancelled, so this sync starts a new token request and succeeds.
    await expect(drive.listRemote()).resolves.toEqual([
      { fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
    expect(requests).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('caches a late token answer after a cancelled wait, so the next sync makes no pop-up', async () => {
    let now = 1_000_000_000_000;
    let requests = 0;
    const configs: { callback: (r: { access_token?: string; expires_in?: number }) => void }[] = [];
    const initTokenClient = vi.fn((cfg: { callback: (r: { access_token?: string; expires_in?: number }) => void }) => {
      configs.push(cfg);
      return {
        requestAccessToken: () => {
          requests += 1;
          if (requests === 2) return; // The second request hangs while the sync waits for it.
          cfg.callback({ access_token: `tok-${requests}`, expires_in: 3600 });
        },
      };
    });
    const google = { accounts: { oauth2: { initTokenClient, revoke: vi.fn() } } };
    const source = createDriveTokenSource({
      clientId: 'client-1',
      loginHint: EXPECTED,
      getGoogle: () => google,
      nowMs: () => now,
    });
    expect(await source.getAccessToken()).toBe('tok-1');
    now += 3600 * 1000 + 1;

    const drive = createDriveApi({
      getAccessToken: () => source.getAccessToken(),
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [fileResource('f1')] })),
      requestTimeoutMs: LIMIT,
    });

    const first = drive.listRemote();
    const failed = expect(first).rejects.toThrow(`Drive request timed out after ${LIMIT} ms`);
    await vi.advanceTimersByTimeAsync(LIMIT);
    await failed;
    expect(requests).toBe(2);

    // The advocate answers the consent window late: the cache fills, and the next sync uses it with no new request.
    configs[1]?.callback({ access_token: 'tok-late', expires_in: 3600 });
    await vi.advanceTimersByTimeAsync(0);
    await expect(drive.listRemote()).resolves.toEqual([
      { fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
    expect(requests).toBe(2);
  });

  it('stops a token wait with AbortError when the session signal aborts, not as a timeout', async () => {
    const controller = new AbortController();
    const drive = createDriveApi({
      getAccessToken: () => new Promise<string>(() => undefined),
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [] })),
      requestTimeoutMs: LIMIT,
      signal: controller.signal,
    });

    const pending = drive.listRemote().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    const error = await pending;

    expect(error).toMatchObject({ name: 'AbortError' });
    expect((error as Error).message).not.toMatch(/timed out/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not limit the interactive accountEmail token wait', async () => {
    let resolveToken: ((token: string) => void) | undefined;
    const drive = createDriveApi({
      getAccessToken: () => new Promise<string>((resolve) => { resolveToken = resolve; }),
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [] })),
      requestTimeoutMs: LIMIT,
    });

    let settled = false;
    const pending = drive.accountEmail();
    void pending.then(() => { settled = true; }, () => { settled = true; });
    await vi.advanceTimersByTimeAsync(LIMIT * 2);
    expect(settled).toBe(false);

    resolveToken?.('drive-tok');
    await expect(pending).resolves.toBe(EXPECTED);
  });

  it('ends a hung connect token wait after five minutes and asks again on the next connect', async () => {
    let requests = 0;
    const initTokenClient = vi.fn((cfg: { callback: (r: { access_token?: string; expires_in?: number }) => void }) => ({
      requestAccessToken: () => {
        requests += 1;
        if (requests === 1) return; // The connect click hangs and never calls back.
        cfg.callback({ access_token: `tok-${requests}`, expires_in: 3600 });
      },
    }));
    const google = { accounts: { oauth2: { initTokenClient, revoke: vi.fn() } } };
    const source = createDriveTokenSource({
      clientId: 'client-1',
      loginHint: EXPECTED,
      getGoogle: () => google,
      nowMs: () => 1_000_000_000_000,
    });
    const drive = createDriveApi({
      getAccessToken: () => source.getAccessToken(),
      expectedEmail: EXPECTED,
      fetchImpl: fetchWith(() => json({ files: [] })),
      requestTimeoutMs: LIMIT,
    });

    const failed = drive.accountEmail().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(300_000 - 1);
    let early = false;
    void failed.then(() => { early = true; });
    await Promise.resolve();
    expect(early).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const error = await failed;
    expect((error as Error).message).toBe('Drive request timed out after 300000 ms');

    await expect(drive.accountEmail()).resolves.toBe(EXPECTED);
    expect(requests).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the Drive connection when the account check times out', async () => {
    let aboutCalls = 0;
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (isAbout(urlOf(input))) {
        aboutCalls += 1;
        return aboutCalls === 1 ? new Promise<Response>(() => undefined) : json({ user: { emailAddress: EXPECTED } });
      }
      return json({ files: [fileResource('f1')] });
    });
    const drive = withLimit(fetchImpl);

    const failed = drive.listRemote().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(LIMIT);
    const error = await failed;

    expect(error).not.toBeInstanceOf(DriveAccountError);
    expect((error as Error).message).toBe(`Drive request timed out after ${LIMIT} ms`);
    await expect(drive.listRemote()).resolves.toEqual([
      { fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' },
    ]);
  });

  it('stops a request in flight when the session signal aborts, as a stop and not as a timeout', async () => {
    const controller = new AbortController();
    const fetchImpl = fetchWith(
      (init) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
        }),
    );
    const drive = withLimit(fetchImpl, controller.signal);

    const pending = drive.listRemote().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    controller.abort();
    const error = await pending;

    expect(error).toMatchObject({ name: 'AbortError' });
    expect((error as Error).message).not.toMatch(/timed out/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no timer and no listener behind after a normal request', async () => {
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, 'addEventListener');
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const drive = withLimit(fetchWith(() => json({ files: [fileResource('f1')] })), controller.signal);

    await drive.listRemote();

    expect(vi.getTimerCount()).toBe(0);
    expect(added.mock.calls.length).toBeGreaterThan(0);
    expect(removed).toHaveBeenCalledTimes(added.mock.calls.length);
    for (const [type, listener] of added.mock.calls) expect(removed).toHaveBeenCalledWith(type, listener);
  });
});
