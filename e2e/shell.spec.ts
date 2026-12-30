// End-to-end shell test (P1-WEB-WIRING). page.route fakes the Google Identity Services script
// and the relay's /v1/me, so no real Google account or relay is used. The fake ID token is
// built at runtime inside the page. The fake sign-in button is labelled "Sign in with Google (test)".
// Labels shared with the unit tests: navigation "Main", button "Menu", nav item "Drafts",
// text box "Title", button "Create and open draft".
import { expect, test, type Page } from '@playwright/test';
import { openSettings, signedInReady } from './fixtures/flow';

const fakeGisScript = `
(() => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [b64url({ alg: 'RS256', typ: 'JWT' }),
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0001', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

const meBody = {
  email: 'advocate' + '@' + 'example.com',
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS (no wildcard, E21).
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const fakeGoogleAndRelay = async (page: Page) => {
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript }),
  );
  await page.route('**/v1/auth/config', async (route) => {
    const origin = (await route.request().headerValue('origin')) ?? new URL(page.url()).origin;
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    return route.fulfill({
      status: 200,
      headers: { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ oneSignIn: false }),
    });
  });
  await page.route('**/v1/me', async (route) => {
    const origin = (await route.request().headerValue('origin')) ?? new URL(page.url()).origin;
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    return route.fulfill({
      status: 200,
      headers: { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify(meBody),
    });
  });
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

test.beforeEach(async ({ page }) => {
  await fakeGoogleAndRelay(page);
});

test('sign-in opens the signed-in workspace, and the usage meter is in Settings', async ({ page }) => {
  await page.goto('/');
  await signIn(page);
  await openSettings(page);
  await expect(page.getByText(/of 10 drafts/)).toBeVisible();
});

test('phone layout has the four views in a bar at its foot and no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
  // The bar stays at the foot of the window, also when the page has moved.
  const bar = page.getByRole('navigation', { name: 'Main' });
  const footOfBar = async (): Promise<number> => {
    const box = await bar.boundingBox();
    return box === null ? -1 : Math.round(box.y + box.height);
  };
  expect(await footOfBar()).toBe(812);

  // Another view starts at its first line, also when the page before it was scrolled.
  await bar.getByRole('button', { name: 'Drafts' }).click();
  await page.evaluate('window.scrollTo(0, 300)');
  await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(0);
  await bar.getByRole('button', { name: 'Settings' }).click();
  await expect.poll(() => page.evaluate<number>('window.scrollY')).toBe(0);

  // A title with no space to break at, and a long note: the widest content the card, the
  // open draft and the lists ever hold. Without them this test only measured empty views.
  const title = 'Inventedpetitionchallengingtheimpugnedorderandaskingforstaywithoutanybreakbetweenthewords';
  const note =
    'Invented note for this draft: check the annexures, list the dates of the impugned orders and the ' +
    'interim application, and confirm the vakalatnama is signed. InventedUnbrokenSuffixForWidth.';

  const openView = async (label: 'Dates due' | 'Drafts' | 'Backup') => {
    const menu = page.getByRole('button', { name: 'Menu' });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: label }).click();
  };
  const expectNoHorizontalScroll = async (view: string) => {
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth, `${view} at 375px`).toBeLessThanOrEqual(375);
  };

  await openView('Drafts');
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6 opens the new draft at once; the row and its dates live on the drafts list.
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  // The note lives inside the row's Edit dates fold (design stage 3), so the fold is opened first.
  await page.locator('li.draft-row').filter({ hasText: title }).getByRole('button', { name: 'Dates' }).click();
  await page.getByLabel('Note').fill(note);
  await expect(page.getByLabel('Note')).toHaveValue(note);
  // Drafts is longer than the window: the page moves and the bar does not.
  await page.evaluate('window.scrollTo(0, 300)');
  await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(0);
  expect(await footOfBar()).toBe(812);
  await expectNoHorizontalScroll('Drafts');

  // The open draft's own page for the same draft. Deleting lives in the "Draft actions" menu of the header.
  await page.getByRole('button', { name: title }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete this draft' })).toBeVisible();
  await expectNoHorizontalScroll('open draft');

  // Due, with the long title in the list. The bar at the top names the draft that is still open.
  await openView('Dates due');
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  await expectNoHorizontalScroll('Dates due');

  // Backup, with the export and import forms.
  await openView('Backup');
  await expect(page.getByRole('button', { name: 'Export backup' })).toBeVisible();
  await expectNoHorizontalScroll('Backup');
});

test('laptop layout shows the navigation in a rail on the left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
  const railNav = page.getByRole('navigation', { name: 'Main' });
  // In a very short window the rail scrolls on its own, so its last view can still be reached.
  await page.setViewportSize({ width: 1280, height: 180 });
  await railNav.getByRole('button', { name: 'Settings' }).focus();
  const last = await railNav.getByRole('button', { name: 'Settings' }).boundingBox();
  expect(last!.y + last!.height, 'Settings is inside the window').toBeLessThanOrEqual(180);
  const wider = await railNav.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(wider, 'the views stay in one column').toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  const rail = await railNav.boundingBox();
  const body = await page.getByRole('main').boundingBox();
  expect(rail, 'the rail is on the page').not.toBeNull();
  expect(rail!.x).toBe(0);
  expect(rail!.x + rail!.width, 'the rail stands beside the page body').toBeLessThanOrEqual(body!.x);
});

test('a created draft is still listed after reload', async ({ page }) => {
  await page.goto('/');
  await signIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await nav.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented e2e petition');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6 opens the new draft at once, under its title.
  await expect(page.getByRole('heading', { name: 'Invented e2e petition', level: 1 })).toBeVisible();

  await page.reload();
  // The address reopens the draft, so the meter of the lists is not drawn: sign in without waiting for it.
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  if (await menu.isVisible()) await menu.click();
  await nav.getByRole('button', { name: 'Drafts', exact: true }).click();
  await expect(page.locator('li.draft-row').filter({ hasText: 'Invented e2e petition' })).toBeVisible();
});
