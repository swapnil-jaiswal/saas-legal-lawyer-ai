// Fake google.accounts.oauth2 token client. Scope is provisional (E3, E4).
import { describe, expect, it, vi } from 'vitest';
import { createDriveTokenSource, cancelTokenRequest } from './driveToken';

const setup = () => {
  let issued = 0;
  const requestAccessToken = vi.fn();
  const initTokenClient = vi.fn(
    (cfg: { client_id: string; scope: string; login_hint?: string; callback: (r: { access_token: string; expires_in: number }) => void }) => {
      requestAccessToken.mockImplementation(() => {
        issued += 1;
        cfg.callback({ access_token: `tok-${issued}`, expires_in: 3600 });
      });
      return { requestAccessToken };
    },
  );
  const google = { accounts: { oauth2: { initTokenClient, revoke: vi.fn() } } };
  let now = 1_000_000_000_000;
  const source = createDriveTokenSource({ clientId: 'client-1', loginHint: 'advocate@example.com', getGoogle: () => google, nowMs: () => now });
  return {
    source,
    initTokenClient,
    requestAccessToken,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe('createDriveTokenSource', () => {
  it('requests the drive.appdata scope by default', async () => {
    const t = setup();
    await t.source.getAccessToken();
    expect(t.initTokenClient).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'client-1', scope: 'https://www.googleapis.com/auth/drive.appdata' }),
    );
  });

  it('asks for a token for the signed-in account', async () => {
    const t = setup();
    await t.source.getAccessToken();
    expect(t.initTokenClient).toHaveBeenCalledWith(expect.objectContaining({ login_hint: 'advocate@example.com' }));
  });

  it('caches the token until it expires', async () => {
    const t = setup();
    expect(await t.source.getAccessToken()).toBe('tok-1');
    expect(await t.source.getAccessToken()).toBe('tok-1');
    expect(t.requestAccessToken).toHaveBeenCalledTimes(1);
  });

  it('requests a new token after expiry', async () => {
    const t = setup();
    await t.source.getAccessToken();
    t.advance(3600 * 1000 + 1);
    expect(await t.source.getAccessToken()).toBe('tok-2');
    expect(t.requestAccessToken).toHaveBeenCalledTimes(2);
  });

  // Google Identity Services reports a pop-up the advocate closed, or the browser
  // blocked, through error_callback; without it the request never answers.
  describe('a pop-up that closed or could not open', () => {
    interface TokenConfig {
      callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void;
      error_callback?: (e: { type?: string }) => void;
    }

    /** A token client the test answers itself, one request at a time. */
    const manual = () => {
      const configs: TokenConfig[] = [];
      const requestAccessToken = vi.fn();
      const initTokenClient = vi.fn((cfg: TokenConfig) => {
        configs.push(cfg);
        return { requestAccessToken };
      });
      const google = { accounts: { oauth2: { initTokenClient, revoke: vi.fn() } } };
      let now = 1_000_000_000_000;
      const source = createDriveTokenSource({
        clientId: 'client-1',
        loginHint: 'advocate@example.com',
        getGoogle: () => google,
        nowMs: () => now,
      });
      return { source, configs, requestAccessToken, initTokenClient, advance: (ms: number) => (now += ms) };
    };

    it('tells Google where to report a pop-up that closed or was blocked', () => {
      const t = manual();
      void t.source.getAccessToken().catch(() => undefined);
      expect(t.initTokenClient).toHaveBeenCalledWith(expect.objectContaining({ error_callback: expect.any(Function) }));
    });

    it('rejects with a plain message and asks again on the next press', async () => {
      const t = manual();
      const first = t.source.getAccessToken();
      t.configs[0]?.error_callback?.({ type: 'popup_closed' });
      await expect(first).rejects.toThrow(/popup_closed/);
      await expect(first).rejects.toBeInstanceOf(Error);

      // The shared request is cleared, so the next press starts a new one.
      const second = t.source.getAccessToken();
      expect(t.requestAccessToken).toHaveBeenCalledTimes(2);
      t.configs[1]?.callback({ access_token: 'tok-2', expires_in: 3600 });
      await expect(second).resolves.toBe('tok-2');
    });

    it('ignores a late answer after the pop-up failed', async () => {
      const t = manual();
      const first = t.source.getAccessToken();
      t.configs[0]?.error_callback?.({ type: 'popup_failed_to_open' });
      // A token that arrives after the failure must not be cached as if the advocate had agreed.
      t.configs[0]?.callback({ access_token: 'late-token', expires_in: 3600 });
      await expect(first).rejects.toThrow(/popup_failed_to_open/);

      const second = t.source.getAccessToken();
      expect(t.requestAccessToken).toHaveBeenCalledTimes(2);
      t.configs[1]?.callback({ access_token: 'tok-2', expires_in: 3600 });
      await expect(second).resolves.toBe('tok-2');
    });

    it('caches a late answer after the request was cancelled, and the next call uses it without a pop-up', async () => {
      const t = manual();
      const pending = t.source.getAccessToken();
      cancelTokenRequest(pending);
      // Cancelling is detaching the wait, not aborting Google's request: the pop-up is still open.
      t.configs[0]?.callback({ access_token: 'late-token', expires_in: 3600 });
      await expect(pending).resolves.toBe('late-token');
      expect(await t.source.getAccessToken()).toBe('late-token');
      expect(t.requestAccessToken).toHaveBeenCalledTimes(1);
    });

    it('does not cache a late answer after a sign-out revoke', async () => {
      const t = manual();
      const pending = t.source.getAccessToken();
      cancelTokenRequest(pending);
      t.source.revoke();
      t.configs[0]?.callback({ access_token: 'late-token', expires_in: 3600 });
      // The next call must ask Google again rather than reuse a token from the ended session.
      const second = t.source.getAccessToken();
      expect(t.requestAccessToken).toHaveBeenCalledTimes(2);
      t.configs[1]?.callback({ access_token: 'tok-2', expires_in: 3600 });
      await expect(second).resolves.toBe('tok-2');
    });

    it('ends a pending wait when the session is stopped, so a renewal cannot hang', async () => {
      const t = manual();
      const pending = t.source.getAccessToken();
      expect(t.requestAccessToken).toHaveBeenCalledTimes(1);
      t.source.revoke();
      await expect(pending).rejects.toThrow(/cancelled/i);
      // The next press starts a new request.
      const second = t.source.getAccessToken();
      expect(t.requestAccessToken).toHaveBeenCalledTimes(2);
      t.configs[1]?.callback({ access_token: 'tok-2', expires_in: 3600 });
      await expect(second).resolves.toBe('tok-2');
    });
  });
});
