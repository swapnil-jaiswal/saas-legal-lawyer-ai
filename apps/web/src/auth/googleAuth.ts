import type { CreateGoogleAuth, GoogleSession } from '../contract';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** The parts of Google Identity Services this app touches. */
interface GoogleIdConfig {
  client_id: string;
  callback: (response: { credential?: string }) => void;
}
interface GoogleId {
  initialize(config: GoogleIdConfig): void;
  renderButton(el: HTMLElement, options?: Record<string, string>): void;
  disableAutoSelect(): void;
}
interface GoogleGlobal {
  accounts?: { id?: GoogleId };
}

const readGoogleId = (getGoogle: () => unknown): GoogleId | null => {
  const global = getGoogle() as GoogleGlobal | null | undefined;
  return global?.accounts?.id ?? null;
};

/**
 * Reads the payload of an ID token without checking its signature: the relay
 * verifies the token, the browser only needs the email, the account id and the expiry.
 */
const readTokenPayload = (token: string): Record<string, unknown> | null => {
  const part = token.split('.')[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  try {
    const parsed: unknown = JSON.parse(atob(padded));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export const createGoogleAuth: CreateGoogleAuth = ({ loadScript, nowMs, getGoogle }) => {
  // The session lives in this closure only. It is never written to storage.
  let session: GoogleSession | null = null;
  let scriptLoaded: Promise<void> | null = null;
  let configured = false;
  const listeners = new Set<(s: GoogleSession | null) => void>();

  const current = (): GoogleSession | null => {
    if (session && nowMs() >= session.expiresAtMs) session = null;
    return session;
  };

  const notify = () => {
    const value = current();
    for (const listener of listeners) listener(value);
  };

  const acceptCredential = (credential: string | undefined) => {
    if (!credential) return;
    const payload = readTokenPayload(credential);
    const email = payload?.email;
    const sub = payload?.sub;
    const exp = payload?.exp;
    if (typeof email !== 'string' || email === '') return;
    if (typeof sub !== 'string' || sub === '') return;
    if (typeof exp !== 'number' || !Number.isFinite(exp)) return;
    // An unverified address cannot open the workspace, so it is not a session.
    if (payload?.email_verified === false) return;
    session = { idToken: credential, email, sub, expiresAtMs: exp * 1000 };
    notify();
  };

  const init = async (clientId: string): Promise<void> => {
    if (configured) return;
    if (scriptLoaded === null) {
      // A failed load is forgotten, so the next try loads the script again.
      scriptLoaded = loadScript(GIS_SCRIPT_URL).catch((err: unknown) => {
        scriptLoaded = null;
        throw err;
      });
    }
    await scriptLoaded;
    const id = readGoogleId(getGoogle);
    if (!id) throw new Error('Google Identity Services is not available');
    id.initialize({ client_id: clientId, callback: (response) => acceptCredential(response.credential) });
    configured = true;
  };

  const renderButton = (el: HTMLElement): void => {
    readGoogleId(getGoogle)?.renderButton(el, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      text: 'signin_with',
    });
  };

  const onChange = (cb: (s: GoogleSession | null) => void): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  };

  const signOut = (): void => {
    session = null;
    for (const listener of listeners) listener(null);
    readGoogleId(getGoogle)?.disableAutoSelect();
  };

  return { init, renderButton, current, onChange, signOut };
};
