// PLAN3 3c: the allowance rule is off. /v1/me still carries an allowance block, but with no stops, pct 0 and
// leftMicroUsd null (packages/core/src/limits.ts AllowanceView; apps/relay/src/ledgerMoreOps.ts rule off). Every
// screen must stay free of limit, warning, Request more and share-used words from the catalogue in both languages.
// A reading of more than 50 pages asks the cost question with no allowance and no amount left; 50 pages asks
// nothing. Only the outside world is faked: the Google script and the relay. Invented data; the one address is
// assembled from parts, as e2e/fixtures/flow.ts does.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { translate } from '../packages/core/src/i18n';
import type { UiLang } from '../packages/core/src/signaturesNext';
import { EMAIL, expectNoHorizontalScroll } from './fixtures/flow';

// ---- the invented relay answers -------------------------------------------------------------------------------

interface LimitStop { limit: string; untilMs: number | null }
interface Allowance {
  period: null;
  leftMicroUsd: number | null;
  stops: LimitStop[];
  pct: number;
}

/** The rule off answer of GET /v1/me's allowance block: no stop, no share used, no money left. */
const RULE_OFF: Allowance = { period: null, leftMicroUsd: null, stops: [], pct: 0 };
/** A rule on answer used only to prove that the word check can fail. */
const STOPPED: Allowance = { period: null, leftMicroUsd: null, stops: [{ limit: 'period_dollars', untilMs: null }], pct: 100 };

const meBody = (allowance: Allowance) => ({
  email: EMAIL,
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
  allowance,
});

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS.
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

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
          b64url({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: 'sub-e2e-allowance-off-0001', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

type Sent = { path: string; body: string };
interface World {
  sent: Sent[];
  escaped: string[];
  meCalls: () => number;
}

/** Fakes Google and the relay: /v1/auth/config, /v1/me, /v1/reading/estimate, /v1/reading and a catch-all refusal. */
const fakeRelay = async (page: Page, allowance: Allowance): Promise<World> => {
  const sent: Sent[] = [];
  const escaped: string[] = [];
  let meCalls = 0;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    escaped.push(`${url.origin}${url.pathname}`);
    return route.abort('blockedbyclient');
  });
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
    if (path === '/v1/me' && req.method() === 'GET') {
      meCalls += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody(allowance)) });
    }
    if (path === '/v1/reading/estimate') {
      sent.push({ path, body: req.postData() ?? '' });
      // Rule off: no dollar limit applies, so no room left figure is named.
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ aboutMicroUsd: 2_500_000, leftMicroUsd: null }) });
    }
    if (path === '/v1/reading') {
      const raw = req.postData() ?? '';
      sent.push({ path, body: raw });
      const parsed = JSON.parse(raw) as { task?: string; requestId?: string };
      const body = {
        task: parsed.task,
        requestId: parsed.requestId,
        truncated: false,
        summaryReview: { used: 1, limit: 15, remaining: 14 },
        followUps: { used: 0, limit: 10, remaining: 10 },
        output: { points: [{ heading: 'facts', text: 'The invented court noted the rent claim.', page: 1, quote: QUOTE }] },
      };
      return route.fulfill({ status: 200, headers, body: JSON.stringify(body) });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { code: 'not_found', message: 'x' } }) });
  });
  return { sent, escaped, meCalls: () => meCalls };
};

// ---- catalogue words of the allowance keys ----------------------------------------------------------------

const t = (lang: UiLang, key: string, params?: Record<string, string | number>): string => translate(lang, key, params);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A catalogue sentence as a pattern: its placeholders match anything, so a changed word is still read. */
const patternOf = (lang: UiLang, key: string): RegExp => {
  const parts = t(lang, key).split(/\{[^}]+\}/).map(escapeRe);
  return new RegExp(parts.join('[\\s\\S]*?'));
};

const ALLOWANCE_WORDS = [
  'allowance.title',
  'allowance.near',
  'allowance.ended',
  'allowance.document',
  'allowance.hour',
  'allowance.day',
  'allowance.request_more',
  'allowance.cost_too_much',
  'allowance.cost_about',
] as const;

const normal = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The allowance keys whose catalogue sentence is visible in this text. */
const hitsIn = (text: string, lang: UiLang): string[] => {
  const shown = normal(text);
  return ALLOWANCE_WORDS.filter((key) => patternOf(lang, key).test(shown));
};

const hitsOn = async (page: Page): Promise<string[]> =>
  hitsIn(await page.locator('body').innerText(), currentLang);

let currentLang: UiLang = 'en';

/** Fails if a page shows a limit, a warning, Request more or a share used: the check the rule-off screens pass. */
const expectNoAllowanceWords = async (page: Page, lang: UiLang, label: string): Promise<void> => {
  currentLang = lang;
  const hits = await hitsOn(page);
  expect(hits, `${label}: allowance words on the page`).toEqual([]);
  await expect(page.getByRole('region', { name: t(lang, 'allowance.title') }),
    `${label}: allowance banner`).toHaveCount(0);
  await expect(page.getByRole('button', { name: t(lang, 'allowance.request_more'), exact: true }),
    `${label}: Request more button`).toHaveCount(0);
};

// ---- steps taken from the real screens ------------------------------------------------------------------------

const signInLocalized = async (page: Page, lang: UiLang): Promise<void> => {
  if (lang === 'hi') await page.addInitScript("try { localStorage.setItem('arzi.uiLang', 'hi'); } catch {}");
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') })).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
};

const openNav = async (page: Page, lang: UiLang, key: string): Promise<void> => {
  const menu = page.getByRole('button', { name: t(lang, 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: t(lang, 'workspace.nav.main') })
    .getByRole('button', { name: t(lang, key), exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: t(lang, key), exact: true })).toBeVisible();
};

const openNewDraftLocalized = async (page: Page, lang: UiLang, title: string): Promise<void> => {
  await openNav(page, lang, 'nav.drafts');
  await page.getByRole('textbox', { name: t(lang, 'polish_due_drafts.form.case_title') }).fill(title);
  await page.getByRole('button', { name: t(lang, 'stagesix_home.form.create') }).click();
  await expect(page.getByRole('tab', { name: t(lang, 'workspace.tab.entry'), exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  const overview = t(lang, 'stagesix_brief.step.overview');
  await expect(page.getByRole('heading', { name: new RegExp(`^\\s*${escapeRe(overview)}`) }).first())
    .toBeVisible({ timeout: 10_000 });
};

const openOrderStep = async (page: Page, lang: UiLang): Promise<void> => {
  const name = t(lang, 'stagesix_entry.heading');
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: t(lang, 'stagesix_brief.rail_label') });
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
  } else if ((await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click();
  }
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

const openStage = async (page: Page, lang: UiLang, key: string, panel: string): Promise<void> => {
  const tab = page.getByRole('tablist', { name: t(lang, 'workspace.label') })
    .getByRole('tab', { name: t(lang, key), exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(`#panel-${panel}`)).toBeVisible();
};

/** Goes through the drafts list, every stage of an open draft, the reading panel, the help and Settings. */
const visitAllScreens = async (page: Page, lang: UiLang, width: number,
  check: 'words' | 'scroll' | 'network'): Promise<World> => {
  const world = await fakeRelay(page, RULE_OFF);
  await page.setViewportSize({ width, height: 900 });
  await signInLocalized(page, lang);
  expect(world.meCalls()).toBeGreaterThan(0);

  const onScreen = async (label: string): Promise<void> => {
    if (check === 'words') await expectNoAllowanceWords(page, lang, label);
    if (check === 'scroll') await expectNoHorizontalScroll(page, width, label);
  };

  // The drafts list.
  await openNav(page, lang, 'nav.drafts');
  await onScreen(`drafts list at ${width}px (${lang})`);

  // An open draft, each stage.
  await openNewDraftLocalized(page, lang, `Invented allowance off ${lang} ${width}`);
  await onScreen(`open draft Brief at ${width}px (${lang})`);
  await openStage(page, lang, 'workspace.tab.sections', 'draft');
  await onScreen(`open draft Draft at ${width}px (${lang})`);
  await openStage(page, lang, 'workspace.tab.authorities', 'authorities');
  await onScreen(`open draft Authorities at ${width}px (${lang})`);
  await openStage(page, lang, 'workspace.tab.export', 'check');
  await onScreen(`open draft Check and download at ${width}px (${lang})`);
  await openStage(page, lang, 'workspace.tab.entry', 'brief');

  // The reading panel, opened from the order step.
  await openOrderStep(page, lang);
  await page.getByRole('button', { name: t(lang, 'reading.open'), exact: true }).click();
  await expect(page.getByRole('heading', { name: t(lang, 'reading.heading'), exact: true })).toBeVisible();
  await onScreen(`reading panel at ${width}px (${lang})`);
  await page.getByRole('button', { name: t(lang, 'reading.close'), exact: true }).click();
  await expect(page.getByRole('heading', { name: t(lang, 'reading.heading'), exact: true })).toHaveCount(0);

  // The help behind "Typing in Hindi" (closed at first for an English draft), then "How it works".
  const typing = page.getByRole('button', { name: t(lang, 'hindi.typing.title'), exact: true });
  await expect(typing).toBeVisible();
  if ((await typing.getAttribute('aria-expanded')) !== 'true') await typing.click();
  await expect(typing).toHaveAttribute('aria-expanded', 'true');
  const help = page.getByRole('button', { name: t(lang, 'design_p.hindi_how_it_works'), exact: true });
  await expect(help).toBeVisible();
  await help.click();
  await expect(help).toHaveAttribute('aria-expanded', 'true');
  await onScreen(`help at ${width}px (${lang})`);

  // Back to the list, then Settings.
  await page.getByRole('button', { name: t(lang, 'workspace.close'), exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: t(lang, 'nav.drafts'), exact: true })).toBeVisible();
  await openNav(page, lang, 'nav.settings');
  await onScreen(`settings at ${width}px (${lang})`);

  return world;
};

// ---- reading PDFs ---------------------------------------------------------------------------------------------

const QUOTE = 'The tenant denied the claim.';
const PAGE_TEXT = `${QUOTE} The landlord proved the rent for the invented year before the invented court.`;
const makePdf = async (pages: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let n = 0; n < pages; n += 1) {
    pdf.addPage([595, 842]).drawText(PAGE_TEXT, { x: 50, y: 780, size: 10, font, maxWidth: 500 });
  }
  return Buffer.from(await pdf.save());
};

const readingSent = (world: World): Sent[] => world.sent.filter((s) => s.path === '/v1/reading');

const prepareReading = async (page: Page, lang: UiLang, file: string, pages: number): Promise<void> => {
  await page.getByLabel(t(lang, 'reading.file')).setInputFiles({
    name: file, mimeType: 'application/pdf', buffer: await makePdf(pages),
  });
  await expect(page.getByText(file, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(t(lang, 'reading.reading'), { exact: true })).toHaveCount(0, { timeout: 30_000 });
  const summary = page.getByRole('button', { name: t(lang, 'reading.task.summary'), exact: true });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary).toBeEnabled({ timeout: 30_000 });
  await summary.click();
  await page.getByRole('button', { name: t(lang, 'reading.preview'), exact: true }).click();
  await expect(page.getByRole('region', { name: t(lang, 'reading.what_is_sent') })).toBeVisible();
  const confirm = page.getByRole('button', { name: t(lang, 'reading.confirm'), exact: true });
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  await confirm.click();
};

// ---- the tests ------------------------------------------------------------------------------------------------

test('the check can fail: when the relay answers with a stop the banner is seen', async ({ page }) => {
  const world = await fakeRelay(page, STOPPED);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInLocalized(page, 'en');
  expect(world.meCalls()).toBeGreaterThan(0);

  const banner = page.getByRole('region', { name: t('en', 'allowance.title') });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(t('en', 'allowance.ended'));
  currentLang = 'en';
  const hits = await hitsOn(page);
  expect(hits).toContain('allowance.ended');
  expect(world.escaped, 'nothing left the browser').toEqual([]);
});

const COMBOS: readonly { lang: UiLang; width: number }[] = [
  { lang: 'en', width: 1440 },
  { lang: 'en', width: 360 },
  { lang: 'hi', width: 1440 },
  { lang: 'hi', width: 360 },
];

for (const { lang, width } of COMBOS) {
  test(`rule off: no screen shows a limit, warning, Request more or share used (${lang}, ${width}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    const world = await visitAllScreens(page, lang, width, 'words');
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });

  test(`rule off: a long reading asks the cost question without an allowance, 50 pages ask nothing (${lang}, ${width}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    const world = await fakeRelay(page, RULE_OFF);
    await page.setViewportSize({ width, height: 900 });
    await signInLocalized(page, lang);
    await openNewDraftLocalized(page, lang, `Invented reading cost ${lang} ${width}`);
    await openOrderStep(page, lang);
    await page.getByRole('button', { name: t(lang, 'reading.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: t(lang, 'reading.heading'), exact: true })).toBeVisible();

    // More than 50 pages: the cost question asks first, without naming an allowance or an amount left.
    await prepareReading(page, lang, 'invented-51-pages.pdf', 51);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog).toContainText(t(lang, 'allowance.cost_title', { pages: 51 }));
    await expect(dialog).toContainText(t(lang, 'allowance.cost_no_limit', { estimate: '$2.50' }));
    await expect(dialog).not.toContainText(t(lang, 'allowance.cost_about', { estimate: '$2.50', left: '$0.00' }));
    const dialogText = normal(await dialog.innerText());
    expect(hitsIn(dialogText, lang), 'cost question names no allowance word').toEqual([]);
    expect(dialogText.match(/\$/g) ?? [], 'only the estimate is named').toHaveLength(1);
    expect(dialogText).not.toContain(t(lang, 'allowance.title'));

    // Escape sends nothing.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(readingSent(world), 'Escape sends no reading').toHaveLength(0);

    // The other button sends nothing.
    const confirm = page.getByRole('button', { name: t(lang, 'reading.confirm'), exact: true });
    await confirm.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: t(lang, 'allowance.cost_choose_another'), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(readingSent(world), 'Choose another sends no reading').toHaveLength(0);

    // Go on sends the reading.
    await confirm.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: t(lang, 'allowance.cost_read'), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('region', { name: t(lang, 'reading_result.points') })).toBeVisible({ timeout: 15_000 });
    expect(readingSent(world), 'Go on sends one reading').toHaveLength(1);
    expect(readingSent(world)[0]?.body).toContain('"task":"reading_summary"');

    // 50 pages asks nothing: the reading is sent at once, with no cost dialog.
    await page.getByRole('button', { name: t(lang, 'reading.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: t(lang, 'reading.heading'), exact: true })).toBeVisible();
    await prepareReading(page, lang, 'invented-50-pages.pdf', 50);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => readingSent(world).length, { timeout: 15_000 }).toBe(2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const estimateCalls = world.sent.filter((s) => s.path === '/v1/reading/estimate');
    expect(estimateCalls, 'only the 51 page reading asked for an estimate').toHaveLength(3);
    for (const call of estimateCalls) expect(call.body).toContain('"pages":51');
    await expectNoHorizontalScroll(page, width, `reading cost dialog at ${width}px (${lang})`);
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });

  test(`rule off: nothing scrolls sideways (${lang}, ${width}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    const world = await visitAllScreens(page, lang, width, 'scroll');
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });

  test(`rule off: no request leaves except to the faked relay (${lang}, ${width}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    const world = await visitAllScreens(page, lang, width, 'network');
    expect(world.escaped, 'nothing left the browser').toEqual([]);
  });
}
