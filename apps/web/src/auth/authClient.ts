import type {
  AuthCodeAnswer,
  AuthCodeRequest,
  AuthConfigResponse,
  AuthDisconnectRequest,
  AuthDisconnectResponse,
  AuthRenewAnswer,
  AuthSessionRequest,
  DriveAnswer,
} from '@arzi/core/apiAuth';
import {
  AUTH_CODE_PATH,
  AUTH_CONFIG_PATH,
  AUTH_DISCONNECT_PATH,
  AUTH_RENEW_PATH,
  AUTH_SIGN_OUT_PATH,
} from '@arzi/core/apiAuth';
import type { AuthResult, CreateAuthClient } from '../contractAuth';

const JSON_TYPE = 'application/json';
const DEFAULT_TIMEOUT_MS = 20000;
const RENEW_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

/** Reads the body as JSON, giving undefined for an empty or non-JSON body. */
const readJson = async (response: Response): Promise<unknown> => {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return undefined;
  }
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
    isNonEmptyString(accessToken) &&
    typeof expiresInSeconds === 'number' &&
    Number.isFinite(expiresInSeconds) &&
    expiresInSeconds > 0
  );
};

/** null, or the 43 base64url characters of 32 random bytes. */
const isRenewKey = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && RENEW_KEY_PATTERN.test(value));

/** The answer of /code, field by field. */
const isAuthCodeAnswer = (value: unknown): value is AuthCodeAnswer => {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value['idToken'])) return false;
  if (!isDriveAnswer(value['drive'])) return false;
  if (!isRenewKey(value['renewKey'])) return false;
  return typeof value['needsConsent'] === 'boolean';
};

/** The answer of /renew, field by field. */
const isAuthRenewAnswer = (value: unknown): value is AuthRenewAnswer => {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value['idToken'])) return false;
  return isDriveAnswer(value['drive']);
};

const isAuthConfig = (value: unknown): value is AuthConfigResponse =>
  isRecord(value) && typeof value['oneSignIn'] === 'boolean';

const isDisconnectAnswer = (value: unknown): value is AuthDisconnectResponse =>
  isRecord(value) && typeof value['disconnected'] === 'boolean';

const errorCodeOf = (value: unknown): string | null => {
  if (!isRecord(value)) return null;
  const error = value['error'];
  if (!isRecord(error)) return null;
  return typeof error['code'] === 'string' ? error['code'] : null;
};

/** 401 is refused; 403 only with the code not_allowed is not_allowed; everything else is unavailable. */
const reasonForResponse = async (response: Response): Promise<'refused' | 'not_allowed' | 'unavailable'> => {
  if (response.status === 401) return 'refused';
  if (response.status === 403) {
    const parsed = await readJson(response);
    return errorCodeOf(parsed) === 'not_allowed' ? 'not_allowed' : 'unavailable';
  }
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

  const postAnswer = async <T>(
    path: string,
    options: { token?: string; body?: unknown },
    check: (value: unknown) => value is T,
  ): Promise<AuthResult<T>> => {
    const response = await send('POST', path, options);
    if (response === null) return { ok: false, reason: 'unavailable' };
    if (!response.ok) return { ok: false, reason: await reasonForResponse(response) };
    const parsed = await readJson(response);
    if (!check(parsed)) return { ok: false, reason: 'unavailable' };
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

    code: (o: { code: string; codeVerifier: string; drive: boolean }): Promise<AuthResult<AuthCodeAnswer>> => {
      const body: AuthCodeRequest = { code: o.code, codeVerifier: o.codeVerifier, drive: o.drive };
      return postAnswer(AUTH_CODE_PATH, { body }, isAuthCodeAnswer);
    },

    renew: (o: { sub: string; renewKey: string }): Promise<AuthResult<AuthRenewAnswer>> => {
      const body: AuthSessionRequest = { sub: o.sub, renewKey: o.renewKey };
      return postAnswer(AUTH_RENEW_PATH, { body }, isAuthRenewAnswer);
    },

    signOut: (o: { sub: string; renewKey: string }): Promise<void> => {
      const body: AuthSessionRequest = { sub: o.sub, renewKey: o.renewKey };
      try {
        // keepalive lets the request finish even when the page is going away. Nobody waits for the answer,
        // and a failure is never passed on.
        const sent = fetchImpl(`${root}${AUTH_SIGN_OUT_PATH}`, {
          method: 'POST',
          headers: { Accept: JSON_TYPE, 'Content-Type': JSON_TYPE },
          body: JSON.stringify(body),
          keepalive: true,
        });
        Promise.resolve(sent).catch(() => undefined);
      } catch {
        // Best effort only.
      }
      return Promise.resolve();
    },

    disconnect: async (idToken: string, driveToken: string | null): Promise<AuthResult<boolean>> => {
      const body: AuthDisconnectRequest = { driveToken };
      const response = await send('POST', AUTH_DISCONNECT_PATH, { token: idToken, body });
      if (response === null) return { ok: false, reason: 'unavailable' };
      if (!response.ok) return { ok: false, reason: await reasonForResponse(response) };
      const parsed = await readJson(response);
      if (!isDisconnectAnswer(parsed)) return { ok: false, reason: 'unavailable' };
      return { ok: true, data: parsed.disconnected };
    },
  };
};
