// Every request of a workspace belongs to the account it was opened with.
import { describe, expect, it } from 'vitest';
import { createAccountBinding, subOfToken } from './accountBinding';

/** An ID token shaped like Google's: three base64url parts, the middle one a JSON payload. */
const token = (claims: Record<string, unknown>): string => {
  const encode = (value: unknown): string => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'none' })}.${encode(claims)}.signature`;
};

const forSub = (sub: string): string => token({ sub, email: 'advocate@example.com' });

describe('subOfToken', () => {
  it('reads the subject of an ID token', () => {
    expect(subOfToken(forSub('sub-0001'))).toBe('sub-0001');
  });

  it('an opaque or malformed token has no subject', () => {
    expect(subOfToken('fake-id-token')).toBeNull();
    expect(subOfToken('a.b')).toBeNull();
    expect(subOfToken('')).toBeNull();
    expect(subOfToken(null)).toBeNull();
  });
});

describe('createAccountBinding', () => {
  it('answers with the current token while the same account is signed in', () => {
    let now = forSub('sub-0001');
    const binding = createAccountBinding({ account: 'sub-0001', openToken: now, getToken: () => now });
    expect(binding.token()).toBe(now);
    // A refreshed token of the same account is still this workspace's token.
    now = forSub('sub-0001');
    expect(binding.token()).toBe(now);
    expect(binding.alive()).toBe(true);
  });

  it('answers null when another account holds the session', () => {
    const now = forSub('sub-0002');
    const binding = createAccountBinding({ account: 'sub-0001', openToken: forSub('sub-0001'), getToken: () => now });
    expect(binding.token()).toBeNull();
    expect(now).toBe(forSub('sub-0002'));
  });

  it('answers null after sign-out and after close', () => {
    let now: string | null = null;
    const binding = createAccountBinding({ account: 'sub-0001', openToken: forSub('sub-0001'), getToken: () => now });
    expect(binding.token()).toBeNull();
    now = forSub('sub-0001');
    expect(binding.token()).toBe(now);
    binding.close();
    expect(binding.alive()).toBe(false);
    expect(binding.token()).toBeNull();
  });

  it('trusts an opaque token to the account the workspace was opened with', () => {
    const binding = createAccountBinding({ account: 'sub-0001', openToken: 'fake-id-token', getToken: () => 'fake-id-token' });
    expect(binding.token()).toBe('fake-id-token');
  });
});
