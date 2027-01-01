// After Confirm and send, a new reading result brings its heading into view and takes the focus, at 1366 and 390 px in
// English and Hindi. Keyboard order after the heading stays as before (Tab reaches Copy), the heading is a level-two
// heading whose name is its words, a re-opened result does not move the focus, and a result that arrives while the
// advocate is typing a field elsewhere leaves the focus where it is. Only the outside world is faked (Google and the
// relay are faked with page.route); the app, store and masks are real. Invented words only.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { translate } from '../packages/core/src/i18n';
import { openNewDraft, openSettings, signIn } from './fixtures/flow';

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

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

// The relay is faked by page.route; a test may hold the reading answer until it releases it.
const fakeGoogleAndRelay = async (page: Page, hold: boolean) => {
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => { release = resolve; });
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
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    if (path !== '/v1/reading') return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
    if (hold) await gate;
    const b = (req.postDataJSON() ?? {}) as { task: string; requestId: string };
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 10, remaining: 10 },
      output: { points: [{ heading: 'facts', text: 'The tenant did not pay rent in the invented year.', page: 1,
        quote: 'The tenant did not pay rent' }] } }) });
  });
  return { release: () => { if (release !== null) release(); } };
};

const LINE = 'The tenant did not pay rent in the invented year, and the landlord sent no notice before the suit.';
const makePdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText(LINE, { x: 50, y: 780, size: 11, font });
  return Buffer.from(await pdf.save());
};

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Opens one Brief step in the language of the screen (rail row on a laptop, fold on a phone). */
const openStepL = async (page: Page, name: string, railLabel: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: railLabel });
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
    await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
    return;
  }
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};


/** Creates and opens a draft in the language of the screen. */
const createDraftL = async (page: Page, title: string, L: (key: string) => string): Promise<void> => {
  const menu = page.getByRole('button', { name: L('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: L('workspace.nav.main') })
    .getByRole('button', { name: L('nav.drafts'), exact: true }).click();
  await page.getByRole('textbox', { name: L('polish_due_drafts.form.case_title') }).fill(title);
  await page.getByRole('button', { name: L('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('tab', { name: L('workspace.tab.entry'), exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: new RegExp(`^${escapeRe(L('stagesix_brief.step.overview'))}`) }).first())
    .toBeVisible({ timeout: 10_000 });
};

const WIDTHS = [{ width: 1366, height: 768 }, { width: 390, height: 844 }] as const;
const LANGS = ['en', 'hi'] as const;

for (const { width, height } of WIDTHS) {
  for (const lang of LANGS) {
    test(`a new reading result at ${width} px (${lang === 'hi' ? 'Hindi' : 'English'}) brings its heading into view and focus and keeps keyboard order`, async ({ page }) => {
      test.setTimeout(120_000);
      const L = (key: string): string => translate(lang, key);
      await page.setViewportSize({ width, height });
      await fakeGoogleAndRelay(page, false);
      await page.goto('/');
      await signIn(page);
      if (lang === 'hi') {
        await openSettings(page);
        await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
      }
      await createDraftL(page, 'Invented reading focus', L);
      await openStepL(page, L('stagesix_brief.step.order'), L('stagesix_brief.rail_label'));

      await page.getByRole('button', { name: L('reading.open') }).click();
      await page.getByLabel(L('reading.file')).setInputFiles({ name: 'order.pdf', mimeType: 'application/pdf', buffer: await makePdf() });
      await page.getByRole('button', { name: L('reading.task.summary') }).click();
      await page.getByRole('button', { name: L('reading.preview') }).click();
      await page.getByRole('button', { name: L('reading.confirm') }).click();

      const heading = page.getByRole('heading', { level: 2, name: L('reading_result.heading') });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      const box = await heading.boundingBox();
      expect(box, 'the heading has a place on the screen').not.toBeNull();
      expect(box!.y, `heading top at ${width} px`).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height, `heading bottom at ${width} px`).toBeLessThanOrEqual(height);
      // Keyboard order: the next Tab from the heading reaches the Copy button, as it did before the heading took focus.
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: L('reading_result.copy'), exact: true })).toBeFocused();
      // Screen reader order: the focused element is the level-two heading named by its own words.
      await expect(heading).toContainText(L('reading_result.heading'));

      // Leaving the step and coming back to a result already on the draft does not move the focus to its heading.
      await openStepL(page, L('stagesix_brief.step.parties'), L('stagesix_brief.rail_label'));
      await openStepL(page, L('stagesix_brief.step.order'), L('stagesix_brief.rail_label'));
      await expect(heading).toBeVisible();
      await expect(heading).not.toBeFocused();
    });
  }
}

test('a reading result that arrives while the advocate is typing leaves the focus in the box', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const relay = await fakeGoogleAndRelay(page, true);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented typing guard');
  await openStepL(page, 'The order and the facts', 'Steps of the brief');
  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'order.pdf', mimeType: 'application/pdf', buffer: await makePdf() });
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();

  const facts = page.getByLabel('Bare facts');
  await facts.focus();
  relay.release();
  const heading = page.getByRole('heading', { level: 2, name: 'Reading result' });
  await expect(heading).toBeVisible();
  await expect(facts).toBeFocused();
  await expect(heading).not.toBeFocused();
});
