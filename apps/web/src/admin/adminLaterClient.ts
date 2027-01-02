// Admin page LATER items: the client of the four new admin paths (AL-4). Same rules as v1's adminClient.ts:
// every call is a POST of JSON with the bearer token; any 404 is 'gone' and calls onGone; no token in memory is
// 'gone' without a request and without calling onGone.
import { ERROR_STATUS } from '@arzi/core/api';
import type { ErrorCode } from '@arzi/core/api';
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin';
import type {
  AdminAnnounceRequest, AdminAnnounceResponse, AdminErrorsResponse, AdminLaterPath, AdminPauseAllRequest,
  AdminPauseAllResponse, AdminRefusalsRequest, AdminRefusalsResponse, AdminSetNoteRequest, AdminSetNoteResponse,
  AdminSetOverrideRequest, AdminSetOverrideResponse, PapersSwitch,
} from '@arzi/core/apiAdminLater';
import type { AdminSetLimitRequest, AdminSetLimitResponse } from '@arzi/core/apiAdminLimits';
import {
  isRequestState, parseActResponse, parseAdminModelsListAnswer, parseAdminModelsResponse, parseAdminSpendResponse,
  parsePeriodView, parsePlanPartAnswer, parseMoreRequestsResponse, parsePeriodHistoryResponse,
} from '@arzi/core/limits';
import type {
  AdminCapsPath, AdminCapsRequests, AdminCapsResponses, Parsed,
} from '@arzi/core/limits';
import type { PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClientDeps } from '../contractAdmin';
import type { AdminLaterClient, CreateAdminLaterClient } from '../contractAdminLater';
import type {
  ModelSwitchActAnswer, ModelSwitchFailReason, ModelSwitchRefusal, ModelSwitchTestAnswer,
} from '../contractAdminLater';

const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && Object.hasOwn(ERROR_STATUS, code);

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

const errorCodeOf = (body: unknown): ErrorCode | null => {
  if (typeof body !== 'object' || body === null) return null;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return isErrorCode(code) ? code : null;
};

const readAnswer = async <T>(response: Response): Promise<AdminCall<T>> => {
  if (response.ok) {
    const body = await readJson(response);
    if (body === undefined) return { ok: false, kind: 'network' };
    return { ok: true, value: body as T };
  }
  const body = await readJson(response);
  return { ok: false, kind: 'refused', status: response.status, code: errorCodeOf(body) ?? 'internal' };
};

export const createAdminLaterClient: CreateAdminLaterClient = (d: AdminClientDeps): AdminLaterClient => {
  const root = d.relayUrl.replace(/\/+$/, '');

  // goneCallsOnGone is false for the 'spend' read (PLAN3 A9): a relay without that path answers 404, and that must
  // fail the reading only, never end the admin's session or close the page.
  const call = async <T>(path: AdminLaterPath | AdminCapsPath, body: unknown, goneCallsOnGone = true): Promise<AdminCall<T>> => {
    let token: string | null;
    try {
      token = d.getToken();
    } catch {
      return { ok: false, kind: 'network' };
    }
    // No token in memory: gone without a request (the page is not signed in); onGone is for an answer of 404.
    if (token === null || token === '') return { ok: false, kind: 'gone' };

    let response: Response;
    try {
      response = await d.fetchImpl(`${root}${ADMIN_PREFIX}/${path}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch {
      // The thrown error may quote the URL, so it is not passed on.
      return { ok: false, kind: 'network' };
    }

    if (response.status === 404) {
      if (goneCallsOnGone) d.onGone();
      return { ok: false, kind: 'gone' };
    }
    return readAnswer<T>(response);
  };

  // PLAN3 3a: the six caps paths. A 404 answers gone without calling onGone (an older relay stays signed in and the
  // part does not show). Each answer is checked with its limits.ts parser; a null parser is "could not be read".
  const isResetCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  // Clean inner parsers for act answers: a tagged result; { ok: false } = damaged, null is a valid value only
  // where the type allows it. Each accepted result is built only from a defined parsed value.
  const parsePeriodViewOrNull = (v: unknown): Parsed<PeriodView | null> => {
    if (v === null) return { ok: true, value: null };
    const view = parsePeriodView(v);
    return view === null ? { ok: false } : { ok: true, value: view };
  };
  const parsePlanPart = (v: unknown): Parsed<Partial<PeriodPlan>> => {
    const part = parsePlanPartAnswer(v);
    return part === null ? { ok: false } : { ok: true, value: part };
  };
  const parseRequestState = (v: unknown): Parsed<'open' | 'done' | null> =>
    (isRequestState(v) ? { ok: true, value: v } : { ok: false });
  const parseResetCount = (v: unknown): Parsed<number> =>
    (isResetCount(v) ? { ok: true, value: v } : { ok: false });
  // The reference papers switch: exactly { on: boolean } (apiAdminLater.ts, PapersSwitch).
  const parsePapersSwitch = (v: unknown): Parsed<PapersSwitch> => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false };
    const on = (v as { on?: unknown }).on;
    return typeof on === 'boolean' ? { ok: true, value: { on } } : { ok: false };
  };
  const callCaps = async <P extends AdminCapsPath>(
    path: P, body: AdminCapsRequests[P], parse: (raw: unknown) => AdminCapsResponses[P] | null,
  ): Promise<AdminCall<AdminCapsResponses[P]>> => {
    const answer = await call<unknown>(path, body, false);
    if (!answer.ok) return answer;
    const value = parse(answer.value);
    // The relay answered, so the relay WAS reached: its answer could not be read. A 503 with upstream_error is the
    // retry-safe shape the drawer already knows (same id kept, safe to repeat), and actFailure words it as unreadable.
    if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
    return { ok: true, value };
  };

  // M4c: the switch paths. Strict parsers, declared here until M4a joins the types into core/limits.ts: a damaged
  // answer is 503 upstream_error as for the caps paths; a 404 is gone without onGone, as for models.
  const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  const isFiniteAtLeastZero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const REFUSALS: readonly string[] = [
    'needs_test', 'needs_reason', 'needs_verdict', 'drafting_locked', 'bad_price', 'check_price', 'not_usable',
    'nothing_before', 'stopped', 'changed', 'not_offered', 'test_limit',
  ];
  const FAIL_REASONS: readonly string[] = ['format', 'cut_off', 'refused', 'request', 'no_answer'];
  const parseRefusalAnswer = (raw: unknown, keys: string[]): boolean => {
    if (!isPlainObject(raw) || Object.keys(raw).length !== 1) return false;
    return typeof raw.refused === 'string' && REFUSALS.includes(raw.refused) && keys.every((k) => !(k in raw));
  };
  const parseTestAnswer = (raw: unknown): ModelSwitchTestAnswer | null => {
    if (!isPlainObject(raw)) return null;
    if ('refused' in raw) {
      if (!parseRefusalAnswer(raw, [])) return null;
      return { refused: raw.refused as ModelSwitchRefusal };
    }
    if (typeof raw.passed !== 'boolean' || !isFiniteAtLeastZero(raw.costUsd)) return null;
    if (!(raw.testedAtMs === null || (typeof raw.testedAtMs === 'number' && Number.isSafeInteger(raw.testedAtMs) && raw.testedAtMs >= 0))) {
      return null;
    }
    if (raw.reason === null) {
      if (raw.passed !== true) return null;
    } else if (typeof raw.reason !== 'string' || !FAIL_REASONS.includes(raw.reason) || raw.passed !== false) {
      return null;
    }
    return { passed: raw.passed, reason: raw.reason as null | ModelSwitchFailReason, costUsd: raw.costUsd, testedAtMs: raw.testedAtMs as number };
  };
  const parseActAnswer = (raw: unknown): ModelSwitchActAnswer | null => {
    if (!isPlainObject(raw)) return null;
    if ('refused' in raw) {
      if (!parseRefusalAnswer(raw, [])) return null;
      return { refused: raw.refused as ModelSwitchRefusal };
    }
    if (raw.applied !== true) return null;
    if (typeof raw.rev !== 'number' || !Number.isSafeInteger(raw.rev) || raw.rev < 0) return null;
    return { applied: true, rev: raw.rev };
  };
  const modelsSwitchCall = async <T>(
    path: string, body: unknown, parse: (raw: unknown) => T | null,
  ): Promise<AdminCall<T>> => {
    const answer = await call<unknown>(path as AdminLaterPath, body, false);
    if (!answer.ok) return answer;
    const value = parse(answer.value);
    if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
    return { ok: true, value };
  };

  // The 'spend' read is declared optionally on the later client by its contract owner; built here as a plain
  // property so this module typechecks until that declaration lands.
  const built: AdminLaterClient = {
    refusals: (req: AdminRefusalsRequest) => call<AdminRefusalsResponse>('refusals', req),
    errors: () => call<AdminErrorsResponse>('errors', {}),
    setOverride: (req: AdminSetOverrideRequest) => call<AdminSetOverrideResponse>('set-override', req),
    announce: (req: AdminAnnounceRequest) => call<AdminAnnounceResponse>('announce', req),
    setLimit: (req: AdminSetLimitRequest) => call<AdminSetLimitResponse>('set-limit', req),
    pauseAll: (req: AdminPauseAllRequest) => call<AdminPauseAllResponse>('pause-all', req),
    setNote: (req: AdminSetNoteRequest) => call<AdminSetNoteResponse>('set-note', req),
    spend: async () => {
      const answer = await call<unknown>('spend', {}, false);
      if (!answer.ok) return answer;
      const value = parseAdminSpendResponse(answer.value);
      if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
      return { ok: true, value };
    },
    // The models read (piece M1): a 404 is gone without onGone, as for spend, so an older relay stays signed in.
    models: async () => {
      const answer = await call<unknown>('models', {}, false);
      if (!answer.ok) return answer;
      const value = parseAdminModelsResponse(answer.value);
      if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
      return { ok: true, value };
    },
    // The models version news (piece M3c): a 404 is gone without onGone, as for models. The strict parser decides:
    // an unknown warning kind or a wrong type is 503 upstream_error (the check failed).
    modelsList: async (req) => {
      const answer = await call<unknown>('models-list' as AdminLaterPath, { check: req.check }, false);
      if (!answer.ok) return answer;
      const value = parseAdminModelsListAnswer(answer.value);
      if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
      return { ok: true, value };
    },
    renewPeriod: (req) => callCaps('renew-period', req, (raw) => parseActResponse(raw, parsePeriodViewOrNull)),
    setAdvocatePlan: (req) => callCaps('set-advocate-plan', req, (raw) => parseActResponse(raw, parsePlanPart)),
    periodHistory: (req) => callCaps('period-history', req, parsePeriodHistoryResponse),
    moreRequests: () => callCaps('more-requests', {}, parseMoreRequestsResponse),
    closeRequest: (req) => callCaps('close-request', req, (raw) => parseActResponse(raw, parseRequestState)),
    resetCounter: (req) => callCaps('reset-counter', req, (raw) => parseActResponse(raw, parseResetCount)),
    // Reference papers (part S): a 404 is gone without onGone, so a relay without the path never ends the admin's
    // session; an answer whose before or after is not { on: boolean } is 503 upstream_error, as for the caps paths.
    setPapers: async (req) => {
      const answer = await call<unknown>('set-reference-papers', req, false);
      if (!answer.ok) return answer;
      const value = parseActResponse(answer.value, parsePapersSwitch);
      if (value === null) return { ok: false, kind: 'refused', status: 503, code: 'upstream_error' };
      return { ok: true, value };
    },
    modelsTest: (req) => modelsSwitchCall('models/test', req, parseTestAnswer),
    modelsSwitch: (req) => modelsSwitchCall('models/switch', req, parseActAnswer),
    modelsBack: (req) => modelsSwitchCall('models/back', req, parseActAnswer),
  };
  return built;
};
