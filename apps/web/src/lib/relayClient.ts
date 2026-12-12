import type { ErrorBody, ErrorCode, HealthResponse, MeResponse } from '@arzi/core/api';
import { API_PREFIX, ERROR_STATUS } from '@arzi/core/api';
import type { CreateRelayClient, RelayResult } from '../contract';

const ACCEPT_JSON = 'application/json';

/** A relay failure the client raised itself, so the code is not from the server. */
const localFailure = (code: 'network' | 'internal', message: string, status = 0): RelayResult<never> => ({
  ok: false,
  status,
  code,
  message,
});

const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(ERROR_STATUS, code);

const headersFor = (token: string | null): Record<string, string> => {
  const headers: Record<string, string> = { Accept: ACCEPT_JSON };
  // An empty token is treated like a missing one: the relay rejects it anyway.
  if (token !== null && token !== '') headers['Authorization'] = `Bearer ${token}`;
  return headers;
};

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

/** Narrows a parsed body to ErrorBody, rejecting codes outside the contract. */
const asErrorBody = (body: unknown): ErrorBody | null => {
  if (typeof body !== 'object' || body === null) return null;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code !== 'string' || !isErrorCode(code)) return null;
  return { error: { code, message: typeof message === 'string' ? message : '' } };
};

const readResult = async <T>(response: Response): Promise<RelayResult<T>> => {
  const body = await readJson(response);
  if (response.ok) {
    if (body === undefined) return localFailure('internal', 'The relay sent a reply the client could not read', response.status);
    return { ok: true, data: body as T };
  }
  const failure = asErrorBody(body);
  if (failure === null) {
    return localFailure('internal', response.statusText || 'The relay refused the request', response.status);
  }
  return {
    ok: false,
    status: response.status,
    code: failure.error.code,
    message: failure.error.message || response.statusText || 'The relay refused the request',
  };
};

export const createRelayClient: CreateRelayClient = ({ baseUrl, getIdToken, fetchImpl = fetch }) => {
  const root = baseUrl.replace(/\/+$/, '');

  const get = async <T>(path: string): Promise<RelayResult<T>> => {
    let headers: Record<string, string>;
    try {
      headers = headersFor(getIdToken());
    } catch {
      // A token refresh that throws is a client problem, not an HTTP status.
      return localFailure('network', 'Could not read the sign-in token');
    }

    let response: Response;
    try {
      response = await fetchImpl(`${root}${API_PREFIX}${path}`, { method: 'GET', headers });
    } catch {
      // The thrown error may quote the URL, so it is not passed on.
      return localFailure('network', 'Could not reach the relay');
    }

    return readResult<T>(response);
  };

  return {
    health: () => get<HealthResponse>('/health'),
    me: () => get<MeResponse>('/me'),
  };
};
