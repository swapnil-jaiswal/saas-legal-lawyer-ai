import { describe, expect, it } from 'vitest';
import { readTokenPayload, sessionFromIdToken } from './tokenPayload';

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const tokenWith = (payload: Record<string, unknown>) =>
  [b64url({ alg: 'RS256', typ: 'JWT' }), b64url(payload), 'sig'].join('.');

const ARRIVED_AT = 1_800_000_000_000;

describe('tokenPayload', () => {
  it('reads the payload without checking the signature', () => {
    const token = tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', exp: 2000000000 });
    expect(readTokenPayload(token)).toEqual({ email: 'advocate@example.com', sub: 'sub-0001', exp: 2000000000 });
  });

  it('returns null for a token it cannot read', () => {
    expect(readTokenPayload('not-a-token')).toBeNull();
    expect(readTokenPayload('head.%%%bad%%%.sig')).toBeNull();
    expect(readTokenPayload(123 as unknown as string)).toBeNull();
  });

  it('rejects a payload that is an array', () => {
    const token = [b64url({ alg: 'RS256' }), b64url([1, 2]), 'sig'].join('.');
    expect(readTokenPayload(token)).toBeNull();
  });

  it('builds the session with the email, sub and expiry in milliseconds', () => {
    // Decision: a token without iat (older relay, test fixture) keeps the old reading, exp against the local clock.
    const token = tokenWith({ email: 'advocate@example.com', email_verified: true, sub: 'sub-0001', exp: 1234 });
    expect(sessionFromIdToken(token, ARRIVED_AT)).toEqual({
      email: 'advocate@example.com',
      sub: 'sub-0001',
      expiresAtMs: 1234000,
    });
  });

  it('times the end of the session from when the token arrived and the lifetime it carries', () => {
    // Decision: exp and iat are Google's clock, so their difference is the token's life. A laptop clock that is
    // hours off no longer ends the session on arrival.
    const iat = Math.floor(ARRIVED_AT / 1000) - 7200;
    const token = tokenWith({
      email: 'advocate@example.com',
      email_verified: true,
      sub: 'sub-0001',
      iat,
      exp: iat + 3600,
    });
    expect(sessionFromIdToken(token, ARRIVED_AT)).toEqual({
      email: 'advocate@example.com',
      sub: 'sub-0001',
      expiresAtMs: ARRIVED_AT + 3_600_000,
    });
  });

  it('refuses a token that arrives long after its own expiry', () => {
    // Decision: the laptop clock may be days wrong, not years. A token that had already expired more than a
    // year before it arrived is not a fresh token with a wrong clock.
    const token = tokenWith({
      email: 'advocate@example.com',
      email_verified: true,
      sub: 'sub-0001',
      iat: 1_000_000,
      exp: 1_003_600,
    });
    expect(sessionFromIdToken(token, ARRIVED_AT)).toBeNull();
  });

  it('refuses a token whose lifetime is longer than a Google ID token lives', () => {
    const iat = Math.floor(ARRIVED_AT / 1000);
    const tooLong = tokenWith({
      email: 'advocate@example.com',
      email_verified: true,
      sub: 'sub-0001',
      iat,
      exp: iat + 3601,
    });
    expect(sessionFromIdToken(tooLong, ARRIVED_AT)).toBeNull();
    const oneHour = tokenWith({
      email: 'advocate@example.com',
      email_verified: true,
      sub: 'sub-0001',
      iat,
      exp: iat + 3600,
    });
    expect(sessionFromIdToken(oneHour, ARRIVED_AT)?.expiresAtMs).toBe(ARRIVED_AT + 3_600_000);
  });

  it('refuses a token that does not outlive its own issue time', () => {
    // Decision: exp - iat <= 0 is a damaged token, not a clock to argue with.
    const same = tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', iat: 1_000_000, exp: 1_000_000 });
    expect(sessionFromIdToken(same, ARRIVED_AT)).toBeNull();
    const backwards = tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', iat: 1_000_000, exp: 999_999 });
    expect(sessionFromIdToken(backwards, ARRIVED_AT)).toBeNull();
  });

  it('falls back to exp when iat is not a number', () => {
    const token = tokenWith({
      email: 'advocate@example.com',
      sub: 'sub-0001',
      iat: 'then',
      exp: 1234,
    });
    expect(sessionFromIdToken(token, ARRIVED_AT)?.expiresAtMs).toBe(1234000);
  });

  it('refuses a missing or empty email, sub or expiry', () => {
    expect(sessionFromIdToken(tokenWith({ sub: 'sub-0001', exp: 1234 }), ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: '', sub: 'sub-0001', exp: 1234 }), ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', exp: 1234 }), ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: '', exp: 1234 }), ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001' }), ARRIVED_AT)).toBeNull();
    expect(
      sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', exp: 'soon' }), ARRIVED_AT),
    ).toBeNull();
    expect(
      sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', exp: Infinity }), ARRIVED_AT),
    ).toBeNull();
  });

  it('refuses an unverified email address', () => {
    const token = tokenWith({ email: 'advocate@example.com', email_verified: false, sub: 'sub-0001', exp: 1234 });
    expect(sessionFromIdToken(token, ARRIVED_AT)).toBeNull();
  });

  it('returns null for a damaged or non-string token', () => {
    expect(sessionFromIdToken('', ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken('bad', ARRIVED_AT)).toBeNull();
    expect(sessionFromIdToken(null as unknown as string, ARRIVED_AT)).toBeNull();
  });
});
