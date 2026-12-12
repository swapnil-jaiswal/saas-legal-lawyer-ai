// Fake google.accounts.oauth2 token client. Scope is provisional (E3, E4).
import { describe, expect, it, vi } from 'vitest';
import { createDriveTokenSource } from './driveToken';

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
});
