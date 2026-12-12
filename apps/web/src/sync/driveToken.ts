// Access tokens for the hidden app folder. Google Identity Services hands the
// token to a callback; we keep one until shortly before it expires so a burst of
// Drive calls shares a single consent prompt.
import type { CreateDriveTokenSource } from '../contract';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

// The last minute of a token's life is treated as expired, so a token cannot
// expire between the check and the request it authorises.
const EXPIRY_SKEW_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface TokenClient {
  requestAccessToken(): void;
}

interface OAuth2Api {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    login_hint: string;
    callback: (response: TokenResponse) => void;
  }): TokenClient;
  revoke?(accessToken: string): void;
}

interface GoogleNamespace {
  accounts?: { oauth2?: OAuth2Api };
}

export const createDriveTokenSource: CreateDriveTokenSource = (d) => {
  const scope = d.scope ?? DRIVE_APPDATA_SCOPE;
  let cached: { token: string; expiresAtMs: number } | null = null;
  let inFlight: Promise<string> | null = null;

  const oauth2 = (): OAuth2Api => {
    const google = d.getGoogle() as GoogleNamespace | null | undefined;
    const api = google?.accounts?.oauth2;
    if (!api) throw new Error('Google Identity Services is not loaded');
    return api;
  };

  const request = () =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      const client = oauth2().initTokenClient({
        client_id: d.clientId,
        scope,
        // Same account as the signed-in session, so the token never lands on another Drive.
        login_hint: d.loginHint,
        callback: (response) => {
          // Google may call back twice; only the first answer counts.
          if (settled) return;
          settled = true;
          const token = response.access_token;
          if (!token) {
            reject(new Error(`Drive access was not granted${response.error ? `: ${response.error}` : ''}`));
            return;
          }
          const lifetimeMs =
            typeof response.expires_in === 'number' && Number.isFinite(response.expires_in)
              ? response.expires_in * 1000
              : 0;
          cached = { token, expiresAtMs: d.nowMs() + Math.max(0, lifetimeMs - EXPIRY_SKEW_MS) };
          resolve(token);
        },
      });
      client.requestAccessToken();
    });

  const settled = (pending: Promise<string>) => () => {
    if (inFlight === pending) inFlight = null;
  };

  const getAccessToken = (): Promise<string> => {
    if (cached && d.nowMs() < cached.expiresAtMs) return Promise.resolve(cached.token);
    if (inFlight) return inFlight;
    const pending = request();
    inFlight = pending;
    // Clear the shared request either way, so the next call can try again.
    void pending.then(settled(pending), settled(pending));
    return pending;
  };

  const revoke = (): void => {
    const token = cached?.token ?? null;
    cached = null;
    inFlight = null;
    if (token === null) return;
    try {
      oauth2().revoke?.(token);
    } catch {
      // Revoking is best effort: the cached token is already dropped.
    }
  };

  return { getAccessToken, revoke };
};
