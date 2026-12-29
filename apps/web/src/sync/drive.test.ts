// Drive REST client against a fetch mock. Remote file metadata lives in appProperties
// (draftId, revision, updatedAt), all strings as Drive stores them. Every new access token is first checked against
// expectedEmail through the about endpoint; the fetch mock answers that check and the tests then look at the
// other calls.
import { describe, expect, it, vi, type Mock } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { DriveAccountError, type CreateDriveApi, type DriveApi } from '../contract';
import { createDriveApi as createDriveApiImpl } from './drive';

const createDriveApi: CreateDriveApi = createDriveApiImpl;

const record: DraftRecord = {
  schemaVersion: 1,
  meta: {
    id: 'd1',
    title: 'Invented petition',
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    versions: { devA: 2, devB: 1 },
    revision: 3,
    deleted: false,
  },
  body: {},
};

const fileResource = (id: string) => ({
  id,
  name: 'draft-d1.json',
  appProperties: { draftId: 'd1', revision: '3', updatedAt: '2026-12-02T10:00:00.000Z' },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const EXPECTED = 'advocate@example.com';
// Any other address is assembled at run time so the repository holds only the one placeholder address.
const OTHER = ['someone.else', 'example.org'].join('@');

const describeCall = (input: RequestInfo | URL, init: RequestInit | undefined) => {
  if (input instanceof Request) return { url: input.url, method: input.method, headers: input.headers, body: input.body };
  return {
    url: String(input),
    method: (init?.method ?? 'GET').toUpperCase(),
    headers: new Headers(init?.headers),
    body: init?.body ?? null,
  };
};
const isAbout = (url: string) => url.includes('/drive/v3/about');
const allCalls = (fetchImpl: Mock<typeof fetch>) =>
  fetchImpl.mock.calls.map(([input, init]) => describeCall(input, init));
/** The calls other than the account check. */
const workCalls = (fetchImpl: Mock<typeof fetch>) => allCalls(fetchImpl).filter((c) => !isAbout(c.url));
const call = (fetchImpl: Mock<typeof fetch>, i = 0) => {
  const c = workCalls(fetchImpl)[i];
  if (!c) throw new Error(`no call ${i}`);
  return c;
};

/** A fetch mock: the about endpoint answers with emailFor(token); everything else goes to `work`. */
const driveFetch = (work: () => Promise<Response> | Response, emailFor: (token: string) => string = () => EXPECTED) =>
  vi.fn<typeof fetch>(async (input, init) => {
    const c = describeCall(input, init);
    if (isAbout(c.url)) {
      const token = (c.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
      return json({ user: { emailAddress: emailFor(token) } });
    }
    return work();
  });

const api = (fetchImpl: Mock<typeof fetch>, getAccessToken: () => Promise<string> = async () => 'drive-tok') =>
  createDriveApi({ getAccessToken, expectedEmail: EXPECTED, fetchImpl });

const everyOp = (d: DriveApi): [string, () => Promise<unknown>][] => [
  ['listRemote', () => d.listRemote()],
  ['download', () => d.download('f1')],
  ['upload', () => d.upload(record)],
  ['remove', () => d.remove('f1')],
];

describe('createDriveApi', () => {
  it('lists appDataFolder files with the Bearer token and parses appProperties', async () => {
    const fetchImpl = driveFetch(() => json({ files: [fileResource('f1')] }));
    const files = await api(fetchImpl).listRemote();
    const c = call(fetchImpl);
    expect(c.method).toBe('GET');
    expect(new URL(c.url).searchParams.get('spaces')).toBe('appDataFolder');
    expect(c.headers.get('Authorization')).toBe('Bearer drive-tok');
    expect(files).toEqual([{ fileId: 'f1', draftId: 'd1', revision: 3, updatedAt: '2026-12-02T10:00:00.000Z' }]);
  });

  it('asks Drive when it received each file and lists that beside the draft', async () => {
    const fetchImpl = driveFetch(() => json({ files: [{ ...fileResource('f1'), createdTime: '2026-12-05T10:00:00.000Z' }] }));
    const files = await api(fetchImpl).listRemote();
    expect(new URL(call(fetchImpl).url).searchParams.get('fields')).toContain('createdTime');
    expect(files[0]).toMatchObject({ fileId: 'f1', createdAt: '2026-12-05T10:00:00.000Z' });
  });

  it('uploads a new file as a multipart POST into appDataFolder', async () => {
    const fetchImpl = driveFetch(() => json(fileResource('f2')));
    await api(fetchImpl).upload(record);
    const c = call(fetchImpl);
    expect(c.method).toBe('POST');
    expect(new URL(c.url).pathname).toMatch(/\/upload\/drive\/v3\/files$/);
    expect(new URL(c.url).searchParams.get('uploadType')).toBe('multipart');
    const text = await new Response(c.body as BodyInit).text();
    expect(text).toContain('"parents":["appDataFolder"]');
  });

  it('never changes a file: every upload creates a new one, also for a draft already on Drive', async () => {
    const fetchImpl = driveFetch(() => json(fileResource('f2')));
    const d = api(fetchImpl);
    await d.upload(record);
    await d.upload(record);
    const writes = workCalls(fetchImpl);
    expect(writes).toHaveLength(2);
    for (const c of writes) {
      expect(c.method).toBe('POST');
      expect(new URL(c.url).pathname).toMatch(/\/upload\/drive\/v3\/files$/);
    }
    expect(allCalls(fetchImpl).some((c) => c.method === 'PATCH' || c.method === 'PUT')).toBe(false);
  });

  it('downloads a record with alt=media', async () => {
    const fetchImpl = driveFetch(() => json(record));
    const got = await api(fetchImpl).download('f1');
    const c = call(fetchImpl);
    expect(c.method).toBe('GET');
    expect(new URL(c.url).pathname).toMatch(/\/files\/f1$/);
    expect(new URL(c.url).searchParams.get('alt')).toBe('media');
    expect(got).toEqual(record);
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['a string', 'invented words'],
    ['a number', 7],
    ['a list', ['invented words']],
  ])('refuses a downloaded record whose body is %s', async (_name, body) => {
    const fetchImpl = driveFetch(() => json({ ...record, body }));
    await expect(api(fetchImpl).download('f1')).rejects.toThrow('Drive file f1 does not hold a draft record');
  });

  it('accepts a downloaded record whose body is an object, or that has no body at all', async () => {
    const { body: _dropped, ...bodyless } = record;
    const deleted = { ...bodyless, meta: { ...record.meta, deleted: true } };
    for (const value of [record, bodyless, deleted]) {
      const fetchImpl = driveFetch(() => json(value));
      await expect(api(fetchImpl).download('f1')).resolves.toEqual(value);
    }
  });

  it('rejects with an Error naming the status on HTTP errors', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 403 } }, 403));
    await expect(api(fetchImpl).listRemote()).rejects.toThrow(/403/);
  });

  it('maps a 401 on any call to DriveAccountError, a failed account check', async () => {
    for (const [name, run] of everyOp(api(driveFetch(() => json({ error: { code: 401 } }, 401))))) {
      const err = await run().then(() => null, (e: unknown) => e);
      expect(err, name).toBeInstanceOf(DriveAccountError);
    }
    const fetchImpl = vi.fn<typeof fetch>(async () => json({ error: { code: 401 } }, 401));
    await expect(api(fetchImpl).accountEmail()).rejects.toBeInstanceOf(DriveAccountError);
  });

  it('removes a file with DELETE', async () => {
    const fetchImpl = driveFetch(() => new Response(null, { status: 204 }));
    await api(fetchImpl).remove('f7');
    const c = call(fetchImpl);
    expect(c.method).toBe('DELETE');
    expect(c.url).toContain('/files/f7');
    expect(c.headers.get('Authorization')).toBe('Bearer drive-tok');
  });

  it('reads the account email from the about endpoint', async () => {
    const fetchImpl = driveFetch(() => json({}));
    expect(await api(fetchImpl).accountEmail()).toBe('advocate@example.com');
    const c = allCalls(fetchImpl)[0];
    if (!c) throw new Error('no call');
    expect(c.method).toBe('GET');
    expect(c.url).toContain('/drive/v3/about');
    expect(c.url).toContain('user');
  });

  it('rejects remove on HTTP errors', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 403 } }, 403));
    await expect(api(fetchImpl).remove('f7')).rejects.toThrow(/403/);
  });

  it('resolves download with null when the file is gone (404)', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 404 } }, 404));
    await expect(api(fetchImpl).download('f1')).resolves.toBeNull();
  });

  it('counts remove of a file that is gone (404) as done', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 404 } }, 404));
    await expect(api(fetchImpl).remove('f7')).resolves.toBeUndefined();
  });

  it.each([400, 403, 500, 503])('still rejects download on HTTP %i', async (status) => {
    const fetchImpl = driveFetch(() => json({ error: { code: status } }, status));
    await expect(api(fetchImpl).download('f1')).rejects.toThrow(String(status));
  });

  it('rejects download on HTTP 401 with DriveAccountError', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 401 } }, 401));
    await expect(api(fetchImpl).download('f1')).rejects.toBeInstanceOf(DriveAccountError);
  });

  it.each([400, 500, 503])('still rejects remove on HTTP %i', async (status) => {
    const fetchImpl = driveFetch(() => json({ error: { code: status } }, status));
    await expect(api(fetchImpl).remove('f7')).rejects.toThrow(String(status));
  });

  it('rejects remove on HTTP 401 with DriveAccountError', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 401 } }, 401));
    await expect(api(fetchImpl).remove('f7')).rejects.toBeInstanceOf(DriveAccountError);
  });

  it('a 404 on listRemote or upload is still an error', async () => {
    const fetchImpl = driveFetch(() => json({ error: { code: 404 } }, 404));
    await expect(api(fetchImpl).listRemote()).rejects.toThrow(/404/);
    await expect(api(fetchImpl).upload(record)).rejects.toThrow(/404/);
  });
});

describe('createDriveApi accountEmail', () => {
  it('returns the email of another account without comparing it, and does not mark the token as checked', async () => {
    const work = vi.fn(() => json({ files: [] }));
    const fetchImpl = driveFetch(work, () => OTHER);
    const d = api(fetchImpl);
    await expect(d.accountEmail()).resolves.toBe(OTHER);
    await expect(d.listRemote()).rejects.toBeInstanceOf(DriveAccountError);
    expect(work).not.toHaveBeenCalled();
    expect(workCalls(fetchImpl)).toHaveLength(0);
  });

  it('a listRemote after accountEmail still checks the token itself', async () => {
    const fetchImpl = driveFetch(() => json({ files: [] }));
    const d = api(fetchImpl);
    await d.accountEmail();
    await d.listRemote();
    const about = allCalls(fetchImpl).filter((c) => isAbout(c.url));
    expect(about).toHaveLength(2);
    const first = allCalls(fetchImpl).findIndex((c) => !isAbout(c.url));
    expect(allCalls(fetchImpl).slice(0, first).filter((c) => isAbout(c.url))).toHaveLength(2);
  });

  it('refuses a mismatch found by listRemote after accountEmail read the same token', async () => {
    let answer = EXPECTED;
    const fetchImpl = driveFetch(() => json({ files: [] }), () => answer);
    const d = api(fetchImpl);
    await expect(d.accountEmail()).resolves.toBe(EXPECTED);
    answer = OTHER;
    await expect(d.listRemote()).rejects.toBeInstanceOf(DriveAccountError);
    expect(workCalls(fetchImpl)).toHaveLength(0);
  });
});

describe('createDriveApi account check', () => {
  it('checks a new token against expectedEmail before using it, once per token', async () => {
    const fetchImpl = driveFetch(() => json({ files: [] }));
    const d = api(fetchImpl);
    await d.listRemote();
    await d.listRemote();
    const calls = allCalls(fetchImpl);
    expect(isAbout(calls[0]?.url ?? '')).toBe(true);
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer drive-tok');
    expect(calls.filter((c) => isAbout(c.url))).toHaveLength(1);
    expect(workCalls(fetchImpl)).toHaveLength(2);
  });

  it('compares the email without regard to case', async () => {
    const fetchImpl = driveFetch(() => json({ files: [] }), () => EXPECTED.toUpperCase());
    await expect(api(fetchImpl).listRemote()).resolves.toEqual([]);
  });

  it.each(['listRemote', 'download', 'upload', 'remove'])(
    'refuses a token of another account at the start: %s sends nothing else',
    async (name) => {
      const work = vi.fn(() => json({ files: [] }));
      const fetchImpl = driveFetch(work, () => OTHER);
      const op = everyOp(api(fetchImpl)).find(([n]) => n === name);
      if (!op) throw new Error(name);
      const err = await op[1]().then(() => null, (e: unknown) => e);
      expect(err).toBeInstanceOf(DriveAccountError);
      expect(work).not.toHaveBeenCalled();
      expect(workCalls(fetchImpl)).toHaveLength(0);
    },
  );

  it('refuses a refreshed token of another account and sends nothing with it', async () => {
    const tokens = ['tok-1', 'tok-2'];
    let i = 0;
    const getAccessToken = async () => tokens[Math.min(i, tokens.length - 1)] ?? 'tok-2';
    const fetchImpl = driveFetch(
      () => json({ files: [] }),
      (token) => (token === 'tok-1' ? EXPECTED : OTHER),
    );
    const d = api(fetchImpl, getAccessToken);
    await d.listRemote();
    i = 1; // Google hands out a new token, now for another account
    for (const [, run] of everyOp(d)) {
      await expect(run()).rejects.toBeInstanceOf(DriveAccountError);
    }
    const withNewToken = workCalls(fetchImpl).filter((c) => c.headers.get('Authorization') === 'Bearer tok-2');
    expect(withNewToken).toHaveLength(0);
    expect(workCalls(fetchImpl)).toHaveLength(1);
  });

  it('checks a refreshed token of the same account once and then uses it', async () => {
    let token = 'tok-1';
    const fetchImpl = driveFetch(() => json({ files: [] }));
    const d = api(fetchImpl, async () => token);
    await d.listRemote();
    token = 'tok-2';
    await d.listRemote();
    await d.listRemote();
    const about = allCalls(fetchImpl).filter((c) => isAbout(c.url)).map((c) => c.headers.get('Authorization'));
    expect(about).toEqual(['Bearer tok-1', 'Bearer tok-2']);
  });

  it.each([
    ['an HTTP error', () => json({ error: { code: 500 } }, 500)],
    ['an answer without an email', () => json({ user: {} })],
    ['a network failure', () => {
      throw new TypeError('network down');
    }],
  ] as [string, () => Response][])('treats %s of the check as a failed check and sends nothing else', async (_label, about) => {
    for (const name of ['listRemote', 'download', 'upload', 'remove']) {
      const work = vi.fn(() => json({ files: [] }));
      const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
        const c = describeCall(input, init);
        return isAbout(c.url) ? about() : work();
      });
      const op = everyOp(api(fetchImpl)).find(([n]) => n === name);
      if (!op) throw new Error(name);
      await expect(op[1]()).rejects.toBeInstanceOf(DriveAccountError);
      expect(work).not.toHaveBeenCalled();
    }
  });
});

// The sync session's abort signal: sign-out or an account change must stop every later request, also the one whose
// token or account check was still pending at that moment.

describe('createDriveApi with the session abort signal', () => {
  const withSignal = (fetchImpl: Mock<typeof fetch>, signal: AbortSignal) =>
    createDriveApi({ getAccessToken: async () => 'drive-tok', expectedEmail: EXPECTED, fetchImpl, signal });

  it('sends nothing once the signal is aborted while the account check is pending', async () => {
    const release: { fn: (() => void) | null } = { fn: null };
    let started: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    const work = vi.fn(async () => json(fileResource('f2')));
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      const c = describeCall(input, init);
      if (!isAbout(c.url)) return work();
      started();
      await new Promise<void>((resolve) => {
        release.fn = resolve;
      });
      return json({ user: { emailAddress: EXPECTED } });
    });
    const controller = new AbortController();
    const upload = withSignal(fetchImpl, controller.signal).upload(record);
    await pending;
    controller.abort();
    release.fn?.();
    await expect(upload).rejects.toThrow(/stopped/);
    expect(work).not.toHaveBeenCalled();
    expect(workCalls(fetchImpl)).toHaveLength(0);
  });

  it('gives fetch its own request signal and dispatches nothing once the session signal is aborted', async () => {
    const fetchImpl = driveFetch(() => json(fileResource('f2')));
    const controller = new AbortController();
    const drive = withSignal(fetchImpl, controller.signal);
    await drive.upload(record);
    // The request signal is linked to the session signal, so a sign-out still stops a request in flight.
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).not.toBe(controller.signal);
    const served = allCalls(fetchImpl).length;
    controller.abort();
    for (const [, run] of everyOp(drive)) await expect(run()).rejects.toThrow(/stopped/);
    expect(allCalls(fetchImpl)).toHaveLength(served);
  });
});
