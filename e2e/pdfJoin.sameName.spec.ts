// B36: choosing an updated file with the same name again. The file box is cleared after every choice, so the browser
// fires a change event for the same name and the join uses the newer file. Steps follow e2e/pdfJoin.spec.ts: the
// Google sign-in and the relay are faked with page.route, and the PDFs are built here with pdf-lib.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { openMore, signedInReady, waitForPdfFilesRead } from './fixtures/flow';
import { PDFDocument, StandardFonts } from 'pdf-lib';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-b36', exp }), 'sig'].join('.');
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
    drafts: { used: 1, limit: 10, remaining: 9 },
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

/** The fake accounts and relay, and the list of every request that reached the relay. */
const fakeGoogleAndRelay = async (page: Page): Promise<{ sent: string[] }> => {
  const sent: string[] = [];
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
    sent.push(`${path} ${req.postData() ?? ''}`);
    return route.fulfill({ status: 500, headers, body: JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }) });
  });
  return { sent };
};

/** A PDF of the given pages, each holding a word of its own so the page order can be read back. */
const buildPdf = async (words: readonly string[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of words) doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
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

/** Opens one step of the Brief: the rail row on a laptop. */
const openStep = async (page: Page, name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  await page.getByRole('navigation', { name: 'Steps of the brief' })
    .getByRole('button', { name: prefix }).click();
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

/** Two annexures, each with an invented description. */
const addAnnexures = async (page: Page) => {
  await openStep(page, 'Annexures');
  for (const description of ['Notice to Zorvan Quillfeather', 'Reply of Mirel Tandakar']) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(description);
  }
};

test('a file chosen again with the same name replaces the older one before the join', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const relay = await fakeGoogleAndRelay(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented same-name filing');
  await addAnnexures(page);

  await page.getByRole('tab', { name: 'Check and download' }).click();
  await openMore(page);
  const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
  await page.getByRole('button', { name: 'One PDF for e-filing' }).click();
  await expect(page.getByRole('button', { name: 'One PDF for e-filing' })).toHaveAttribute('aria-expanded', 'true');

  // The paper is chosen twice under the same name: first two pages, then an updated file of three pages.
  const paper = panel.getByLabel('The finished Word file, saved as PDF');
  await paper.setInputFiles({ name: 'filing.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['oldone', 'oldtwo']) });
  await waitForPdfFilesRead(panel);
  await expect(paper).toHaveValue('');
  await paper.setInputFiles({
    name: 'filing.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['newone', 'newtwo', 'newthree']),
  });
  await waitForPdfFilesRead(panel);
  await expect(paper).toHaveValue('');

  const boxes = panel.getByLabel(/^The file of /);
  await expect(boxes).toHaveCount(2);
  await boxes.nth(0).setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['bravone']) });
  await waitForPdfFilesRead(panel);
  await boxes.nth(1).setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf(['chartwo']) });
  await waitForPdfFilesRead(panel);

  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), make.click()]);
  expect(file.suggestedFilename()).toMatch(/-filing\.pdf$/);
  const made = new Uint8Array(await readFile((await file.path())!));
  const joined = await PDFDocument.load(made);
  // Three pages of the newer paper, plus one for each annexure: the older two-page paper is gone.
  expect(joined.getPageCount()).toBe(5);

  expect(relay.sent).toEqual([]);
});
