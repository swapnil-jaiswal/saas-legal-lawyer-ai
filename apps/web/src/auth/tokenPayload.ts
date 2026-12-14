// Reads the payload of an ID token without checking its signature. The relay verifies the token; the browser only
// needs the email, the account id and the expiry. The checks match auth/googleAuth.ts so the older button and the
// one sign-in path read the same token the same way.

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

/** The session fields an ID token carries, or null when the token cannot name a verified account. */
export const sessionFromIdToken = (token: string): IdTokenSession | null => {
  if (typeof token !== 'string') return null;
  const payload = readTokenPayload(token);
  const email = payload?.email;
  const sub = payload?.sub;
  const exp = payload?.exp;
  if (typeof email !== 'string' || email === '') return null;
  if (typeof sub !== 'string' || sub === '') return null;
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return null;
  // An unverified address cannot open the workspace, so it is not a session.
  if (payload?.email_verified === false) return null;
  const expiresAtMs = exp * 1000;
  if (!Number.isFinite(expiresAtMs)) return null;
  return { email, sub, expiresAtMs };
};
