// Reads the payload of an ID token without checking its signature. The relay verifies the token; the browser only
// needs the email, the account id and the expiry. auth/googleAuth.ts reads the token through this file too, so the
// older button and the one sign-in path read the same token the same way.

/** Google issues ID tokens for an hour at most: a longer exp - iat is not a lifetime Google gave the token. */
const MAX_ID_TOKEN_LIFETIME_MS = 3_600_000;
/** A laptop clock can be days wrong; a token that expired more than this before it arrived is not fresh. */
const MAX_LATE_ARRIVAL_MS = 365 * 24 * 3_600_000;

export interface IdTokenSession {
  email: string;
  sub: string;
  expiresAtMs: number;
}

export const readTokenPayload = (token: string): Record<string, unknown> | null => {
  if (typeof token !== 'string') return null;
  const part = token.split('.')[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  try {
    const parsed: unknown = JSON.parse(atob(padded));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/**
 * The session fields an ID token carries, or null when the token cannot name a verified account.
 * `arrivedAtMs` is the local clock reading when the token reached this browser. The token's own lifetime
 * (`exp` - `iat`, both set by Google) is added to it, so a laptop clock that is wrong no longer decides when
 * the session ends. A token without a usable `iat` falls back to `exp` read against the local clock.
 */
export const sessionFromIdToken = (token: string, arrivedAtMs: number): IdTokenSession | null => {
  if (typeof token !== 'string') return null;
  const payload = readTokenPayload(token);
  const email = payload?.email;
  const sub = payload?.sub;
  const exp = payload?.exp;
  const iat = payload?.iat;
  if (typeof email !== 'string' || email === '') return null;
  if (typeof sub !== 'string' || sub === '') return null;
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return null;
  // An unverified address cannot open the workspace, so it is not a session.
  if (payload?.email_verified === false) return null;
  let expiresAtMs: number;
  if (typeof iat === 'number' && Number.isFinite(iat)) {
    const lifetimeMs = (exp - iat) * 1000;
    // A token that does not outlive its own issue time is damaged, whatever the clock says.
    if (!Number.isFinite(lifetimeMs) || lifetimeMs <= 0) return null;
    // A token that claims a longer life than Google gives it is not a token Google issued.
    if (lifetimeMs > MAX_ID_TOKEN_LIFETIME_MS) return null;
    // A fast laptop clock puts arrival after exp; a token already dead for a year was not fresh.
    if (arrivedAtMs - exp * 1000 > MAX_LATE_ARRIVAL_MS) return null;
    expiresAtMs = arrivedAtMs + lifetimeMs;
  } else {
    expiresAtMs = exp * 1000;
  }
  if (!Number.isFinite(expiresAtMs)) return null;
  return { email, sub, expiresAtMs };
};
