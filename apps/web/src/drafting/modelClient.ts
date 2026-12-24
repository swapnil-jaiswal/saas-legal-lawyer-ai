import type { ErrorBody, ErrorCode, ModelResponse, ModelTask } from '@arzi/core/api';
import { API_PREFIX, ERROR_STATUS } from '@arzi/core/api';
import { parseLimitReached } from '@arzi/core/limits';
import type { CallResult, ClientErrorCode, CreateModelClient, OutgoingBody } from '../contract';

const MODEL_PATH = `${API_PREFIX}/model`;
const JSON_TYPE = 'application/json';
const MODEL_TASKS: readonly ModelTask[] = ['extract', 'draft_section', 'revise_section', 'support_check'];

/** A refusal raised in the browser: the code never came from the relay. */
const refused = (status: number, code: ClientErrorCode, message: string, retryable = false): CallResult<never> =>
  ({ ok: false, status, code, message, retryable });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value);

const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(ERROR_STATUS, code);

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

/** Narrows a parsed body to ErrorBody, rejecting codes outside the contract. retryable is only what the relay said. */
const asErrorBody = (body: unknown): ErrorBody | null => {
  if (!isRecord(body)) return null;
  const error = body['error'];
  if (!isRecord(error)) return null;
  const code = error['code'];
  if (typeof code !== 'string' || !isErrorCode(code)) return null;
  const message = error['message'];
  const retryable = error['retryable'];
  return { error: { code, message: typeof message === 'string' ? message : '', retryable: retryable === true } };
};

const isUsage = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  return typeof value['model'] === 'string' && typeof value['promptVersion'] === 'string'
    && isCount(value['inputTokens']) && isCount(value['outputTokens']) && isCount(value['costMicroUsd']);
};

const isCounter = (value: unknown): boolean =>
  isRecord(value) && isCount(value['used']) && isCount(value['limit']) && isCount(value['remaining']);

/** The shape the relay promised. `output` stays unread here: the grounding parsers judge it in the browser. */
const isModelResponse = (body: unknown): body is ModelResponse => {
  if (!isRecord(body)) return false;
  const task = body['task'];
  if (typeof task !== 'string' || !(MODEL_TASKS as readonly string[]).includes(task)) return false;
  if (typeof body['requestId'] !== 'string' || body['requestId'] === '') return false;
  if (!Object.hasOwn(body, 'output')) return false;
  if (typeof body['truncated'] !== 'boolean') return false;
  return isUsage(body['usage']) && isCounter(body['drafts']);
};

export const createModelClient: CreateModelClient = ({ baseUrl, getIdToken, fetchImpl = fetch }) => {
  const root = baseUrl.replace(/\/+$/, '');
  const url = `${root}${MODEL_PATH}`;

  return {
    call: async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
      let token: string | null;
      try {
        token = getIdToken();
      } catch {
        return refused(0, 'unauthenticated', 'Could not read the sign-in token');
      }
      // Without a token the relay would refuse anyway, so nothing is sent.
      if (token === null || token === '') {
        return refused(401, 'unauthenticated', 'Sign in again before drafting');
      }

      let response: Response;
      try {
        // The guarded bytes go out unchanged. Nothing is added to the body or the URL.
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': JSON_TYPE, Accept: JSON_TYPE },
          body: body.json,
        });
      } catch {
        // The thrown error may quote the request, so it is not passed on.
        return refused(0, 'network', 'Could not reach the relay', true);
      }

      let parsed: unknown;
      try {
        parsed = await readJson(response);
      } catch {
        // The connection dropped while the answer was read: the answer never arrived, as with the lookups (ikClient).
        return refused(response.status, 'network', 'Could not read the relay answer', true);
      }
      if (response.ok) {
        if (!isModelResponse(parsed)) {
          return refused(response.status, 'invalid_output', 'The relay sent an answer the client could not read');
        }
        return { ok: true, data: parsed };
      }

      const failure = asErrorBody(parsed);
      if (failure === null) {
        return refused(response.status, 'internal', response.statusText || 'The relay refused the request');
      }
      const stop = failure.error.code === 'limit_reached' ? parseLimitReached(parsed) : null;
      return {
        ok: false,
        status: response.status,
        code: failure.error.code,
        message: failure.error.message || response.statusText || 'The relay refused the request',
        retryable: failure.error.retryable === true,
        ...(stop === null ? {} : { stop }),
      };
    },
  };
};
