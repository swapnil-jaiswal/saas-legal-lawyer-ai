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

/** What Google Identity Services reports instead of a token. */
interface TokenError {
  type?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  login_hint: string;
  callback: (response: TokenResponse) => void;
  error_callback?: (error: TokenError) => void;
}

interface OAuth2Api {
  initTokenClient(config: TokenClientConfig): TokenClient;
  revoke?(accessToken: string): void;
}

interface GoogleNamespace {
  accounts?: { oauth2?: OAuth2Api };
}

const NOT_GRANTED = (reason?: string): string => `Drive access was not granted${reason ? `: ${reason}` : ''}`;
const CANCELLED = NOT_GRANTED('the request was cancelled');

// Lets a caller that gave up waiting (a request timed out) cancel the request in the
// shared source, so the next call starts a fresh one instead of joining the hung one.
const pendingCancels = new WeakMap<Promise<string>, () => void>();

export const cancelTokenRequest = (pending: Promise<string>): void => {
  pendingCancels.get(pending)?.();
};

export const createDriveTokenSource: CreateDriveTokenSource = (d) => {
  const scope = d.scope ?? DRIVE_APPDATA_SCOPE;
  let cached: { token: string; expiresAtMs: number } | null = null;
  let inFlight: Promise<string> | null = null;
  // Every request still waiting for Google. revoke() (sign-out, account change, a refused token) aborts them all,
  // so a wait ends instead of holding a sync open for ever, and no late answer lands after the session ended.
  const live = new Set<AbortController>();

  const oauth2 = (): OAuth2Api => {
    const google = d.getGoogle() as GoogleNamespace | null | undefined;
    const api = google?.accounts?.oauth2;
    if (!api) throw new Error('Google Identity Services is not loaded');
    return api;
  };

  const request = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      let settled = false;

      function finish(settle: () => void): void {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        settle();
      }

      function onAbort(): void {
        finish(() => reject(new Error(CANCELLED)));
      }

      // A request that is already cancelled never opens a pop-up nobody asked for.
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });

      const client = oauth2().initTokenClient({
        client_id: d.clientId,
        scope,
        // Same account as the signed-in session, so the token never lands on another Drive.
        login_hint: d.loginHint,
        callback: (response) =>
          finish(() => {
            // Google may call back twice; only the first answer counts.
            const token = response.access_token;
            if (!token) {
              reject(new Error(NOT_GRANTED(response.error)));
              return;
            }
            const lifetimeMs =
              typeof response.expires_in === 'number' && Number.isFinite(response.expires_in)
                ? response.expires_in * 1000
                : 0;
            cached = { token, expiresAtMs: d.nowMs() + Math.max(0, lifetimeMs - EXPIRY_SKEW_MS) };
            resolve(token);
          }),
        // A pop-up the advocate closed, or one the browser blocked, is reported only here.
        // Without this the request never answers and every later press waits on it.
        error_callback: (error) => finish(() => reject(new Error(NOT_GRANTED(error?.type)))),
      });
      client.requestAccessToken();
    });

  const settled = (pending: Promise<string>) => () => {
    pendingCancels.delete(pending);
    if (inFlight === pending) inFlight = null;
  };

  const getAccessToken = (): Promise<string> => {
    if (cached && d.nowMs() < cached.expiresAtMs) return Promise.resolve(cached.token);
    if (inFlight) return inFlight;
    const controller = new AbortController();
    live.add(controller);
    const pending = request(controller.signal);
    inFlight = pending;
    // A caller that stops waiting (a request timed out) detaches the shared request so the
    // next call asks Google again instead of joining the hung one. The consent window the
    // advocate is using stays open, and a late answer from it still fills the cache.
    pendingCancels.set(pending, () => {
      if (inFlight !== pending) return;
      inFlight = null;
    });
    // Clear the shared request either way, so the next call can try again.
    void pending.then(
      () => { live.delete(controller); settled(pending)(); },
      () => { live.delete(controller); settled(pending)(); },
    );
    return pending;
  };

  const revoke = (): void => {
    const token = cached?.token ?? null;
    cached = null;
    inFlight = null;
    for (const controller of live) controller.abort();
    live.clear();
    if (token === null) return;
    try {
      oauth2().revoke?.(token);
    } catch {
      // Revoking is best effort: the cached token is already dropped.
    }
  };

  return { getAccessToken, revoke };
};
