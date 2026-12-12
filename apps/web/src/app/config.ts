// Build settings for the site. Both values come from the environment at build
// time; when one is missing or malformed the site says so plainly instead of
// starting with a half-wired app.

export interface AppConfig {
  relayUrl: string;
  googleClientId: string;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; message: string };

// Plain http carries the token in the clear, so it is allowed only on the machine
// that runs the relay for development: exactly these two names, never a suffix.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Why the relay address cannot be used, as a phrase that fits after the setting's
 * name, or null when it can. The value itself is never quoted back: it may hold a
 * user name or a token.
 */
const relayProblem = (value: string): string | null => {
  if (value === '') return 'is missing';

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'is not a usable address';
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'is not an http or https address';
  if (url.username !== '' || url.password !== '') return 'carries a user name or password';
  if (url.search !== '' || url.hash !== '') return 'carries a query or a fragment';
  if (url.hostname === '') return 'names no host';
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) return 'uses plain http outside this machine';
  return null;
};

/** The address without its trailing slash, so joining a path onto it stays simple. */
const withoutTrailingSlash = (value: string): string => {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
};

export const readConfig = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ConfigResult => {
  const relayUrl = (env.VITE_RELAY_URL ?? '').trim();
  const googleClientId = (env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

  const missing: string[] = [];
  const problem = relayProblem(relayUrl);
  if (problem !== null) missing.push(`VITE_RELAY_URL, the address of the relay, ${problem}`);
  if (googleClientId === '') missing.push('VITE_GOOGLE_CLIENT_ID, the Google sign-in client id, is missing');

  if (missing.length > 0) {
    return {
      ok: false,
      message: `This copy of Arzi cannot start: ${missing.join(' and ')}. The site needs both settings at build time.`,
    };
  }

  return { ok: true, config: { relayUrl: withoutTrailingSlash(relayUrl), googleClientId } };
};
