// The second button under a blocked Download on Check and download: it shows what stops the file, is reachable
// without scrolling from the Download button at 375 and 1280 px, in English and Hindi, and sends the focus to the
// first stop when pressed. A ready paper shows no such button.
import { expect, test, type Page } from '@playwright/test';
import { openStep, openTab, signedInReady, fillRequiredSections } from './fixtures/flow';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0045', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } } ;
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

const fakeRelay = async (page: Page) => {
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

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const NAME_C = ['Orvyn', 'Pellworth'].join(' ');

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Case title' });
  await expect(box.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible({ timeout: 10_000 });
  if (!(await box.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
  await box.fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const addParty = async (page: Page, name: string, role?: 'Petitioner' | 'Respondent') => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  if (role !== undefined) await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const switchUiHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.getByRole('heading', { name: 'सेटिंग्स', exact: true })).toBeVisible();
};

const openDraftRow = async (page: Page, title: string, hindi: boolean) => {
  if (hindi) {
    const menu = page.getByRole('button', { name: /^(Menu|मेन्यू)$/ });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
    await page.getByRole('button', { name: title }).click();
    await expect(page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Check and download', exact: true })).toBeVisible({ timeout: 10_000 });
  await openTab(page, 'Check and download');
};

const inViewport = async (page: Page, locator: ReturnType<Page['locator']>): Promise<boolean> => {
  const box = await locator.boundingBox();
  const size = page.viewportSize();
  if (box === null || size === null) return false;
  return box.y >= 0 && box.y + box.height <= size.height;
};

for (const width of [375, 1280]) {
  for (const lang of ['en', 'hi'] as const) {
    test(`blocked Download shows what stops it (${width}px, ${lang})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      await fakeRelay(page);
      await page.goto('/');
      await signIn(page);
      const readyTitle = `Invented ready paper ${width} ${lang}`;
      const blockedTitle = `Invented stopped paper ${width} ${lang}`;

      // A ready paper: both points are named, nothing blocks.
      await openNewDraft(page, readyTitle);
      await addParty(page, NAME_A, 'Petitioner');
      await addParty(page, NAME_B, 'Respondent');
      await fillRequiredSections(page, readyTitle);

      // A blocked paper: one party has no role yet.
      await openNewDraft(page, blockedTitle);
      await addParty(page, NAME_A);
      await addParty(page, NAME_B, 'Respondent');
      await addParty(page, NAME_C, 'Petitioner');
      await fillRequiredSections(page, blockedTitle);

      if (lang === 'hi') await switchUiHindi(page);
      await openDraftRow(page, blockedTitle, lang === 'hi');

      const downloadName = lang === 'hi' ? 'Word फ़ाइल डाउनलोड करें' : 'Download Word file';
      const stopsName = lang === 'hi' ? 'डाउनलोड क्या रोक रहा है, दिखाएँ' : 'Show what stops the download';
      const prefix = lang === 'hi' ? 'पहली रुकावट:' : 'First stop:';

      const download = page.getByRole('button', { name: downloadName });
      await expect(download).toBeDisabled();
      await download.scrollIntoViewIfNeeded();
      const stopsButton = page.getByRole('button', { name: stopsName });
      await expect(stopsButton).toBeVisible();
      // Reachable without any further scrolling from the Download button, and it stands below it.
      expect(await inViewport(page, stopsButton)).toBe(true);
      const downBox = await download.boundingBox();
      const stopsBox = await stopsButton.boundingBox();
      expect(downBox !== null && stopsBox !== null && stopsBox.y >= downBox.y + downBox.height - 1).toBe(true);

      await stopsButton.click();
      const first = page.locator('[data-export-stop]').first();
      await expect(first).toBeFocused();
      await expect(first).toHaveAttribute('tabindex', '-1');
      const live = page.locator('div[aria-live="polite"]');
      await expect(live).toContainText(prefix);

      // A ready paper shows no such button.
      if (lang === 'hi') {
        const menu = page.getByRole('button', { name: /^(Menu|मेन्यू)$/ });
        if (await menu.isVisible()) await menu.click();
        await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
        await page.getByRole('button', { name: readyTitle }).click();
        await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
        await expect(page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true })).toHaveAttribute('aria-selected', 'true');
      } else {
        await openDraftRow(page, readyTitle, false);
      }
      await expect(page.getByRole('button', { name: downloadName })).toBeEnabled();
      await expect(page.getByRole('button', { name: stopsName })).toHaveCount(0);
    });
  }
}
