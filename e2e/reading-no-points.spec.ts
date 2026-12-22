// End-to-end: a document reading that answers with no points at all. The fake relay (page.route) answers /v1/reading
// with an empty points list; the document is a one-page PDF made here with pdf-lib; every name is invented.
// Decision: for a reading with no points the result screen shows reading_result.no_points in the interface language
// ("No point was found in the pages that were read." / its Hindi text); reading_result.nothing_found belongs to the
// copied/Word note only, and its text is checked on the clipboard. The raw key must never reach the page.
// Every action and wait is bounded (15 s) with a message naming the step and the language; the test timeout is not raised.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { translate } from '../packages/core/src/i18n';

const STEP_TIMEOUT = 15_000;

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

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS.
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

type Sent = { path: string; body: string };

// The relay is faked by page.route; every body that reaches it is recorded. Every reading answers with no points.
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
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    if (path !== '/v1/reading') {
      return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
    }
    const b = (body === '' ? {} : JSON.parse(body)) as { task: string; requestId: string };
    return route.fulfill({ status: 200, headers, body: JSON.stringify({
      task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 },
      followUps: { used: 0, limit: 10, remaining: 10 },
      output: { points: [] },
    }) });
  });
  return { sent };
};

const NAME = ['Zorvan', 'Quillfeather'].join(' ');
const LINE = `${NAME} filed the suit for recovery of rent in the year 2018.`;

const makePdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText(LINE, { x: 50, y: 780, size: 11, font });
  return Buffer.from(await pdf.save());
};

type Lang = 'en' | 'hi';
const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'Hindi' };
const tr = (lang: Lang, key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate(lang, key, params);

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Opens the app at the root; bounded, and a timeout names the step. */
const openApp = async (page: Page): Promise<void> => {
  try {
    await page.goto('/', { timeout: STEP_TIMEOUT });
  } catch (error) {
    throw new Error(`the app page did not load at /: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error });
  }
};

/** Signs in with the faked Google button; the screen is in English here. */
const signIn = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' })
    .click({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('navigation', { name: translate('en', 'workspace.nav.main') }),
    'English: the Main navigation is shown after sign-in').toBeVisible({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first(),
    'English: the first view has its level-one heading').toBeVisible({ timeout: STEP_TIMEOUT });
};

/** Opens Settings (English labels) and switches the interface language to Hindi. */
const switchToHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: translate('en', 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click({ timeout: STEP_TIMEOUT });
  await page.getByRole('navigation', { name: translate('en', 'workspace.nav.main') })
    .getByRole('button', { name: translate('en', 'nav.settings'), exact: true })
    .click({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('heading', { name: translate('en', 'nav.settings'), exact: true }),
    'English: the Settings heading is shown').toBeVisible({ timeout: STEP_TIMEOUT });
  const ui = page.getByRole('radiogroup').first();
  const hiRadio = ui.getByRole('radio', { name: translate('hi', 'settings.lang.hi') });
  await expect(hiRadio, 'English: the Hindi interface choice is shown on Settings')
    .toBeVisible({ timeout: STEP_TIMEOUT });
  await hiRadio.check({ timeout: STEP_TIMEOUT });
  await expect(page.locator('html'), 'Hindi: the page now says it is in Hindi')
    .toHaveAttribute('lang', 'hi', { timeout: STEP_TIMEOUT });
};

/** Opens the Drafts view from the Main navigation in the named language. */
const showDrafts = async (page: Page, lang: Lang): Promise<void> => {
  const menu = page.getByRole('button', { name: tr(lang, 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click({ timeout: STEP_TIMEOUT });
  await page.getByRole('navigation', { name: tr(lang, 'workspace.nav.main') })
    .getByRole('button', { name: tr(lang, 'nav.drafts'), exact: true })
    .click({ timeout: STEP_TIMEOUT });
};

/** Creates and opens a new draft in the named language. */
const openNewDraft = async (page: Page, lang: Lang, title: string): Promise<string> => {
  const L = LANG_NAME[lang];
  await showDrafts(page, lang);
  await page.getByRole('textbox', { name: tr(lang, 'polish_due_drafts.form.case_title') })
    .fill(title, { timeout: STEP_TIMEOUT });
  await page.getByRole('button', { name: tr(lang, 'stagesix_home.form.create') })
    .click({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('tab', { name: tr(lang, 'workspace.tab.entry'), exact: true }),
    `${L}: the Brief tab is selected in the new draft`).toHaveAttribute('aria-selected', 'true', { timeout: STEP_TIMEOUT });
  const overview = new RegExp(`^${escapeRe(tr(lang, 'stagesix_brief.step.overview'))}`);
  await expect(page.getByRole('heading', { name: overview }).first(),
    `${L}: the Overview heading is shown in the new draft`).toBeVisible({ timeout: STEP_TIMEOUT });
  return title;
};

/** Opens one Brief step in the named language (rail row on a laptop, fold on a phone). */
const openStep = async (page: Page, lang: Lang, key: string): Promise<void> => {
  const L = LANG_NAME[lang];
  const name = tr(lang, key);
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: tr(lang, 'stagesix_brief.rail_label') });
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first(), `${L}: the step list is shown (${key})`).toBeVisible({ timeout: STEP_TIMEOUT });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click({ timeout: STEP_TIMEOUT });
    await expect(page.getByRole('heading', { name: prefix }).first(),
      `${L}: the ${key} heading is shown`).toBeVisible({ timeout: STEP_TIMEOUT });
    return;
  }
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click({ timeout: STEP_TIMEOUT });
  await expect(fold, `${L}: the ${key} fold is open`).toHaveAttribute('aria-expanded', 'true', { timeout: STEP_TIMEOUT });
  await expect(page.getByRole('heading', { name: prefix }).first(),
    `${L}: the ${key} heading is shown`).toBeVisible({ timeout: STEP_TIMEOUT });
};

/** Adds one petitioner party in the named language. */
const addParty = async (page: Page, lang: Lang, name: string): Promise<void> => {
  const L = LANG_NAME[lang];
  await openStep(page, lang, 'stagesix_brief.step.parties');
  await page.getByRole('button', { name: tr(lang, 'parties.register.add') })
    .click({ timeout: STEP_TIMEOUT });
  const dialog = page.getByRole('dialog');
  await expect(dialog, `${L}: the Add party sheet is open`).toBeVisible({ timeout: STEP_TIMEOUT });
  await page.getByLabel(tr(lang, 'stagesix_parties.choose_role')).last()
    .selectOption({ label: tr(lang, 'parties.role.petitioner') }, { timeout: STEP_TIMEOUT });
  await page.getByLabel(tr(lang, 'parties.register.name'), { exact: true }).last()
    .fill(name, { timeout: STEP_TIMEOUT });
  await dialog.getByRole('button', { name: tr(lang, 'stagesix_parties.close') })
    .click({ timeout: STEP_TIMEOUT });
  await expect(dialog, `${L}: the Add party sheet closes`).toBeHidden({ timeout: STEP_TIMEOUT });
};

/** Reads one document as a Summary and returns when the result view is on screen. */
const readDocument = async (page: Page, lang: Lang): Promise<void> => {
  const L = LANG_NAME[lang];
  await page.getByRole('button', { name: tr(lang, 'reading.open') }).click({ timeout: STEP_TIMEOUT });
  await page.getByLabel(tr(lang, 'reading.file'))
    .setInputFiles({ name: 'judgment.pdf', mimeType: 'application/pdf', buffer: await makePdf() }, { timeout: STEP_TIMEOUT });
  const summary = page.getByRole('button', { name: tr(lang, 'reading.task.summary') });
  await expect(summary, `${L}: the Summary choice is shown after the file is read`)
    .toBeVisible({ timeout: STEP_TIMEOUT });
  await expect(summary, `${L}: the Summary choice is enabled after the file is read`)
    .toBeEnabled({ timeout: STEP_TIMEOUT });
  await summary.click({ timeout: STEP_TIMEOUT });
  await page.getByRole('button', { name: tr(lang, 'reading.preview') }).click({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('region', { name: tr(lang, 'reading.what_is_sent') }),
    `${L}: the masked preview is shown`).toBeVisible({ timeout: STEP_TIMEOUT });
  await page.getByRole('button', { name: tr(lang, 'reading.confirm') }).click({ timeout: STEP_TIMEOUT });
  await expect(page.getByRole('heading', { name: tr(lang, 'reading_result.heading') }),
    `${L}: the reading result is shown after the empty answer`).toBeVisible({ timeout: STEP_TIMEOUT });
};

const TITLE = 'Nothing found reading';

const runNoPoints = async (page: Page, lang: Lang): Promise<void> => {
  const L = LANG_NAME[lang];
  const { sent } = await fakeGoogleAndRelay(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await signIn(page);
  if (lang === 'hi') await switchToHindi(page);
  await openNewDraft(page, lang, TITLE);
  await addParty(page, lang, NAME);
  await openStep(page, lang, 'stagesix_brief.step.order');
  await readDocument(page, lang);

  const readingCalls = sent.filter((s) => s.path === '/v1/reading');
  expect(readingCalls, `${L}: one reading call reached the fake relay`).toHaveLength(1);

  // The raw key must never reach the page.
  await expect(page.locator('body'), `${L}: the raw reading_result key is not on the page`)
    .not.toContainText('reading_result.', { timeout: STEP_TIMEOUT });
  // The screen line for a reading with no points, in this language, read from the i18n catalogue.
  await expect(page.getByText(tr(lang, 'reading_result.no_points'), { exact: true }).first(),
    `${L}: the no-points line is shown after a reading that found nothing`)
    .toBeVisible({ timeout: STEP_TIMEOUT });

  // Copy puts the note on the clipboard, and the note carries the nothing-found line in this language.
  // The app writes the clipboard with a fire-and-forget writeText, so the read is polled until the write lands.
  await page.getByRole('button', { name: tr(lang, 'reading_result.copy'), exact: true })
    .click({ timeout: STEP_TIMEOUT });
  let copied = '';
  await expect.poll(async () => {
    copied = await page.evaluate<string>('navigator.clipboard.readText()');
    return copied;
  }, {
    timeout: 10_000,
    message: `${L}: Copy puts the nothing-found line on the clipboard`,
  }).toContain(tr(lang, 'reading_result.nothing_found'));
  expect(copied, `${L}: the copied note has no raw reading_result key`)
    .not.toContain('reading_result.');
};

// Decision: the result screen shows reading_result.no_points for a reading with no points; reading_result.nothing_found
// belongs to the copied/Word note only (checked on the clipboard above).
test('an English session shows the no-points line in English', async ({ page }) => {
  await runNoPoints(page, 'en');
});

test('a Hindi session shows the no-points line in Hindi', async ({ page }) => {
  await runNoPoints(page, 'hi');
});
