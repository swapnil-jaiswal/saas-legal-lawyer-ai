import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A browser that blocks site data throws when the storage property itself is read. The app must still start and clean
// the return address instead of leaving a blank page.
describe('the app starting in a browser that refuses storage', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.stubEnv('VITE_RELAY_URL', 'https://relay.example.com');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'fake-client-id.apps.example.com');
    for (const name of ['localStorage', 'sessionStorage'] as const) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
      });
    }
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ oneSignIn: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    window.history.replaceState(null, '', '/?code=fake-code-1&state=fake-state&scope=openid&keep=1');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
  });

  it('renders and cleans the return address', async () => {
    const main = await import('./main');
    expect(main).toBeDefined();
    for (let i = 0; i < 50 && window.location.search !== '?keep=1'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const root = document.getElementById('root');
    expect(root?.innerHTML ?? '').not.toBe('');
    expect(window.location.search).toBe('?keep=1');
  });
});
