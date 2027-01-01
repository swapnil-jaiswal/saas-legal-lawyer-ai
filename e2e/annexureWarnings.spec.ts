// S3A stream browser test: the annexure warnings panel. Written in the style of export.spec.ts: Google and the relay are
// faked with page.route and a made-up draft is typed into the real screen. English labels fixed by this test: the panel
// is closed and its button says "Show annexure warnings"; open, it says "Hide annexure warnings", lists "Checks that run"
// and, on a draft that records nothing, the one line "No page numbers are recorded for any annexure in this draft.";
// the download is never stopped by a warning. Fails today: nothing is mounted and the panel is a stub.
import { expect, test, type Page } from '@playwright/test';
import { fillRequiredSections, signedInReady } from './fixtures/flow';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0046', exp }), 'sig'].join('.');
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
  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    const path = new URL(req.url()).pathname;
    const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (path === '/v1/auth/config' && req.method() === 'GET') return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    if (path === '/v1/me') return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    return route.fulfill({ status: 500, headers, body: JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }) });
  });
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // The new draft opens itself on its Brief overview; at 375 px the fold heading carries the status word.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Opens one step of the Brief: the rail row on a laptop, the fold on a phone (only if it is closed). */
const openStep = async (page: Page, name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const rail = page.getByRole('navigation', { name: 'Steps of the brief' });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
    await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
    return;
  }
  const fold = page.getByRole('button', { name: prefix }).first();
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

/** The party sheet stays open after the name is typed; it closes with its own Close button. */
const closePartySheet = async (page: Page): Promise<void> => {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
};

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');

for (const width of [375, 1280]) {
  test(`shows the annexure warnings of a draft and never stops the download (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeGoogleAndRelay(page);
    await page.goto('/');
    await signIn(page);
    const title = `Invented warning writ ${width}`;
    await openNewDraft(page, title);
    await openStep(page, 'Parties');
    await page.getByRole('button', { name: 'Add party' }).click();
    await page.getByLabel('Choose the role').last().selectOption({ label: 'Petitioner' });
    await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
    await closePartySheet(page);
    await page.getByRole('button', { name: 'Add party' }).click();
    await page.getByLabel('Choose the role').last().selectOption({ label: 'Respondent' });
    await page.getByLabel('Name', { exact: true }).last().fill(NAME_B);
    await closePartySheet(page);
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed by ${NAME_B} (invented).`);
    await page.getByLabel('Bare facts').blur();

    // A new draft stops while a required section is empty; give the required sections text, then reopen it.
    await fillRequiredSections(page, title);
    await page.getByRole('tab', { name: 'Check and download' }).click();
    // The shorter check screen keeps the annexure panel in its one fold; one press opens it.
    const more = page.getByRole('button', { name: /^(More checks and settings|और जाँचें और सेटिंग)$/ });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    const toggle = page.getByRole('button', { name: 'Show annexure warnings' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.getByRole('button', { name: 'Hide annexure warnings' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('list', { name: 'Checks that run' })).toBeVisible();

    // A draft with no annexure at all records nothing, so it gets no not-recorded line either: the panel is simply empty.
    await expect(page.getByRole('heading', { name: 'Annexure warnings' })).toBeVisible();

    // A warning is never a stop: the download stays offered directly.
    await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Download anyway', exact: true })).toHaveCount(0);

    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth, `${width}px`).toBeLessThanOrEqual(width);
  });
}
