// N5: a failed drafting call is told to the advocate in words, in both languages, with Try again only where pressing
// again can help. What is proved here: the relay's own English never reaches the screen; the notice says what
// happened, that the text is safe, whether the call counted and what to do now; nothing is sent again by itself; and
// Try again makes the preview again without sending, so the paid call still waits for Confirm and send. The notice in
// Hindi is read after the interface is switched in Settings.
import { expect, test, type Page } from '@playwright/test';
import { signedInReady, openStep, openTab } from './fixtures/flow';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-n5', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {}, disableAutoSelect: () => {},
  } } };
})();
`;

const meBody = {
  email: 'advocate' + '@' + 'example.com',
  month: '2026-12',
  usage: { month: '2026-12', drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

/** The relay, faked: /v1/me answers, and every /v1/model answers with the given refusal. */
const fakeRelay = async (page: Page, refusal: { status: number; code: string; message: string }) => {
  let modelCalls = 0;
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
    if (path === '/v1/model') {
      modelCalls += 1;
      return route.fulfill({
        status: refusal.status, headers,
        body: JSON.stringify({ error: { code: refusal.code, message: refusal.message, retryable: true } }),
      });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
  return { modelCalls: () => modelCalls };
};

const signInAndOpenDraft = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented fault words writ');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage, at its Overview step.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  // One party, so the mask map has a name to hide and the request can be built.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill('Varun Mistwold');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** On the Draft stage, generate the first section that needs no confirmed fact and send it, so the fake relay refuses it. */
const sendSection = async (page: Page): Promise<void> => {
  await openTab(page, 'Draft');
  // Stage 6: the Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section', disabled: false }).first().click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
};

test('a timed out drafting call is told in words, and nothing repeats on its own at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const relay = await fakeRelay(page, { status: 504, code: 'upstream_timeout', message: 'Owner: provider timed out' });
  await signInAndOpenDraft(page);
  await sendSection(page);
  await expect.poll(relay.modelCalls).toBe(1);

  const notice = page.getByRole('alert').filter({ hasText: 'The service took too long to answer' });
  await expect(notice).toBeVisible();
  // What happened, the text safe, whether it counted, what to do now: all four, and never the relay's own words.
  await expect(notice).toContainText('The service took too long to answer, so this call was stopped.');
  await expect(notice).toContainText('Your text is safe. Nothing you typed was changed or lost.');
  await expect(notice).toContainText('The app cannot tell whether this call used part of a monthly draft.');
  await expect(notice).toContainText('Press Try again. Nothing more is sent until you do.');
  await expect(notice).toContainText('The app will not repeat this call by itself.');
  await expect(page.getByText('Owner: provider timed out')).toHaveCount(0);

  // Nothing is sent again by itself, even after the notice has been on the screen for a while.
  await page.waitForTimeout(1200);
  expect(relay.modelCalls()).toBe(1);

  // Try again makes the preview again. The call itself still waits for Confirm and send.
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Confirm and send' }).first()).toBeVisible();
  expect(relay.modelCalls()).toBe(1);

  // No sideways scroll on a phone width.
  const scrolls = await page.evaluate<boolean>('document.documentElement.scrollWidth > document.documentElement.clientWidth');
  expect(scrolls).toBe(false);
});

test('a notice already on the screen reads in Hindi after the interface is switched', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const relay = await fakeRelay(page, { status: 503, code: 'upstream_unavailable', message: 'Owner: service busy' });
  await signInAndOpenDraft(page);
  await sendSection(page);
  await expect.poll(relay.modelCalls).toBe(1);
  await expect(page.getByRole('alert').filter({ hasText: 'The service is busy at the moment' })).toBeVisible();

  // Settings is a view beside the open draft, and the draft stays mounted while the language changes. At 375 px the
  // navigation folds behind Menu. The interface choice is the first radio group on that screen.
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  // Back to the draft: the notice is still there and is now read in Hindi.
  await page.getByRole('button', { name: 'मसौदे पर वापस' }).click();

  const notice = page.getByRole('alert').filter({ hasText: 'सेवा अभी व्यस्त है' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('सेवा अभी व्यस्त है, इसलिए उसने यह कॉल नहीं ली।');
  await expect(notice).toContainText('आपका पाठ सुरक्षित है।');
  await expect(notice).toContainText('इस कॉल से इस महीने का कोई मसौदा नहीं गया।');
  await expect(notice.getByRole('button', { name: 'फिर कोशिश करें' })).toBeVisible();
  // Still one call: the switch of language sent nothing.
  expect(relay.modelCalls()).toBe(1);
});
