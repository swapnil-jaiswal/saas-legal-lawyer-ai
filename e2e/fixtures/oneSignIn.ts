// Shared fakes for the one sign-in browser tests. Only the outside world is faked: Google's authorization page, the
// relay's auth routes, the Google Drive addresses the site calls, and every other off-origin request (refused and
// recorded, so a test can prove that nothing left the browser). The app, its screens and its storage are the real
// ones. Every code, token, renewal key and account id here is made up; the only email is advocate@example.com,
// assembled from parts. The shapes follow docs/ONE_SIGN_IN.md and the third-version contracts:
//   POST /v1/auth/code     { code, codeVerifier, drive, browser }  ->  { idToken, drive, renewKey, needsConsent }
//   POST /v1/auth/renew    { sub, renewKey }              ->  { idToken, drive }        (no Authorization)
//   POST /v1/auth/signout  { sub, renewKey }              ->  { signedOut: true }       (no Authorization)
//   POST /v1/auth/disconnect  Bearer id token, { driveToken }  ->  { disconnected }
import { expect, type Page } from '@playwright/test';

export const EMAIL = ['advocate', 'example.com'].join('@');
export const ACCOUNT_SUB = ['sub', 'onesign', '0001'].join('-');
export const CLIENT_ID = 'test-client.apps.example';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const CODE = 'fake-code-1';
export const DRIVE_TOKEN = 'fake-drive-token-1';
export const REFRESH_TOKEN = 'fake-refresh-1';
/** 43 characters of base64url, the shape /code answers with: 32 made-up bytes. */
export const RENEW_KEY = `fake-renew-key-${'a'.repeat(28)}`;
export const SIGNIN_KEY = 'arzi.signin';
export const UI_LANG_KEY = 'arzi.uiLang';
export const METER = /of 10 drafts/;

export type GoogleAnswer = 'code' | 'quiet' | 'refused';
export type CodeAnswer = 'ok' | 'not_allowed' | 'refused' | 'unavailable';
export type RenewAnswer = 'ok' | 'refused' | 'unavailable';

export interface OneSignInOptions {
  /** The relay's answer to GET /v1/auth/config. False is an older relay. */
  oneSignIn?: boolean;
  /** What Google's authorization page does with the request. */
  googleAnswer?: GoogleAnswer;
  /** What the relay's /v1/auth/code answers. */
  codeAnswer?: CodeAnswer;
  /** What the relay's /v1/auth/renew answers. 'ok' checks the session /code stored. */
  renewAnswer?: RenewAnswer;
  /** The value of `disconnected` in /v1/auth/disconnect's answer. */
  disconnectAnswer?: boolean;
  /** Extra query parameters and hash the fake Google appends to the return address, as a real server may. */
  returnExtra?: string;
}

export interface CodeCall {
  code: string;
  codeVerifier: string;
  /** null when the body carried no boolean drive field (the new contract requires one). */
  drive: boolean | null;
  /** The browser id of the third-version body, or null when absent. */
  browser: string | null;
  bodyKeys: string[];
}

export interface RenewCall {
  sub: string;
  renewKey: string;
  bodyKeys: string[];
  /** The Authorization header the page sent, if any. The contract says /renew sends none. */
  authorization: string | null;
  status: number;
  /** The drive answer sent with status 200, else null. */
  drive: 'granted' | 'off' | null;
}

export interface SignOutCall {
  sub: string;
  renewKey: string;
  bodyKeys: string[];
  authorization: string | null;
}

export interface DisconnectCall {
  driveToken: string | null;
  bodyKeys: string[];
  authorization: string | null;
  status: number;
}

export interface SeenRequest {
  url: string;
  method: string;
  postData: string;
  headers: Record<string, string>;
}

export interface OneSignInWorld {
  /** Every request made to Google's authorization page, in order. */
  authRequests: URL[];
  /** The bodies sent to POST /v1/auth/code. */
  codeCalls: CodeCall[];
  /** Every relay auth route called, written as "METHOD /v1/auth/...". */
  relayAuthPaths: string[];
  renewRequests: RenewCall[];
  signOutRequests: SignOutCall[];
  disconnectRequests: DisconnectCall[];
  configCalls: number;
  renewCalls: number;
  signOutCalls: number;
  disconnectCalls: number;
  meCalls: number;
  gisRequests: string[];
  drive: { about: number; list: number; uploads: string[]; downloads: number; deletes: number };
  /** Every request the page made, in order, body and headers included. */
  requests: SeenRequest[];
  /** Every off-origin request that was not one of the fakes; each one was refused. */
  escaped: string[];
  /** The ID token the last /v1/auth/code answer carried. */
  idToken: string;
  /** The scopes the last authorization request asked for. */
  lastScope: string;
  googleAnswer: GoogleAnswer;
  codeAnswer: CodeAnswer;
  renewAnswer: RenewAnswer;
  /** Added to the stand-in's clock when minting an ID token, so page.clock time can be followed. */
  clockOffsetMs: number;
}

const b64url = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An invented ID token shaped as the site reads it: signature never checked here. */
const idTokenFor = (sub: string, nowMs: number): string => {
  const exp = Math.floor(nowMs / 1000) + 3600;
  return [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({ email: EMAIL, email_verified: true, sub, exp }),
    'fake-signature',
  ].join('.');
};

const meBody = {
  email: EMAIL,
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS.
const cors = (origin: string, methods = 'GET, POST, OPTIONS') => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': methods,
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const FAKE_CLIENT_APP = 'test-client.apps.example';

const fakeGisScript = `
(() => {
  const enc = (o) => btoa(JSON.stringify(o)).split('+').join('-').split('/').join('_').replace(/=+$/, '');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [enc({ alg: 'RS256', typ: 'JWT' }),
          enc({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: ${JSON.stringify(ACCOUNT_SUB)}, exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

interface DriveFile {
  id: string;
  name: string;
  appProperties: Record<string, string>;
}

interface FakeSession {
  sub: string;
  drive: boolean;
  scopes: string[];
}

/** Reads the metadata and the record out of a Drive multipart upload, as the client sends them. */
const readMultipart = (body: string, contentType: string): { meta: Record<string, unknown>; record: unknown } => {
  try {
    const match = /boundary=([^;]+)/i.exec(contentType);
    const first = body.indexOf('\r\n\r\n');
    const metaEnd = body.indexOf('\r\n--', first);
    if (first < 0 || metaEnd < 0 || match === null) return { meta: {}, record: null };
    const meta = JSON.parse(body.slice(first + 4, metaEnd)) as Record<string, unknown>;
    const second = body.indexOf('\r\n\r\n', metaEnd);
    const secondEnd = body.indexOf('\r\n--', second);
    if (second < 0 || secondEnd < 0) return { meta, record: null };
    return { meta, record: JSON.parse(body.slice(second + 4, secondEnd)) as unknown };
  } catch {
    return { meta: {}, record: null };
  }
};

const readJsonObject = (raw: string): Record<string, unknown> | null => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
};

/**
 * Fakes Google's authorization page, the relay's auth routes (config, code, renew, signout, disconnect and me) and
 * Drive's addresses, following the third-version bodies and answers. The catch-all is registered first, so the
 * fakes, added after it, answer first.
 */
export const fakeOneSignIn = async (page: Page, options: OneSignInOptions = {}): Promise<OneSignInWorld> => {
  const world: OneSignInWorld = {
    authRequests: [],
    codeCalls: [],
    relayAuthPaths: [],
    renewRequests: [],
    signOutRequests: [],
    disconnectRequests: [],
    configCalls: 0,
    renewCalls: 0,
    signOutCalls: 0,
    disconnectCalls: 0,
    meCalls: 0,
    gisRequests: [],
    drive: { about: 0, list: 0, uploads: [], downloads: 0, deletes: 0 },
    requests: [],
    escaped: [],
    idToken: '',
    lastScope: '',
    googleAnswer: options.googleAnswer ?? 'code',
    codeAnswer: options.codeAnswer ?? 'ok',
    renewAnswer: options.renewAnswer ?? 'ok',
    clockOffsetMs: 0,
  };
  const files: { resource: DriveFile; record: unknown }[] = [];
  /** The renewable sessions /code stored, keyed by the renewal key: the key itself is the handle here. */
  const sessions = new Map<string, FakeSession>();
  const nowMs = (): number => Date.now() + world.clockOffsetMs;
  const grantFor = (session: FakeSession) =>
    session.drive && session.scopes.includes(DRIVE_SCOPE)
      ? { state: 'granted' as const, accessToken: DRIVE_TOKEN, expiresInSeconds: 3600 }
      : { state: 'off' as const };
  const pageOrigin = (): string => {
    try {
      const url = new URL(page.url());
      if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return url.origin;
    } catch {
      // No page yet: the default test port is the only origin a request can come from.
    }
    return 'http://127.0.0.1:5173';
  };

  page.on('request', (req) => {
    world.requests.push({
      url: req.url(),
      method: req.method(),
      postData: req.postData() ?? '',
      headers: req.headers(),
    });
  });

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    world.escaped.push(`${url.origin}${url.pathname}`);
    return route.abort('blockedbyclient');
  });

  await page.route('https://accounts.google.com/gsi/client**', (route) => {
    world.gisRequests.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript });
  });

  // Google's authorization page: a 302 back to the site root with a code and the state it was given, or with the
  // error a silent try gets when Google cannot answer without a screen.
  await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
    const url = new URL(route.request().url());
    world.authRequests.push(url);
    world.lastScope = url.searchParams.get('scope') ?? '';
    if (url.searchParams.get('client_id') !== FAKE_CLIENT_APP) {
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_client' }) });
    }
    const redirectUri = url.searchParams.get('redirect_uri') ?? '';
    const state = url.searchParams.get('state') ?? '';
    if (redirectUri === '') return route.fulfill({ status: 400, contentType: 'text/plain', body: 'no redirect' });
    const target = new URL(redirectUri);
    if (world.googleAnswer === 'code') {
      target.searchParams.set('code', CODE);
      target.searchParams.set('state', state);
      if (world.lastScope !== '') target.searchParams.set('scope', world.lastScope);
    } else {
      target.searchParams.set('error', world.googleAnswer === 'quiet' ? 'interaction_required' : 'access_denied');
      target.searchParams.set('state', state);
    }
    if (options.returnExtra !== undefined) {
      const [query, hash = ''] = options.returnExtra.split('#');
      for (const [key, value] of new URLSearchParams(query)) target.searchParams.set(key, value);
      if (hash !== '') target.hash = `#${hash}`;
    }
    return route.fulfill({ status: 302, headers: { location: target.toString(), 'cache-control': 'no-store' }, body: '' });
  });

  // Drive's three addresses: about, files and upload. A fresh hidden folder has no files, so a sync that starts by
  // itself is proved by the about and list calls and by the Saved to Drive line.
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? pageOrigin();
    const methods = 'GET, POST, DELETE, OPTIONS';
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin, methods) });
    const headers = { ...cors(origin, methods), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const url = new URL(req.url());
    if (url.pathname === '/drive/v3/about' && req.method() === 'GET') {
      world.drive.about += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { emailAddress: EMAIL } }) });
    }
    if (url.pathname === '/drive/v3/files' && req.method() === 'GET') {
      world.drive.list += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ files: files.map((file) => file.resource) }) });
    }
    if (url.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
      const { meta, record } = readMultipart(req.postData() ?? '', (await req.headerValue('content-type')) ?? '');
      const id = `fake-file-${files.length + 1}`;
      const resource: DriveFile = {
        id,
        name: typeof meta.name === 'string' ? meta.name : `draft-${id}.json`,
        appProperties: (meta.appProperties ?? {}) as Record<string, string>,
      };
      files.push({ resource, record });
      world.drive.uploads.push(resource.name);
      return route.fulfill({ status: 200, headers, body: JSON.stringify(resource) });
    }
    const fileAt = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (fileAt !== null) {
      const id = decodeURIComponent(fileAt[1] ?? '');
      const at = files.findIndex((file) => file.resource.id === id);
      if (req.method() === 'DELETE') {
        world.drive.deletes += 1;
        if (at >= 0) files.splice(at, 1);
        return route.fulfill({ status: 204, headers: cors(origin, methods), body: '' });
      }
      if (req.method() === 'GET') {
        if (at < 0) return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'not found' } }) });
        world.drive.downloads += 1;
        return route.fulfill({ status: 200, headers, body: JSON.stringify(files[at]?.record ?? null) });
      }
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'no such fake Drive address' } }) });
  });

  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? pageOrigin();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    const path = new URL(req.url()).pathname;
    const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const authorization = req.headers()['authorization'] ?? null;
    const badRequest = () =>
      route.fulfill({ status: 400, headers, body: JSON.stringify({ error: { code: 'bad_request', message: 'The request is missing a valid field.' } }) });
    const unauthenticated = () =>
      route.fulfill({ status: 401, headers, body: JSON.stringify({ error: { code: 'unauthenticated', message: 'Sign in again.' } }) });
    const unavailable = () =>
      route.fulfill({ status: 503, headers, body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'A service could not be reached.' } }) });
    if (path.startsWith('/v1/auth/')) world.relayAuthPaths.push(`${req.method()} ${path}`);
    if (path === '/v1/auth/config') {
      world.configCalls += 1;
      if (req.method() !== 'GET') return route.fulfill({ status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'generic' } }) });
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: options.oneSignIn ?? true }) });
    }
    if (path === '/v1/auth/code') {
      if (req.method() !== 'POST') return route.fulfill({ status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'generic' } }) });
      const parsed = readJsonObject(req.postData() ?? '');
      const bodyKeys = parsed === null ? [] : Object.keys(parsed).sort();
      const code = parsed !== null && typeof parsed.code === 'string' ? parsed.code : '';
      const codeVerifier = parsed !== null && typeof parsed.codeVerifier === 'string' ? parsed.codeVerifier : '';
      const drive = parsed !== null && typeof parsed.drive === 'boolean' ? parsed.drive : null;
      const browser = parsed !== null && typeof parsed.browser === 'string' ? parsed.browser : null;
      world.codeCalls.push({ code, codeVerifier, drive, browser, bodyKeys });
      // The third-version body is exactly { code, codeVerifier, drive, browser }; an unknown or missing field is refused.
      if (
        parsed === null || code === '' || codeVerifier === '' || drive === null ||
        browser === null || !/^[A-Za-z0-9_-]{22,64}$/.test(browser) ||
        bodyKeys.join(',') !== 'browser,code,codeVerifier,drive' || authorization !== null
      ) {
        return badRequest();
      }
      if (world.codeAnswer === 'not_allowed') {
        return route.fulfill({ status: 403, headers, body: JSON.stringify({ error: { code: 'not_allowed', message: 'This account is not approved.' } }) });
      }
      if (world.codeAnswer === 'refused') return unauthenticated();
      if (world.codeAnswer === 'unavailable') return unavailable();
      const token = idTokenFor(ACCOUNT_SUB, nowMs());
      world.idToken = token;
      const scopes = world.lastScope.split(' ').filter((scope) => scope !== '');
      const session: FakeSession = { sub: ACCOUNT_SUB, drive, scopes };
      sessions.set(RENEW_KEY, session);
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ idToken: token, drive: grantFor(session), renewKey: RENEW_KEY, needsConsent: false }),
      });
    }
    if (path === '/v1/auth/renew') {
      world.renewCalls += 1;
      if (req.method() !== 'POST') return route.fulfill({ status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'generic' } }) });
      const parsed = readJsonObject(req.postData() ?? '');
      const bodyKeys = parsed === null ? [] : Object.keys(parsed).sort();
      const sub = parsed !== null && typeof parsed.sub === 'string' ? parsed.sub : '';
      const renewKey = parsed !== null && typeof parsed.renewKey === 'string' ? parsed.renewKey : '';
      const recordRenew = (status: number, driveAnswer: 'granted' | 'off' | null): void => {
        world.renewRequests.push({ sub, renewKey, bodyKeys, authorization, status, drive: driveAnswer });
      };
      if (parsed === null || sub === '' || renewKey === '' || bodyKeys.join(',') !== 'renewKey,sub') {
        recordRenew(400, null);
        return badRequest();
      }
      if (world.renewAnswer === 'unavailable') {
        recordRenew(503, null);
        return unavailable();
      }
      if (world.renewAnswer === 'refused') {
        recordRenew(401, null);
        return unauthenticated();
      }
      const session = sessions.get(renewKey);
      if (session === undefined || session.sub !== sub) {
        recordRenew(401, null);
        return unauthenticated();
      }
      const driveAnswer = grantFor(session);
      recordRenew(200, driveAnswer.state);
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ idToken: idTokenFor(session.sub, nowMs()), drive: driveAnswer }),
      });
    }
    if (path === '/v1/auth/signout') {
      world.signOutCalls += 1;
      if (req.method() !== 'POST') return route.fulfill({ status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'generic' } }) });
      const parsed = readJsonObject(req.postData() ?? '');
      const bodyKeys = parsed === null ? [] : Object.keys(parsed).sort();
      const sub = parsed !== null && typeof parsed.sub === 'string' ? parsed.sub : '';
      const renewKey = parsed !== null && typeof parsed.renewKey === 'string' ? parsed.renewKey : '';
      world.signOutRequests.push({ sub, renewKey, bodyKeys, authorization });
      if (parsed === null || sub === '' || renewKey === '' || bodyKeys.join(',') !== 'renewKey,sub') {
        return badRequest();
      }
      const session = sessions.get(renewKey);
      if (session !== undefined && session.sub === sub) sessions.delete(renewKey);
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ signedOut: true }) });
    }
    if (path === '/v1/auth/disconnect') {
      world.disconnectCalls += 1;
      if (req.method() !== 'POST') return route.fulfill({ status: 405, headers, body: JSON.stringify({ error: { code: 'method_not_allowed', message: 'generic' } }) });
      const parsed = readJsonObject(req.postData() ?? '');
      const bodyKeys = parsed === null ? [] : Object.keys(parsed).sort();
      const driveToken = parsed !== null && typeof parsed.driveToken === 'string' ? parsed.driveToken : null;
      const signedIn = authorization !== null && authorization.startsWith('Bearer ');
      const status = !signedIn ? 401 : parsed === null || bodyKeys.join(',') !== 'driveToken' ? 400 : 200;
      world.disconnectRequests.push({ driveToken, bodyKeys, authorization, status });
      if (!signedIn) return unauthenticated();
      if (parsed === null || bodyKeys.join(',') !== 'driveToken') return badRequest();
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ disconnected: options.disconnectAnswer ?? true }) });
    }
    if (path === '/v1/me') {
      world.meCalls += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'generic' } }) });
  });

  return world;
};

/** Leaves the sign-in record of an earlier visit in localStorage before the page loads, as a reload would see it. */
export const withStoredSignIn = async (page: Page, drive: boolean): Promise<void> => {
  const value = JSON.stringify({ sub: ACCOUNT_SUB, drive });
  await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(SIGNIN_KEY)}, ${JSON.stringify(value)}); } catch {}`);
};

/** Picks the interface language before the page loads. */
export const withUiLang = async (page: Page, lang: 'en' | 'hi'): Promise<void> => {
  await page.addInitScript(`try { localStorage.setItem(${JSON.stringify(UI_LANG_KEY)}, ${JSON.stringify(lang)}); } catch {}`);
};

export interface StoredValues {
  local: Record<string, string>;
  session: Record<string, string>;
}

/** Every key and value kept in localStorage and sessionStorage of the page's own origin. */
export const readStorage = async (page: Page): Promise<StoredValues> => {
  const raw = await page.evaluate<string>(`(() => {
    const read = (store) => {
      const out = {};
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key !== null) out[key] = String(store.getItem(key));
      }
      return out;
    };
    return JSON.stringify({ local: read(localStorage), session: read(sessionStorage) });
  })()`);
  return JSON.parse(raw) as StoredValues;
};

/** The stored draft with this title, as JSON text, from the account's own IndexedDB. Empty string when absent. */
export const storedDraftJson = async (page: Page, title: string): Promise<string> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title });
  const raw = await page.evaluate<string>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    if (!db.objectStoreNames.contains('drafts')) { db.close(); return ''; }
    const tx = db.transaction('drafts', 'readonly');
    const records = await new Promise((resolve, reject) => {
      const all = tx.objectStore('drafts').getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    const found = records.find((record) => record && record.meta && record.meta.title === title);
    return found === undefined ? '' : JSON.stringify(found);
  })(${args})`);
  return raw;
};

export const expectNoSidewaysScroll = async (page: Page, width: number, view: string): Promise<void> => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};
