// Admin page v1, piece W1: the admin's own Google sign-in (id_token redirect, implicit flow).
// The state and the relay's nonce live in sessionStorage until the return; the ID token stays in memory only.
import type { AdminSignInFinish, AdminSignInReturn, AdminSignInStart, FinishAdminSignIn, StartAdminSignIn } from '../contractAdmin';

export const ADMIN_SIGNIN_KEY = 'arzi.admin.signin';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const SCOPE = 'openid email';
const STATE_BYTES = 32;
// A fragment that carries any of these is a sign-in return; anything else is left alone.
const RETURN_FIELDS = ['id_token', 'error', 'state', 'nonce', 'scope', 'authuser', 'prompt', 'token_type', 'expires_in'];

interface StoredSignIn {
  state: string;
  nonce: string;
}

const base64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const newState = (): string => {
  const bytes = new Uint8Array(STATE_BYTES);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
};

// A damaged or missing stored request counts as none.
const parseStored = (raw: string | null): StoredSignIn | null => {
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
  if (typeof value['nonce'] !== 'string' || value['nonce'] === '') return null;
  return { state: value['state'], nonce: value['nonce'] };
};

export const startAdminSignIn: StartAdminSignIn = (o: AdminSignInStart): void => {
  const state = o.randomState === undefined ? newState() : o.randomState();
  const stored: StoredSignIn = { state, nonce: o.nonce };
  const raw = JSON.stringify(stored);
  // Storage first, and read back: a storage that refuses or silently drops the value blocks the start,
  // before the page is left with nothing stored.
  let kept: boolean;
  try {
    o.storage.setItem(ADMIN_SIGNIN_KEY, raw);
    kept = o.storage.getItem(ADMIN_SIGNIN_KEY) === raw;
  } catch {
    kept = false;
  }
  if (!kept) throw new Error('storage_blocked');

  const params = new URLSearchParams();
  params.set('client_id', o.clientId);
  params.set('redirect_uri', o.redirectUri);
  params.set('response_type', 'id_token');
  params.set('scope', SCOPE);
  params.set('state', state);
  params.set('nonce', o.nonce);
  params.set('prompt', 'select_account');
  o.go(`${AUTH_ENDPOINT}?${params.toString()}`);
};

// The caller's replaceUrl('') strips the fragment and keeps the path and the query.
export const finishAdminSignIn: FinishAdminSignIn = (o: AdminSignInFinish): AdminSignInReturn => {
  const hash = o.location.hash;
  if (hash === '' || hash === '#') return { kind: 'none' };
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  if (!RETURN_FIELDS.some((name) => params.has(name))) return { kind: 'none' };

  // Clean before anything else, so the token never stays in the address bar.
  o.replaceUrl('');

  let stored: StoredSignIn | null;
  try {
    stored = parseStored(o.storage.getItem(ADMIN_SIGNIN_KEY));
    o.storage.removeItem(ADMIN_SIGNIN_KEY);
  } catch {
    // Private mode: the request cannot be read, so this return cannot be trusted.
    return { kind: 'mismatch' };
  }

  const state = params.get('state');
  if (stored === null || state === null || state === '' || state !== stored.state) return { kind: 'mismatch' };
  if (params.has('error')) return { kind: 'refused' };
  const idToken = params.get('id_token');
  if (idToken === null || idToken === '') return { kind: 'mismatch' };
  return { kind: 'token', idToken };
};
