// End-to-end matter workspace (P2-WEB-WIRING). Google and the relay are faked with page.route; every body sent to
// /v1/model is recorded. Labels come from the real screens: tabs "Entry", "Preview", "Sections", "Questions",
// "Authorities"; PasteEntry "Bare facts", "Review masked text"; MaskPreview "Confirm and send"; PartyRegister "Add party", "Name".
// Same fake sign-in as shell.spec.ts: button "Sign in with Google (test)".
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
  await expect(page.getByText(/of 10 drafts/)).toBeVisible();
};

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Entry' })).toHaveAttribute('aria-selected', 'true');
};

const addParty = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Add party' }).click();
  await page.getByLabel('Name', { exact: true }).last().fill(name);
};

const expectNoHorizontalScroll = async (page: Page, width: number, view: string) => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const NAME_PARTS = ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar'];
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const counter = { used: 3, limit: 10, remaining: 7 };

const extractAnswer = (path: string, body: unknown) => {
  if (path !== '/v1/model') return { status: 404, json: { error: { code: 'not_found', message: 'generic' } } };
  const req = body as { requestId: string; maskedText: string };
  const line = req.maskedText.trim();
  return { status: 200, json: { task: 'extract', requestId: req.requestId, truncated: false, usage, drafts: counter,
    output: { facts: [{ text: line, quote: line }], chronology: [], questions: [] } } };
};

for (const width of [375, 1280]) {
  test(`matter entry previews before sending and never sends a party name (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const relay = await fakeGoogleAndRelay(page, extractAnswer);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented writ ${width}`);
    await expect(page.getByRole('tab', { name: 'Preview' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Sections' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Questions' })).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Entry');

    await addParty(page, NAME_A);
    await addParty(page, NAME_B);
    await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.`);
    await page.getByRole('button', { name: 'Review masked text' }).click();
    await expect(page.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true');
    expect(relay.sent.filter((s) => s.path === '/v1/model')).toHaveLength(0);
    await expectNoHorizontalScroll(page, width, 'Preview');

    const meBefore = relay.meCalls();
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => relay.sent.filter((s) => s.path === '/v1/model').length).toBe(1);
    await expect.poll(() => relay.meCalls()).toBeGreaterThan(meBefore);
    for (const s of relay.sent) for (const n of NAME_PARTS) expect(s.body).not.toContain(n);
  });
}

test('typed text survives a reload once the workspace has saved it', async ({ page }) => {
  await fakeGoogleAndRelay(page, extractAnswer);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented reload writ');
  await page.getByLabel('Bare facts').fill('Invented facts typed before the reload.');
  await page.getByLabel('Bare facts').blur();
  await page.waitForTimeout(300);
  await page.reload();
  // The address names the open draft, so the reload opens it again (design stage 3) and the meter of the lists is not
  // drawn: sign in, then reach the draft from the list as before.
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('button', { name: 'Invented reload writ' }).click();
  await expect(page.getByLabel('Bare facts')).toHaveValue('Invented facts typed before the reload.');
});

test('a surname left in the facts is hidden before anything leaves the browser', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 });
  const relay = await fakeGoogleAndRelay(page, extractAnswer);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented surname writ');
  await addParty(page, NAME_A);
  await addParty(page, NAME_B);
  await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed; Tandakar signed the order on 3 March 2026.`);
  await page.getByRole('button', { name: 'Review masked text' }).click();
  await expect(page.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true');

  const notice = page.getByText(/Part of a party's name is still visible: Tandakar\./);
  await expect(notice).toBeVisible();
  await expectNoHorizontalScroll(page, 375, 'Preview with a visible part of a name');
  expect(relay.sent.filter((s) => s.path === '/v1/model')).toHaveLength(0);

  await page.getByRole('button', { name: 'Hide Tandakar' }).click();
  await expect(page.getByRole('button', { name: 'Hide Tandakar' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Masked text' })).not.toContainText('Tandakar');

  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect.poll(() => relay.sent.filter((s) => s.path === '/v1/model').length).toBe(1);
  for (const s of relay.sent) expect(s.body).not.toContain('Tandakar');
});

test('a blank party row does not open the review, and typing keeps spaces and lines in aliases', async ({ page }) => {
  await fakeGoogleAndRelay(page, extractAnswer);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented blank party writ');
  await page.getByRole('button', { name: 'Add party' }).click();
  const review = page.getByRole('button', { name: 'Review masked text' });
  await expect(review).toBeDisabled();
  await expect(page.getByText(/Add at least one party to the register/i)).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await expect(review).toBeEnabled();
  const aliases = page.getByLabel('Aliases').last();
  await aliases.click();
  await page.keyboard.type('Blue Stone');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Wind Crest');
  await expect(aliases).toHaveValue('Blue Stone\nWind Crest');
});
