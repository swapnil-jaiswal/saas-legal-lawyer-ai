import { describe, expect, it } from 'vitest';
import { readTokenPayload, sessionFromIdToken } from './tokenPayload';

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const tokenWith = (payload: Record<string, unknown>) =>
  [b64url({ alg: 'RS256', typ: 'JWT' }), b64url(payload), 'sig'].join('.');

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
    const token = tokenWith({ email: 'advocate@example.com', email_verified: true, sub: 'sub-0001', exp: 1234 });
    expect(sessionFromIdToken(token)).toEqual({
      email: 'advocate@example.com',
      sub: 'sub-0001',
      expiresAtMs: 1234000,
    });
  });

  it('refuses a missing or empty email, sub or expiry', () => {
    expect(sessionFromIdToken(tokenWith({ sub: 'sub-0001', exp: 1234 }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: '', sub: 'sub-0001', exp: 1234 }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', exp: 1234 }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: '', exp: 1234 }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001' }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', exp: 'soon' }))).toBeNull();
    expect(sessionFromIdToken(tokenWith({ email: 'advocate@example.com', sub: 'sub-0001', exp: Infinity }))).toBeNull();
  });

  it('refuses an unverified email address', () => {
    const token = tokenWith({ email: 'advocate@example.com', email_verified: false, sub: 'sub-0001', exp: 1234 });
    expect(sessionFromIdToken(token)).toBeNull();
  });

  it('returns null for a damaged or non-string token', () => {
    expect(sessionFromIdToken('')).toBeNull();
    expect(sessionFromIdToken('bad')).toBeNull();
    expect(sessionFromIdToken(null as unknown as string)).toBeNull();
  });
});
