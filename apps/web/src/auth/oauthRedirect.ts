import { DRIVE_APPDATA_SCOPE, IDENTITY_SCOPES } from '@arzi/core/apiAuth';
import type { CreateOauthRedirect, RedirectKind, RedirectRequest, RedirectReturn } from '../contractAuth';

const AUTH_END_POINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const STORAGE_KEY = 'arzi.signin.request';
const MAX_REQUEST_AGE_MS = 10 * 60 * 1000;
const STATE_BYTES = 32;
const VERIFIER_BYTES = 32;

/** The prompt Google gets for each kind. normal asks for no prompt at all, so a returning advocate sees no screen. */
const PROMPTS: Readonly<Record<RedirectKind, string | null>> = {
  normal: null,
  choose: 'select_account',
  consent: 'consent',
  silent: 'none',
};

/** Errors a silent try can answer with when Google needs a screen; they are not a refusal. */
const QUIET_ERRORS: ReadonlySet<string> = new Set([
  'interaction_required',
  'login_required',
  'consent_required',
  'account_selection_required',
]);

/** Query parameters Google adds to the return address or that carry sign-in material. All are removed on return. */
const RETURN_PARAMS = [
  'code',
  'state',
  'scope',
  'error',
  'error_description',
  'error_subtype',
  'error_uri',
  'iss',
  'authuser',
  'hd',
  'prompt',
  'session_state',
];

const GOOGLE_ISSUER = 'https://accounts.google.com';

/** A load is a return only with state, or with code together with scope, iss or authuser. */
const isReturnAddress = (params: URLSearchParams): boolean => {
  if (params.has('state')) return true;
  return params.has('code') && (params.has('scope') || params.has('iss') || params.has('authuser'));
};

interface StoredRequest {
  state: string;
  verifier: string;
  drive: boolean;
  asked: RedirectKind;
  startedAt: number;
  mark?: string;
  /** The place the advocate was on when the request left, put back on return when the state matches. */
  hash?: string;
}

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const randomBytes = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
};

const challengeFor = async (verifier: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
};

const isRedirectKind = (value: unknown): value is RedirectKind =>
  value === 'normal' || value === 'choose' || value === 'consent' || value === 'silent';

/**
 * A place in the app safe to keep across the trip to Google: only a view, a draft's random id and a tab. Anything
 * else (a space, a dot, a percent sign, a query or a fragment inside the hash) is refused, so no text of a draft can
 * ever be put back into the address.
 */
const SAFE_HASH = /^#\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+){0,2}$/;

const safeHash = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length <= 200 && SAFE_HASH.test(value) ? value : undefined;

/** A damaged or missing stored request counts as none. */
const parseStored = (raw: string | null): StoredRequest | null => {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const value = parsed as Record<string, unknown>;
  if (typeof value['state'] !== 'string' || value['state'] === '') return null;
  if (typeof value['verifier'] !== 'string' || value['verifier'] === '') return null;
  if (typeof value['drive'] !== 'boolean') return null;
  if (!isRedirectKind(value['asked'])) return null;
  const startedAt = value['startedAt'];
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  const mark = value['mark'];
  const hash = safeHash(value['hash']);
  return {
    state: value['state'],
    verifier: value['verifier'],
    drive: value['drive'],
    asked: value['asked'],
    startedAt,
    ...(typeof mark === 'string' && mark !== '' ? { mark } : {}),
    ...(hash !== undefined ? { hash } : {}),
  };
};

export const createOauthRedirect: CreateOauthRedirect = ({
  clientId,
  storage,
  location,
  replaceUrl,
  go,
  nowMs,
}) => {
  // The address is read once per load, so a late second finish never reads a new one.
  let finished = false;

  const cleanedAddress = (hash: string): string => {
    const params = new URLSearchParams(location.search);
    for (const name of RETURN_PARAMS) params.delete(name);
    const search = params.toString();
    return `${location.origin}${location.pathname}${search === '' ? '' : `?${search}`}${hash}`;
  };

  const start = async (request: RedirectRequest): Promise<void> => {
    const state = toBase64Url(randomBytes(STATE_BYTES));
    const verifier = toBase64Url(randomBytes(VERIFIER_BYTES));
    const challenge = await challengeFor(verifier);
    const hash = safeHash(location.hash);
    const stored: StoredRequest = {
      state,
      verifier,
      drive: request.drive,
      asked: request.kind,
      startedAt: nowMs(),
      ...(typeof request.mark === 'string' && request.mark !== '' ? { mark: request.mark } : {}),
      ...(hash !== undefined ? { hash } : {}),
    };
    // Storage first, and read back: a storage that refuses or silently drops the value blocks the start,
    // before the page is left with nothing stored.
    const raw = JSON.stringify(stored);
    let kept: boolean;
    try {
      storage.setItem(STORAGE_KEY, raw);
      kept = storage.getItem(STORAGE_KEY) === raw;
    } catch {
      kept = false;
    }
    if (!kept) throw new Error('storage_blocked');

    const params = new URLSearchParams();
    params.set('client_id', clientId);
    params.set('redirect_uri', `${location.origin}/`);
    params.set('response_type', 'code');
    params.set('scope', request.drive ? `${IDENTITY_SCOPES} ${DRIVE_APPDATA_SCOPE}` : IDENTITY_SCOPES);
    params.set('state', state);
    params.set('code_challenge', challenge);
    params.set('code_challenge_method', 'S256');
    params.set('access_type', 'offline');
    const prompt = PROMPTS[request.kind];
    if (prompt !== null) params.set('prompt', prompt);
    // The account id, never the email: the address bar is visible and saved in history.
    if (request.accountHint !== undefined && request.accountHint !== '') params.set('login_hint', request.accountHint);
    go(`${AUTH_END_POINT}?${params.toString()}`);
  };

  const finish = (): RedirectReturn => {
    if (finished) return { kind: 'none' };
    finished = true;

    const params = new URLSearchParams(location.search);
    // Not a return: leave the address alone, but a request past its age is forgotten at every start.
    if (!isReturnAddress(params)) {
      try {
        const kept = parseStored(storage.getItem(STORAGE_KEY));
        if (kept !== null && nowMs() - kept.startedAt > MAX_REQUEST_AGE_MS) storage.removeItem(STORAGE_KEY);
      } catch {
        // A storage that refuses cannot be cleaned; nothing else to do on a plain load.
      }
      return { kind: 'none' };
    }

    let stored: StoredRequest | null = null;
    let storageReadable = true;
    try {
      stored = parseStored(storage.getItem(STORAGE_KEY));
      storage.removeItem(STORAGE_KEY);
    } catch {
      // Private mode: the request cannot be read, so this return cannot be trusted.
      storageReadable = false;
    }

    const issuer = params.get('iss');
    const state = params.get('state');
    const matched = storageReadable && stored !== null && state !== null && state === stored.state
      && (issuer === null || issuer === GOOGLE_ISSUER) && nowMs() - stored.startedAt <= MAX_REQUEST_AGE_MS;

    // Clean before anything else, on every return, so sign-in material never stays in the address bar. A return we
    // started puts back the place the advocate was on when the request left, so a reload with one sign-in keeps the
    // open draft. A hash the return carried itself is kept when the request stored none.
    const restoredHash = matched && stored !== null && stored.hash !== undefined ? stored.hash : location.hash;
    replaceUrl(cleanedAddress(restoredHash));

    if (!storageReadable) return { kind: 'mismatch' };
    if (issuer !== null && issuer !== GOOGLE_ISSUER) return { kind: 'mismatch' };
    if (stored === null) return { kind: 'mismatch' };
    if (state === null) return { kind: 'mismatch' };
    if (state !== stored.state) return { kind: 'mismatch' };
    if (nowMs() - stored.startedAt > MAX_REQUEST_AGE_MS) return { kind: 'mismatch' };

    const error = params.get('error');
    if (error !== null) {
      if (stored.asked === 'silent' && QUIET_ERRORS.has(error)) return { kind: 'quiet' };
      return { kind: 'refused' };
    }

    const code = params.get('code');
    if (code === null || code === '') return { kind: 'mismatch' };
    return {
      kind: 'code',
      code,
      codeVerifier: stored.verifier,
      drive: stored.drive,
      asked: stored.asked,
      ...(stored.mark !== undefined ? { mark: stored.mark } : {}),
    };
  };

  return { start, finish };
};
