// Transport for the four /v1/ik routes. A body is never built here: each method
// takes a branded OutgoingBody from buildOutgoing and sends its `json` byte for
// byte, so masking has already happened before anything leaves the browser.
// Nothing is stored and no reply is logged.
import type {
  ErrorBody,
  ErrorCode,
  IkDocResponse,
  IkFragmentResponse,
  IkMetaResponse,
  IkOperation,
  IkSearchResponse,
} from '@arzi/core/api';
import { API_PREFIX, ERROR_STATUS } from '@arzi/core/api';
import type { CallResult, ClientErrorCode, CreateIkClient, OutgoingBody } from '../contract';

/** The route behind each operation. A body whose op disagrees with the method is refused. */
const PATHS: Readonly<Record<IkOperation, string>> = {
  search: `${API_PREFIX}/ik/search`,
  meta: `${API_PREFIX}/ik/meta`,
  doc: `${API_PREFIX}/ik/doc`,
  fragment: `${API_PREFIX}/ik/fragment`,
};

const JSON_TYPE = 'application/json';

/** Answer statuses worth another try: the relay could not reach the service. */
const RETRYABLE_STATUS: ReadonlySet<number> = new Set([502, 503, 504]);

const failure = (status: number, code: ClientErrorCode, message: string, retryable: boolean): CallResult<never> => ({
  ok: false,
  status,
  code,
  message,
  retryable,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(ERROR_STATUS, code);

/** Reads the body as JSON, giving undefined for an empty or unparsable body. */
const readJson = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/** Narrows a parsed body to ErrorBody, ignoring codes outside the contract. */
const asErrorBody = (body: unknown): ErrorBody | null => {
  if (!isRecord(body)) return null;
  const error = body.error;
  if (!isRecord(error)) return null;
  const { code, message, retryable } = error;
  if (typeof code !== 'string' || !isErrorCode(code)) return null;
  const rest: { retryable?: boolean } = {};
  if (typeof retryable === 'boolean') rest.retryable = retryable;
  return { error: { code, message: typeof message === 'string' ? message : '', ...rest } };
};

const readResult = async <T>(response: Response): Promise<CallResult<T>> => {
  const body = await readJson(response);
  if (response.ok) {
    // A 200 always means the route answered, found:false included. A body that is
    // not an object is not an answer a caller can use, so it is refused here.
    if (!isRecord(body)) return failure(response.status, 'invalid_output', 'The relay sent an answer the client could not read', false);
    return { ok: true, data: body as T };
  }
  const errorBody = asErrorBody(body);
  if (errorBody === null) {
    return failure(response.status, 'internal', response.statusText || 'The relay refused the request', RETRYABLE_STATUS.has(response.status));
  }
  const retryable = errorBody.error.retryable ?? RETRYABLE_STATUS.has(response.status);
  return failure(response.status, errorBody.error.code, errorBody.error.message || response.statusText || 'The relay refused the request', retryable);
};

export const createIkClient: CreateIkClient = ({ baseUrl, getIdToken, fetchImpl = fetch }) => {
  const root = baseUrl.replace(/\/+$/, '');

  const send = async <Op extends IkOperation, T>(op: Op, body: OutgoingBody<Op>): Promise<CallResult<T>> => {
    if (body.op !== op) return failure(0, 'bad_request', 'The body was built for another relay route', false);

    let token: string | null;
    try {
      token = getIdToken();
    } catch {
      // A token refresh that throws is a client problem, not an HTTP status.
      return failure(0, 'unauthenticated', 'Could not read the sign-in token', false);
    }
    // Every IK route is signed in: without a token no request is made at all.
    if (token === null || token === '') return failure(0, 'unauthenticated', 'Not signed in', false);

    const headers: Record<string, string> = { Accept: JSON_TYPE, 'Content-Type': JSON_TYPE, Authorization: `Bearer ${token}` };

    let response: Response;
    try {
      // body.json is sent as given: nothing is added or re-encoded after the last guard.
      response = await fetchImpl(`${root}${PATHS[op]}`, { method: 'POST', headers, body: body.json });
    } catch {
      // The thrown error may quote the URL, so it is not passed on.
      return failure(0, 'network', 'Could not reach the relay', true);
    }

    try {
      return await readResult<T>(response);
    } catch {
      // A reply whose body fails mid-read is treated like one that never arrived.
      return failure(0, 'network', 'Could not read the relay answer', true);
    }
  };

  return {
    search: (body) => send('search', body) as Promise<CallResult<IkSearchResponse>>,
    meta: (body) => send('meta', body) as Promise<CallResult<IkMetaResponse>>,
    doc: (body) => send('doc', body) as Promise<CallResult<IkDocResponse>>,
    fragment: (body) => send('fragment', body) as Promise<CallResult<IkFragmentResponse>>,
  };
};
