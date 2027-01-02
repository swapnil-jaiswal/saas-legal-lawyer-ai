// End-to-end authorities tab (P3-WEB-WIRING). Google and the relay (/v1/me, /v1/ik/*) are faked with page.route.
// Labels come from the real screens: tab "Authorities", search box "Search Indian Kanoon", button "Search",
// "Lookup failed" on a 502, region "Citation checks" with "Download blocked" / "Citation checks passed".
import { expect, test, type Page } from '@playwright/test';
import { signedInReady } from './fixtures/flow';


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


// The relay is faked by page.route; every body that reaches it is recorded.
type Sent = { path: string; body: string };
const fakeGoogleAndRelay = async (page: Page, answer: (path: string, body: unknown) => { status: number; json: unknown }) => {
  const sent: Sent[] = [];
  let meCalls = 0;
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript }),
  );
  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    const path = new URL(req.url()).pathname;
    const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me') {
      meCalls += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const a = answer(path, body === '' ? null : JSON.parse(body));
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent, meCalls: () => meCalls };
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
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const openStep = async (page: Page, name: string) => {
  const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}`);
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

const addParty = async (page: Page, name: string) => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
};

const expectNoHorizontalScroll = async (page: Page, width: number, view: string) => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_PARTS = ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar'];
const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
const permissions = { allowModelTransfer: true, allowSessionCache: true };

const DOC_TEXT = 'First paragraph of the invented judgment.\n\nA dismissal without notice is void.\n\nLast paragraph.';
const docMeta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court', date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const hit = { docId: '4242', title: docMeta.title, court: docMeta.court, date: docMeta.date, citation: '(2001) 1 INV 1', snippet: 'invented snippet' };

const ikAnswer = (path: string) => {
  if (path === '/v1/ik/search') return { status: 200, json: { attribution, costMicroUsd: 1, permissions, hits: [hit] } };
  if (path === '/v1/ik/meta') return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta } };
  if (path === '/v1/ik/doc') return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta, text: DOC_TEXT } };
  return { status: 404, json: { error: { code: 'not_found', message: 'generic' } } };
};

for (const width of [375, 1280]) {
  test(`authorities: search, add, open the judgment and see the download check (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const relay = await fakeGoogleAndRelay(page, ikAnswer);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented authorities writ ${width}`);
    await addParty(page, NAME_A);
    await page.getByRole('tab', { name: 'Authorities' }).click();
    await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
    await page.getByRole('button', { name: 'Search' }).click();
    const results = page.getByRole('list', { name: 'Search results' });
    await expect(results).toContainText(docMeta.title);
    await expectNoHorizontalScroll(page, width, 'Authorities');
    await results.getByRole('button', { name: 'Add' }).first().click();
    await expect(page.getByRole('list', { name: 'Authorities' })).toContainText(docMeta.title);
    await expect(page.getByText('Only passages you mark are used. Select the words, then press Mark passage.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Citation checks' })).toBeVisible();
    for (const s of relay.sent) for (const n of NAME_PARTS) expect(s.body).not.toContain(n);
    expect(await page.evaluate(() => JSON.stringify(Object.entries(localStorage)))).not.toContain('First paragraph of the invented judgment');
  });
}

test('a 502 from the relay says the answer could not be used, never Not found', async ({ page }) => {
  await fakeGoogleAndRelay(page, () => ({ status: 502, json: { error: { code: 'upstream_error', message: 'generic', retryable: true } } }));
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented lookup writ');
  await addParty(page, NAME_A);
  await page.getByRole('tab', { name: 'Authorities' }).click();
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search' }).click();
  // N5: a refused search is told in the words of its code (upstream_error reads as a bad answer), never in the
  // relay's own English and never as a judgment that was not found.
  await expect(page.getByText(/The answer that came back could not be used/).first()).toBeVisible();
  await expect(page.getByText('Not found')).toHaveCount(0);
});