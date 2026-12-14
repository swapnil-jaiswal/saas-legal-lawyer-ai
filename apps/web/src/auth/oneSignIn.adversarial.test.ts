// Hostile tests for one sign-in, site side (docs/ONE_SIGN_IN.md, second version).
//
// The real createOauthRedirect, createAuthClient and createOneSignIn run together over ONE fake browser: an address
// bar, a sessionStorage per tab, a localStorage shared by the tabs, a wall clock, timers that a sleeping laptop or a
// hidden tab holds back, a wake signal and an online flag. The relay is a fake fetch that issues renewal keys and
// checks them like the real one. Nothing here reads internals: every check goes through the public signatures of
// apps/web/src/contractAuth.ts and through what the fake browser saw (navigations, address changes, storage
// contents, relay calls, console output). Storage keys are never guessed: storage is scanned as a whole, except
// 'arzi.signin', which the contract names.
//
// Two rules of the doc shape the harness. init() rejects when /config does not answer, and init() stays pending while
// a redirect by itself is leaving the page. So init is never awaited: startInit() records how it settled, and the
// tests watch go() for a departure.
//
// After every test, every secret the fakes handed out (ID tokens, Drive tokens, renewal keys, codes, verifiers, the
// email) is looked for in both storages, in every address the page showed or left for, in every relay address and in
// every body or header where it does not belong, in the console and in every error text.
//
// Every value is invented. No network, no real timers (time moves only through the fake clock), nothing is logged.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_CODE_PATH,
  AUTH_CONFIG_PATH,
  AUTH_DISCONNECT_PATH,
  AUTH_RENEW_PATH,
  AUTH_SIGN_OUT_PATH,
  DRIVE_APPDATA_SCOPE,
  RENEWAL_LIFETIME_MS,
} from '@arzi/core/apiAuth';
import type { AuthCodeAnswer, AuthRenewAnswer } from '@arzi/core/apiAuth';
import type { GoogleAuth, GoogleSession } from '../contract';
import type { OneSignIn, SignInNotice } from '../contractAuth';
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
const GOOGLE_ISS = 'https://accounts.google.com';
const T0 = Date.UTC(2026, 11, 14, 4, 30, 0); // a round second
const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const RETURN_PARAMS = [
  'code',
  'state',
  'scope',
  'error',
  'error_description',
  'error_subtype',
  'error_uri',
  'iss',
  'authuser',
  'hd',
  'prompt',
  'session_state',
];
const QUIET_ERRORS = ['interaction_required', 'login_required', 'consent_required', 'account_selection_required'];

// ---- fake browser state ------------------------------------------------------------------------------------------

interface Snap { needs: boolean; drive: boolean; notice: SignInNotice; current: GoogleSession | null }
interface Timer { at: number; run(): void }
interface FakeOlder extends GoogleAuth {
  init: ReturnType<typeof vi.fn<(clientId: string) => Promise<void>>>;
  signOut: ReturnType<typeof vi.fn<() => void>>;
  current: ReturnType<typeof vi.fn<() => GoogleSession | null>>;
}
interface Tab { session: FakeStorage }
interface Page {
  name: string;
  reloads: number;
  tab: Tab;
  url: URL;
  addresses: string[]; // every address replaceUrl wrote
  events: string[];
  goes: URL[];
  timers: Map<number, Timer>;
  /** A hidden tab: every timer of this page runs this much later than asked. */
  lag: number;
  wakes: Set<() => void>;
  older: FakeOlder;
  osi: OneSignIn;
  seen: (GoogleSession | null)[];
  snaps: Snap[];
  initState: 'not started' | 'pending' | 'resolved' | 'rejected';
  initError: unknown;
}
interface World {
  now: number;
  online: boolean;
  local: FakeStorage;
  relay: FakeRelay;
  pages: Page[];
  tabs: Tab[];
  /** Every secret the fakes handed out or the site sent. */
  secrets: Set<string>;
  /** Every error text the site produced (rejections of init and of getAccessToken). */
  errorTexts: string[];
}

let current: World | null = null;
const world = (): World => {
  if (!current) throw new Error('no world');
  return current;
};

// ---- fake ID token (built at runtime, signature is a placeholder) ------------------------------------------------

const b64url = (o: unknown): string =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let seq = 0;
const fakeIdToken = (sub: string, expMs: number): string => {
  const n = ++seq;
  const token = [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({
      iss: GOOGLE_ISS,
      aud: CLIENT_ID,
      sub,
      email: EMAIL,
      email_verified: true,
      iat: Math.floor((expMs - HOUR) / 1000),
      exp: Math.floor(expMs / 1000),
      n,
    }),
    `fake-signature-${n}`,
  ].join('.');
  const w = current;
  if (w) for (const part of [token, ...token.split('.').slice(1)]) w.secrets.add(part);
  return token;
};

const fakeDriveToken = (): string => {
  const t = `fake-drive-${++seq}`;
  current?.secrets.add(t);
  return t;
};

/** 43 characters of base64url, like the relay's key, clearly invented. */
const fakeRenewKey = (): string => {
  const k = `fakeRenewKey${++seq}`.padEnd(43, 'x');
  current?.secrets.add(k);
  return k;
};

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
  /** Private mode of some browsers: every write is accepted and nothing is kept. */
  keepsNothing = false;
  getItem(key: string): string | null {
    if (this.failGet) throw new DOMException('The operation is insecure.', 'SecurityError');
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    if (this.keepsNothing) return;
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    if (this.failRemove) throw new DOMException('The operation is insecure.', 'SecurityError');
    this.map.delete(key);
  }
  dump(): string {
    return [...this.map].map(([k, v]) => `${k}=${v}`).join('\n');
  }
}

// ---- fake relay ----------------------------------------------------------------------------------------------------

interface RelayCall {
  page: string;
  path: string;
  url: string;
  method: string;
  body: string;
  auth: string | null;
  keepalive: boolean;
  at: number;
}
type Reply = Response | Promise<Response> | 'network';
type Handler = (call: RelayCall) => Reply;
interface Issued { sub: string; endsAt: number; drive: boolean }

interface Deferred<T> { promise: Promise<T>; resolve(v: T): void }
const deferred = <T>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const bodyOf = (call: RelayCall): Record<string, unknown> => {
  try {
    const v = JSON.parse(call.body) as unknown;
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

class FakeRelay {
  readonly calls: RelayCall[] = [];
  readonly once = new Map<string, Handler[]>();
  /** Renewal keys handed out by /code, as the relay stores their hashes. */
  readonly issued = new Map<string, Issued>();
  readonly always = new Map<string, Handler>([
    [AUTH_CONFIG_PATH, () => json(200, { oneSignIn: true })],
    [AUTH_CODE_PATH, (c) => json(200, this.codeAnswer({ chose: bodyOf(c)['drive'] === true }))],
    [AUTH_RENEW_PATH, (c) => this.renewByKey(c)],
    [AUTH_SIGN_OUT_PATH, (c) => {
      const key = bodyOf(c)['renewKey'];
      if (typeof key === 'string') this.issued.delete(key);
      return json(200, { signedOut: true });
    }],
    [AUTH_DISCONNECT_PATH, () => json(200, { disconnected: true })],
  ]);

  /** An answer of /code. A renewal key is issued unless renewKey is null. */
  codeAnswer(o: {
    sub?: string;
    chose?: boolean;
    granted?: boolean;
    renewKey?: string | null;
    needsConsent?: boolean;
    expiresInSeconds?: number;
  } = {}): AuthCodeAnswer {
    const w = world();
    const sub = o.sub ?? SUB;
    const chose = o.chose ?? true;
    const granted = (o.granted ?? true) && chose;
    const renewKey = o.renewKey === undefined ? fakeRenewKey() : o.renewKey;
    if (renewKey !== null) this.issued.set(renewKey, { sub, endsAt: w.now + RENEWAL_LIFETIME_MS, drive: chose });
    return {
      idToken: fakeIdToken(sub, w.now + HOUR),
      drive: granted
        ? { state: 'granted', accessToken: fakeDriveToken(), expiresInSeconds: o.expiresInSeconds ?? 3600 }
        : { state: 'off' },
      renewKey,
      needsConsent: o.needsConsent ?? false,
    };
  }

  renewAnswer(o: { sub?: string; granted?: boolean; expiresInSeconds?: number } = {}): AuthRenewAnswer {
    const w = world();
    return {
      idToken: fakeIdToken(o.sub ?? SUB, w.now + HOUR),
      drive:
        (o.granted ?? true)
          ? { state: 'granted', accessToken: fakeDriveToken(), expiresInSeconds: o.expiresInSeconds ?? 3600 }
          : { state: 'off' },
    };
  }

  /** What the relay does: the key must be a stored, unended session of that account. */
  renewByKey(call: RelayCall): Response {
    const b = bodyOf(call);
    const found = typeof b['renewKey'] === 'string' ? this.issued.get(b['renewKey']) : undefined;
    if (!found || found.sub !== b['sub'] || world().now >= found.endsAt) return relayError(401, 'unauthenticated');
    return json(200, this.renewAnswer({ sub: found.sub, granted: found.drive }));
  }

  /** The next call to `path` gets this reply; later calls fall back to `always`. */
  next(path: string, h: Handler): void {
    const list = this.once.get(path) ?? [];
    list.push(h);
    this.once.set(path, list);
  }
  set(path: string, h: Handler): void {
    this.always.set(path, h);
  }
  count(path: string, page?: Page): number {
    return this.calls.filter((c) => c.path === path && (!page || c.page === page.name)).length;
  }
  bodies(path: string): Record<string, unknown>[] {
    return this.calls.filter((c) => c.path === path).map(bodyOf);
  }
  async handle(page: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const w = world();
    const isReq = typeof Request !== 'undefined' && input instanceof Request;
    const url = new URL(isReq ? (input as Request).url : String(input));
    const method = (init?.method ?? (isReq ? (input as Request).method : 'GET')).toUpperCase();
    const headers = new Headers(init?.headers ?? (isReq ? (input as Request).headers : undefined));
    let body = '';
    if (typeof init?.body === 'string') body = init.body;
    else if (isReq) body = await (input as Request).clone().text();
    const keepalive = init?.keepalive === true || (isReq && (input as Request).keepalive === true);
    const call: RelayCall = {
      page,
      path: url.pathname,
      url: url.href,
      method,
      body,
      auth: headers.get('authorization'),
      keepalive,
      at: w.now,
    };
    this.calls.push(call);
    if (call.path === AUTH_CODE_PATH) {
      const b = bodyOf(call);
      for (const k of ['code', 'codeVerifier']) if (typeof b[k] === 'string') w.secrets.add(b[k]);
    }
    if (!w.online) throw new TypeError('Failed to fetch');
    const queued = this.once.get(call.path);
    const h = queued && queued.length > 0 ? queued.shift() : this.always.get(call.path);
    if (!h) return relayError(404, 'not_found');
    const reply = await h(call);
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return reply;
  }
}

// ---- the fake browser ----------------------------------------------------------------------------------------------

const newWorld = (): World => {
  const w = {
    now: T0,
    online: true,
    local: new FakeStorage(),
    pages: [],
    tabs: [],
    secrets: new Set<string>([EMAIL]),
    errorTexts: [],
  } as unknown as World;
  current = w;
  w.relay = new FakeRelay();
  return w;
};

const newTab = (): Tab => {
  const tab = { session: new FakeStorage() };
  world().tabs.push(tab);
  return tab;
};

const makeOlder = (): FakeOlder => ({
  init: vi.fn<(clientId: string) => Promise<void>>(async () => undefined),
  renderButton: vi.fn(),
  current: vi.fn<() => GoogleSession | null>(() => null),
  onChange: () => () => undefined,
  signOut: vi.fn<() => void>(),
});

const snap = (osi: OneSignIn): Snap => ({
  needs: osi.needsSignIn(),
  drive: osi.driveGranted(),
  notice: osi.notice(),
  current: osi.current(),
});

let timerSeq = 0;
let pageSeq = 0;
/** One load of the site in one tab. Does not call init. */
const load = (w: World, tab: Tab, href: string, o: { lag?: number } = {}): Page => {
  const page = {
    name: `page-${++pageSeq}`,
    reloads: 0,
    tab,
    url: new URL(href),
    addresses: [],
    events: [],
    goes: [],
    timers: new Map<number, Timer>(),
    lag: o.lag ?? 0,
    wakes: new Set<() => void>(),
    older: makeOlder(),
    seen: [],
    snaps: [],
    initState: 'not started',
    initError: null,
  } as unknown as Page;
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
      page.events.push('replaceUrl');
      page.url = new URL(u, page.url);
      page.addresses.push(page.url.href);
    },
    go: (u: string) => {
      page.events.push('go');
      page.goes.push(new URL(u));
    },
    nowMs: () => w.now,
  });
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    page.events.push(`fetch ${new URL(input instanceof Request ? input.url : String(input)).pathname}`);
    return w.relay.handle(page.name, input, init);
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
      page.timers.set(id, { at: w.now + Math.max(0, ms) + page.lag, run });
      return id;
    },
    clearTimer: (h: unknown) => {
      page.timers.delete(h as number);
    },
    onWake: (run: () => void) => {
      page.wakes.add(run);
      return () => {
        page.wakes.delete(run);
      };
    },
    isOnline: () => w.online,
    reload: () => {
      page.reloads += 1;
      page.events.push('reload');
    },
    newBrowserId: () => 'browserId-' + 'x'.repeat(20),
  });
  page.osi.onChange((s) => {
    page.seen.push(s);
  });
  page.osi.onState(() => {
    const s = snap(page.osi);
    page.snaps.push(s);
    page.events.push(`state needs=${String(s.needs)} drive=${String(s.drive)} notice=${String(s.notice)}`);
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
  for (let t = 0; t < 5000 && (t < 12 || digestsInFlight > 0); t++) {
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

/** The laptop sleeps: the wall clock jumps, timers are held back by the same amount, nothing runs, no wake yet. */
const sleep = (w: World, ms: number): void => {
  w.now += ms;
  for (const page of w.pages) for (const t of page.timers.values()) t.at += ms;
};

const wake = async (page: Page): Promise<void> => {
  for (const run of [...page.wakes]) run();
  await flush();
};

/** Starts init WITHOUT awaiting it: it may reject (/config) or stay pending (a redirect by itself is leaving). */
const startInit = async (page: Page): Promise<void> => {
  page.initState = 'pending';
  page.osi.init(CLIENT_ID).then(
    () => {
      page.initState = 'resolved';
      page.events.push('init resolved');
    },
    (e: unknown) => {
      page.initState = 'rejected';
      page.initError = e;
      world().errorTexts.push(e instanceof Error ? `${e.name} ${e.message} ${String(e.stack)}` : String(e));
      page.events.push('init rejected');
    },
  );
  await flush();
};

/** getAccessToken, settled, with any error text kept for the leak scan. */
const accessToken = async (page: Page): Promise<{ ok: true; v: string } | { ok: false }> => {
  try {
    const v = await page.osi.driveTokens().getAccessToken();
    return { ok: true, v };
  } catch (e) {
    world().errorTexts.push(e instanceof Error ? `${e.name} ${e.message}` : String(e));
    return { ok: false };
  }
};

// ---- the way through Google ------------------------------------------------------------------------------------

/** A page that has offered the button, the advocate pressed it, and the browser went to Google. */
const pressButton = async (
  w: World,
  tab: Tab,
  o: { drive: boolean; choose?: boolean; path?: string },
): Promise<{ page: Page; to: URL }> => {
  const page = load(w, tab, `${ORIGIN}${o.path ?? '/'}`);
  await startInit(page);
  page.osi.begin(o.choose === undefined ? { drive: o.drive } : { drive: o.drive, choose: o.choose });
  await flush();
  const to = page.goes.at(-1);
  if (!to) throw new Error('the button did not leave the page');
  return { page, to };
};

const returnUrl = (
  to: URL,
  o: { code?: string; error?: string; state?: string | null; extra?: string; hash?: string; scope?: boolean } = {},
): string => {
  const q = new URLSearchParams();
  if (o.extra) for (const [k, v] of new URLSearchParams(o.extra)) q.set(k, v);
  const state = o.state === undefined ? to.searchParams.get('state') : o.state;
  if (state !== null) q.set('state', state);
  if (o.error) q.set('error', o.error);
  else q.set('code', o.code ?? 'fake-code-1');
  if (o.scope !== false && !o.error) q.set('scope', to.searchParams.get('scope') ?? '');
  return `${ORIGIN}/?${q.toString()}${o.hash ?? ''}`;
};

/** Button, Google, back with a code, relay answers: the returned page, init settled. */
const signIn = async (
  w: World,
  o: { drive?: boolean; reply?: Handler; tab?: Tab; lag?: number } = {},
): Promise<{ page: Page; tab: Tab; to: URL }> => {
  const tab = o.tab ?? newTab();
  const { to } = await pressButton(w, tab, { drive: o.drive ?? true });
  if (o.reply) w.relay.next(AUTH_CODE_PATH, o.reply);
  const page = load(w, tab, returnUrl(to), { lag: o.lag ?? 0 });
  await startInit(page);
  return { page, tab, to };
};

const sha256url = async (text: string): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  let bin = '';
  for (const b of digest) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
};

const signinValue = (w: World): unknown => {
  const raw = w.local.map.get(SIGNIN_KEY);
  return raw === undefined ? null : (JSON.parse(raw) as unknown);
};

const known = (w: World, drive = true): void => {
  w.local.map.set(SIGNIN_KEY, JSON.stringify({ sub: SUB, drive }));
};

const allGoes = (w: World): URL[] => w.pages.flatMap((p) => p.goes);

/** The renewal key /code gave this page (the relay saw it in the /renew or /signout body, never anywhere else). */
const issuedKeys = (w: World): string[] => [...w.relay.issued.keys()];

/** The last onState call saw exactly what the getters say now, and a change from the start was announced. */
const expectAnnounced = (page: Page): void => {
  const last = page.snaps.at(-1) ?? { needs: false, drive: false, notice: null };
  expect({ needs: last.needs, drive: last.drive, notice: last.notice }).toEqual({
    needs: page.osi.needsSignIn(),
    drive: page.osi.driveGranted(),
    notice: page.osi.notice(),
  });
};

// ---- the leak scan after every test -------------------------------------------------------------------------------

const consoleOut: string[] = [];

beforeEach(() => {
  // Real timers stay untouched by the tests; any timer of the product's own (a fetch time limit) is held by the fake.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  consoleOut.length = 0;
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      consoleOut.push(args.map((a) => (a instanceof Error ? `${a.message} ${String(a.stack)}` : String(a))).join(' '));
    });
  }
});

afterEach(() => {
  vi.useRealTimers();
  const w = current;
  current = null;
  if (!w) return;
  const secrets = [...w.secrets].filter((s) => s.length >= 8);
  const leaks: string[] = [];
  const scan = (where: string, text: string, allowed: (s: string) => boolean = () => false): void => {
    for (const s of secrets) if (!allowed(s) && (text.includes(s) || safeDecode(text).includes(s))) leaks.push(`${where}`);
  };
  scan('localStorage', w.local.dump());
  w.tabs.forEach((t, i) => scan(`sessionStorage of tab ${i}`, t.session.dump()));
  for (const p of w.pages) {
    scan(`address of ${p.name}`, p.url.href);
    for (const a of p.addresses) scan(`address written by ${p.name}`, a);
    for (const g of p.goes) scan(`address ${p.name} left for`, g.href);
  }
  const keys = new Set([...w.secrets].filter((s) => s.startsWith('fakeRenewKey')));
  const drives = new Set([...w.secrets].filter((s) => s.startsWith('fake-drive-')));
  for (const c of w.relay.calls) {
    scan(`relay address ${c.path}`, c.url);
    const bodyAllowed = (s: string): boolean =>
      (c.path === AUTH_CODE_PATH && (bodyOf(c)['code'] === s || bodyOf(c)['codeVerifier'] === s)) ||
      ((c.path === AUTH_RENEW_PATH || c.path === AUTH_SIGN_OUT_PATH) && keys.has(s)) ||
      (c.path === AUTH_DISCONNECT_PATH && drives.has(s));
    scan(`relay body ${c.path}`, c.body, bodyAllowed);
    if (c.auth !== null) {
      if (c.path !== AUTH_DISCONNECT_PATH) leaks.push(`Authorization header on ${c.path}`);
      else scan(`Authorization header on ${c.path}`, c.auth, (s) => !keys.has(s) && !drives.has(s) && s !== EMAIL);
    }
  }
  consoleOut.forEach((line, i) => scan(`console line ${i}`, line));
  w.errorTexts.forEach((t, i) => scan(`error text ${i}`, t));
  expect(leaks).toEqual([]);
});

const safeDecode = (t: string): string => {
  try {
    return decodeURIComponent(t.replace(/\+/g, ' '));
  } catch {
    return t;
  }
};

// ---- tests -------------------------------------------------------------------------------------------------------

describe('fake browser harness', () => {
  it('answers a relay call within one flush, without real timers', async () => {
    const w = newWorld();
    let got: unknown = null;
    void w.relay.handle('none', `${RELAY}${AUTH_CONFIG_PATH}`).then(async (r) => {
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
      expect(p.has('login_hint')).toBe(false); // nobody is known here
      expect((p.get('state') ?? '').length).toBeGreaterThanOrEqual(16);
      expect(decodeURIComponent(to.href)).not.toContain(EMAIL);
      const scopes = (p.get('scope') ?? '').split(' ');
      expect(scopes).toEqual(expect.arrayContaining(['openid', DRIVE_APPDATA_SCOPE]));
    }
    expect(a.to.searchParams.get('state')).not.toBe(b.to.searchParams.get('state'));
    expect(a.to.searchParams.get('code_challenge')).not.toBe(b.to.searchParams.get('code_challenge'));
    // pressing the button does not settle or break init
    expect(a.page.initState).toBe('resolved');
  });

  it('Save on this device only asks for the sign-in and nothing else, and tells the relay so', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: false });
    const scopes = (to.searchParams.get('scope') ?? '').split(' ');
    expect(scopes).toContain('openid');
    expect(scopes.some((s) => s.includes('drive'))).toBe(false);
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(w.relay.bodies(AUTH_CODE_PATH)[0]?.['drive']).toBe(false);
    expect(page.osi.driveGranted()).toBe(false);
    expect(signinValue(w)).toEqual({ sub: SUB, drive: false });
  });

  it('Use another account asks for the account list', async () => {
    const w = newWorld();
    const { to } = await pressButton(w, newTab(), { drive: true, choose: true });
    expect(to.searchParams.get('prompt')).toBe('select_account');
  });

  it('keeps the verifier out of the address and sends exactly code, verifier and the Drive choice', async () => {
    const w = newWorld();
    const { to } = await signIn(w);
    const call = w.relay.calls.find((c) => c.path === AUTH_CODE_PATH);
    expect(call).toBeDefined();
    if (!call) return;
    const body = bodyOf(call);
    expect(Object.keys(body).sort()).toEqual(['browser', 'code', 'codeVerifier', 'drive']);
    expect(body['browser']).toMatch(/^[A-Za-z0-9_-]{22,64}$/);
    expect(call.method).toBe('POST');
    expect(call.auth).toBeNull();
    expect(body['code']).toBe('fake-code-1');
    expect(body['drive']).toBe(true);
    const verifier = String(body['codeVerifier']);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(await sha256url(verifier)).toBe(to.searchParams.get('code_challenge'));
    expect(to.href).not.toContain(verifier);
  });
});

describe('a good return', () => {
  it('cleans exactly the listed parameters before anything else runs, keeps the rest, and signs in', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const extra = `lang=hi&iss=${encodeURIComponent(GOOGLE_ISS)}&authuser=0&hd=example.com&prompt=consent&session_state=fake-ss`;
    const page = load(w, tab, returnUrl(to, { extra, hash: '#draft-7' }));
    await startInit(page);

    const first = page.events.findIndex((e) => e.startsWith('fetch '));
    expect(page.events.indexOf('replaceUrl')).toBeGreaterThanOrEqual(0);
    expect(page.events.indexOf('replaceUrl')).toBeLessThan(first); // before /config too
    for (const k of RETURN_PARAMS) expect(page.url.searchParams.has(k)).toBe(false);
    expect(page.url.searchParams.get('lang')).toBe('hi');
    expect(page.url.hash).toBe('#draft-7');
    expect(page.url.pathname).toBe('/');

    expect(page.initState).toBe('resolved');
    expect(page.osi.mode()).toBe('redirect');
    expect(page.osi.current()).toMatchObject({ sub: SUB, email: EMAIL });
    expect(page.osi.driveGranted()).toBe(true);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.osi.notice()).toBeNull();
    expect(page.goes).toHaveLength(0);
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
    // the request of this tab is gone from sessionStorage
    expect(tab.session.map.size).toBe(0);
    expectAnnounced(page);
  });

  it('Drive chosen but not granted by Google: not granted, and arzi.signin remembers what Google gave', async () => {
    const w = newWorld();
    const { page, tab } = await signIn(w, { reply: () => json(200, world().relay.codeAnswer({ granted: false })) });
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.driveGranted()).toBe(false);
    expect(signinValue(w)).toEqual({ sub: SUB, drive: false });
    expect((await accessToken(page)).ok).toBe(false);
    // the silent try on the next load asks for no Drive, so Google is never asked for what it can't give quietly
    const next = load(w, tab, `${ORIGIN}/`);
    await startInit(next);
    expect(next.goes).toHaveLength(1);
    expect((next.goes[0]?.searchParams.get('scope') ?? '').includes('drive')).toBe(false);
  });

});

describe('forged, old, repeated and foreign returns', () => {
  const expectMismatch = (w: World, page: Page): void => {
    expect(page.osi.notice()).toBe('mismatch');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.current()).toBeNull();
    for (const k of RETURN_PARAMS) expect(page.url.searchParams.has(k)).toBe(false);
    expect(page.goes).toHaveLength(0);
    expect(page.initState).toBe('resolved');
    expectAnnounced(page);
  };

  it('a forged link with a code and a state never started here goes nowhere, even for a known advocate', async () => {
    const w = newWorld();
    known(w);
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

  for (const companion of ['scope=openid', `iss=${encodeURIComponent(GOOGLE_ISS)}`, 'authuser=0']) {
    it(`a code without state but with ${companion.split('=')[0]} is a return, and a mismatch`, async () => {
      const w = newWorld();
      const tab = newTab();
      await pressButton(w, tab, { drive: true }); // a real request is waiting in this tab
      const page = load(w, tab, `${ORIGIN}/?code=fake-code-1&${companion}`);
      await startInit(page);
      expectMismatch(w, page);
    });
  }

  it('a code alone is not a return: nothing is sent to the relay', async () => {
    const w = newWorld();
    const page = load(w, newTab(), `${ORIGIN}/?code=fake-code-1`);
    await startInit(page);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.notice()).toBeNull();
    expect(page.osi.current()).toBeNull();
  });

  it('an iss that is not Google is a mismatch, even with the right state', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to, { extra: 'iss=https%3A%2F%2Faccounts.example.com' }));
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

  it('Google saying no to our own request is refused: no relay call, no new redirect, every error field cleaned', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const extra = 'error_description=fake+text&error_subtype=fake&error_uri=https%3A%2F%2Fexample.com%2Ferr&lang=hi';
    const page = load(w, tab, returnUrl(to, { error: 'access_denied', extra }));
    await startInit(page);
    expect(page.osi.notice()).toBe('refused');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
    for (const k of RETURN_PARAMS) expect(page.url.searchParams.has(k)).toBe(false);
    expect(page.url.searchParams.get('lang')).toBe('hi');
    expect(page.initState).toBe('resolved');
    expectAnnounced(page);
  });

  it('a quiet-looking error on a request that was NOT silent is refused, not quiet', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to, { error: 'login_required' }));
    await startInit(page);
    expect(page.osi.notice()).toBe('refused');
    expect(page.goes).toHaveLength(0);
  });

  it('an error with a forged state is a mismatch, not refused', async () => {
    const w = newWorld();
    const page = load(w, newTab(), `${ORIGIN}/?error=access_denied&state=fake-attacker-state`);
    await startInit(page);
    expectMismatch(w, page);
  });
});

describe('redirects by themselves: one per load at most, init pending while leaving, never a loop', () => {
  it('a known advocate on a plain load gets exactly one silent try, hinted by sub, and init stays pending', async () => {
    const w = newWorld();
    known(w);
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.goes).toHaveLength(1);
    const to = page.goes[0];
    expect(to?.searchParams.get('prompt')).toBe('none');
    expect(to?.searchParams.get('login_hint')).toBe(SUB);
    expect((to?.searchParams.get('scope') ?? '').split(' ')).toContain(DRIVE_APPDATA_SCOPE);
    expect(decodeURIComponent(to?.href ?? '')).not.toContain(EMAIL);
    expect(page.initState).toBe('pending');
    await advance(w, 10 * MIN);
    await wake(page);
    expect(page.goes).toHaveLength(1);
  });

  it('a known advocate who chose this device only is tried silently without Drive', async () => {
    const w = newWorld();
    known(w, false);
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.goes).toHaveLength(1);
    expect((page.goes[0]?.searchParams.get('scope') ?? '').includes('drive')).toBe(false);
  });

  it('no silent try for a stranger, nor after a sign-out ({"choose":true} names nobody)', async () => {
    for (const stored of [null, JSON.stringify({ choose: true })]) {
      const w = newWorld();
      if (stored) w.local.map.set(SIGNIN_KEY, stored);
      const page = load(w, newTab(), `${ORIGIN}/`);
      await startInit(page);
      expect(page.goes).toHaveLength(0);
      expect(page.osi.mode()).toBe('redirect');
      expect(page.initState).toBe('resolved');
    }
  });

  for (const error of QUIET_ERRORS) {
    it(`a silent try that comes back ${error} is quiet: not repeated, no error, init resolves`, async () => {
      const w = newWorld();
      known(w);
      const tab = newTab();
      const first = load(w, tab, `${ORIGIN}/`);
      await startInit(first);
      const to = first.goes[0];
      expect(to).toBeDefined();
      if (!to) return;
      const back = load(w, tab, returnUrl(to, { error }));
      await startInit(back);
      expect(back.goes).toHaveLength(0);
      expect(back.osi.notice()).toBeNull();
      expect(back.osi.current()).toBeNull();
      expect(back.initState).toBe('resolved');
      expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
      for (const k of RETURN_PARAMS) expect(back.url.searchParams.has(k)).toBe(false);
      await wake(back);
      await advance(w, HOUR);
      expect(back.goes).toHaveLength(0);
    });
  }

  it('a silent try that comes back with another error is refused, and nothing leaves', async () => {
    const w = newWorld();
    known(w);
    const tab = newTab();
    const first = load(w, tab, `${ORIGIN}/`);
    await startInit(first);
    const to = first.goes[0];
    if (!to) throw new Error('no silent try');
    const back = load(w, tab, returnUrl(to, { error: 'access_denied' }));
    await startInit(back);
    expect(back.osi.notice()).toBe('refused');
    expect(back.goes).toHaveLength(0);
  });

  const replies: [string, () => Reply, 'consent' | 'stay', SignInNotice, boolean][] = [
    ['signed in, nothing more needed', () => json(200, world().relay.codeAnswer()), 'stay', null, true],
    ['signed in, consent needed', () => json(200, world().relay.codeAnswer({ renewKey: null, needsConsent: true })), 'consent', null, true],
    ['signed in, storage failed', () => json(200, world().relay.codeAnswer({ renewKey: null, needsConsent: false })), 'stay', null, true],
    ['not approved (403)', () => relayError(403, 'not_allowed'), 'stay', 'not_allowed', false],
    ['origin refused (403)', () => relayError(403, 'origin_not_allowed'), 'stay', 'unavailable', false],
    ['bad request (400)', () => relayError(400, 'bad_request'), 'stay', 'unavailable', false],
    ['code refused (401)', () => relayError(401, 'unauthenticated'), 'stay', 'refused', false],
    ['too many (429)', () => relayError(429, 'rate_limited'), 'stay', 'unavailable', false],
    ['Google down (503)', () => relayError(503, 'upstream_unavailable'), 'stay', 'unavailable', false],
    ['relay broken (500, not JSON)', () => new Response('<html>oops</html>', { status: 500 }), 'stay', 'unavailable', false],
    ['200 with an unreadable body', () => new Response('not json', { status: 200 }), 'stay', 'unavailable', false],
    ['200 with a body of the wrong shape', () => json(200, { hello: 'there' }), 'stay', 'unavailable', false],
    ['200 with a renewal key that is not 43 characters', () => json(200, { ...world().relay.codeAnswer(), renewKey: 'fake-short' }), 'stay', 'unavailable', false],
    ['200 without an ID token', () => json(200, { ...world().relay.codeAnswer(), idToken: null }), 'stay', 'unavailable', false],
    ['no answer at all', () => 'network', 'stay', 'unavailable', false],
  ];

  for (const kind of ['silent', 'normal'] as const) {
    for (const [name, reply, expected, notice, signedIn] of replies) {
      it(`a ${kind} request answered "${name}" ${expected === 'consent' ? 'leaves once, for consent, init pending' : 'does not leave, init settles'}`, async () => {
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
          const p = back.goes[0]?.searchParams;
          expect(p?.get('prompt')).toBe('consent');
          expect([null, SUB]).toContain(p?.get('login_hint') ?? null);
          expect(back.initState).toBe('pending');
        } else {
          expect(back.goes).toHaveLength(0);
          expect(back.initState).not.toBe('pending');
          expect(back.osi.notice()).toBe(notice);
          expect(back.osi.current()?.sub ?? null).toBe(signedIn ? SUB : null);
        }
        if (notice === 'not_allowed') expect(signinValue(w)).toBeNull();
        // and nothing more leaves on this load
        await wake(back);
        await advance(w, 2 * HOUR);
        await wake(back);
        expect(back.goes.length).toBeLessThanOrEqual(1);
        expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
      });
    }
  }

  it('a consent request answered with needsConsent again does not start another redirect', async () => {
    const w = newWorld();
    known(w);
    const tab = newTab();
    const first = load(w, tab, `${ORIGIN}/`);
    await startInit(first);
    let to = first.goes[0];
    const needs = (): Response => json(200, world().relay.codeAnswer({ renewKey: null, needsConsent: true }));
    let last: Page = first;
    for (let hop = 0; hop < 4 && to; hop++) {
      w.relay.next(AUTH_CODE_PATH, needs);
      last = load(w, tab, returnUrl(to, { code: `fake-code-${hop + 1}` }));
      await startInit(last);
      expect(last.goes.length).toBeLessThanOrEqual(1);
      to = last.goes[0];
    }
    expect(allGoes(w).map((u) => u.searchParams.get('prompt'))).toEqual(['none', 'consent']);
    expect(last.initState).toBe('resolved');
    expect(last.osi.current()?.sub).toBe(SUB);
  });

  it('needsConsent after an account-list (choose) request leaves once for consent, init pending', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true, choose: true });
    w.relay.next(AUTH_CODE_PATH, () => json(200, world().relay.codeAnswer({ renewKey: null, needsConsent: true })));
    const back = load(w, tab, returnUrl(to));
    await startInit(back);
    expect(back.goes).toHaveLength(1);
    const p = back.goes[0]?.searchParams;
    expect(p?.get('prompt')).toBe('consent');
    expect(p?.get('login_hint')).toBe(SUB);
    expect(back.initState).toBe('pending');
    expect(back.osi.current()?.sub).toBe(SUB);
    await advance(w, 2 * HOUR);
    await wake(back);
    expect(back.goes).toHaveLength(1);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
  });

  it('only a clear oneSignIn false chooses the older button; every call then goes to it', async () => {
    const w = newWorld();
    known(w);
    w.relay.set(AUTH_CONFIG_PATH, () => json(200, { oneSignIn: false }));
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.osi.mode()).toBe('button');
    expect(page.older.init).toHaveBeenCalledWith(CLIENT_ID);
    expect(page.osi.driveGranted()).toBe(false);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.goes).toHaveLength(0);
    const olderSession: GoogleSession = { idToken: 'fake-older-token', email: EMAIL, sub: SUB, expiresAtMs: w.now + HOUR };
    page.older.current.mockReturnValue(olderSession);
    expect(page.osi.current()).toBe(olderSession);
    page.osi.signOut();
    expect(page.older.signOut).toHaveBeenCalledTimes(1);
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(page.snaps).toHaveLength(0); // onState is never called in button mode
    expect(w.relay.count(AUTH_RENEW_PATH) + w.relay.count(AUTH_SIGN_OUT_PATH)).toBe(0);
  });
});

describe('the relay not answering /config', () => {
  const failures: [string, () => Reply][] = [
    ['no answer at all', () => 'network'],
    ['500', () => new Response('down', { status: 500 })],
    ['503', () => relayError(503, 'upstream_unavailable')],
    ['an unreadable body', () => new Response('not json', { status: 200 })],
    ['a body of the wrong shape', () => json(200, { oneSignIn: 'yes' })],
  ];
  for (const [name, reply] of failures) {
    it(`${name}: init rejects, the notice is unavailable and said before the rejection, not the older button`, async () => {
      const w = newWorld();
      known(w);
      w.relay.set(AUTH_CONFIG_PATH, reply);
      const page = load(w, newTab(), `${ORIGIN}/`);
      await startInit(page);
      expect(page.initState).toBe('rejected');
      expect(page.osi.notice()).toBe('unavailable');
      expect(page.osi.mode()).not.toBe('button');
      expect(page.older.init).not.toHaveBeenCalled();
      expect(page.goes).toHaveLength(0);
      expectAnnounced(page);
      const told = page.events.findIndex((e) => e.includes('notice=unavailable'));
      expect(told).toBeGreaterThanOrEqual(0);
      expect(told).toBeLessThan(page.events.indexOf('init rejected'));
    });
  }

  it('Try again runs init again: once the relay answers, the silent try happens', async () => {
    const w = newWorld();
    known(w);
    w.relay.set(AUTH_CONFIG_PATH, () => 'network');
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.initState).toBe('rejected');
    await startInit(page); // still down
    expect(page.initState).toBe('rejected');
    expect(page.goes).toHaveLength(0);
    w.relay.set(AUTH_CONFIG_PATH, () => json(200, { oneSignIn: true }));
    await startInit(page);
    expect(page.goes).toHaveLength(1);
    expect(page.goes[0]?.searchParams.get('prompt')).toBe('none');
    expect(page.initState).toBe('pending');
    expect(w.relay.count(AUTH_CONFIG_PATH)).toBe(3);
  });

  it('a captured return is cleaned from the address at once and kept for the next try; the code goes once', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.relay.set(AUTH_CONFIG_PATH, () => 'network');
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.initState).toBe('rejected');
    for (const k of RETURN_PARAMS) expect(page.url.searchParams.has(k)).toBe(false);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.current()).toBeNull();
    w.relay.set(AUTH_CONFIG_PATH, () => json(200, { oneSignIn: true }));
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.notice()).toBeNull();
    expectAnnounced(page);
  });

  it('an offline start rejects and never leaves by itself; a wake alone does not leave either', async () => {
    const w = newWorld();
    known(w);
    w.online = false;
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.initState).toBe('rejected');
    expect(page.goes).toHaveLength(0);
    expect(page.osi.mode()).not.toBe('button');
    w.online = true;
    await wake(page);
    await advance(w, 30 * MIN);
    await wake(page);
    expect(page.goes).toHaveLength(0);
    // the app runs init again when the connection returns: now the one silent try of this load may go
    await startInit(page);
    expect(page.goes).toHaveLength(1);
  });

  it('damaged arzi.signin values break nothing', async () => {
    for (const raw of ['{not json', '[]', '"x"', '{"sub":""}', '{"sub":5,"drive":true}', '{"choose":"yes"}', 'null']) {
      const w = newWorld();
      w.local.map.set(SIGNIN_KEY, raw);
      const page = load(w, newTab(), `${ORIGIN}/`);
      await startInit(page);
      expect(page.initState).not.toBe('rejected');
      expect(page.goes.length).toBeLessThanOrEqual(1);
      for (const g of page.goes) {
        const hint = g.searchParams.get('login_hint');
        if (hint !== null) expect(hint).not.toMatch(/^(5|)$/);
      }
    }
  });
});

describe('renewal of the ID token', () => {
  it('runs 5 minutes before the end, once, with this tab\'s key and no Authorization header', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current();
    const [key] = issuedKeys(w);
    await advance(w, 55 * MIN - 10 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await advance(w, 10 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    const call = w.relay.calls.find((c) => c.path === AUTH_RENEW_PATH);
    expect(call?.method).toBe('POST');
    expect(call?.auth).toBeNull();
    expect(call ? bodyOf(call) : null).toEqual({ sub: SUB, renewKey: key });
    expect(page.osi.current()?.idToken).not.toBe(first?.idToken);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.seen.at(-1)?.idToken).toBe(page.osi.current()?.idToken);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.goes).toHaveLength(0);
    // and again 5 minutes before the new end
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(2);
  });

  it('unavailable is tried after 30 s, 60 s, then every 2 minutes, also after the token has ended', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current();
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    const at = async (msFromStart: number, calls: number): Promise<void> => {
      await advance(w, T0 + msFromStart - w.now);
      expect(w.relay.count(AUTH_RENEW_PATH)).toBe(calls);
    };
    await at(55 * MIN, 1);
    await at(55 * MIN + 29 * SEC, 1);
    await at(55 * MIN + 30 * SEC, 2);
    await at(56 * MIN + 29 * SEC, 2);
    await at(56 * MIN + 30 * SEC, 3);
    await at(58 * MIN + 30 * SEC, 4);
    await at(60 * MIN + 30 * SEC, 5); // the token ended at 60:00
    await at(62 * MIN + 30 * SEC, 6);
    await at(2 * HOUR, 34);
    // the ended session stays, nobody is signed out, no redirect, no Sign in again yet
    expect(page.osi.current()).toEqual(first);
    expect(page.seen).not.toContain(null);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
    // the relay comes back: the next try renews
    w.relay.set(AUTH_RENEW_PATH, (c) => w.relay.renewByKey(c));
    await advance(w, 2 * MIN);
    expect(page.osi.current()?.idToken).not.toBe(first?.idToken);
    expect(page.osi.current()?.expiresAtMs).toBeGreaterThan(w.now);
    expect(page.osi.needsSignIn()).toBe(false);
    expectAnnounced(page);
  });

  it('refused (401): Sign in again is needed, the session stays on screen, nothing renews again', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current();
    w.relay.set(AUTH_RENEW_PATH, () => relayError(401, 'unauthenticated'));
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    // the onState call that said so saw the session still there
    const told = page.snaps.find((s) => s.needs);
    expect(told?.current?.sub).toBe(SUB);
    await advance(w, 3 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()).toEqual(first);
    expect(page.seen).not.toContain(null);
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
  });

  it('not allowed (403 not_allowed): Sign in again, arzi.signin removed, nothing renews again', async () => {
    const w = newWorld();
    const { page, tab } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(403, 'not_allowed'));
    await advance(w, 55 * MIN);
    expect(page.osi.needsSignIn()).toBe(true);
    expect(signinValue(w)).toBeNull();
    expectAnnounced(page);
    await advance(w, HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.goes).toHaveLength(0);
    const next = load(w, tab, `${ORIGIN}/`);
    await startInit(next);
    expect(next.goes).toHaveLength(0); // a later load does not go to Google by itself
  });

  it('an origin the relay refuses (403 origin_not_allowed) is unavailable, not not_allowed', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(403, 'origin_not_allowed'));
    await advance(w, 55 * MIN + 30 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(2);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
  });

  it('no renewal key: nothing is sent to /renew, and at the token\'s end Sign in again is needed', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { reply: () => json(200, world().relay.codeAnswer({ renewKey: null })) });
    expect(page.osi.current()?.sub).toBe(SUB);
    await advance(w, HOUR + SEC);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    expect(page.osi.current()?.sub).toBe(SUB);
    await wake(page);
    await advance(w, HOUR);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
  });

  it('renewing does not move the end of the 7 days: even a relay that would go on renewing is not asked after them', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => json(200, w.relay.renewAnswer())); // a forgiving relay
    await advance(w, T0 + RENEWAL_LIFETIME_MS - 2 * HOUR - w.now);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBeGreaterThan(150);
    await advance(w, 2 * HOUR + MIN);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    const atEnd = w.relay.count(AUTH_RENEW_PATH);
    expect(w.relay.calls.filter((c) => c.path === AUTH_RENEW_PATH && c.at > T0 + RENEWAL_LIFETIME_MS)).toHaveLength(0);
    await advance(w, 3 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(atEnd);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.goes).toHaveLength(0);
  });

  it('one at a time: two wakes, a timer, and Drive callers together start one renewal', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN); // the timer starts it
    for (const run of [...page.wakes]) run();
    for (const run of [...page.wakes]) run();
    await flush();
    await advance(w, 4 * MIN + 30 * SEC); // the Drive token is inside its last minute
    const a = accessToken(page);
    const b = accessToken(page);
    await flush();
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.ok && rb.ok && ra.v === rb.v).toBe(true);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
  });

  it('an answer for another account is dropped whole, its Drive token too, and counts as refused', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const mine = page.osi.current();
    const mineDrive = await accessToken(page);
    let otherDrive = '';
    w.relay.next(AUTH_RENEW_PATH, () => {
      const a = w.relay.renewAnswer({ sub: OTHER_SUB });
      if (a.drive.state === 'granted') otherDrive = a.drive.accessToken;
      return json(200, a);
    });
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(otherDrive).not.toBe('');
    expect(page.osi.current()).toEqual(mine);
    expect(page.seen.every((s) => s === null || s.sub === SUB)).toBe(true);
    expect(page.snaps.every((s) => s.current === null || s.current.sub === SUB)).toBe(true);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    // the Drive token in hand is still given until its last minute, never the other account's
    const before = await accessToken(page);
    expect(before).toEqual(mineDrive);
    await advance(w, 4 * MIN + 30 * SEC); // 59:30, the Drive token is in its last minute
    const after = await accessToken(page);
    expect(after.ok ? after.v : 'rejected').not.toBe(otherDrive);
    // nothing of the other account is kept, and nothing renews again
    expect(`${w.local.dump()}`).not.toContain(OTHER_SUB);
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBeLessThanOrEqual(2);
    expect(page.goes).toHaveLength(0);
  });
});

describe('a laptop that slept', () => {
  it('10 hours, relay up: renews at once on wake, the session goes on, Drive too', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current();
    sleep(w, 10 * HOUR);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.osi.current()).toEqual(first); // the ended session is still answered, so the draft stays
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.current()?.expiresAtMs).toBeGreaterThan(w.now);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.osi.driveGranted()).toBe(true);
    const t = await accessToken(page);
    expect(t.ok).toBe(true);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1); // the Drive token came with the renewal
    expect(page.goes).toHaveLength(0);
    expect(page.seen).not.toContain(null);
    expectAnnounced(page);
  });

  it('10 hours, no wake signal at all: the Drive token is renewed through the relay when asked for', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const before = await accessToken(page);
    sleep(w, 10 * HOUR);
    const t = await accessToken(page);
    expect(t.ok).toBe(true);
    expect(t).not.toEqual(before);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
  });

  it('10 hours, relay down: tries on wake, then 30 s, 60 s, 2 minutes; no Sign in again, no sign-out', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    sleep(w, 10 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    await advance(w, 30 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(2);
    await advance(w, 60 * SEC);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(3);
    await advance(w, 2 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(4);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
  });

  it('10 hours, the relay refuses the key: Sign in again, no loop', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.issued.clear(); // the relay forgot the session (Disconnect on another device)
    sleep(w, 10 * HOUR);
    await wake(page);
    expect(page.osi.needsSignIn()).toBe(true);
    await advance(w, HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.goes).toHaveLength(0);
    expect(page.osi.current()?.sub).toBe(SUB);
  });

  it('8 days, relay down: past the 7 days nothing is tried; Sign in again; the draft stays; Drive rejects', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    sleep(w, 8 * DAY);
    await wake(page);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBeLessThanOrEqual(1);
    const callsAfterWake = w.relay.count(AUTH_RENEW_PATH);
    await advance(w, HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(callsAfterWake);
    expect((await accessToken(page)).ok).toBe(false);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.seen).not.toContain(null);
    expect(page.goes).toHaveLength(0);
    expect(page.older.signOut).not.toHaveBeenCalled();
  });

  it('just under 7 days, then past them while still unavailable: tries stop at the end and Sign in again shows', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    sleep(w, RENEWAL_LIFETIME_MS - 20 * MIN);
    await wake(page);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    await advance(w, 19 * MIN);
    expect(page.osi.needsSignIn()).toBe(false);
    const before = w.relay.count(AUTH_RENEW_PATH);
    expect(before).toBeGreaterThan(5);
    await advance(w, 2 * MIN); // the 7 days are over
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    await advance(w, HOUR);
    await wake(page);
    expect(w.relay.calls.filter((c) => c.path === AUTH_RENEW_PATH && c.at > T0 + RENEWAL_LIFETIME_MS)).toHaveLength(0);
  });
});

describe('hidden tabs whose timers run late', () => {
  it('a renewal timer that fires 20 minutes late, after the token ended, still renews', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { lag: 20 * MIN });
    const first = page.osi.current();
    await advance(w, 74 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await advance(w, MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()?.idToken).not.toBe(first?.idToken);
    expect(page.osi.current()?.expiresAtMs).toBeGreaterThan(w.now);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.goes).toHaveLength(0);
  });

  it('late retries go on after the end while unavailable, and a wake at the same moment adds no second call', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { lag: 5 * MIN });
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    await advance(w, 2 * HOUR);
    const n = w.relay.count(AUTH_RENEW_PATH);
    expect(n).toBeGreaterThanOrEqual(5);
    expect(page.osi.needsSignIn()).toBe(false);
    // the page is shown: the wake renews at once (the token has ended); the late timer must not add a parallel call
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await wake(page);
    const afterWake = w.relay.count(AUTH_RENEW_PATH);
    expect(afterWake).toBe(n + 1);
    await advance(w, 10 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(afterWake);
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    expect(page.osi.current()?.expiresAtMs).toBeGreaterThan(w.now);
  });

  it('two tabs each renew with their own key, and a key never travels to the other tab', async () => {
    const w = newWorld();
    const a = await signIn(w, { lag: 7 * MIN });
    const keyA = issuedKeys(w)[0];
    w.now += 10 * MIN;
    // a second tab opens: arzi.signin names the advocate, so it signs in silently and gets its own key
    const tabB = newTab();
    const opened = load(w, tabB, `${ORIGIN}/`);
    await startInit(opened);
    const toB = opened.goes[0];
    if (!toB) throw new Error('no silent try in the second tab');
    const b = { page: load(w, tabB, returnUrl(toB)) };
    await startInit(b.page);
    expect(b.page.osi.current()?.sub).toBe(SUB);
    const keyB = issuedKeys(w).find((k) => k !== keyA);
    expect(keyB).toBeDefined();
    await advance(w, 2 * HOUR);
    const keysOf = (p: Page): unknown[] =>
      w.relay.calls.filter((c) => c.path === AUTH_RENEW_PATH && c.page === p.name).map((c) => bodyOf(c)['renewKey']);
    expect(keysOf(a.page).length).toBeGreaterThanOrEqual(1);
    expect(keysOf(b.page).length).toBeGreaterThanOrEqual(1);
    expect(new Set(keysOf(a.page))).toEqual(new Set([keyA]));
    expect(new Set(keysOf(b.page))).toEqual(new Set([keyB]));
    expect(a.page.osi.needsSignIn() || b.page.osi.needsSignIn()).toBe(false);
  });
});

describe('the Drive token', () => {
  it('gives the token in hand until a minute before its end, then callers together share one renewal', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { reply: () => json(200, world().relay.codeAnswer({ expiresInSeconds: 1800 })) });
    const first = await accessToken(page);
    await advance(w, 28 * MIN);
    expect(await accessToken(page)).toEqual(first);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    await advance(w, MIN + 30 * SEC); // 29:30, inside the last minute
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    const a = accessToken(page);
    const b = accessToken(page);
    await flush();
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    gate.resolve(json(200, w.relay.renewAnswer()));
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.ok).toBe(true);
    expect(ra).toEqual(rb);
    expect(ra).not.toEqual(first);
  });

  it('rejects after sign-out, and an answer still on its way is dropped', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { reply: () => json(200, world().relay.codeAnswer({ expiresInSeconds: 120 })) });
    await advance(w, 90 * SEC);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    const pending = accessToken(page);
    await flush();
    page.osi.signOut();
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    expect(await pending).toEqual({ ok: false });
    expect((await accessToken(page)).ok).toBe(false);
  });

  it('device only: no Drive token at all, and asking for one renews nothing', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { drive: false });
    expect((await accessToken(page)).ok).toBe(false);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
  });
});

describe('sign-out', () => {
  it('clears memory, tells /signout with this tab\'s key (keepalive, no header), writes choose, withdraws nothing', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const [key] = issuedKeys(w);
    page.osi.signOut();
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(page.seen.at(-1)).toBeNull();
    expect(page.osi.driveGranted()).toBe(false);
    expectAnnounced(page);
    expect(signinValue(w)).toEqual({ choose: true });
    const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
    expect(calls).toHaveLength(1);
    expect(calls[0] ? bodyOf(calls[0]) : null).toEqual({ sub: SUB, renewKey: key });
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.keepalive).toBe(true);
    expect(calls[0]?.auth).toBeNull();
    expect(w.relay.count(AUTH_DISCONNECT_PATH)).toBe(0);
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
  });

  it('a relay that is down at sign-out changes nothing on the page: still signed out', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_SIGN_OUT_PATH, () => 'network');
    expect(() => page.osi.signOut()).not.toThrow();
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(signinValue(w)).toEqual({ choose: true });
  });

  it('choose after a sign-out: the next load tries nothing by itself, the button shows the account list', async () => {
    const w = newWorld();
    const { page, tab } = await signIn(w);
    page.osi.signOut();
    await flush();
    const next = load(w, tab, `${ORIGIN}/`);
    await startInit(next);
    expect(next.goes).toHaveLength(0);
    expect(next.initState).toBe('resolved');
    next.osi.begin({ drive: true });
    await flush();
    expect(next.goes).toHaveLength(1);
    expect(next.goes[0]?.searchParams.get('prompt')).toBe('select_account');
    expect(next.goes[0]?.searchParams.has('login_hint')).toBe(false);
    // the next person signs in: arzi.signin names them, and the load after that is silent again
    const to = next.goes[0];
    if (!to) return;
    w.relay.next(AUTH_CODE_PATH, () => json(200, world().relay.codeAnswer({ sub: OTHER_SUB })));
    const back = load(w, tab, returnUrl(to));
    await startInit(back);
    expect(back.osi.current()?.sub).toBe(OTHER_SUB);
    expect(signinValue(w)).toEqual({ sub: OTHER_SUB, drive: true });
    const later = load(w, tab, `${ORIGIN}/`);
    await startInit(later);
    expect(later.goes[0]?.searchParams.get('prompt')).toBe('none');
    expect(later.goes[0]?.searchParams.get('login_hint')).toBe(OTHER_SUB);
  });

  it('choose on the same page right after a sign-out', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    page.osi.signOut();
    await flush();
    page.osi.begin({ drive: true });
    await flush();
    expect(page.goes).toHaveLength(1);
    expect(page.goes[0]?.searchParams.get('prompt')).toBe('select_account');
    expect(page.goes[0]?.searchParams.has('login_hint')).toBe(false);
  });

  it('while a renewal is on its way: a late success is dropped and nothing renews again', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    page.osi.signOut();
    await flush();
    const seenAt = page.seen.length;
    const snapsAt = page.snaps.length;
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(page.seen.slice(seenAt)).toEqual([]);
    expect(page.snaps.slice(snapsAt).every((s) => s.current === null && !s.drive)).toBe(true);
    expect(signinValue(w)).toEqual({ choose: true });
    expect(page.osi.driveGranted()).toBe(false);
    expect((await accessToken(page)).ok).toBe(false);
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.goes).toHaveLength(0);
  });

  it('while a renewal is on its way: a late refusal does not change what the page says', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN);
    page.osi.signOut();
    await flush();
    const needs = page.osi.needsSignIn();
    const notice = page.osi.notice();
    gate.resolve(relayError(401, 'unauthenticated'));
    await flush();
    expect(page.osi.needsSignIn()).toBe(needs);
    expect(page.osi.notice()).toBe(notice);
    expect(signinValue(w)).toEqual({ choose: true });
  });

  it('while the code exchange is on its way: the late answer signs nobody in', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const gate = deferred<Response>();
    w.relay.next(AUTH_CODE_PATH, () => gate.promise);
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    page.osi.signOut();
    await flush();
    const seenAt = page.seen.length;
    gate.resolve(json(200, w.relay.codeAnswer()));
    await flush();
    expect(page.initState).not.toBe('pending');
    expect(page.osi.current()).toBeNull();
    expect(page.seen.slice(seenAt).every((s) => s === null)).toBe(true);
    expect(signinValue(w)).toEqual({ choose: true });
    expect(page.osi.driveGranted()).toBe(false);
    expect((await accessToken(page)).ok).toBe(false);
    await advance(w, 2 * HOUR);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.goes).toHaveLength(0);
  });

  it('a session without a renewal key signs out without sending a key it does not have', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { reply: () => json(200, world().relay.codeAnswer({ renewKey: null })) });
    page.osi.signOut();
    await flush();
    expect(page.osi.current()).toBeNull();
    for (const b of w.relay.bodies(AUTH_SIGN_OUT_PATH)) expect(String(b['renewKey'])).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('another tab signs out or in as someone else', () => {
  for (const [name, value] of [
    ['choose', { choose: true }],
    ['another account', { sub: OTHER_SUB, drive: true }],
  ] as [string, unknown][]) {
    it(`wake signs this tab out when arzi.signin now holds ${name}: own key to /signout, listeners hear null, storage untouched`, async () => {
      const w = newWorld();
      const { page } = await signIn(w);
      const key = issuedKeys(w)[0];
      const raw = JSON.stringify(value);
      w.local.map.set(SIGNIN_KEY, raw);
      const seenAt = page.seen.length;
      sleep(w, 10 * HOUR); // the token has ended: no renewal may run
      await wake(page);
      expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
      expect(page.osi.current()).toBeNull();
      expect(page.osi.driveGranted()).toBe(false);
      expect(page.seen.slice(seenAt)).toEqual([null]);
      const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
      expect(calls).toHaveLength(1);
      expect(calls[0] ? bodyOf(calls[0]) : null).toEqual({ sub: SUB, renewKey: key });
      expect(w.local.map.get(SIGNIN_KEY)).toBe(raw);
      expectAnnounced(page);
      await advance(w, 2 * HOUR);
      await wake(page);
      expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
      expect(w.relay.count(AUTH_SIGN_OUT_PATH)).toBe(1);
      expect(page.goes).toHaveLength(0);
    });
  }

  it('a renewal answer that arrives after another tab signed out signs this tab out too and is dropped', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const key = issuedKeys(w)[0];
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    const raw = JSON.stringify({ choose: true });
    w.local.map.set(SIGNIN_KEY, raw);
    const seenAt = page.seen.length;
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(page.osi.driveGranted()).toBe(false);
    expect(page.seen.slice(seenAt)).toEqual([null]);
    const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
    expect(calls).toHaveLength(1);
    expect(calls[0] ? bodyOf(calls[0]) : null).toEqual({ sub: SUB, renewKey: key });
    expect(w.local.map.get(SIGNIN_KEY)).toBe(raw);
    expectAnnounced(page);
    await advance(w, 2 * HOUR);
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.goes).toHaveLength(0);
  });

  it('a storage that throws or keeps nothing never signs this tab out on a wake', async () => {
    const keeping = newWorld();
    keeping.local.keepsNothing = true;
    const a = await signIn(keeping);
    expect(a.page.osi.current()?.sub).toBe(SUB);
    keeping.local.map.set(SIGNIN_KEY, JSON.stringify({ choose: true }));
    await wake(a.page);
    expect(a.page.osi.current()?.sub).toBe(SUB);
    expect(keeping.relay.count(AUTH_SIGN_OUT_PATH)).toBe(0);

    const throwing = newWorld();
    const b = await signIn(throwing);
    throwing.local.map.set(SIGNIN_KEY, JSON.stringify({ choose: true }));
    throwing.local.failGet = true;
    await wake(b.page);
    expect(b.page.osi.current()?.sub).toBe(SUB);
    expect(throwing.relay.count(AUTH_SIGN_OUT_PATH)).toBe(0);
  });
});

describe('current() with an ended token', () => {
  it('starts one renewal when the token has ended, a key is held and the browser is online', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const first = page.osi.current();
    sleep(w, 3 * HOUR);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    const gate = deferred<Response>();
    w.relay.next(AUTH_RENEW_PATH, () => gate.promise);
    expect(page.osi.current()).toEqual(first);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.current()).toEqual(first);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    await flush();
    gate.resolve(json(200, w.relay.renewAnswer()));
    await flush();
    expect(page.osi.current()?.expiresAtMs).toBeGreaterThan(w.now);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(page.goes).toHaveLength(0);
    expect(page.seen.at(-1)).toEqual(page.osi.current());
  });

  it('starts none when offline, without a key, after a failed renewal, or before the token ends', async () => {
    const offline = newWorld();
    const a = await signIn(offline);
    sleep(offline, 3 * HOUR);
    offline.online = false;
    a.page.osi.current();
    await flush();
    expect(offline.relay.count(AUTH_RENEW_PATH)).toBe(0);

    const noKey = newWorld();
    const b = await signIn(noKey, { reply: () => json(200, world().relay.codeAnswer({ renewKey: null })) });
    sleep(noKey, 3 * HOUR);
    b.page.osi.current();
    await flush();
    expect(noKey.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(b.page.osi.needsSignIn()).toBe(true);

    const failed = newWorld();
    const c = await signIn(failed);
    failed.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    sleep(failed, 3 * HOUR);
    await wake(c.page);
    expect(failed.relay.count(AUTH_RENEW_PATH)).toBe(1);
    c.page.osi.current();
    await flush();
    expect(failed.relay.count(AUTH_RENEW_PATH)).toBe(1);

    const early = newWorld();
    const d = await signIn(early);
    await advance(early, 10 * MIN);
    d.page.osi.current();
    await flush();
    expect(early.relay.count(AUTH_RENEW_PATH)).toBe(0);
  });
});

describe('disconnect', () => {
  it('is true only when Google confirmed it, and sends the Drive token in hand with the ID token', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const idToken = page.osi.current()?.idToken;
    const drive = await accessToken(page);
    await expect(page.osi.disconnectDrive()).resolves.toBe(true);
    const call = w.relay.calls.find((c) => c.path === AUTH_DISCONNECT_PATH);
    expect(call?.auth).toBe(`Bearer ${String(idToken)}`);
    expect(call ? bodyOf(call) : null).toEqual({ driveToken: drive.ok ? drive.v : 'missing' });
    expect(page.osi.current()?.sub).toBe(SUB); // this session stays until its token ends
    expect(page.goes).toHaveLength(0);
  });

  it('is false only when the relay says there is nothing to withdraw with, and keeps the grant', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    w.relay.set(AUTH_DISCONNECT_PATH, () => json(200, { disconnected: false }));
    await expect(page.osi.disconnectDrive()).resolves.toBe(false);
    expect(page.goes).toHaveLength(0);
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.osi.driveGranted()).toBe(true);
  });

  for (const [name, reply] of [
    ['Google unreachable (503)', () => relayError(503, 'upstream_unavailable')],
    ['token refused (401)', () => relayError(401, 'unauthenticated')],
    ['no answer', () => 'network'],
    ['a body of the wrong shape', () => json(200, { disconnected: 'yes' })],
  ] as [string, () => Reply][]) {
    it(`rejects with the fixed words when the answer is: ${name}`, async () => {
      const w = newWorld();
      const { page } = await signIn(w);
      w.relay.set(AUTH_DISCONNECT_PATH, reply);
      await expect(page.osi.disconnectDrive()).rejects.toThrow('Google Drive could not be disconnected');
      expect(page.goes).toHaveLength(0);
      expect(page.osi.current()?.sub).toBe(SUB);
      expect(page.osi.driveGranted()).toBe(true);
    });
  }

  it('a device-only session sends driveToken null', async () => {
    const w = newWorld();
    const { page } = await signIn(w, { drive: false });
    await page.osi.disconnectDrive();
    expect(w.relay.bodies(AUTH_DISCONNECT_PATH)).toEqual([{ driveToken: null }]);
  });
});

describe('storage that throws or keeps nothing', () => {
  const sessionFaults: [string, (s: FakeStorage) => void][] = [
    ['throws on write', (s) => { s.failSet = true; }],
    ['throws on read', (s) => { s.failGet = true; }],
    ['silently keeps nothing', (s) => { s.keepsNothing = true; }],
  ];

  for (const [name, fault] of sessionFaults) {
    it(`sessionStorage that ${name}: the button does not leave, the notice is storage_blocked, the page goes on`, async () => {
      const w = newWorld();
      const tab = newTab();
      fault(tab.session);
      const page = load(w, tab, `${ORIGIN}/`);
      await startInit(page);
      expect(page.initState).toBe('resolved');
      expect(() => page.osi.begin({ drive: true })).not.toThrow();
      await flush();
      expect(page.goes).toHaveLength(0);
      expect(page.osi.notice()).toBe('storage_blocked');
      expectAnnounced(page);
      // the storage is allowed again and the advocate presses once more
      tab.session.failSet = false;
      tab.session.failGet = false;
      tab.session.keepsNothing = false;
      page.osi.begin({ drive: true });
      await flush();
      expect(page.goes).toHaveLength(1);
    });

    it(`sessionStorage that ${name}: a silent try does not leave and init does not hang`, async () => {
      const w = newWorld();
      known(w);
      const tab = newTab();
      fault(tab.session);
      const page = load(w, tab, `${ORIGIN}/`);
      await startInit(page);
      expect(page.goes).toHaveLength(0);
      expect(page.initState).not.toBe('pending');
      expect(page.osi.notice()).toBe('storage_blocked');
    });
  }

  it('sessionStorage that refuses to be read on return: a mismatch, the address cleaned, nothing sent', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    tab.session.failGet = true;
    tab.session.failRemove = true;
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
    expect(page.osi.notice()).toBe('mismatch');
    for (const k of RETURN_PARAMS) expect(page.url.searchParams.has(k)).toBe(false);
  });

  it('sessionStorage wiped while away at Google: a mismatch, nothing sent', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    tab.session.map.clear();
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.osi.notice()).toBe('mismatch');
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(0);
  });

  it('localStorage that throws on write, read and remove: sign-in, renewal and sign-out all work, nothing leaves', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.local.failGet = true;
    w.local.failSet = true;
    w.local.failRemove = true;
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.osi.current()?.sub).toBe(SUB);
    expect(page.goes).toHaveLength(0);
    await advance(w, 55 * MIN);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(1);
    expect(page.osi.needsSignIn()).toBe(false);
    expect(() => page.osi.signOut()).not.toThrow();
    await flush();
    expect(page.osi.current()).toBeNull();
    expect(w.relay.count(AUTH_SIGN_OUT_PATH)).toBe(1);
  });

  it('localStorage that throws on read: a plain load tries nothing by itself and does not reject', async () => {
    const w = newWorld();
    known(w);
    w.local.failGet = true;
    const page = load(w, newTab(), `${ORIGIN}/`);
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.goes).toHaveLength(0);
  });

  it('localStorage that throws on remove: not allowed still says so and breaks nothing', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.local.failRemove = true;
    w.relay.next(AUTH_CODE_PATH, () => relayError(403, 'not_allowed'));
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.osi.notice()).toBe('not_allowed');
    expect(page.osi.current()).toBeNull();
  });

  for (const [name, fault] of [
    ['throws on write', (s: FakeStorage) => { s.failSet = true; }],
    ['silently keeps nothing', (s: FakeStorage) => { s.keepsNothing = true; }],
  ] as [string, (s: FakeStorage) => void][]) {
    it(`localStorage that ${name}: the sign-in works, and the button after a sign-out still shows the account list`, async () => {
      const w = newWorld();
      fault(w.local);
      const { page, tab } = await signIn(w);
      expect(page.osi.current()?.sub).toBe(SUB);
      const reload = load(w, tab, `${ORIGIN}/`);
      await startInit(reload);
      expect(reload.goes).toHaveLength(0); // nothing known, nothing tried
      page.osi.signOut();
      await flush();
      page.osi.begin({ drive: true });
      await flush();
      expect(page.goes.at(-1)?.searchParams.get('prompt')).toBe('select_account');
    });
  }
});

describe('needsSignIn() and onState', () => {
  it('every change is announced after it is made, across a whole story', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    const page = load(w, tab, returnUrl(to));
    expect(page.osi.needsSignIn()).toBe(false);
    await startInit(page);
    expectAnnounced(page);
    expect(page.snaps.some((s) => s.drive)).toBe(true);
    // the onState call that first said Drive was granted already had the session
    expect(page.snaps.find((s) => s.drive)?.current?.sub).toBe(SUB);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    await advance(w, 58 * MIN);
    expectAnnounced(page);
    expect(page.osi.needsSignIn()).toBe(false);
    w.relay.set(AUTH_RENEW_PATH, () => relayError(401, 'unauthenticated'));
    await advance(w, 2 * MIN);
    expect(page.osi.needsSignIn()).toBe(true);
    expectAnnounced(page);
    await advance(w, 2 * HOUR); // time alone changes nothing unannounced
    expectAnnounced(page);
    page.osi.signOut();
    await flush();
    expectAnnounced(page);
  });

  it('a listener that stops is not called again; one added later is called', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    let a = 0;
    let b = 0;
    const stopA = page.osi.onState(() => {
      a++;
    });
    stopA();
    page.osi.onState(() => {
      b++;
    });
    w.relay.set(AUTH_RENEW_PATH, () => relayError(401, 'unauthenticated'));
    await advance(w, 55 * MIN);
    expect(page.osi.needsSignIn()).toBe(true);
    expect(a).toBe(0);
    expect(b).toBeGreaterThan(0);
  });

  it('a renewal that succeeds after a wake tells onChange the new token before or with onState', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    sleep(w, 3 * HOUR);
    const at = page.events.length;
    await wake(page);
    const after = page.osi.current();
    expect(after?.expiresAtMs).toBeGreaterThan(w.now);
    expect(page.seen.at(-1)).toEqual(after);
    expect(page.osi.needsSignIn()).toBe(false);
    expectAnnounced(page);
    // nothing in between said Sign in again
    expect(page.events.slice(at).some((e) => e.includes('needs=true'))).toBe(false);
  });
});

describe('secrets', () => {
  it('no secret is ever in storage, in an address, in the wrong relay field, in the console or in an error text', async () => {
    // The scan itself runs after every test; this test walks every path that handles a secret once more on purpose.
    const w = newWorld();
    const { page, tab } = await signIn(w);
    const first = page.osi.current();
    expect(first).not.toBeNull();
    await accessToken(page);
    await advance(w, 55 * MIN); // renewal
    sleep(w, 2 * HOUR);
    await wake(page); // renewal after the end
    w.relay.set(AUTH_RENEW_PATH, () => relayError(503, 'upstream_unavailable'));
    await advance(w, 58 * MIN);
    await accessToken(page); // a Drive renewal that fails
    const keys = issuedKeys(w); // the fake relay forgets a key at sign-out
    await page.osi.disconnectDrive();
    page.osi.signOut();
    await flush();
    await accessToken(page); // rejects after sign-out
    w.relay.set(AUTH_CONFIG_PATH, () => 'network');
    const again = load(w, tab, `${ORIGIN}/`);
    await startInit(again); // rejects
    expect(again.initState).toBe('rejected');
    // explicit spot checks on top of the scan
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(w.local.dump()).not.toContain(k);
      expect(tab.session.dump()).not.toContain(k);
      const carriers = w.relay.calls.filter((c) => c.body.includes(k) || c.url.includes(k) || (c.auth ?? '').includes(k));
      expect(carriers.every((c) => c.path === AUTH_RENEW_PATH || c.path === AUTH_SIGN_OUT_PATH)).toBe(true);
    }
    expect(w.local.dump()).not.toContain(EMAIL);
    expect(tab.session.map.size).toBe(0);
  });
});

// ---- review round 2: the sign-out mark and a failed exchange that can be tried again -----------------------------

const SIGNOUT_KEY = 'arzi.signout'; // named by the brief for docs/ONE_SIGN_IN.md

describe('the sign-out mark', () => {
  it('every sign-out writes a new random mark to arzi.signout, and no sign-in changes it', async () => {
    const w = newWorld();
    const { page, tab } = await signIn(w);
    expect(w.local.map.get(SIGNOUT_KEY)).toBeUndefined();
    page.osi.signOut();
    await flush();
    const first = w.local.map.get(SIGNOUT_KEY);
    expect(typeof first).toBe('string');
    expect((first ?? '').length).toBeGreaterThanOrEqual(16);

    // the next person signs in in the same browser: the mark stays as it was
    const next = load(w, tab, `${ORIGIN}/`);
    await startInit(next);
    next.osi.begin({ drive: true });
    await flush();
    const to = next.goes.at(-1);
    if (!to) throw new Error('the button did not leave the page');
    const back = load(w, tab, returnUrl(to, { code: 'fake-code-2' }));
    await startInit(back);
    expect(back.osi.current()?.sub).toBe(SUB);
    expect(w.local.map.get(SIGNOUT_KEY)).toBe(first);

    back.osi.signOut();
    await flush();
    const second = w.local.map.get(SIGNOUT_KEY);
    expect(second).not.toBe(first);
  });

  it('a wake that finds another mark signs this tab out, with its own key, and leaves the mark alone', async () => {
    const w = newWorld();
    const { page } = await signIn(w);
    const key = issuedKeys(w)[0];
    w.local.map.set(SIGNOUT_KEY, 'another-random-mark-0001');
    const seenAt = page.seen.length;
    sleep(w, 10 * HOUR); // the token has ended: no renewal may run
    await wake(page);
    expect(w.relay.count(AUTH_RENEW_PATH)).toBe(0);
    expect(page.osi.current()).toBeNull();
    expect(page.osi.driveGranted()).toBe(false);
    expect(page.seen.slice(seenAt)).toEqual([null]);
    const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
    expect(calls).toHaveLength(1);
    expect(calls[0] ? bodyOf(calls[0]) : null).toEqual({ sub: SUB, renewKey: key });
    expect(w.local.map.get(SIGNOUT_KEY)).toBe('another-random-mark-0001');
    expect(signinValue(w)).toEqual({ sub: SUB, drive: true });
  });

  it('a held account-list exchange is dropped after a sign-out in another tab, and its new session signed out', async () => {
    const w = newWorld();
    const a = await signIn(w);
    const tabB = newTab();
    const { to } = await pressButton(w, tabB, { drive: true, choose: true });
    const gate = deferred<Response>();
    w.relay.next(AUTH_CODE_PATH, () => gate.promise);
    const b = load(w, tabB, returnUrl(to));
    await startInit(b);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(2);
    a.page.osi.signOut();
    await flush();
    const answer = w.relay.codeAnswer();
    const seenAt = b.seen.length;
    gate.resolve(json(200, answer));
    await flush();
    expect(b.osi.current()).toBeNull();
    expect(b.osi.driveGranted()).toBe(false);
    expect(b.seen.slice(seenAt).every((s) => s === null)).toBe(true);
    const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
    expect(calls.at(-1) ? bodyOf(calls.at(-1) as RelayCall) : null).toEqual({ sub: SUB, renewKey: answer.renewKey });
    expect(signinValue(w)).toEqual({ choose: true });
  });

  it('a held silent return is dropped after a sign-out and a later deliberate sign-in to another account', async () => {
    const w = newWorld();
    const a = await signIn(w);
    const tabB = newTab();
    const opening = load(w, tabB, `${ORIGIN}/`);
    await startInit(opening);
    const silentTo = opening.goes[0];
    if (!silentTo) throw new Error('no silent departure');
    const gate = deferred<Response>();
    w.relay.next(AUTH_CODE_PATH, () => gate.promise);
    const silentBack = load(w, tabB, returnUrl(silentTo, { code: 'fake-code-silent' }));
    await startInit(silentBack);

    // sign out in tab A, then sign in deliberately as somebody else
    a.page.osi.signOut();
    await flush();
    a.page.osi.begin({ drive: true });
    await flush();
    const to = a.page.goes.at(-1);
    if (!to) throw new Error('the button did not leave the page');
    w.relay.next(AUTH_CODE_PATH, () => json(200, world().relay.codeAnswer({ sub: OTHER_SUB })));
    const other = load(w, a.tab, returnUrl(to, { code: 'fake-code-other' }));
    await startInit(other);
    expect(other.osi.current()?.sub).toBe(OTHER_SUB);
    const mark = w.local.map.get(SIGNOUT_KEY);
    expect(typeof mark).toBe('string');

    const answer = w.relay.codeAnswer();
    const seenAt = silentBack.seen.length;
    gate.resolve(json(200, answer));
    await flush();
    expect(silentBack.osi.current()).toBeNull();
    expect(silentBack.seen.slice(seenAt).every((s) => s === null)).toBe(true);
    const calls = w.relay.calls.filter((c) => c.path === AUTH_SIGN_OUT_PATH);
    expect(calls.at(-1) ? bodyOf(calls.at(-1) as RelayCall) : null).toEqual({ sub: SUB, renewKey: answer.renewKey });
    // the new account stays signed in, and its wake changes nothing
    expect(other.osi.current()?.sub).toBe(OTHER_SUB);
    expect(signinValue(w)).toEqual({ sub: OTHER_SUB, drive: true });
    await wake(other);
    expect(other.osi.current()?.sub).toBe(OTHER_SUB);
    expect(w.local.map.get(SIGNOUT_KEY)).toBe(mark);
  });
});

describe('a failed code exchange can be tried again', () => {
  it('after /code answers unavailable, the next init asks /config again and never sends a code twice', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.relay.next(AUTH_CODE_PATH, () => relayError(503, 'upstream_unavailable'));
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.osi.notice()).toBe('unavailable');
    const configs = w.relay.count(AUTH_CONFIG_PATH);
    expect(configs).toBe(2);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(w.relay.count(AUTH_CONFIG_PATH)).toBe(configs + 1);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
    expect(page.osi.notice()).toBeNull();
  });

  it('after /code answers changed, the next init asks /config and a clear false brings the older button', async () => {
    const w = newWorld();
    const tab = newTab();
    const { to } = await pressButton(w, tab, { drive: true });
    w.relay.next(AUTH_CODE_PATH, () => relayError(404, 'not_found'));
    const page = load(w, tab, returnUrl(to));
    await startInit(page);
    expect(page.osi.mode()).toBe('redirect');
    expect(page.osi.notice()).toBe('unavailable');
    w.relay.set(AUTH_CONFIG_PATH, () => json(200, { oneSignIn: false }));
    const configs = w.relay.count(AUTH_CONFIG_PATH);
    await startInit(page);
    expect(page.initState).toBe('resolved');
    expect(page.osi.mode()).toBe('button');
    expect(page.older.init).toHaveBeenCalledWith(CLIENT_ID);
    expect(w.relay.count(AUTH_CONFIG_PATH)).toBe(configs + 1);
    expect(w.relay.count(AUTH_CODE_PATH)).toBe(1);
  });
});
