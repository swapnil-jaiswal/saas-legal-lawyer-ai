// End-to-end shell test (P1-WEB-WIRING). page.route fakes the Google Identity Services script
// and the relay's /v1/me, so no real Google account or relay is used. The fake ID token is
// built at runtime inside the page. The fake sign-in button is labelled "Sign in with Google (test)".
// Labels shared with the unit tests: navigation "Main", button "Menu", nav item "Drafts",
// text box "Title", button "Create draft".
import { expect, test, type Page } from '@playwright/test';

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
    drafts: { used: 2, limit: 6, remaining: 4 },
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
  await expect(page.getByText(/of 6 drafts/)).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await fakeGoogleAndRelay(page);
});

test('sign-in flow shows the usage meter', async ({ page }) => {
  await page.goto('/');
  await signIn(page);
});

test('phone layout has a Menu button and no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth).toBeLessThanOrEqual(375);
});

test('laptop layout shows the navigation without the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
});

test('a created draft is still listed after reload', async ({ page }) => {
  await page.goto('/');
  await signIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await nav.getByRole('button', { name: 'Drafts' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Invented e2e petition');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByText('Invented e2e petition')).toBeVisible();

  await page.reload();
  await signIn(page);
  if (await menu.isVisible()) await menu.click();
  await nav.getByRole('button', { name: 'Drafts' }).click();
  await expect(page.getByText('Invented e2e petition')).toBeVisible();
});
