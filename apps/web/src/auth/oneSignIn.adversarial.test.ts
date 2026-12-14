// Hostile tests for one sign-in, site side (docs/ONE_SIGN_IN.md).
//
// The real createOauthRedirect, createAuthClient and createOneSignIn run together over ONE fake browser: an address
// bar, a sessionStorage per tab, a localStorage shared by the tabs, a wall clock, timers that a sleeping laptop holds
// back, a wake signal and an online flag. The relay is a fake fetch. Nothing here reads internals: every check goes
// through the public signatures of apps/web/src/contractAuth.ts and through what the fake browser saw (navigations,
// address changes, storage contents, relay calls). Storage keys are never guessed: storage is scanned as a whole,
// except 'arzi.signin', which the contract names.
//
// Every value is invented. No network, no real timers (time moves only through the fake clock), nothing is logged.
import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_CODE_PATH,
  AUTH_CONFIG_PATH,
  AUTH_DISCONNECT_PATH,
  AUTH_RENEW_PATH,
  DRIVE_APPDATA_SCOPE,
} from '@arzi/core/apiAuth';
import type { AuthAnswer } from '@arzi/core/apiAuth';
import type { GoogleAuth, GoogleSession } from '../contract';
import type { OneSignIn } from '../contractAuth';
import { createOauthRedirect } from './oauthRedirect';
import { createAuthClient } from './authClient';
import { createOneSignIn } from './oneSignIn';

// ---- invented constants ---------------------------------------------------------------------------------------

const ORIGIN = 'https://arzi.example.com';
const RELAY = 'https://relay.example.com';
const CLIENT_ID = 'fake-client-id.apps.example.com';
const EMAIL = 'advocate@example.com'; // the one address this repository allows
const SUB = 'fake-sub-1';
const OTHER_SUB = 'fake-sub-2';
const SIGNIN_KEY = 'arzi.signin'; // named by contractAuth.ts
const T0 = Date.UTC(2026, 11, 14, 4, 30, 0); // a round second
const MIN = 60_000;
const SEC = 1_000;
const HOUR = 60 * MIN;

// ---- fake ID token (built at runtime, signature is a placeholder) ------------------------------------------------

const b64url = (o: unknown): string =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let tokenSeq = 0;
const fakeIdToken = (sub: string, expMs: number): string =>
  [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({
      iss: 'https://accounts.google.com',
      aud: CLIENT_ID,
      sub,
      email: EMAIL,
      email_verified: true,
      iat: Math.floor((expMs - HOUR) / 1000),
      exp: Math.floor(expMs / 1000),
      n: ++tokenSeq,
    }),
    `fake-signature-${tokenSeq}`,
  ].join('.');

const answer = (o: {
  idToken: string | null;
  drive?: 'granted' | 'off';
  accessToken?: string;
  expiresInSeconds?: number;
  needsConsent?: boolean;
}): AuthAnswer => ({
  idToken: o.idToken,
  drive:
    (o.drive ?? 'granted') === 'granted'
      ? { state: 'granted', accessToken: o.accessToken ?? 'fake-drive-1', expiresInSeconds: o.expiresInSeconds ?? 3600 }
      : { state: 'off' },
  needsConsent: o.needsConsent ?? false,
});

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
const relayError = (status: number, code: string): Response => json(status, { error: { code, message: 'Refused.' } });

// ---- fake storage ------------------------------------------------------------------------------------------------

class FakeStorage {
  readonly map = new Map<string, string>();
  failGet = false;
  failSet = false;
  failRemove = false;
  getItem(key: string): string | null {
    if (this.failGet) throw new DOMException('The operation is insecure.', 'SecurityError');
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    if (this.failRemove) throw new DOMException('The operation is insecure.', 'SecurityError');
    this.map.delete(key);
  }
  /** Every key and value, for scanning. */
  dump(): string {
    return [...this.map].map(([k, v]) => `${k}=${v}`).join('\n');
  }
}

// ---- fake relay ----------------------------------------------------------------------------------------------------

interface RelayCall { path: string; method: string; body: string; auth: string | null }
type Reply = Response | Promise<Response> | 'network';
type Handler = (call: RelayCall) => Reply;

interface Deferred<T> { promise: Promise<T>; resolve(v: T): void }
const deferred = <T>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

class FakeRelay {
  readonly calls: RelayCall[] = [];
  readonly once = new Map<string, Handler[]>();
  readonly always = new Map<string, Handler>([
    [AUTH_CONFIG_PATH, () => json(200, { oneSignIn: true })],
    [AUTH_CODE_PATH, () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR) }))],
    [AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable')],
    [AUTH_DISCONNECT_PATH, () => json(200, { disconnected: true })],
  ]);
  constructor(private readonly world: () => World) {}
  /** The next call to `path` gets this reply; later calls fall back to `always`. */
  next(path: string, h: Handler): void {
    const list = this.once.get(path) ?? [];
    list.push(h);
    this.once.set(path, list);
  }
  set(path: string, h: Handler): void {
    this.always.set(path, h);
  }
  count(path: string): number {
    return this.calls.filter((c) => c.path === path).length;
  }
  async handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const isReq = typeof Request !== 'undefined' && input instanceof Request;
    const url = new URL(isReq ? (input as Request).url : String(input));
    const method = (init?.method ?? (isReq ? (input as Request).method : 'GET')).toUpperCase();
    const headers = new Headers(init?.headers ?? (isReq ? (input as Request).headers : undefined));
    let body = '';
    if (typeof init?.body === 'string') body = init.body;
    else if (isReq) body = await (input as Request).clone().text();
    const path = url.pathname;
    const call: RelayCall = { path, method, body, auth: headers.get('authorization') };
    this.calls.push(call);
    if (!this.world().online) throw new TypeError('Failed to fetch');
    const queued = this.once.get(path);
    const h = queued && queued.length > 0 ? queued.shift() : this.always.get(path);
    if (!h) return relayError(404, 'not_found');
    const reply = await h(call);
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return reply;
  }
}

// ---- fake browser ------------------------------------------------------------------------------------------------

interface World { now: number; online: boolean; local: FakeStorage; relay: FakeRelay; pages: Page[] }
let current: World | null = null;
const world = (): World => {
  if (!current) throw new Error('no world');
  return current;
};
const newWorld = (): World => {
  const w: World = { now: T0, online: true, local: new FakeStorage(), relay: undefined as unknown as FakeRelay, pages: [] };
  current = w;
  w.relay = new FakeRelay(world);
  return w;
};

interface Tab { session: FakeStorage }
const newTab = (): Tab => ({ session: new FakeStorage() });

interface Timer { at: number; run(): void }
interface FakeOlder extends GoogleAuth {
  init: ReturnType<typeof vi.fn<(clientId: string) => Promise<void>>>;
  signOut: ReturnType<typeof vi.fn<() => void>>;
}

interface Page {
  tab: Tab;
  url: URL;
  events: string[];
  goes: URL[];
  timers: Map<number, Timer>;
  wakes: Set<() => void>;
  older: FakeOlder;
  osi: OneSignIn;
  seen: (GoogleSession | null)[];
}

const makeOlder = (): FakeOlder => ({
  init: vi.fn<(clientId: string) => Promise<void>>(async () => undefined),
  renderButton: vi.fn(),
  current: () => null,
  onChange: () => () => undefined,
  signOut: vi.fn<() => void>(),
});

let timerSeq = 0;
/** One load of the site in one tab. Does not call init. */
const load = (w: World, tab: Tab, href: string): Page => {
  const events: string[] = [];
  const timers = new Map<number, Timer>();
  const wakes = new Set<() => void>();
  const page = { tab, url: new URL(href), events, goes: [] as URL[], timers, wakes, older: makeOlder(), seen: [] } as unknown as Page;
  const location = {
    get origin() { return page.url.origin; },
    get pathname() { return page.url.pathname; },
    get search() { return page.url.search; },
    get hash() { return page.url.hash; },
  };
  const redirect = createOauthRedirect({
    clientId: CLIENT_ID,
    storage: tab.session,
    location,
    replaceUrl: (u: string) => {
      events.push('replaceUrl');
      page.url = new URL(u, page.url);
    },
    go: (u: string) => {
      events.push('go');
      page.goes.push(new URL(u));
    },
    nowMs: () => w.now,
  });
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    events.push(`fetch ${new URL(input instanceof Request ? input.url : String(input)).pathname}`);
    return w.relay.handle(input, init);
  }) as typeof fetch;
  const client = createAuthClient({ baseUrl: RELAY, fetchImpl });
  page.osi = createOneSignIn({
    older: page.older,
    redirect,
    client,
    storage: w.local,
    nowMs: () => w.now,
    setTimer: (run: () => void, ms: number) => {
      const id = ++timerSeq;
      timers.set(id, { at: w.now + Math.max(0, ms), run });
      return id;
    },
    clearTimer: (h: unknown) => {
      timers.delete(h as number);
    },
    onWake: (run: () => void) => {
      wakes.add(run);
      return () => {
        wakes.delete(run);
      };
    },
    isOnline: () => w.online,
  });
  page.osi.onChange((s) => {
    page.seen.push(s);
  });
  w.pages.push(page);
  return page;
};

/** One turn of the event loop, so off-thread work (crypto.subtle for PKCE) can finish. Not a timer: no wall-clock
 *  time is waited for, and the fake clock does not move. */
const turn = (): Promise<void> =>
  new Promise<void>((resolve) => {
    (globalThis as unknown as { setImmediate(run: () => void): void }).setImmediate(resolve);
  });

// The real SHA-256 runs off-thread. It is counted (never replaced) so that a flush can wait until it is done.
let digestsInFlight = 0;
const realDigest = crypto.subtle.digest.bind(crypto.subtle);
vi.spyOn(crypto.subtle, 'digest').mockImplementation(((algorithm: AlgorithmIdentifier, data: BufferSource) => {
  digestsInFlight++;
  return realDigest(algorithm, data).finally(() => {
    digestsInFlight--;
  });
}) as typeof crypto.subtle.digest);

/** Lets every pending promise chain and every off-thread digest run. */
const flush = async (): Promise<void> => {
  for (let t = 0; t < 5000 && (t < 20 || digestsInFlight > 0); t++) {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await turn();
  }
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** The clock moves and due timers of every page run, in order. */
const advance = async (w: World, ms: number): Promise<void> => {
  const target = w.now + ms;
  for (;;) {
    let best: { page: Page; id: number; t: Timer } | null = null;
    for (const page of w.pages)
      for (const [id, t] of page.timers) if (t.at <= target && (!best || t.at < best.t.at)) best = { page, id, t };
    if (!best) break;
    w.now = Math.max(w.now, best.t.at);
    best.page.timers.delete(best.id);
    best.t.run();
    await flush();
  }
  w.now = target;
  await flush();
};

/** The laptop sleeps: the wall clock jumps, timers are held back by the same amount, nothing runs. */
const sleep = (w: World, ms: number): void => {
  w.now += ms;
  for (const page of w.pages) for (const t of page.timers.values()) t.at += ms;
};

const wake = async (page: Page): Promise<void> => {
  for (const run of [...page.wakes]) run();
  await flush();
};

const startInit = async (page: Page): Promise<void> => {
  await page.osi.init(CLIENT_ID);
  await flush();
};

// ---- the way through Google ------------------------------------------------------------------------------------

/** A page that has offered the button, the advocate pressed it, and the browser went to Google. */
const pressButton = async (w: World, tab: Tab, o: { drive: boolean; choose?: boolean; path?: string }): Promise<{ page: Page; to: URL }> => {
  const page = load(w, tab, `${ORIGIN}${o.path ?? '/'}`);
  await startInit(page);
  page.osi.begin(o.choose === undefined ? { drive: o.drive } : { drive: o.drive, choose: o.choose });
  await flush();
  const to = page.goes.at(-1);
  if (!to) throw new Error('the button did not leave the page');
  return { page, to };
};

const returnUrl = (to: URL, o: { code?: string; error?: string; state?: string | null; extra?: string; hash?: string } = {}): string => {
  const q = new URLSearchParams();
  if (o.extra) for (const [k, v] of new URLSearchParams(o.extra)) q.set(k, v);
  const state = o.state === undefined ? to.searchParams.get('state') : o.state;
  if (state !== null) q.set('state', state);
  if (o.error) q.set('error', o.error);
  else q.set('code', o.code ?? 'fake-code-1');
  q.set('scope', to.searchParams.get('scope') ?? '');
  return `${ORIGIN}/?${q.toString()}${o.hash ?? ''}`;
};

/** Button, Google, back with a code, relay answers: the second load is returned, init finished. */
const signIn = async (
  w: World,
  o: { drive?: boolean; reply?: Handler; tab?: Tab } = {},
): Promise<{ page: Page; tab: Tab; to: URL }> => {
  const tab = o.tab ?? newTab();
  const { to } = await pressButton(w, tab, { drive: o.drive ?? true });
  if (o.reply) w.relay.next(AUTH_CODE_PATH, o.reply);
  const page = load(w, tab, returnUrl(to));
  await startInit(page);
  return { page, tab, to };
};

const sha256url = async (text: string): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  let bin = '';
  for (const b of digest) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
};

const codeBodies = (w: World): { code: string; codeVerifier: string }[] =>
  w.relay.calls.filter((c) => c.path === AUTH_CODE_PATH).map((c) => JSON.parse(c.body) as { code: string; codeVerifier: string });

const signinValue = (w: World): unknown => {
  const raw = w.local.map.get(SIGNIN_KEY);
  return raw === undefined ? null : (JSON.parse(raw) as unknown);
};

const allGoes = (w: World): URL[] => w.pages.flatMap((p) => p.goes);

// ---- tests -------------------------------------------------------------------------------------------------------

describe('fake browser harness', () => {
  it('answers a relay call within one flush, without real timers', async () => {
    const w = newWorld();
    let got: unknown = null;
    void w.relay.handle(`${RELAY}${AUTH_CONFIG_PATH}`).then(async (r) => {
      got = await r.json();
    });
    await flush();
    expect(got).toEqual({ oneSignIn: true });
  });
});

describe('the way out to Google', () => {
  it('uses the code flow with S256 PKCE, a random state, the root address, offline access and no email', async () => {
    const w = newWorld();
    const a = await pressButton(w, newTab(), { drive: true, path: '/matters/7' });
    const b = await pressButton(w, newTab(), { drive: true });
    for (const to of [a.to, b.to]) {
      expect(`${to.origin}${to.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      const p = to.searchParams;
      expect(p.get('client_id')).toBe(CLIENT_ID);
      expect(p.get('redirect_uri')).toBe(`${ORIGIN}/`);
      expect(p.get('response_type')).toBe('code');
      expect(p.get('code_challenge_method')).toBe('S256');
      expect(p.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(p.get('access_type')).toBe('offline');
      expect(p.has('include_granted_scopes')).toBe(false);
      expect(p.has('prompt')).toBe(false); // a normal request carries no prompt
      expect((p.get('state') ?? '').length).toBeGreaterThanOrEqual(16);
      expect(to.href).not.toContain(EMAIL);
      expect(decodeURIComponent(to.href)).not.toContain(EMAIL);
      const scopes = (p.get('scope') ?? '').split(' ');
      expect(scopes).toEqual(expect.arrayContaining(['openid', DRIVE_APPDATA_SCOPE]));
    }
    expect(a.to.searchParams.get('state')).not.toBe(b.to.searchParams.get('state'));
    expect(a.to.searchParams.get('code_challenge')).not.toBe(b.to.searchParams.get('code_challenge'));
  });

  it('Save on this device only asks for the sign-in and nothing else', async () => {
    const w = newWorld();
    const { to } = await pressButton(w, newTab(), { drive: false });
    const scopes = (to.searchParams.get('scope') ?? '').split(' ');
    expect(scopes).toContain('openid');
    expect(scopes.some((s) => s.includes('drive'))).toBe(false);
  });

  it('Use another account asks for the account list', async () => {
    const w = newWorld();
    const { to } = await pressButton(w, newTab(), { drive: true, choose: true });
    expect(to.searchParams.get('prompt')).toBe('select_account');
  });

  it('keeps the verifier out of the address and sends the one that matches the challenge', async () => {
    const w = newWorld();
    const { to } = await signIn(w);
    const [body] = codeBodies(w);
    expect(body).toBeDefined();
    if (!body) return;
    expect(body.codeVerifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(await sha256url(body.codeVerifier)).toBe(to.searchParams.get('code_challenge'));
    expect(to.href).not.toContain(body.codeVerifier);
    expect(Object.keys(body).sort()).toEqual(['code', 'codeVerifier']);
    expect(body.code).toBe('fake-code-1');
  });
});

describe('a good return', () => {
  it('cleans the address before anything else, keeps the rest, signs in and leaves no secret behind', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const idToken = fakeIdToken(SUB, w.now + HOUR);
    w.relay.next(AUTH_CODE_PATH, () => json(200, answer({ idToken, accessToken: 'fake-drive-1' })));
    const page = load(w, tab, returnUrl(to, { code: 'fake-code-1', extra: 'lang=hi', hash: '#draft-7' }));
    const state = to.searchParams.get('state') ?? '';
    await startInit(page);

    // address: cleaned first, other parameters and the hash kept
    const firstFetch = page.events.findIndex((e) => e.startsWith('fetch '));
    expect(page.events.indexOf('replaceUrl')).toBeGreaterThanOrEqual(0);
    expect(page.events.indexOf('replaceUrl')).toBeLessThan(firstFetch);
    for (const k of ['code', 'state', 'scope', 'error']) expect(page.url.searchParams.has(k)).toBe(false);
    expect(page.url.searchParams.get('lang')).toBe('hi');
    expect(page.url.hash).toBe('#draft-7');
    expect(page.url.pathname).toBe('/');

    // signed in, as the right person, with Drive
    expect(page.osi.mode()).toBe('redirect');
    expect(page.osi.current()).toMatchObject({ idToken, sub: SUB, email: EMAIL });
    expect(page.osi.driveGranted()).toBe(true);
    await expect(page.osi.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
    expect(page.osi.notice()).toBeNull();
    expect(page.goes).toHaveLength(0);

    // storage: {sub, drive} and nothing else, no secret anywhere, no secret in the address
    const value = signinValue(w) as Record<string, unknown>;
    expect(Object.keys(value).sort()).toEqual(['drive', 'sub']);
    expect(value.sub).toBe(SUB);
    expect(typeof value.drive).toBe('boolean');
    const verifier = codeBodies(w)[0]?.codeVerifier ?? 'missing-verifier';
    const secrets = [idToken, ...idToken.split('.').slice(1), 'fake-drive-1', 'fake-code-1', verifier, EMAIL, state];
    const stored = `${w.local.dump()}\n${tab.session.dump()}`;
    const address = decodeURIComponent(page.url.href);
    for (const s of secrets) {
      expect(stored).not.toContain(s);
      expect(address).not.toContain(s);
    }
  });

  it('says Drive is not granted when Google did not grant it', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { reply: () => json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR), drive: 'off' })) });
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.driveGranted()).toBe(false);
  });
});

describe('forged, old, repeated and foreign returns', () => {
  const expectMismatch = (w: World, page: Page): void => {
    expect(page.osi.notice()).toBe('mismatch');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.current()).toBeNull();
    for (const k of ['code', 'state', 'scope', 'error']) expect(page.url.searchParams.has(k)).toBe(false);
    expect(page.goes).toHaveLength(0);
  };

  it('a forged link with a code and a state never started here goes nowhere, even for a known advocate', async () => {
    const w = newWorld();
    w.local.setItem(SIGNIN_KEY, JSON.stringify({ sub: SUB, drive: true }));
    const page = load(w, newTab(), `${ORIGIN}/?code=fake-attacker-code&state=fake-attacker-state&scope=openid`);
    await startInit(page);
    expectMismatch(w, page);
  });

  it('a state that is not the one this tab started is a mismatch, and the code is not sent', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to, { state: 'fake-attacker-state' }));
    await startInit(page);
    expectMismatch(w, page);
  });

  it('a code without any state is a mismatch', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to, { state: null }));
    await startInit(page);
    expectMismatch(w, page);
  });

  it('a return after more than 10 minutes is a mismatch', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.now += 10 * MIN + SEC;
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expectMismatch(w, page);
  });

  it('a return within 10 minutes is still good', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.now += 9 * MIN;
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    expect(page.osi.current()?.sub).toBe(SUB);
  });

  it('the same return loaded again (back button, history, a shared link) sends the code only once', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const href = returnUrl(to);
    await startInit(load(w, tab, href));
    const again = load(w, tab, href);
    await startInit(again);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    expect(again.osi.notice()).toBe('mismatch');
    expect(again.goes).toHaveLength(0);
  });

  it('a return in a tab that did not start it is a mismatch, though both tabs share localStorage', async () => {
    const w = newWorld();
    const { to } = await pressButton(w, newTab(), { drive: true });
    const page = load(w, newTab(), returnUrl(to));
    await startInit(page);
    expectMismatch(w, page);
  });

  it('Google saying no to our own request is refused: no relay call, no new redirect, address cleaned', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to, { error: 'access_denied' }));
    await startInit(page);
    expect(page.osi.notice()).toBe('refused');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
    expect(page.url.searchParams.has('error')).toBe(false);
    expect(page.url.searchParams.has('state')).toBe(false);
  });

  it('an error with a forged state is a mismatch, not refused', async () => {
    const w = newWorld();
    const page = load(w, newTab(), `${ORIGIN}/?error=access_denied&state=fake-attacker-state`);
    await startInit(page);
    expectMismatch(w, page);
  });
});

describe('redirects by themselves: one per load at most, and never a loop', () => {
  const known = (w: World): void => w.local.setItem(SIGNIN_KEY, JSON.stringify({ sub: SUB, drive: true }));

  it('a known advocate on a plain load gets exactly one silent try, hinted by sub and never by email', async () => {
    const w = newWorld();
    known(w);
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.goes).toHaveLength(1);
    const to = page.goes[0];
    expect(to?.searchParams.get('prompt')).toBe('none');
    expect(to?.searchParams.get('login_hint')).toBe(SUB);
    expect(decodeURIComponent(to?.href ?? '')).not.toContain(EMAIL);
  });

  it('no silent try for a stranger', async () => {
    const w = newWorld();
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.goes).toHaveLength(0);
    expect(page.osi.mode()).toBe('redirect');
  });

  it('a silent try that comes back quiet is not repeated and shows no error', async () => {
    const w = newWorld();
    known(w);
    const tab = newTab();
    const first = load(w, tab, `${ORIGIN}/`);
    await startInit(first);
    const to = first.goes[0];
    expect(to).toBeDefined();
    if (!to) return;
    for (const error of ['interaction_required', 'login_required', 'consent_required']) {
      const back = load(w, tab, returnUrl(to, { error }));
      await startInit(back);
      expect(back.goes).toHaveLength(0);
      expect(back.osi.notice()).toBeNull();
      expect(back.osi.current()).toBeNull();
      expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
      break; // the stored request is gone after the first return; the others are covered by mismatch tests
    }
  });

  const replies: [string, Handler, 'consent' | 'none'][] = [
    ['signed in, nothing more needed', () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR) })), 'none'],
    ['signed in, consent needed', () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR), needsConsent: true })), 'consent'],
    ['not approved (403)', () => relayError(403, 'not_allowed'), 'none'],
    ['origin refused (403)', () => relayError(403, 'origin_not_allowed'), 'none'],
    ['bad request (400)', () => relayError(400, 'bad_request'), 'none'],
    ['unauthenticated (401)', () => relayError(401, 'unauthenticated'), 'none'],
    ['Google down (503)', () => relayError(503, 'upstream_unavailable'), 'none'],
    ['relay broken (500, not JSON)', () => new Response('<html>oops</html>', { status: 500 }), 'none'],
    ['200 with an unreadable body', () => new Response('not json', { status: 200 }), 'none'],
    ['200 with a body of the wrong shape', () => json(200, { hello: 'there' }), 'none'],
    ['no answer at all', () => 'network', 'none'],
  ];

  for (const kind of ['silent', 'normal'] as const) {
    for (const [name, reply, expected] of replies) {
      it(`a ${kind} request answered "${name}" leaves the page ${expected === 'consent' ? 'once, for consent' : 'not at all'}`, async () => {
        const w = newWorld();
        const tab = newTab();
        let to: URL | undefined;
        if (kind === 'silent') {
          known(w);
          const first = load(w, tab, `${ORIGIN}/`);
          await startInit(first);
          to = first.goes[0];
        } else {
          to = (await pressButton(w, tab, { drive: true })).to;
        }
        expect(to).toBeDefined();
        if (!to) return;
        w.relay.next(AUTH_CODE_PATH, reply);
        const back = load(w, tab, returnUrl(to));
        await startInit(back);
        if (expected === 'consent') {
          expect(back.goes).toHaveLength(1);
          expect(back.goes[0]?.searchParams.get('prompt')).toBe('consent');
        } else {
          expect(back.goes).toHaveLength(0);
        }
        // and nothing more happens later on this load
        await wake(back);
        await advance(w, 2 * HOUR);
        expect(back.goes.length).toBeLessThanOrEqual(1);
      });
    }
  }

  it('not approved and unavailable say so', async () => {
    const w = newWorld();
    const a = await signIn(w, { reply: () => relayError(403, 'not_allowed') });
    expect(a.page.osi.notice()).toBe('not_allowed');
    expect(a.page.osi.current()).toBeNull();
    expect(signinValue(w)).toBeNull();
    const b = await signIn(w, { reply: () => relayError(503, 'upstream_unavailable') });
    expect(b.page.osi.notice()).toBe('unavailable');
    expect(b.page.osi.current()).toBeNull();
  });

  it('a consent request answered with needsConsent again does not start another redirect', async () => {
    const w = newWorld();
    known(w);
    const tab = newTab();
    const first = load(w, tab, `${ORIGIN}/`);
    await startInit(first);
    let to = first.goes[0];
    // silent → needsConsent → consent → needsConsent again: the chain must stop.
    const needs = () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR), needsConsent: true }));
    for (let hop = 0; hop < 4 && to; hop++) {
      w.relay.next(AUTH_CODE_PATH, needs);
      const back = load(w, tab, returnUrl(to, { code: `fake-code-${hop + 1}` }));
      await startInit(back);
      expect(back.goes.length).toBeLessThanOrEqual(1);
      to = back.goes[0];
    }
    const prompts = allGoes(w).map((u) => u.searchParams.get('prompt'));
    expect(prompts).toEqual(['none', 'consent']);
  });

  it('a relay that does not answer /config is not the older button: no redirect, the service is unreachable', async () => {
    const w = newWorld();
    known(w);
    w.relay.set(AUTH_CONFIG_PATH, () => 'network');
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.osi.mode()).not.toBe('button');
    expect(page.older.init).not.toHaveBeenCalled();
    expect(page.osi.notice()).toBe('unavailable');
    expect(page.goes).toHaveLength(0);
  });

  it('a relay answering /config with 500 is not the older button either', async () => {
    const w = newWorld();
    w.relay.set(AUTH_CONFIG_PATH, () => new Response('down', { status: 500 }));
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.osi.mode()).not.toBe('button');
    expect(page.older.init).not.toHaveBeenCalled();
  });

  it('only a clear oneSignIn false chooses the older button, and then nothing leaves the page', async () => {
    const w = newWorld();
    known(w);
    w.relay.set(AUTH_CONFIG_PATH, () => json(200, { oneSignIn: false }));
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.osi.mode()).toBe('button');
    expect(page.older.init).toHaveBeenCalledWith(CLIENT_ID);
    expect(page.osi.driveGranted()).toBe(false);
    expect(page.goes).toHaveLength(0);
  });

  it('an offline start does not redirect, not even when the connection comes back later', async () => {
    const w = newWorld();
    known(w);
    w.online = false;
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.goes).toHaveLength(0);
    expect(page.osi.mode()).not.toBe('button');
    // The advocate opens a draft and works; then the connection returns. Leaving now could lose the draft.
    w.online = true;
    await wake(page);
    await advance(w, 30 * MIN);
    await wake(page);
    expect(page.goes).toHaveLength(0);
  });

  it('a damaged arzi.signin does not break the load', async () => {
    const w = newWorld();
    w.local.setItem(SIGNIN_KEY, '{not json');
    const page = load(w, newTab(), `${ORIGIN}/`);
    await expect(page.osi.init(CLIENT_ID)).resolves.toBeUndefined();
    expect(page.goes.length).toBeLessThanOrEqual(1);
  });
});

describe('renewal of the ID token', () => {
  it('runs 5 minutes before the end, once, and the new token is in hand', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const fresh = fakeIdToken(SUB, T0 + 55 * MIN + HOUR);
    w.relay.next(AUTH_RENEW_PATH, () => json(200, answer({ idToken: fresh, accessToken: 'fake-drive-2' })));
    await advance(w, 55 * MIN - 10 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await advance(w, 10 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).toBe(fresh);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.goes).toHaveLength(0);
  });

  it('a failed renewal is tried after 30 s, then 60 s, then every 2 minutes until the token ends, and nothing else', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    // the relay renew route answers 503 by default
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    await advance(w, 29 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    await advance(w, 1 * SEC); // 55:30
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(2);
    await advance(w, 59 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(2);
    await advance(w, 1 * SEC); // 56:30
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(3);
    await advance(w, 2 * MIN); // 58:30
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(4);
    await advance(w, 2 * HOUR); // 60:30 is past the end
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(4);
    // never a pop-up, a redirect or a sign-out by itself
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
    expect(signinValue(w)).toEqual(expect.objectContaining({ sub: SUB }));
  });

  it('a renewal Google refused is not hammered: the session in hand runs to its end', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current()?.idToken;
    w.relay.set(AUTH_RENEW_PATH, () => json(200, answer({ idToken: null, drive: 'off', needsConsent: true })));
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).toBe(first);
    await advance(w, 4 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).toBe(first);
    expect(page.goes).toHaveLength(0);
    expect(signinValue(w)).toEqual(expect.objectContaining({ sub: SUB }));
  });

  it('a laptop that slept to 2 minutes before the end renews straight away on wake', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const fresh = fakeIdToken(SUB, T0 + 58 * MIN + HOUR);
    w.relay.next(AUTH_RENEW_PATH, () => json(200, answer({ idToken: fresh })));
    sleep(w, 58 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).toBe(fresh);
  });

  it('a laptop that slept past the end does not redirect, sign out or retry without end', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(401, 'unauthenticated'));
    sleep(w, 9 * HOUR);
    await wake(page);
    await advance(w, 30 * MIN);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBeLessThanOrEqual(2);
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
    expect(signinValue(w)).toEqual(expect.objectContaining({ sub: SUB }));
  });

  it('two wake events at once start one renewal', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    sleep(w, 57 * MIN);
    for (const run of [...page.wakes]) run();
    for (const run of [...page.wakes]) run();
    await flush();
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    const fresh = fakeIdToken(SUB, w.now + HOUR);
    gate.resolve(json(200, answer({ idToken: fresh })));
    await flush();
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).toBe(fresh);
  });

  it('a timer and a wake at the same moment start one renewal', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    gate.resolve(json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR) })));
    await flush();
  });

  it('a renewal that answers for another account is dropped, its Drive token too', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const mine = page.osi.current()?.idToken;
    w.relay.next(AUTH_RENEW_PATH, () =>
      json(200, answer({ idToken: fakeIdToken(OTHER_SUB, world().now + HOUR), accessToken: 'fake-drive-other' })),
    );
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.current()?.idToken).toBe(mine);
    expect(page.seen.every((s) => s === null || s.sub === SUB)).toBe(true);
    expect(signinValue(w)).toEqual(expect.objectContaining({ sub: SUB }));
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    const token = await page.osi.driveTokens().getAccessToken().catch(() => 'rejected');
    expect(token).not.toBe('fake-drive-other');
  });

  it('sign-out while a renewal is on its way: the late answer is dropped and nothing renews again', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    page.osi.signOut();
    const afterSignOut = page.seen.length;
    gate.resolve(json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR), accessToken: 'fake-drive-late' })));
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(page.seen.slice(afterSignOut).every((s) => s === null)).toBe(true);
    expect(signinValue(w)).toBeNull();
    await expect(page.osi.driveTokens().getAccessToken()).rejects.toBeDefined();
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.goes).toHaveLength(0);
  });

  it('sign-out while the code exchange is on its way: the late answer signs nobody in', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const gate = deferred<Response>();
    w.relay.next(AUTH_CODE_PATH, () => gate.promise);
    const page = load(w, tab, returnUrl(to));
    const done = page.osi.init(CLIENT_ID);
    await flush();
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    page.osi.signOut();
    const afterSignOut = page.seen.length;
    gate.resolve(json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR), accessToken: 'fake-drive-late' })));
    await done;
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(page.seen.slice(afterSignOut).every((s) => s === null)).toBe(true);
    expect(signinValue(w)).toBeNull();
    expect(page.osi.driveGranted()).toBe(false);
    await expect(page.osi.driveTokens().getAccessToken()).rejects.toBeDefined();
    await advance(w, 2 * HOUR);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
  });
});

describe('the Drive token', () => {
  it('gives the token in hand until a minute before its end, then callers together share one renewal', async () => {
    const w = newWorld();
    const { page } = await signIn(w, {
      reply: () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR), accessToken: 'fake-drive-1', expiresInSeconds: 1800 })),
    });
    await advance(w, 28 * MIN);
    await expect(page.osi.driveTokens().getAccessToken()).resolves.toBe('fake-drive-1');
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await advance(w, 1 * MIN + 30 * SEC); // 29:30, inside the last minute
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    const a = page.osi.driveTokens().getAccessToken();
    const b = page.osi.driveTokens().getAccessToken();
    await flush();
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    gate.resolve(json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR), accessToken: 'fake-drive-2' })));
    await expect(a).resolves.toBe('fake-drive-2');
    await expect(b).resolves.toBe('fake-drive-2');
  });

  it('rejects after sign-out, and an answer still on its way is dropped', async () => {
    const w = newWorld();
    const { page } = await signIn(w, {
      reply: () => json(200, answer({ idToken: fakeIdToken(SUB, world().now + HOUR), expiresInSeconds: 120 })),
    });
    await advance(w, 90 * SEC);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    const pending = page.osi.driveTokens().getAccessToken();
    const settled = pending.then(
      (v) => ({ ok: true as const, v }),
      () => ({ ok: false as const }),
    );
    await flush();
    page.osi.signOut();
    gate.resolve(json(200, answer({ idToken: fakeIdToken(SUB, w.now + HOUR), accessToken: 'fake-drive-late' })));
    await flush();
    expect(await settled).toEqual({ ok: false });
    await expect(page.osi.driveTokens().getAccessToken()).rejects.toBeDefined();
  });
});

describe('storage that throws', () => {
  it('sessionStorage that refuses to store: a return can never reach the relay unchecked', async () => {
    const w = newWorld();
    const tab = newTab();
    tab.session.failSet = true;
    const page = load(w, tab, `${ORIGIN}/`);
    await startInit(page);
    expect(() => page.osi.begin({ drive: true })).not.toThrow();
    await flush();
    const to = page.goes[0];
    if (to) {
      const back = load(w, tab, returnUrl(to));
      await startInit(back);
      expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
      expect(back.osi.current()).toBeNull();
    }
  });

  it('sessionStorage that refuses to be read: the return is a mismatch, the address is still cleaned', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    tab.session.failGet = true;
    tab.session.failRemove = true;
    const page = load(w, tab, returnUrl(to));
    await expect(page.osi.init(CLIENT_ID)).resolves.toBeUndefined();
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.notice()).toBe('mismatch');
    expect(page.url.searchParams.has('code')).toBe(false);
  });

  it('localStorage that throws does not stop a sign-in and does not redirect', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.local.failGet = true;
    w.local.failSet = true;
    w.local.failRemove = true;
    const page = load(w, tab, returnUrl(to));
    await expect(page.osi.init(CLIENT_ID)).resolves.toBeUndefined();
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.goes).toHaveLength(0);
    // sign-out still clears memory when storage refuses
    expect(() => page.osi.signOut()).not.toThrow();
    expect(page.osi.current()).toBeNull();
  });

  it('localStorage that throws on a plain load: no throw, no redirect', async () => {
    const w = newWorld();
    w.local.failGet = true;
    const page = load(w, newTab(), `${ORIGIN}/`);
    await expect(page.osi.init(CLIENT_ID)).resolves.toBeUndefined();
    expect(page.goes).toHaveLength(0);
  });
});

describe('sign-out and disconnect', () => {
  it('sign-out clears memory and arzi.signin, withdraws nothing, and the next load is quiet', async () => {
    const w = newWorld();
    const { page, tab } = await signIn(w);
    page.osi.signOut();
    expect(page.osi.current()).toBeNull();
    expect(page.osi.driveGranted()).toBe(false);
    expect(signinValue(w)).toBeNull();
    expect(w.relay.count(AUTH_DISCONNECT_PATH)).toBe(0);
    const next = load(w, tab, `${ORIGIN}/`);
    await startInit(next);
    expect(next.goes).toHaveLength(0);
  });

  it('disconnect is true only when the relay confirmed it', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    await expect(page.osi.disconnectDrive()).resolves.toBe(true);
    expect(w.relay.count(AUTH_DISCONNECT_PATH)).toBe(1);
    w.relay.set(AUTH_DISCONNECT_PATH, () => relayError(503, 'upstream_unavailable'));
    await expect(page.osi.disconnectDrive()).resolves.toBe(false);
    w.relay.set(AUTH_DISCONNECT_PATH, () => 'network');
    await expect(page.osi.disconnectDrive()).resolves.toBe(false);
    expect(page.goes).toHaveLength(0);
  });
});
