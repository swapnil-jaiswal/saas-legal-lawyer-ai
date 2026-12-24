// Word choices and confirmed spellings in the hidden Drive folder: one file per case, named name-choices-<id>.json,
// appProperties exactly { nameChoices: <id> } and no caseFile property, so older builds ignore it.
import { mergeNameChoices, readNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
import { isNewCaseId } from '@arzi/core/caseState';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { DriveAccountError } from '../contract';
import { readCaseRegisterSetting } from '../app/caseRegisterSetting';

const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const LIST_FIELDS = 'nextPageToken,files(id,name,appProperties)';
const WRITE_FIELDS = 'id,name,appProperties';
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

export interface RemoteNameChoicesFile { fileId: string; caseId: string }

export interface NameChoicesDriveApi {
  listNameChoices(): Promise<RemoteNameChoicesFile[]>;
  downloadNameChoices(fileId: string): Promise<CaseNameChoices | null>;
  uploadNameChoices(item: CaseNameChoices): Promise<RemoteNameChoicesFile>;
  removeNameChoices(fileId: string): Promise<void>;
}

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
  if (response.status === 401) return new DriveAccountError('check_failed');
  let detail = '';
  try {
    const body = (await response.json()) as { error?: { message?: string } } | null;
    detail = body?.error?.message ?? '';
  } catch {
    // Not JSON adds nothing.
  }
  return new Error(`Drive ${action} failed: HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
};

// A file is ours only with the nameChoices property; a file with caseFile or with no property is not listed.
const toRemoteNameChoicesFile = (file: DriveFileResource): RemoteNameChoicesFile | null => {
  const fileId = file.id;
  const caseId = file.appProperties?.nameChoices;
  if (!fileId || !caseId || file.appProperties?.caseFile !== undefined) return null;
  return { fileId, caseId };
};

let boundarySeq = 0;
const multipartBody = (metadata: unknown, item: CaseNameChoices) => {
  const boundary = `arzi-name-choices-boundary-${(boundarySeq += 1)}`;
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(item),
    `--${boundary}--`,
    '',
  ].join('\r\n');
  return { boundary, body };
};

const metadataFor = (item: CaseNameChoices) => ({
  name: `name-choices-${item.caseId}.json`,
  parents: ['appDataFolder'],
  appProperties: { nameChoices: item.caseId },
});

export const createNameChoicesDriveApi = (d: {
  getAccessToken(): Promise<string>;
  expectedEmail: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): NameChoicesDriveApi => {
  const doFetch = d.fetchImpl ?? fetch;
  const signal = d.signal;
  const expectedEmail = d.expectedEmail.trim().toLowerCase();
  let checkedToken: string | null = null;
  const runningChecks = new Map<string, Promise<void>>();

  const checkStopped = (): void => {
    if (signal?.aborted !== true) return;
    const error = new Error('Drive request stopped: the sync session ended');
    error.name = 'AbortError';
    throw error;
  };

  const readAccountEmail = async (token: string): Promise<string> => {
    const url = new URL(ABOUT_URL);
    url.searchParams.set('fields', 'user');
    const response = await doFetch(url.toString(), { method: 'GET', headers: { Authorization: `Bearer ${token}` }, signal });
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
      throw new DriveAccountError('check_failed');
    }
    if (email.trim().toLowerCase() !== expectedEmail) throw new DriveAccountError('mismatch');
  };

  const ensureAccount = async (token: string): Promise<void> => {
    if (checkedToken === token) return;
    const running = runningChecks.get(token);
    if (running) return running;
    const check = checkToken(token).then(() => { checkedToken = token; }).finally(() => { runningChecks.delete(token); });
    runningChecks.set(token, check);
    return check;
  };

  const send = async (
    url: string,
    request: { method: string; body?: string; contentType?: string },
  ): Promise<Response> => {
    checkStopped();
    const token = await d.getAccessToken();
    checkStopped();
    await ensureAccount(token);
    checkStopped();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (request.contentType !== undefined) headers['Content-Type'] = request.contentType;
    return doFetch(url, {
      method: request.method,
      headers,
      signal,
      ...(request.body === undefined ? {} : { body: request.body }),
    });
  };

  const listNameChoices = async (): Promise<RemoteNameChoicesFile[]> => {
    const found: RemoteNameChoicesFile[] = [];
    const seenTokens = new Set<string>();
    let pageToken: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const url = new URL(FILES_URL);
      url.searchParams.set('spaces', 'appDataFolder');
      url.searchParams.set('fields', LIST_FIELDS);
      url.searchParams.set('pageSize', String(PAGE_SIZE));
      if (pageToken !== null) url.searchParams.set('pageToken', pageToken);
      const response = await send(url.toString(), { method: 'GET' });
      if (!response.ok) throw await failure('listNameChoices', response);
      const body = (await response.json()) as DriveFilePage;
      for (const file of body.files ?? []) {
        const parsed = toRemoteNameChoicesFile(file);
        if (parsed) found.push(parsed);
      }
      const next = body.nextPageToken;
      if (!next || seenTokens.has(next)) return found;
      seenTokens.add(next);
      pageToken = next;
    }
    return found;
  };

  const downloadNameChoices = async (fileId: string): Promise<CaseNameChoices | null> => {
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    url.searchParams.set('alt', 'media');
    const response = await send(url.toString(), { method: 'GET' });
    if (response.status === 404) return null;
    if (!response.ok) throw await failure('downloadNameChoices', response);
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return readNameChoices(body);
  };

  const uploadNameChoices = async (item: CaseNameChoices): Promise<RemoteNameChoicesFile> => {
    if (!readCaseRegisterSetting().enabled) throw new Error('The case register is off');
    const read = readNameChoices(item);
    if (read === null) throw new TypeError('A word-choices item needs its shape');
    if (!isNewCaseId(read.caseId)) throw new Error('A word-choices item needs a case id');
    const url = new URL(UPLOAD_URL);
    url.searchParams.set('uploadType', 'multipart');
    url.searchParams.set('fields', WRITE_FIELDS);
    const { boundary, body } = multipartBody(metadataFor(read), read);
    const response = await send(url.toString(), {
      method: 'POST',
      contentType: `multipart/related; boundary=${boundary}`,
      body,
    });
    if (!response.ok) throw await failure('uploadNameChoices', response);
    const parsed = toRemoteNameChoicesFile((await response.json()) as DriveFileResource);
    if (!parsed) throw new Error('Drive upload response did not describe the stored word-choices file');
    return parsed;
  };

  const removeNameChoices = async (fileId: string): Promise<void> => {
    const url = new URL(`${FILES_URL}/${encodeURIComponent(fileId)}`);
    const response = await send(url.toString(), { method: 'DELETE' });
    if (!response.ok && response.status !== 404) throw await failure('removeNameChoices', response);
  };

  return { listNameChoices, downloadNameChoices, uploadNameChoices, removeNameChoices };
};

/**
 * Writes one case's item: local first, then Drive. Every file of the case is read and merged with the local item
 * before anything on Drive is replaced; only the files that were read and merged are deleted. A deleted case
 * empties both store and Drive, with the switch off too, so a deleted case stays deleted.
 */
export const saveNameChoices = async (
  store: {
    put(item: CaseNameChoices): Promise<void>;
    remove(caseId: string): Promise<void>;
    get?(caseId: string): Promise<CaseNameChoices | null>;
  },
  drive: NameChoicesDriveApi,
  record: CaseRecord,
  item: CaseNameChoices,
): Promise<void> => {
  if (!isNewCaseId(record.id)) throw new TypeError('A case record needs a case id');
  const read = readNameChoices(item);
  if (read === null) throw new TypeError('A word-choices item needs its shape');
  if (read.caseId !== record.id) throw new TypeError('The item is of another case than the record');
  if (record.deleted) {
    await store.remove(record.id);
    const listed = await drive.listNameChoices();
    for (const file of listed) {
      if (file.caseId === record.id) await drive.removeNameChoices(file.fileId);
    }
    return;
  }
  // With the switch off a live case writes nothing at all.
  if (!readCaseRegisterSetting().enabled) return;
  // Local first: a failing network still leaves the new choice stored.
  await store.put(read);
  const local = store.get === undefined ? null : await store.get(record.id);
  let merged = local === null ? read : mergeNameChoices(local, read);
  // Read every file of this case before replacing anything; an unreadable file is never deleted.
  const listed = await drive.listNameChoices();
  const mine = listed.filter((file) => file.caseId === record.id);
  const mergedFiles: RemoteNameChoicesFile[] = [];
  for (const file of mine) {
    const remote = await drive.downloadNameChoices(file.fileId);
    if (remote === null || remote.caseId !== record.id) continue;
    merged = mergeNameChoices(merged, remote);
    mergedFiles.push(file);
  }
  await store.put(merged);
  const uploaded = await drive.uploadNameChoices(merged);
  for (const file of mergedFiles) {
    if (file.fileId !== uploaded.fileId) await drive.removeNameChoices(file.fileId);
  }
};

/** Removes every word-choices file of one case from Drive (used when an account's data is deleted). */
export const clearNameChoicesFiles = async (drive: NameChoicesDriveApi, caseId?: string): Promise<void> => {
  const listed = await drive.listNameChoices();
  for (const file of listed) {
    if (caseId === undefined || file.caseId === caseId) await drive.removeNameChoices(file.fileId);
  }
};
