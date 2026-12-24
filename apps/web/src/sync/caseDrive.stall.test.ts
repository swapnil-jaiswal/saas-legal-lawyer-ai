// A case request that is never answered must end, or the run stays "running" and no later case sync starts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCaseDriveApi } from './caseDrive';

const EMAIL = 'advocate@example.com';
const json = (value: unknown) => new Response(JSON.stringify(value));
const api = (stalled: () => Promise<Response>) =>
  createCaseDriveApi({
    getAccessToken: async () => 'made-up',
    expectedEmail: EMAIL,
    fetchImpl: (async (input: RequestInfo | URL) =>
      String(input).includes('/about') ? json({ user: { emailAddress: EMAIL } }) : stalled()) as unknown as typeof fetch,
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('a case request that stalls', () => {
  it.each([
    ['no answer', () => new Promise<Response>(() => undefined)],
    ['a body that never ends', async () => new Response(new ReadableStream<Uint8Array>())],
  ])('fails after the limit: %s', async (_name, stalled) => {
    vi.useFakeTimers();
    let outcome = 'waiting';
    void api(stalled).listCases().then(
      () => (outcome = 'answered'),
      () => (outcome = 'failed'),
    );
    await vi.advanceTimersByTimeAsync(120_000);
    expect(outcome).toBe('failed');
  });
});

describe('a case request whose Drive token never arrives', () => {
  it('fails after the limit, so a later case sync can start', async () => {
    vi.useFakeTimers();
    let outcome = 'waiting';
    const drive = createCaseDriveApi({
      getAccessToken: () => new Promise<string>(() => undefined),
      expectedEmail: EMAIL,
      fetchImpl: (async () => json({ files: [] })) as unknown as typeof fetch,
    });
    void drive.listCases().then(
      () => (outcome = 'answered'),
      () => (outcome = 'failed'),
    );
    await vi.advanceTimersByTimeAsync(120_000);
    expect(outcome).toBe('failed');
  });

  it('stops waiting as soon as the session is stopped', async () => {
    const session = new AbortController();
    const drive = createCaseDriveApi({
      getAccessToken: () => new Promise<string>(() => undefined),
      expectedEmail: EMAIL,
      signal: session.signal,
    });
    const listed = drive.listCases();
    session.abort();
    await expect(listed).rejects.toThrow();
  });
});
