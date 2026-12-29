// Drive REST client for the hidden app folder: one JSON file per draft, with
// draftId, revision and updatedAt kept in appProperties so listing needs one call.
import type { DraftRecord } from '@arzi/core/types';
import { DriveAccountError, DrivePermissionError, type CreateDriveApi, type RemoteDraftFile } from '../contract';
import { cancelTokenRequest } from './driveToken';

const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const LIST_FIELDS = 'nextPageToken,files(id,name,appProperties,createdTime)';
const WRITE_FIELDS = 'id,name,appProperties';
const PAGE_SIZE = 1000;
// A listing that keeps handing back the same page must not loop forever.
const MAX_PAGES = 50;
// Long enough for a large draft over a slow phone upload, short enough that a request that never answers frees the sync.
const REQUEST_TIMEOUT_MS = 120_000;
// The connect click may open the consent window, so its token wait is bounded only by this long limit.
const SIGN_IN_TOKEN_TIMEOUT_MS = 300_000;

interface DriveFileResource {
  id?: string;
  name?: string;
  appProperties?: Record<string, string>;
  createdTime?: string;
}

interface DriveFilePage {
  nextPageToken?: string;
  files?: DriveFileResource[];
}

// Google also answers 403 for rate limits, a full Drive and domain rules: only these say the permission is missing.
const NO_PERMISSION: ReadonlySet<unknown> = new Set([
  'insufficientPermissions',
  'insufficientScopes',
  'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  'appNotAuthorizedToFile',
]);

interface DriveErrorBody {
  message?: string;
  status?: string;
  errors?: unknown;
  details?: unknown;
}

const lacksPermission = (error: DriveErrorBody | undefined): boolean =>
  [error?.errors, error?.details].some(
    (list) => Array.isArray(list) && list.some((one: { reason?: unknown } | null) => NO_PERMISSION.has(one?.reason)),
  ) || (error?.status === 'PERMISSION_DENIED' && /insufficient.*scope/i.test(String(error.message)));

const failure = async (action: string, response: Response): Promise<Error> => {
  // 401 means Google refused the token: its own reason, so the session forgets the token. So does a 403 for
  // missing permission. Everything else leaves the token in hand.
  if (response.status === 401) return new DriveAccountError('unauthorized');
  let detail = '';
  try {
    const body = (await response.json()) as { error?: DriveErrorBody } | null;
    if (response.status === 403 && lacksPermission(body?.error)) return new DrivePermissionError();
    detail = body?.error?.message ?? '';
  } catch {
    // A body that is not JSON adds nothing to the message.
  }
  return new Error(`Drive ${action} failed: HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
};

// Files without our three properties were not written by this app; the folder is
// private to it, so anything else there is ignored rather than trusted.
const toRemoteFile = (file: DriveFileResource): (RemoteDraftFile & { createdAt?: string }) | null => {
  const fileId = file.id;
  const draftId = file.appProperties?.draftId;
  const revisionText = file.appProperties?.revision;
  const updatedAt = file.appProperties?.updatedAt;
  if (!fileId || !draftId || revisionText === undefined || !updatedAt) return null;
  const revision = Number(revisionText);
  if (!Number.isInteger(revision) || revision < 0) return null;
  // createdTime is when Drive received the file, by Drive's own clock. updatedAt is the saving device's clock.
  const createdAt = file.createdTime;
  return { fileId, draftId, revision, updatedAt, ...(createdAt ? { createdAt } : {}) };
};

const isDraftRecord = (value: unknown): value is DraftRecord => {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { schemaVersion?: unknown; meta?: unknown };
  if (candidate.schemaVersion !== 1) return false;
  const meta = candidate.meta as { id?: unknown; revision?: unknown } | null | undefined;
  return typeof meta === 'object' && meta !== null && typeof meta.id === 'string' && typeof meta.revision === 'number';
};

let boundarySeq = 0;

const multipartBody = (metadata: unknown, record: DraftRecord) => {
  const boundary = `arzi-boundary-${(boundarySeq += 1)}`;
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(record),
    `--${boundary}--`,
    '',
  ].join('\r\n');
  return { boundary, body };
};

// parents is accepted on create only, and every upload creates: a file is never changed.
const metadataFor = (record: DraftRecord) => ({
  name: `draft-${record.meta.id}.json`,
  parents: ['appDataFolder'],
  appProperties: {
    draftId: record.meta.id,
    revision: String(record.meta.revision),
    updatedAt: record.meta.updatedAt,
  },
});

// A copy, so that a caller changing a record cannot change what is remembered for its file.
const copyOf = (record: DraftRecord): DraftRecord => JSON.parse(JSON.stringify(record)) as DraftRecord;

export const createDriveApi: CreateDriveApi = (d) => {
  const doFetch = d.fetchImpl ?? fetch;
  const signal = d.signal;
  const requestTimeoutMs = d.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const expectedEmail = d.expectedEmail.trim().toLowerCase();
  // The last token the account check passed for: a token already checked is never
  // checked again, and two calls that start together share the one check.
  let checkedToken: string | null = null;
  const runningChecks = new Map<string, Promise<void>>();
  // What each Drive file holds, by file id. A file never changes, so one this client has read or written is not asked
  // for again. It lives only as long as this client, so it is never stored on the device.
  const seen = new Map<string, DraftRecord>();

  // Its own class so the account check can tell the request limit's expiry from any other failure.
  class DriveTimeoutError extends Error {
    constructor(limitMs = requestTimeoutMs) {
      super(`Drive request timed out after ${limitMs} ms`);
      this.name = 'DriveTimeoutError';
    }
  }

  const abortError = (): Error => {
    const error = new Error('Drive request stopped: the sync session ended');
    error.name = 'AbortError';
    return error;
  };

  // The session that owns this client has ended (sign-out or another account): nothing more is sent.
  const checkStopped = (): void => {
    if (signal?.aborted !== true) return;
    throw abortError();
  };

  // Runs one request, its response and its body read under the limit. The session's signal still aborts the request
  // as before; the limit's own expiry is a plain failed request, so the sync retries it like any other failure.
  const within = async <T>(work: (requestSignal: AbortSignal) => Promise<T>): Promise<T> => {
    const controller = new AbortController();
    const stop = (): void => controller.abort();
    if (signal?.aborted === true) controller.abort();
    signal?.addEventListener('abort', stop);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Settle as a timeout before aborting, so aborted work does not win the race with an AbortError.
        reject(new DriveTimeoutError());
        controller.abort();
      }, requestTimeoutMs);
    });
    try {
      return await Promise.race([work(controller.signal), expired]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  };

  const readAccountEmail = (token: string): Promise<string> =>
    within(async (requestSignal) => {
      const url = new URL(ABOUT_URL);
      url.searchParams.set('fields', 'user');
      const response = await doFetch(url.toString(), {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: requestSignal,
      });
      if (!response.ok) throw await failure('accountEmail', response);
      const body = (await response.json()) as { user?: { emailAddress?: unknown } } | null;
      const email = body?.user?.emailAddress;
      if (typeof email !== 'string' || email === '') throw new Error('Drive about response did not include an email address');
      return email;
    });

  const checkToken = async (token: string): Promise<void> => {
    let email: string;
    try {
      email = await readAccountEmail(token);
    } catch (error) {
      // A timeout is an ordinary failed sync, not a wrong account: the connection stays and the next sync tries again.
      if (error instanceof DriveTimeoutError) throw error;
      // A 401 keeps its own reason, so the session forgets the token instead of keeping it.
      if (error instanceof DriveAccountError) throw error;
      // No answer, a non-2xx answer and an answer without an email all mean "not checked".
      throw new DriveAccountError('check_failed');
    }
    if (email.trim().toLowerCase() !== expectedEmail) throw new DriveAccountError('mismatch');
    checkedToken = token;
  };

  // Runs before any other request with this token, so a token minted for another
  // Google account never lists, downloads, uploads or removes anything.
  const ensureAccount = async (token: string): Promise<void> => {
    if (checkedToken === token) return;
    const shared = runningChecks.get(token);
    if (shared !== undefined) return shared;
    const check = checkToken(token);
    runningChecks.set(token, check);
    try {
      await check;
    } finally {
      runningChecks.delete(token);
    }
  };

  // The token wait runs under the same limit and session signal as the request, so a hung silent refresh fails the
  // sync at the limit instead of freezing it. When a wait is abandoned the token source's request is cancelled, so
  // the next sync asks again instead of joining the hung one. accountEmail() uses its own long limit instead:
  // connect() calls it from the advocate's click, where the first sign-in may open the consent window.
  const tokenWithin = (requestSignal: AbortSignal): Promise<string> => {
    if (requestSignal.aborted) return Promise.reject(abortError());
    const pending = d.getAccessToken();
    return new Promise<string>((resolve, reject) => {
      let done = false;
      const onAbort = (): void => {
        if (done) return;
        done = true;
        requestSignal.removeEventListener('abort', onAbort);
        cancelTokenRequest(pending);
        reject(abortError());
      };
      requestSignal.addEventListener('abort', onAbort, { once: true });
      const settle = (): void => requestSignal.removeEventListener('abort', onAbort);
      pending.then(
        (token) => {
          if (done) return;
          done = true;
          settle();
          resolve(token);
        },
        (error: unknown) => {
          if (done) return;
          done = true;
          settle();
          reject(error);
        },
      );
    });
  };

  // accountEmail's interactive wait: bounded by a long limit, so a connect click that hangs still ends, and the
  // token request is detached so the next click asks again. A consent window the advocate is using stays open, and
  // a late answer from it still fills the token cache.
  const interactiveToken = (): Promise<string> => {
    const pending = d.getAccessToken();
    return new Promise<string>((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        cancelTokenRequest(pending);
        reject(new DriveTimeoutError(SIGN_IN_TOKEN_TIMEOUT_MS));
      }, SIGN_IN_TOKEN_TIMEOUT_MS);
      const finish = (settle: () => void): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        settle();
      };
      pending.then(
        (token) => finish(() => resolve(token)),
        (error: unknown) => finish(() => reject(error)),
      );
    });
  };

  /**
   * One request: after every wait for the token and for the account check, and right before it is sent, the
   * session's signal is checked, and the signal goes with the request so a sign-out stops it in flight.
   * handle reads the response inside the limit, so a body that never ends is cut off the same way.
   */
  const send = async <T>(
    url: string,
    request: { method: string; body?: string; contentType?: string },
    handle: (response: Response) => Promise<T>,
  ): Promise<T> => {
    checkStopped();
    const token = await within((requestSignal) => tokenWithin(requestSignal));
    checkStopped();
    await ensureAccount(token);
    checkStopped();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (request.contentType !== undefined) headers['Content-Type'] = request.contentType;
    return within(async (requestSignal) =>
      handle(
        await doFetch(url, {
          method: request.method,
          headers,
          signal: requestSignal,
          ...(request.body === undefined ? {} : { body: request.body }),
        }),
      ),
    );
  };

  const listRemote = async (): Promise<RemoteDraftFile[]> => {
    const found: RemoteDraftFile[] = [];
    const seenTokens = new Set<string>();
    let pageToken: string | null = null;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const url = new URL(FILES_URL);
      url.searchParams.set('spaces', 'appDataFolder');
      url.searchParams.set('fields', LIST_FIELDS);
      url.searchParams.set('pageSize', String(PAGE_SIZE));
      if (pageToken !== null) url.searchParams.set('pageToken', pageToken);

      const body = await send(url.toString(), { method: 'GET' }, async (response) => {
        if (!response.ok) throw await failure('listRemote', response);
        return (await response.json()) as DriveFilePage;
      });
      for (const file of body.files ?? []) {
        const parsed = toRemoteFile(file);
        if (parsed) found.push(parsed);
      }

      const next = body.nextPageToken;
      if (!next) {
        // The whole list was read: a file not listed any more is gone, so nothing is kept for it.
        const listed = new Set(found.map((file) => file.fileId));
        for (const fileId of seen.keys()) if (!listed.has(fileId)) seen.delete(fileId);
        return found;
      }
      if (seenTokens.has(next)) return found;
      seenTokens.add(next);
      pageToken = next;
    }

    return found;
  };

  const download = async (fileId: string): Promise<DraftRecord | null> => {
    checkStopped();
    const known = seen.get(fileId);
    if (known !== undefined) return copyOf(known);
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    url.searchParams.set('alt', 'media');
    const record = await send(url.toString(), { method: 'GET' }, async (response) => {
      // A file that is gone is not an error: another device removed it, and it holds nothing to keep.
      if (response.status === 404) return null;
      if (!response.ok) throw await failure('download', response);
      const body: unknown = await response.json();
      if (!isDraftRecord(body)) throw new Error(`Drive file ${fileId} does not hold a draft record`);
      return body;
    });
    if (record !== null) seen.set(fileId, copyOf(record));
    return record;
  };

  const upload = async (record: DraftRecord): Promise<RemoteDraftFile> => {
    // The text as it is sent, taken before the request, so what is remembered is exactly what Drive stores.
    const sent = JSON.stringify(record);
    const url = new URL(UPLOAD_URL);
    url.searchParams.set('uploadType', 'multipart');
    url.searchParams.set('fields', WRITE_FIELDS);

    const { boundary, body } = multipartBody(metadataFor(record), record);
    const stored = await send(
      url.toString(),
      {
        method: 'POST',
        contentType: `multipart/related; boundary=${boundary}`,
        body,
      },
      async (response) => {
        if (!response.ok) throw await failure('upload', response);
        const parsed = toRemoteFile((await response.json()) as DriveFileResource);
        if (!parsed) throw new Error('Drive upload response did not describe the stored file');
        return parsed;
      },
    );
    seen.set(stored.fileId, JSON.parse(sent) as DraftRecord);
    return stored;
  };

  const remove = async (fileId: string): Promise<void> => {
    seen.delete(fileId);
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    await send(url.toString(), { method: 'DELETE' }, async (response) => {
      // 204 means deleted; a file already gone is not an error for the caller.
      if (!response.ok && response.status !== 404) throw await failure('remove', response);
    });
  };

  // The email read with the current token. It is not compared here: the sync
  // session compares it, and every other call is checked before it runs.
  const accountEmail = async (): Promise<string> => {
    checkStopped();
    const token = await interactiveToken();
    checkStopped();
    return readAccountEmail(token);
  };

  return { listRemote, download, upload, remove, accountEmail };
};
