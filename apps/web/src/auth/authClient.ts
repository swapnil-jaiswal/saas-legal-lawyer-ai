import type {
  AuthAnswer,
  AuthCodeRequest,
  AuthConfigResponse,
  AuthDisconnectResponse,
  DriveAnswer,
} from '@arzi/core/apiAuth';
import {
  AUTH_CODE_PATH,
  AUTH_CONFIG_PATH,
  AUTH_DISCONNECT_PATH,
  AUTH_RENEW_PATH,
} from '@arzi/core/apiAuth';
import type { AuthResult, CreateAuthClient } from '../contractAuth';

const JSON_TYPE = 'application/json';
const DEFAULT_TIMEOUT_MS = 20000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads the body as JSON, giving undefined for an empty or non-JSON body. */
const readJson = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/** The Drive half, field by field: a granted answer needs a usable token and a positive lifetime. */
const isDriveAnswer = (value: unknown): value is DriveAnswer => {
  if (!isRecord(value)) return false;
  if (value['state'] === 'off') return true;
  if (value['state'] !== 'granted') return false;
  const accessToken = value['accessToken'];
  const expiresInSeconds = value['expiresInSeconds'];
  return (
    typeof accessToken === 'string' &&
    accessToken !== '' &&
    typeof expiresInSeconds === 'number' &&
    Number.isFinite(expiresInSeconds) &&
    expiresInSeconds > 0
  );
};

/** The answer of /code and /renew, field by field. */
const isAuthAnswer = (value: unknown): value is AuthAnswer => {
  if (!isRecord(value)) return false;
  const idToken = value['idToken'];
  if (idToken !== null && (typeof idToken !== 'string' || idToken === '')) return false;
  if (!isDriveAnswer(value['drive'])) return false;
  return typeof value['needsConsent'] === 'boolean';
};

const isAuthConfig = (value: unknown): value is AuthConfigResponse =>
  isRecord(value) && typeof value['oneSignIn'] === 'boolean';

const isDisconnected = (value: unknown): value is AuthDisconnectResponse =>
  isRecord(value) && value['disconnected'] === true;

const reasonForStatus = (status: number): 'refused' | 'not_allowed' | 'unavailable' => {
  if (status === 401) return 'refused';
  if (status === 403) return 'not_allowed';
  return 'unavailable';
};

/** Sends one request with a fixed limit, giving null when the relay does not answer in time or at all. */
const fetchWithTimeout = async (
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response | null> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);
  });
  try {
    let sent: Promise<Response>;
    try {
      sent = Promise.resolve(fetchImpl(url, { ...init, signal: controller.signal }));
    } catch {
      // The thrown error may quote the URL, so it is not passed on.
      return null;
    }
    return await Promise.race([sent.catch(() => null), expired]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export const createAuthClient: CreateAuthClient = ({
  baseUrl,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) => {
  const root = baseUrl.replace(/\/+$/, '');

  const send = async (
    method: 'GET' | 'POST',
    path: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<Response | null> => {
    const headers: Record<string, string> = { Accept: JSON_TYPE };
    if (options.body !== undefined) headers['Content-Type'] = JSON_TYPE;
    if (options.token !== undefined) headers['Authorization'] = `Bearer ${options.token}`;
    const init: RequestInit = { method, headers };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    return fetchWithTimeout(fetchImpl, `${root}${path}`, init, timeoutMs);
  };

  const postAnswer = async (
    path: string,
    options: { token?: string; body?: unknown },
  ): Promise<AuthResult<AuthAnswer>> => {
    const response = await send('POST', path, options);
    if (response === null) return { ok: false, reason: 'unavailable' };
    if (!response.ok) return { ok: false, reason: reasonForStatus(response.status) };
    const parsed = await readJson(response);
    if (!isAuthAnswer(parsed)) return { ok: false, reason: 'unavailable' };
    return { ok: true, data: parsed };
  };

  return {
    oneSignIn: async (): Promise<boolean | null> => {
      const response = await send('GET', AUTH_CONFIG_PATH);
      if (response === null) return null;
      // A 404 is a relay from before one sign-in, so the older button is the known answer.
      if (response.status === 404) return false;
      if (!response.ok) return null;
      const parsed = await readJson(response);
      return isAuthConfig(parsed) ? parsed.oneSignIn : null;
    },

    code: (code: string, codeVerifier: string): Promise<AuthResult<AuthAnswer>> => {
      const body: AuthCodeRequest = { code, codeVerifier };
      return postAnswer(AUTH_CODE_PATH, { body });
    },

    renew: (idToken: string): Promise<AuthResult<AuthAnswer>> =>
      postAnswer(AUTH_RENEW_PATH, { token: idToken }),

    disconnect: async (idToken: string): Promise<AuthResult<null>> => {
      const response = await send('POST', AUTH_DISCONNECT_PATH, { token: idToken });
      if (response === null) return { ok: false, reason: 'unavailable' };
      if (!response.ok) return { ok: false, reason: reasonForStatus(response.status) };
      const parsed = await readJson(response);
      if (!isDisconnected(parsed)) return { ok: false, reason: 'unavailable' };
      return { ok: true, data: null };
    },
  };
};
