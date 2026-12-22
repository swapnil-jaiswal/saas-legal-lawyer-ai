// Drive REST client under the request limit: a request or a body that never answers fails after the limit as an
// ordinary failed request, a sign-out still stops a request in flight, and a normal request leaves no timer behind.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DriveAccountError } from '../contract';
import { createDriveApi } from './drive';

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

  it('turns a token check that never answers into a failed account check', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined));
    const drive = withLimit(fetchImpl);

    const failed = drive.listRemote().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(LIMIT);
    const error = await failed;

    expect(error).toBeInstanceOf(DriveAccountError);
    expect((error as DriveAccountError).reason).toBe('check_failed');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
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
