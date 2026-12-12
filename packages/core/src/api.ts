import type { MonthKey, UsageSnapshot, Limits } from './types';
export const API_PREFIX = '/v1' as const;
export type ErrorCode = 'bad_request' | 'unauthenticated' | 'not_allowed' | 'origin_not_allowed' | 'not_found'
  | 'method_not_allowed' | 'quota_exceeded' | 'spend_ceiling_reached' | 'ik_cap_reached' | 'upstream_unavailable' | 'internal';
// upstream_unavailable: a service the relay depends on (for example Google's sign-in keys) could not be reached.
// It says nothing about the user's session: the site must not sign the user out on it.
export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = { bad_request: 400, unauthenticated: 401,
  not_allowed: 403, origin_not_allowed: 403, not_found: 404, method_not_allowed: 405, quota_exceeded: 429,
  spend_ceiling_reached: 429, ik_cap_reached: 429, upstream_unavailable: 503, internal: 500 };
export interface ErrorBody { error: { code: ErrorCode; message: string } }
export interface HealthResponse { ok: true; version: string }
export interface MeResponse { email: string; month: MonthKey; usage: UsageSnapshot;
  limits: Pick<Limits, 'pagesPerDocument' | 'followUpsPerDocument' | 'followUpWarnRemaining'> }
