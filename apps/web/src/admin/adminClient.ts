// Admin page v1, piece W1: the client of POST /v1/admin/*.
// Every call is a POST of JSON; any 404 means "This page is not available" and calls onGone.
import { ERROR_STATUS } from '@arzi/core/api';
import type { ErrorCode } from '@arzi/core/api';
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin';
import type {
  AdminAllowRequest, AdminAllowResponse, AdminAuditRequest, AdminAuditResponse, AdminBonusRequest, AdminGiveBonusRequest,
  AdminGiveBonusResponse, AdminNonceResponse, AdminOverviewResponse, AdminPauseRequest, AdminPauseResponse,
  AdminPreviewBonusResponse, AdminPath,
} from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient, AdminClientDeps, CreateAdminClient } from '../contractAdmin';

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
  // SG7: the relay's 409 'busy' (one allow change in flight per email) is answered directly, like 'conflict'; it is
  // not in core's ErrorCode union yet, so it is passed through as it came and the page names it in plain words.
  if (code === 'busy') return code as ErrorCode;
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

export const createAdminClient: CreateAdminClient = (d: AdminClientDeps): AdminClient => {
  const root = d.relayUrl.replace(/\/+$/, '');

  // token: false only for /nonce, which never reads or sends the token.
  const call = async <T>(path: AdminPath, body: unknown, needsToken: boolean): Promise<AdminCall<T>> => {
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (needsToken) {
      let token: string | null;
      try {
        token = d.getToken();
      } catch {
        return { ok: false, kind: 'network' };
      }
      // No token in memory: gone without a request (the page is not signed in); onGone is for an answer of 404.
      if (token === null || token === '') return { ok: false, kind: 'gone' };
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await d.fetchImpl(`${root}${ADMIN_PREFIX}/${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch {
      // The thrown error may quote the URL, so it is not passed on.
      return { ok: false, kind: 'network' };
    }

    if (response.status === 404) {
      d.onGone();
      return { ok: false, kind: 'gone' };
    }
    return readAnswer<T>(response);
  };

  return {
    nonce: () => call<AdminNonceResponse>('nonce', {}, false),
    overview: () => call<AdminOverviewResponse>('overview', {}, true),
    previewBonus: (req: AdminBonusRequest) => call<AdminPreviewBonusResponse>('preview-bonus', req, true),
    giveBonus: (req: AdminGiveBonusRequest) => call<AdminGiveBonusResponse>('give-bonus', req, true),
    pause: (req: AdminPauseRequest) => call<AdminPauseResponse>('pause', req, true),
    allowAdd: (req: AdminAllowRequest) => call<AdminAllowResponse>('allow-add', req, true),
    allowRemove: (req: AdminAllowRequest) => call<AdminAllowResponse>('allow-remove', req, true),
    audit: (req: AdminAuditRequest) => call<AdminAuditResponse>('audit', req, true),
    // Sign out: the same POST shape, but every failure is ignored and a 404 never means the page has gone.
    signOut: async (): Promise<void> => {
      let token: string | null;
      try {
        token = d.getToken();
      } catch {
        return;
      }
      if (token === null || token === '') return;
      try {
        await d.fetchImpl(`${root}${ADMIN_PREFIX}/sign-out`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: '{}',
          credentials: 'omit',
          cache: 'no-store',
        });
      } catch {
        // Ignored: signing out in the page never fails on the relay's answer.
      }
    },
  };
};
