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

/**
 * 401 is refused; 403 only with the code not_allowed is not_allowed; 404, and 503 with not_configured, mean the relay
 * has lost one sign-in (changed); everything else is unavailable.
 */
const reasonForResponse = async (
  response: Response,
): Promise<'refused' | 'not_allowed' | 'unavailable' | 'changed'> => {
  if (response.status === 401) return 'refused';
  if (response.status === 404) return 'changed';
  if (response.status === 403) {
    const parsed = await readJson(response);
    return errorCodeOf(parsed) === 'not_allowed' ? 'not_allowed' : 'unavailable';
  }
  if (response.status === 503) {
    const parsed = await readJson(response);
    return errorCodeOf(parsed) === 'not_configured' ? 'changed' : 'unavailable';
  }
  return 'unavailable';
};

/**
 * Runs one request under a fixed limit that covers reading the body too, giving null when the relay does not answer
 * in time or at all.
 */
const fetchWithTimeout = async <T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T | null> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);
  });
  try {
    let sent: Promise<T>;
    try {
      sent = work(controller.signal);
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

  const send = async <T>(
    method: 'GET' | 'POST',
    path: string,
    options: { token?: string; body?: unknown },
    handle: (response: Response) => Promise<T>,
  ): Promise<T | null> => {
    const headers: Record<string, string> = { Accept: JSON_TYPE };
    if (options.body !== undefined) headers['Content-Type'] = JSON_TYPE;
    if (options.token !== undefined) headers['Authorization'] = `Bearer ${options.token}`;
    const init: RequestInit = { method, headers };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    return fetchWithTimeout(async (signal) => {
      const response = await fetchImpl(`${root}${path}`, { ...init, signal });
      return handle(response);
    }, timeoutMs);
  };

  const postAnswer = async <T>(
    path: string,
    options: { token?: string; body?: unknown },
    check: (value: unknown) => value is T,
  ): Promise<AuthResult<T>> => {
    const outcome = await send<AuthResult<T>>('POST', path, options, async (response) => {
      if (!response.ok) return { ok: false, reason: await reasonForResponse(response) };
      const parsed = await readJson(response);
      if (!check(parsed)) return { ok: false, reason: 'unavailable' };
      return { ok: true, data: parsed };
    });
    return outcome ?? { ok: false, reason: 'unavailable' };
  };

  return {
    oneSignIn: async (): Promise<boolean | null> => {
      const outcome = await send<boolean | null>('GET', AUTH_CONFIG_PATH, {}, async (response) => {
        // A 404 is a relay from before one sign-in, so the older button is the known answer.
        if (response.status === 404) return false;
        if (!response.ok) return null;
        const parsed = await readJson(response);
        return isAuthConfig(parsed) ? parsed.oneSignIn : null;
      });
      return outcome;
    },

    code: (o: {
      code: string;
      codeVerifier: string;
      drive: boolean;
      browser: string;
    }): Promise<AuthResult<AuthCodeAnswer>> => {
      const body: AuthCodeRequest = { code: o.code, codeVerifier: o.codeVerifier, drive: o.drive, browser: o.browser };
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
      const outcome = await send<AuthResult<boolean>>(
        'POST',
        AUTH_DISCONNECT_PATH,
        { token: idToken, body },
        async (response) => {
          if (!response.ok) return { ok: false, reason: await reasonForResponse(response) };
          const parsed = await readJson(response);
          if (!isDisconnectAnswer(parsed)) return { ok: false, reason: 'unavailable' };
          return { ok: true, data: parsed.disconnected };
        },
      );
      return outcome ?? { ok: false, reason: 'unavailable' };
    },
  };
};
