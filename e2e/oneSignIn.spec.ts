// One sign-in at the real screens: Google's authorization page, the relay's auth routes and Drive's addresses are
// faked by fixtures/oneSignIn.ts, so nothing leaves the browser. Every case here follows docs/ONE_SIGN_IN.md and the
// words the screens show: the two sign-in buttons, the quiet Drive line, the notices and the Drive question. The
// other pieces are built beside this one; these tests exercise the whole way in once they are wired together.
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_SUB, CODE, DRIVE_SCOPE, DRIVE_TOKEN, EMAIL, METER, REFRESH_TOKEN, SIGNIN_KEY,
  expectNoSidewaysScroll, fakeOneSignIn, readStorage, withStoredSignIn, withUiLang,
  type OneSignInWorld,
} from './fixtures/oneSignIn';

const CONTINUE = 'Continue with Google';
const DEVICE_ONLY = 'Save on this device only';
const DRIVE_WORDS = 'Arzi can see and save only its own files in your Google Drive.';
const MISMATCH_WORDS = 'That sign-in was too old or did not start here. Try again.';
const NOT_ALLOWED_WORDS = 'This account is not on the approved list. Ask the office to add it, then sign in again.';
const ANOTHER_ACCOUNT = 'Use another Google account';

/** The one authorization request a test expects, with a clear failure when the site made none. */
const onlyAuthRequest = (world: OneSignInWorld): URL => {
  const url = world.authRequests[0];
  if (url === undefined) throw new Error('the site made no authorization request');
  return url;
};

const scopesOf = (url: URL): string[] =>
  (url.searchParams.get('scope') ?? '').split(' ').filter((scope) => scope !== '');

const originNow = (page: Page): string => new URL(page.url()).origin;

test('the first sign-in with Drive starts saving by itself', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');

  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByText(DRIVE_WORDS)).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  await page.getByRole('button', { name: CONTINUE }).click();
  await expect(page.getByText(METER).first()).toBeVisible();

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

  // The code and its verifier reached the relay, in the shape the contract fixes.
  expect(world.codeCalls).toHaveLength(1);
  const exchange = world.codeCalls[0];
  expect(exchange?.code).toBe(CODE);
  expect(exchange?.codeVerifier ?? '').toMatch(/^[A-Za-z0-9._~-]{43,128}$/);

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
  await page.getByRole('button', { name: DEVICE_ONLY }).click();
  await expect(page.getByText(METER).first()).toBeVisible();

  const auth = onlyAuthRequest(world);
  const scopes = scopesOf(auth);
  expect(scopes).toContain('openid');
  expect(scopes).toContain('email');
  expect(scopes).toContain('profile');
  expect(scopes).not.toContain(DRIVE_SCOPE);
  expect(auth.searchParams.get('scope') ?? '').not.toContain('drive');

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
  await expect(page.getByText(METER).first()).toBeVisible();
  await expect.poll(() => world.drive.list).toBeGreaterThan(0);
  const before = world.authRequests.length;
  const origin = originNow(page);

  await page.reload();
  await expect(page.getByText(METER).first()).toBeVisible();
  await expect.poll(() => world.authRequests.length).toBe(before + 1);

  // The one redirect this load made was silent, carrying the account id and never the email.
  const silent = world.authRequests[world.authRequests.length - 1];
  expect(silent?.searchParams.get('prompt')).toBe('none');
  expect(silent?.searchParams.get('login_hint')).toBe(ACCOUNT_SUB);
  expect(silent?.searchParams.get('login_hint')).not.toContain(EMAIL);
  expect(silent?.searchParams.get('redirect_uri')).toBe(`${origin}/`);
  expect(world.authRequests.length).toBe(before + 1);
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
  const world = await fakeOneSignIn(page, { returnExtra: 'keep=yes#part' });
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await expect(page.getByText(METER).first()).toBeVisible();

  const address = new URL(page.url());
  expect(address.searchParams.has('code')).toBe(false);
  expect(address.searchParams.has('state')).toBe(false);
  expect(address.searchParams.has('scope')).toBe(false);
  expect(address.searchParams.has('error')).toBe(false);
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
});

test('sign out, then reload stays signed out', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await expect(page.getByText(METER).first()).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  const stored = await readStorage(page);
  expect(stored.local[SIGNIN_KEY]).toBeUndefined();
  // Sign out ends this browser's session and does not withdraw the permission at Google.
  expect(world.disconnectCalls).toBe(0);
  expect(world.relayAuthPaths.filter((call) => call.includes('/v1/auth/disconnect'))).toHaveLength(0);

  const before = world.authRequests.length;
  await page.reload();
  await expect(page.getByRole('button', { name: CONTINUE })).toBeVisible();
  await expect(page.getByRole('button', { name: DEVICE_ONLY })).toBeVisible();
  expect(world.authRequests.length).toBe(before);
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
  await expect(page.getByText(METER).first()).toBeVisible();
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

test('the code, the verifier and the tokens are in no browser storage after sign-in', async ({ page }) => {
  const world = await fakeOneSignIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: CONTINUE }).click();
  await expect(page.getByText(METER).first()).toBeVisible();

  const exchange = world.codeCalls[0];
  if (exchange === undefined) throw new Error('the relay was never sent the code');
  const stored = await readStorage(page);
  const all = JSON.stringify(stored);
  expect(stored.session['arzi.signin.request']).toBeUndefined();
  expect(all).not.toContain(CODE);
  expect(all).not.toContain(exchange.codeVerifier);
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
