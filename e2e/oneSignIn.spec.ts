// One sign-in at the real screens: Google's authorization page, the relay's auth routes and Drive's addresses are
// faked by fixtures/oneSignIn.ts, so nothing leaves the browser. Every case here follows docs/ONE_SIGN_IN.md (third
// version) and the words the screens show: the two sign-in buttons, the quiet Drive line, the notices, the
// "Sign in again" bar and the Drive question. The other pieces are built beside this one; these tests exercise the
// whole way in once they are wired together.
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_SUB, CODE, DRIVE_SCOPE, DRIVE_TOKEN, EMAIL, METER, REFRESH_TOKEN, RENEW_KEY, SIGNIN_KEY,
  expectNoSidewaysScroll, fakeOneSignIn, readStorage, storedDraftJson, withStoredSignIn, withUiLang,
  type OneSignInWorld,
} from './fixtures/oneSignIn';
import { openNewDraft, openSettings, openStep, signedInReady } from './fixtures/flow';

const CONTINUE = 'Continue with Google';
const DEVICE_ONLY = 'Save on this device only';
const DRIVE_WORDS = 'Arzi can see and save only its own files in your Google Drive.';
const MISMATCH_WORDS = 'That sign-in was too old or did not start here. Try again.';
const NOT_ALLOWED_WORDS = 'This account is not on the approved list. Ask the office to add it, then sign in again.';
const ANOTHER_ACCOUNT = 'Use another Google account';
const SIGN_IN_AGAIN = 'Sign in again';
const ENDED_WORDS = 'Your Google sign-in has ended. Your draft stays open.';

/** The one authorization request a test expects, with a clear failure when the site made none. */
const onlyAuthRequest = (world: OneSignInWorld): URL => {
  const url = world.authRequests[0];
  if (url === undefined) throw new Error('the site made no authorization request');
  return url;
};

const scopesOf = (url: URL): string[] =>
  (url.searchParams.get('scope') ?? '').split(' ').filter((scope) => scope !== '');

const originNow = (page: Page): string => new URL(page.url()).origin;

/** Headers and body of one recorded request as a single string, for scanning for a secret. */
const requestText = (seen: { url: string; postData: string; headers: Record<string, string> }): string =>
  `${seen.url} ${seen.postData} ${Object.values(seen.headers).join(' ')}`;

test('the first sign-in with Drive starts saving by itself', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');

  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByText(DRIVE_WORDS)).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  // Wait for the return page to load before asking for the signed-in screen, so the reload is not spent inside the
  // screen's expect budget.
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: CONTINUE }).click()]);
  await signedInReady(page);

  // The authorization request follows the exact shape in docs/ONE_SIGN_IN.md.
  const auth = onlyAuthRequest(world);
  expect(`${auth.origin}${auth.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(auth.searchParams.get('client_id')).toBe('test-client.apps.example');
  expect(auth.searchParams.get('redirect_uri')).toBe(`${originNow(page)}/`);
  expect(auth.searchParams.get('response_type')).toBe('code');
  expect(auth.searchParams.get('code_challenge_method')).toBe('S256');
  expect(auth.searchParams.get('code_challenge') ?? '').toMatch(/^[A-Za-z0-9_-]{43,}$/);
  expect(auth.searchParams.get('state') ?? '').toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(auth.searchParams.get('access_type')).toBe('offline');
  expect(auth.searchParams.get('prompt')).toBeNull();
  expect(auth.searchParams.get('login_hint')).toBeNull();
  expect(auth.searchParams.has('include_granted_scopes')).toBe(false);
  const scopes = scopesOf(auth);
  expect(scopes).toContain('openid');
  expect(scopes).toContain('email');
  expect(scopes).toContain('profile');
  expect(scopes).toContain(DRIVE_SCOPE);

  // The code and its verifier reached the relay in the new body: code, codeVerifier and drive.
  expect(world.codeCalls).toHaveLength(1);
  const exchange = world.codeCalls[0];
  expect(exchange?.code).toBe(CODE);
  expect(exchange?.codeVerifier ?? '').toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
  expect(exchange?.drive).toBe(true);
  expect(exchange?.browser ?? '').toMatch(/^[A-Za-z0-9_-]{22,64}$/);
  expect(exchange?.bodyKeys).toEqual(['browser', 'code', 'codeVerifier', 'drive']);

  // Drive starts saving without a press of Connect or Sync now, and the quiet line says so.
  await expect.poll(() => world.drive.about).toBeGreaterThan(0);
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);
  await expect(page.getByRole('status').filter({ hasText: 'Saved to Drive' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toHaveCount(0);
});

test('Save on this device only never asks for the Drive scope', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  // The press leaves for Google and returns to this page with the code. Wait for that return page to load before
  // asking for the signed-in screen, so the whole reload is not spent inside the screen's expect budget.
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: DEVICE_ONLY }).click()]);
  await signedInReady(page);

  const auth = onlyAuthRequest(world);
  const scopes = scopesOf(auth);
  expect(scopes).toContain('openid');
  expect(scopes).toContain('email');
  expect(scopes).toContain('profile');
  expect(scopes).not.toContain(DRIVE_SCOPE);
  expect(auth.searchParams.get('scope') ?? '').not.toContain('drive');

  // The relay was told this browser chose no Drive, in the new body.
  expect(world.codeCalls).toHaveLength(1);
  expect(world.codeCalls[0]?.drive).toBe(false);
  expect(world.codeCalls[0]?.bodyKeys).toEqual(['browser', 'code', 'codeVerifier', 'drive']);

  // No Drive address is called, and the line offers to connect instead.
  await expect(page.getByRole('status').filter({ hasText: 'Saved on this device only' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
  expect(world.drive.about).toBe(0);
  expect(world.drive.list).toBe(0);
  const stored = await readStorage(page);
  const record = JSON.parse(stored.local[SIGNIN_KEY] ?? '{}') as { sub?: unknown; drive?: unknown };
  expect(record).toEqual({ sub: ACCOUNT_SUB, drive: false });
});

test('reload signs in again without a press', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);
  const before = world.authRequests.length;
  const origin = originNow(page);

  await page.reload();
  await signedInReady(page);
  await expect.poll(() => world.authRequests.length).toBe(before + 1);
  // The restored session reached the usage API: the meter is read once in Settings.
  await openSettings(page);
  await expect(page.getByText(METER).first()).toBeVisible();
  // The dead Legacy font option is gone from the language settings, not hidden.
  await expect(page.getByRole('checkbox', { name: 'Legacy font (Shusha)' })).toHaveCount(0);
  await expect(page.getByText('More typing options', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Write numbers in Devanagari' })).toBeVisible();

  // The one redirect this load made was silent, carrying the account id and never the email, and asked for Drive
  // because the stored record says Google granted it.
  const silent = world.authRequests[world.authRequests.length - 1];
  expect(silent?.searchParams.get('prompt')).toBe('none');
  expect(silent?.searchParams.get('login_hint')).toBe(ACCOUNT_SUB);
  expect(silent?.searchParams.get('login_hint')).not.toContain(EMAIL);
  expect(silent?.searchParams.get('redirect_uri')).toBe(`${origin}/`);
  expect(scopesOf(silent as URL)).toContain(DRIVE_SCOPE);
  expect(world.authRequests.length).toBe(before + 1);
  // The return carried the stored Drive choice into /code's body.
  expect(world.codeCalls[world.codeCalls.length - 1]?.drive).toBe(true);
});

test('a silent try that Google cannot answer shows the buttons and no error', async ({ page }) => {
  await withStoredSignIn(page, true);
  const world = await fakeOneSignIn(page, { googleAnswer: 'quiet' });
  await page.goto('/');

  // The one silent try came back quiet: the buttons show and no notice stands on the screen.
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(world.authRequests).toHaveLength(1);
  expect(world.authRequests[0]?.searchParams.get('prompt')).toBe('none');
  expect(world.codeCalls).toHaveLength(0);
  const address = new URL(page.url());
  expect(address.searchParams.get('error')).toBeNull();
  expect(address.searchParams.get('state')).toBeNull();
});

test('a wrong state shows the message and calls no relay', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/?code=fake-code-1&state=not-our-state');

  await expect(page.getByRole('alert').filter({ hasText: MISMATCH_WORDS })).toBeVisible();
  // No code may be sent anywhere when the state does not match a request started here.
  expect(world.codeCalls).toHaveLength(0);
  expect(world.relayAuthPaths.filter((call) => call.includes('/v1/auth/code'))).toHaveLength(0);
  const address = new URL(page.url());
  expect(address.searchParams.has('code')).toBe(false);
  expect(address.searchParams.has('state')).toBe(false);
});

test('the address holds no code after return', async ({ page }) => {
  // Google may add every extra parameter the site must remove on return; the hash and other parameters stay.
  const extra = [
    'iss=https://accounts.google.com',
    'authuser=0',
    'hd=example.com',
    'prompt=consent',
    'session_state=fake-session-state',
    'error_description=invented-description',
    'error_uri=https://example.com/invented-error',
    'keep=yes#part',
  ].join('&');
  const world = await fakeOneSignIn(page, { returnExtra: extra });
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);

  const address = new URL(page.url());
  for (const name of [
    'code', 'state', 'scope', 'error', 'error_description', 'error_subtype', 'error_uri',
    'iss', 'authuser', 'hd', 'prompt', 'session_state',
  ]) {
    expect(address.searchParams.has(name), `${name} is cleaned`).toBe(false);
  }
  // Other parameters and the hash are kept.
  expect(address.searchParams.get('keep')).toBe('yes');
  expect(address.hash).toBe('#part');
  expect(world.codeCalls[0]?.code).toBe(CODE);
});

test('an account that is not approved is shown the approved-list words', async ({ page }) => {
  const world = await fakeOneSignIn(page, { codeAnswer: 'not_allowed' });
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();

  await expect(page.getByText(NOT_ALLOWED_WORDS)).toBeVisible();
  await expect(page.getByRole('button', { name: ANOTHER_ACCOUNT })).toBeVisible();
  await expect(page.getByText(METER)).toHaveCount(0);
  expect(world.codeCalls).toHaveLength(1);
  // A refused account leaves no remembered sign-in for a later load to follow by itself.
  const stored = await readStorage(page);
  expect(stored.local[SIGNIN_KEY]).toBeUndefined();
});

test('sign out, then reload stays signed out', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  // Sign out tells the relay about this one session with sub and renewKey and no ID token.
  expect(world.signOutCalls).toBe(1);
  const out = world.signOutRequests[0];
  expect(out?.authorization).toBeNull();
  expect(out?.bodyKeys).toEqual(['renewKey', 'sub']);
  expect(out?.sub).toBe(ACCOUNT_SUB);
  expect(out?.renewKey).toBe(RENEW_KEY);
  // localStorage keeps {"choose":true}, so the next press asks Google for the account list.
  const stored = await readStorage(page);
  expect(JSON.parse(stored.local[SIGNIN_KEY] ?? '{}')).toEqual({ choose: true });
  // Sign out ends this browser's session and does not withdraw the permission at Google.
  expect(world.disconnectCalls).toBe(0);
  expect(world.relayAuthPaths.filter((call) => call.includes('/v1/auth/disconnect'))).toHaveLength(0);

  const before = world.authRequests.length;
  await page.reload();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  expect(world.authRequests.length).toBe(before);
});

test('after sign-out the next press asks Google with prompt=select_account', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  const before = world.authRequests.length;

  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: CONTINUE }).click()]);
  await expect.poll(() => world.authRequests.length).toBe(before + 1);
  const next = world.authRequests[before];
  expect(next?.searchParams.get('prompt')).toBe('select_account');
  // Google's account list chooses; no account id is hinted and the email is never anywhere in the address.
  expect(next?.searchParams.get('login_hint')).toBeNull();
  expect(next?.toString()).not.toContain(EMAIL);
  // The request returns with a new code and signs the next person in.
  await signedInReady(page);
  expect(world.codeCalls).toHaveLength(2);
  await openSettings(page);
  await expect(page.getByText(METER).first()).toBeVisible();
});

test('the renewal key is in no storage, no address and no request but renew and signout', async ({ page }) => {
  await page.clock.install({ time: new Date() });
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: CONTINUE }).click()]);
  await signedInReady(page);
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);

  const nothingHere = async (when: string): Promise<void> => {
    const stored = JSON.stringify(await readStorage(page));
    expect(stored, `${when}: storage`).not.toContain(RENEW_KEY);
    expect(page.url(), `${when}: address`).not.toContain(RENEW_KEY);
    for (const seen of world.requests) {
      expect(seen.url, `${when}: request address`).not.toContain(RENEW_KEY);
      expect(Object.values(seen.headers).join(' '), `${when}: request header`).not.toContain(RENEW_KEY);
    }
  };
  await nothingHere('after sign-in');

  // Let the token come near its end: /renew is the one call that carries the key on its way.
  world.clockOffsetMs = 56 * 60_000;
  await page.clock.fastForward(56 * 60_000);
  await expect.poll(() => world.renewCalls).toBe(1);
  expect(world.renewCalls).toBe(1);
  await nothingHere('after renew');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect.poll(() => world.signOutCalls).toBe(1);
  await nothingHere('after sign-out');

  // In every request the page ever made, the key appears only in the bodies of /renew and /signout.
  const carriers = world.requests.filter((seen) => requestText(seen).includes(RENEW_KEY));
  expect(carriers.map((seen) => `${seen.method} ${new URL(seen.url).pathname}`).sort()).toEqual([
    'POST /v1/auth/renew',
    'POST /v1/auth/signout',
  ]);
  // Both are the new body: exactly sub and renewKey, no Authorization header.
  for (const call of world.renewRequests) {
    expect(call.authorization).toBeNull();
    expect(call.bodyKeys).toEqual(['renewKey', 'sub']);
    expect(call.sub).toBe(ACCOUNT_SUB);
    expect(call.renewKey).toBe(RENEW_KEY);
  }
  for (const call of world.signOutRequests) {
    expect(call.authorization).toBeNull();
    expect(call.bodyKeys).toEqual(['renewKey', 'sub']);
  }
});

test('a session saved on this device only never gets a Drive token from renew', async ({ page }) => {
  await page.clock.install({ time: new Date() });
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: DEVICE_ONLY }).click()]);
  await signedInReady(page);
  await expect(page.getByRole('status').filter({ hasText: 'Saved on this device only' }).first()).toBeVisible();
  expect(world.codeCalls[0]?.drive).toBe(false);

  world.clockOffsetMs = 56 * 60_000;
  await page.clock.fastForward(56 * 60_000);
  await expect.poll(() => world.renewCalls).toBe(1);
  const renew = world.renewRequests[0];
  expect(renew?.status).toBe(200);
  expect(renew?.authorization).toBeNull();
  expect(renew?.bodyKeys).toEqual(['renewKey', 'sub']);
  expect(renew?.sub).toBe(ACCOUNT_SUB);
  expect(renew?.renewKey).toBe(RENEW_KEY);
  // The answer is drive off, whatever Google may hold: no Drive token reaches this browser.
  expect(renew?.drive).toBe('off');
  expect(world.drive.about).toBe(0);
  expect(world.drive.list).toBe(0);
  await expect(page.getByRole('status').filter({ hasText: 'Saved on this device only' }).first()).toBeVisible();
});

test('an ended session that cannot be renewed shows Sign in again with the draft open, and saves it before leaving', async ({ page }) => {
  await page.clock.install({ time: new Date() });
  const world = await fakeOneSignIn(page, { renewAnswer: 'refused' });
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);

  // Open a draft and put something in it.
  await openNewDraft(page, 'Invented ended-session draft');
  await openStep(page, 'The order and the facts');
  const facts = page.getByLabel('Bare facts');
  await facts.fill('Invented facts typed before the sign-in ended.');
  await facts.blur();
  await expect.poll(async () => storedDraftJson(page, 'Invented ended-session draft')).toContain(
    'Invented facts typed before the sign-in ended.',
  );

  // Time passes to the renewal point; the relay refuses, so the bar appears.
  world.clockOffsetMs = 56 * 60_000;
  await page.clock.fastForward(56 * 60_000);
  await expect.poll(() => world.renewCalls).toBe(1);
  expect(world.renewRequests[0]?.status).toBe(401);
  const bar = page.getByRole('status').filter({ hasText: ENDED_WORDS });
  await expect(bar).toBeVisible();
  await expect(page.getByRole('button', { name: SIGN_IN_AGAIN })).toBeVisible();
  // The draft is still open under the bar.
  await expect(page.getByRole('tab', { name: 'Brief' })).toHaveAttribute('aria-selected', 'true');
  await expect(facts).toBeVisible();
  await expect(facts).toHaveValue('Invented facts typed before the sign-in ended.');

  // A new line is typed with the timers held, then Sign in again is pressed: it is saved before the page leaves.
  const later = 'Invented facts typed just before Sign in again.';
  await facts.fill(later);
  const before = world.authRequests.length;
  await page.getByRole('button', { name: SIGN_IN_AGAIN }).click();
  await expect.poll(() => world.authRequests.length).toBe(before + 1);
  await signedInReady(page);
  await expect.poll(async () => storedDraftJson(page, 'Invented ended-session draft')).toContain(later);
  // The restored session is live: the meter in Settings answers.
  await openSettings(page);
  await expect(page.getByText(METER).first()).toBeVisible();
});

test('blocked sessionStorage shows the notice and does not leave the page', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.addInitScript(`(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === window.sessionStorage) throw new DOMException('blocked', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  })()`);
  await page.goto('/');
  const before = page.url();
  await page.getByRole('button', { name: CONTINUE }).click();

  // The notice stands, the page is still on its own address and Google was never asked.
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).not.toHaveText('');
  expect(page.url()).toBe(before);
  expect(world.authRequests).toHaveLength(0);
  expect(world.escaped.filter((url) => url.includes('accounts.google.com'))).toHaveLength(0);
});

test('an older relay shows the older button', async ({ page }) => {
  const world = await fakeOneSignIn(page, { oneSignIn: false });
  await page.goto('/');

  await expect(page.getByRole('button', { name: 'Sign in with Google (test)' })).toBeVisible();
  await expect(page.getByRole('button', { name: CONTINUE })).toHaveCount(0);
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toHaveCount(0);
  expect(world.authRequests).toHaveLength(0);
});

test('375 px wide without sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const world = await fakeOneSignIn(page);
  await page.goto('/');

  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  await expectNoSidewaysScroll(page, 375, 'sign in');

  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);
  await expectNoSidewaysScroll(page, 375, 'signed in');
});

test('the sign-in screen reads in Hindi', async ({ page }) => {
  await withUiLang(page, 'hi');
  await fakeOneSignIn(page);
  await page.goto('/');

  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.getByRole('heading', { name: 'Arzi में साइन इन करें' })).toBeVisible();
  // Both sign-in buttons are in Devanagari, and the English words are gone.
  await expect(page.getByRole('button', { name: /[\u0900-\u097F]/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: CONTINUE })).toHaveCount(0);
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toHaveCount(0);
  await expect(page.getByText(DRIVE_WORDS)).toHaveCount(0);
});

test('the code, the verifier, the renewal key and the tokens are in no browser storage after sign-in', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await signedInReady(page);

  const exchange = world.codeCalls[0];
  if (exchange === undefined) throw new Error('the relay was never sent the code');
  const stored = await readStorage(page);
  const all = JSON.stringify(stored);
  expect(stored.session['arzi.signin.request']).toBeUndefined();
  expect(all).not.toContain(CODE);
  expect(all).not.toContain(exchange.codeVerifier);
  expect(all).not.toContain(RENEW_KEY);
  expect(all).not.toContain(world.idToken);
  expect(all).not.toContain(DRIVE_TOKEN);
  expect(all).not.toContain(REFRESH_TOKEN);
  expect(all).not.toContain('verifier');
  expect(all).not.toContain('codeVerifier');

  // localStorage holds only {sub, drive}, and no email.
  const raw = stored.local[SIGNIN_KEY] ?? '';
  const record = JSON.parse(raw) as Record<string, unknown>;
  expect(Object.keys(record).sort()).toEqual(['drive', 'sub']);
  expect(record.sub).toBe(ACCOUNT_SUB);
  expect(record.drive).toBe(true);
  expect(raw).not.toContain(EMAIL);
});

// Keeps the imported helper honest: the relay's /disconnect body is { driveToken } with the signed-in Bearer token.
test('the sign-in world exposes the disconnect shape', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  // The real disconnect flow belongs to the settings screen; this checks the fixture's answer shape directly.
  const answer = await page.evaluate<string>(`(async () => {
    const res = await fetch('/v1/auth/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fake-id-token' },
      body: JSON.stringify({ driveToken: ${JSON.stringify(DRIVE_TOKEN)} }),
    });
    return res.text();
  })()`);
  expect(JSON.parse(answer)).toEqual({ disconnected: true });
  expect(world.disconnectRequests[0]?.driveToken).toBe(DRIVE_TOKEN);
  expect(world.disconnectRequests[0]?.authorization).toBe('Bearer fake-id-token');
  expect(world.disconnectRequests[0]?.status).toBe(200);
  expect(world.disconnectRequests[0]?.bodyKeys).toEqual(['driveToken']);
});
