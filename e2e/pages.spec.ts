// End-to-end page settings (PAGES-PLAN, piece PG6-WIRE). Written in the style of export.spec.ts: Google and the relay
// are faked with page.route and the downloaded file is unzipped with the app's real reader. Fails today: the screens
// are stubs and nothing is wired.
// English labels fixed by this test (the pieces write them in the catalogue): settings "Name of the new set",
// "Make set", "Change values", "Default for {doc_type}"; the form "Top margin (mm)", "Font size (pt)",
// "Back to the standard values"; the draft panel "Set of page values".
// Twips: 20 mm is 1134, the shipped top margin of 38.1 mm is 2160. 12 pt is w:sz 24.
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { addParty, fillRequiredSections, NAME_A, NAME_B, openMore, signedInReady } from './fixtures/flow';
import { readZipEntry } from '../apps/web/src/export/zip';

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

type Sent = { path: string; body: string };
const fakeGoogleAndRelay = async (page: Page) => {
  const sent: Sent[] = [];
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
    sent.push({ path, body: req.postData() ?? '' });
    return route.fulfill({ status: 500, headers, body: JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }) });
  });
  return { sent };
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(inflateRawSync(b));
const entryText = async (zip: Uint8Array, name: string): Promise<string | null> => {
  const bytes = await readZipEntry(zip, name, inflate);
  return bytes === null ? null : new TextDecoder().decode(bytes);
};

const goTo = async (page: Page, view: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: view }).click();
};

// The page sets sit inside the closed "Court formats (advanced)" fold of Settings; open it when it is shut.
const openCourtFormats = async (page: Page) => {
  const name = page.getByLabel('Name of the new set');
  if (!(await name.isVisible())) await page.getByText('Court formats (advanced)', { exact: true }).click();
  await expect(name).toBeVisible();
};

const download = async (page: Page): Promise<{ doc: string; styles: string }> => {
  await page.getByRole('tab', { name: 'Check and download', exact: true }).click();
  // A paper with open points offers "Download anyway", which asks once ("Yes, download anyway") before saving.
  const direct = page.getByRole('button', { name: 'Download Word file' });
  const anyway = page.getByRole('button', { name: 'Download anyway' });
  await expect(direct.or(anyway)).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    if (await direct.isVisible()) { await direct.click(); return; }
    await anyway.click();
    await page.getByRole('button', { name: 'Yes, download anyway' }).click();
  })()]);
  const zip = new Uint8Array(await readFile(await file.path()));
  return { doc: (await entryText(zip, 'word/document.xml')) ?? '', styles: (await entryText(zip, 'word/styles.xml')) ?? '' };
};

const SET = 'Invented Forum Pages';

for (const width of [375, 1280]) {
  test(`a named set of page values reaches the file, stays a copy in the draft, and goes back to the standard (${width}px)`,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      const relay = await fakeGoogleAndRelay(page);
      await page.goto('/');
      await signIn(page);

      // Settings: make the set, change two values, make it the default of the first document type.
      await goTo(page, 'Settings');
      await openCourtFormats(page);
      await page.getByLabel('Name of the new set').fill(SET);
      await page.getByRole('button', { name: 'Make set' }).click();
      const card = page.getByRole('region', { name: SET });
      await card.getByRole('button', { name: 'Change values' }).click();
      await card.getByLabel('Top margin (mm)').fill('20');
      await card.getByLabel('Font size (pt)').fill('12');
      await card.getByLabel('Font size (pt)').blur();
      const firstDefault = page.getByLabel(/^Default for /).first();
      await firstDefault.selectOption({ label: SET });
      const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
      expect(scrollWidth, `Settings at ${width}px`).toBeLessThanOrEqual(width);

      // The set stays on this device. The signed-in session lives in memory only, so a reload signs the advocate out
      // and the sign-in is repeated here (as shell.spec.ts and matter.spec.ts do); the set itself is read from storage.
      await page.reload();
      await signIn(page);
      await goTo(page, 'Settings');
      await openCourtFormats(page);
      await expect(page.getByRole('region', { name: SET })).toBeVisible();

      // A new draft takes a copy of the default set.
      await goTo(page, 'Drafts');
      const title = `Invented pages writ ${width}`;
      await page.getByRole('textbox', { name: 'Case title' }).fill(title);
      await page.getByRole('button', { name: 'Create and open draft' }).click();
      // The new draft opens itself on its Brief; the bare facts sit in its order step.
      await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
      const rail = page.getByRole('navigation', { name: 'Steps of the brief' });
      if (await rail.isVisible()) {
        await rail.getByRole('button', { name: /^The order and the facts/ }).click();
      } else {
        const fold = page.getByRole('button', { name: /^The order and the facts/ }).first();
        if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
      }
      await page.getByLabel('Bare facts').fill('An invented fact for the page test.');
      await page.getByLabel('Bare facts').blur();
      // The download waits for complete party names and the facts the paper needs.
      await addParty(page, NAME_A, 'Petitioner');
      await addParty(page, NAME_B, 'Respondent');
      // A new draft stops while a required section is empty; give the required sections text, then reopen it.
      await fillRequiredSections(page, title);
      const first = await download(page);
      expect(first.doc).toMatch(/<w:pgMar[^>]*w:top="1134"/);
      expect(first.styles).toContain('<w:sz w:val="24"/>');
      // The draft's page values sit behind the "Page settings of this draft" toggle, itself under "More checks and
      // settings" on the check stage.
      await openMore(page);
      const pageSettings = page.getByRole('button', { name: 'Page settings of this draft' });
      if ((await pageSettings.getAttribute('aria-expanded')) !== 'true') await pageSettings.click();
      await expect(page.getByLabel('Set of page values')).toHaveValue(/.+/);

      // Back to the standard values: the shipped template prints again.
      await page.getByRole('button', { name: 'Back to the standard values' }).click();
      const second = await download(page);
      expect(second.doc).toMatch(/<w:pgMar[^>]*w:top="2160"/);
      expect(second.styles).not.toContain('<w:sz w:val="24"/>');

      // Page settings are local: nothing reached the relay.
      expect(relay.sent).toHaveLength(0);
    });
}