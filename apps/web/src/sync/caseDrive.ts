// C2c-1: case files in the hidden Drive folder. Contract: ../contractCaseRegister.ts.
// One JSON file per case, named case-<id>.json, appProperties exactly { caseFile: <id> }.
// A case file is only ever created (POST) or removed (DELETE): never changed in place.
import { isNewCaseId, readCaseRecord } from '@arzi/core/caseState';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { DriveAccountError } from '../contract';
import type { CreateCaseDriveApi, RemoteCaseFile } from '../contractCaseRegister';
import { cancelTokenRequest } from './driveToken';

const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const LIST_FIELDS = 'nextPageToken,files(id,name,appProperties)';
const WRITE_FIELDS = 'id,name,appProperties';
const PAGE_SIZE = 1000;
// A listing that keeps handing back the same page must not loop forever.
const MAX_PAGES = 50;
// The same limit as a draft request: a run that never ends would hold back every later case sync.
const REQUEST_TIMEOUT_MS = 120_000;

interface DriveFileResource {
  id?: string;
  name?: string;
  appProperties?: Record<string, string>;
}

interface DriveFilePage {
  nextPageToken?: string;
  files?: DriveFileResource[];
}

const failure = async (action: string, response: Response): Promise<Error> => {
  // 401 means the token is no longer usable: treat it like a failed account check so the session revokes it.
  if (response.status === 401) return new DriveAccountError('check_failed');
  let detail = '';
  try {
    const body = (await response.json()) as { error?: { message?: string } } | null;
    detail = body?.error?.message ?? '';
  } catch {
    // A body that is not JSON adds nothing to the message.
  }
  return new Error(`Drive ${action} failed: HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
};

// A file without our caseFile property was not written as a case file; the folder is
// private to this app, so anything else there is ignored rather than trusted.
const toRemoteCaseFile = (file: DriveFileResource): RemoteCaseFile | null => {
  const fileId = file.id;
  const caseId = file.appProperties?.caseFile;
  if (!fileId || !caseId) return null;
  return { fileId, caseId };
};

let boundarySeq = 0;

const multipartBody = (metadata: unknown, record: CaseRecord) => {
  const boundary = `arzi-case-boundary-${(boundarySeq += 1)}`;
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
// The name and the properties hold the case id only, never a client or case name.
const metadataFor = (record: CaseRecord) => ({
  name: `case-${record.id}.json`,
  parents: ['appDataFolder'],
  appProperties: { caseFile: record.id },
});

/** A Drive file that was read in full and holds no case record. Reading it again will not help. */
export class DamagedCaseFile extends Error {}

export const createCaseDriveApi: CreateCaseDriveApi = (d) => {
  const doFetch = d.fetchImpl ?? fetch;
  const signal = d.signal;
  const expectedEmail = d.expectedEmail.trim().toLowerCase();
  // The last token the account check passed for: a token already checked is never
  // checked again, and two calls that start together share the one check.
  let checkedToken: string | null = null;
  const runningChecks = new Map<string, Promise<void>>();

  // The session that owns this client has ended (sign-out or another account): nothing more is sent.
  const checkStopped = (): void => {
    if (signal?.aborted !== true) return;
    const error = new Error('Drive request stopped: the sync session ended');
    error.name = 'AbortError';
    throw error;
  };

  // One request and its whole body under the limit; the answer is handed back already read.
  const fetchWithin = async (url: string, init: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    const stop = (): void => controller.abort();
    signal?.addEventListener('abort', stop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Drive request timed out'));
        controller.abort();
      }, REQUEST_TIMEOUT_MS);
    });
    const work = async (): Promise<Response> => {
      const response = await doFetch(url, { ...init, signal: controller.signal });
      const body = await response.text();
      return new Response(body === '' ? null : body, { status: response.status });
    };
    try {
      return await Promise.race([work(), expired]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  };

  // The token wait has the same limit and the same session signal as a request: a renewal that never answers would
  // leave the case sync running for ever. The abandoned request is cancelled, so the next one asks again.
  const tokenWithin = async (): Promise<string> => {
    const pending = d.getAccessToken();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = (): void => undefined;
    const abandoned = new Promise<never>((_, reject) => {
      stop = (): void => {
        cancelTokenRequest(pending);
        reject(new Error('Drive token request was given up'));
      };
      timer = setTimeout(stop, REQUEST_TIMEOUT_MS);
      signal?.addEventListener('abort', stop, { once: true });
    });
    try {
      return await Promise.race([pending, abandoned]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  };

  const readAccountEmail = async (token: string): Promise<string> => {
    const url = new URL(ABOUT_URL);
    url.searchParams.set('fields', 'user');
    const response = await fetchWithin(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw await failure('accountEmail', response);
    const body = (await response.json()) as { user?: { emailAddress?: unknown } } | null;
    const email = body?.user?.emailAddress;
    if (typeof email !== 'string' || email === '') throw new Error('Drive about response did not include an email address');
    return email;
  };

  const checkToken = async (token: string): Promise<void> => {
    let email: string;
    try {
      email = await readAccountEmail(token);
    } catch {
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

  /**
   * One request: after every wait for the token and for the account check, and right before it is sent, the
   * session's signal is checked, and the signal goes with the request so a sign-out stops it in flight.
   */
  const send = async (
    url: string,
    request: { method: string; body?: string; contentType?: string },
  ): Promise<Response> => {
    checkStopped();
    const token = await tokenWithin();
    checkStopped();
    await ensureAccount(token);
    checkStopped();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (request.contentType !== undefined) headers['Content-Type'] = request.contentType;
    return fetchWithin(url, {
      method: request.method,
      headers,
      ...(request.body === undefined ? {} : { body: request.body }),
    });
  };

  const listCases = async (): Promise<RemoteCaseFile[]> => {
    const found: RemoteCaseFile[] = [];
    const seenTokens = new Set<string>();
    let pageToken: string | null = null;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const url = new URL(FILES_URL);
      url.searchParams.set('spaces', 'appDataFolder');
      url.searchParams.set('fields', LIST_FIELDS);
      url.searchParams.set('pageSize', String(PAGE_SIZE));
      if (pageToken !== null) url.searchParams.set('pageToken', pageToken);

      const response = await send(url.toString(), { method: 'GET' });
      if (!response.ok) throw await failure('listCases', response);

      const body = (await response.json()) as DriveFilePage;
      for (const file of body.files ?? []) {
        const parsed = toRemoteCaseFile(file);
        if (parsed) found.push(parsed);
      }

      const next = body.nextPageToken;
      if (!next || seenTokens.has(next)) return found;
      seenTokens.add(next);
      pageToken = next;
    }

    return found;
  };

  const downloadCase = async (fileId: string): Promise<CaseRecord | null> => {
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    url.searchParams.set('alt', 'media');
    const response = await send(url.toString(), { method: 'GET' });
    // A file that is gone is not an error: another device removed it, and it holds nothing to keep.
    if (response.status === 404) return null;
    if (!response.ok) throw await failure('downloadCase', response);
    // A cut-off answer is a failed read; whole text that is no JSON, or no case record, is a damaged file.
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    // The message names the file id only: the body may hold client words and is never quoted.
    const record = readCaseRecord(body);
    if (record === null) throw new DamagedCaseFile(`Drive file ${fileId} does not hold a case record`);
    return record;
  };

  const uploadCase = async (record: CaseRecord): Promise<RemoteCaseFile> => {
    // An earlier build could upload a record with an empty or whitespace id; a new file needs a real id.
    if (!isNewCaseId(record.id)) throw new Error('A case record needs an id with a non-space character');
    const url = new URL(UPLOAD_URL);
    url.searchParams.set('uploadType', 'multipart');
    url.searchParams.set('fields', WRITE_FIELDS);

    const { boundary, body } = multipartBody(metadataFor(record), record);
    const response = await send(url.toString(), {
      method: 'POST',
      contentType: `multipart/related; boundary=${boundary}`,
      body,
    });
    if (!response.ok) throw await failure('uploadCase', response);

    const parsed = toRemoteCaseFile((await response.json()) as DriveFileResource);
    if (!parsed) throw new Error('Drive upload response did not describe the stored case file');
    return parsed;
  };

  const removeCase = async (fileId: string): Promise<void> => {
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    const response = await send(url.toString(), { method: 'DELETE' });
    // 204 means deleted; a file already gone is not an error for the caller.
    if (!response.ok && response.status !== 404) throw await failure('removeCase', response);
  };

  return { listCases, downloadCase, uploadCase, removeCase };
};
