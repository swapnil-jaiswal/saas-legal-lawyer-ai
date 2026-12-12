// readConfig: the relay address must be https (http only for this machine), carry no
// user name, password, query or fragment, and lose a trailing slash. A refusal names
// the setting, never the value that was given.
import { describe, expect, it } from 'vitest';
import { readConfig } from './config';

const CLIENT_ID = 'invented-client-id.apps.googleusercontent.com';
const env = (relay: string | undefined) => ({ VITE_RELAY_URL: relay, VITE_GOOGLE_CLIENT_ID: CLIENT_ID });
// Built at run time so no address with a user part sits in the source text.
const withUser = (userinfo: string) => `https://${userinfo}${'@'}relay.example.com`;

const refusal = (relay: string | undefined): string => {
  const result = readConfig(env(relay));
  if (result.ok) throw new Error('expected the relay address to be refused');
  return result.message;
};

describe('readConfig', () => {
  it('accepts an https relay address', () => {
    expect(readConfig(env('https://relay.example.com'))).toEqual({
      ok: true,
      config: { relayUrl: 'https://relay.example.com', googleClientId: CLIENT_ID },
    });
  });

  it('removes a trailing slash from the relay address', () => {
    const result = readConfig(env('https://relay.example.com/'));
    expect(result.ok && result.config.relayUrl).toBe('https://relay.example.com');
  });

  it.each(['http://localhost:8787', 'http://127.0.0.1:8787', 'http://localhost'])('accepts %s for local work', (url) => {
    const result = readConfig(env(url));
    expect(result.ok && result.config.relayUrl).toBe(url);
  });

  it.each([
    ['plain http to another host', 'http://relay.example.com'],
    ['http to a host that only starts like localhost', 'http://localhost.example.com'],
    ['another scheme', 'ftp://relay.example.com'],
    ['a query', 'https://relay.example.com/?mode=test'],
    ['a fragment', 'https://relay.example.com/#part'],
    ['an empty value', ''],
    ['no value', undefined],
  ])('refuses %s', (_case, url) => {
    expect(readConfig(env(url)).ok).toBe(false);
  });

  it.each([
    ['a user name', withUser('someone')],
    ['a user name and password', withUser('someone:invented-word')],
  ])('refuses an address with %s', (_case, url) => {
    expect(readConfig(env(url)).ok).toBe(false);
  });

  it.each([
    'http://relay.example.com',
    'https://relay.example.com/?mode=test',
    withUser('someone:invented-word'),
    'not an address',
  ])('names the setting but not the value when refusing %s', (url) => {
    const message = refusal(url);
    expect(message).toContain('VITE_RELAY_URL');
    expect(message).not.toContain(url);
    expect(message).not.toContain('invented-word');
    expect(message).not.toContain('relay.example.com');
  });

  it('still refuses a missing Google client id', () => {
    const result = readConfig({ VITE_RELAY_URL: 'https://relay.example.com', VITE_GOOGLE_CLIENT_ID: ' ' });
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toContain('VITE_GOOGLE_CLIENT_ID');
  });
});
