// Reference papers on a phone (375 x 812) and on a laptop (1280 x 900), with a paper that has a page not read, a decision
// made and a choice set aside. Every check is on the panel #reference-papers: the page never scrolls sideways, every visible
// control has an accessible name, a keyboard focus shows a change of outline or box shadow and at 375 px every control is
// at least 44 px high (chips and links in lists included). At 1280 px the same panel is also checked in Hindi.
// The build switch is VITE_REFERENCE_PAPERS, read by the dev server that Playwright starts, so run this file with
// VITE_REFERENCE_PAPERS=on. The advocate's switch is the referencePapers field of /v1/me, which this file controls.
// The PDFs are built here with pdf-lib. Every name is made up. The set-up follows e2e/referencePapers.spec.ts.
import { expect, test, type Page, type Route } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { EMAIL, expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings, signIn } from './fixtures/flow';

const BUILD_ON = (process.env.VITE_REFERENCE_PAPERS ?? '').trim().toLowerCase() === 'on';
const CLAUSE = 'The invented clause on this page applies to a made up matter.';
const PAPER_NAME = 'Invented one.pdf';
const REPLACEMENT = 'Invented two.pdf';
const TYPED = 'A made up line typed for page two.';
const PHONE = { width: 375, height: 812 };
const LAPTOP = { width: 1280, height: 900 };
const MIN_HEIGHT = 44;

// The switch as the relay sends it: the next /v1/me answer carries `on`.
interface Switch { on: boolean }

const meBody = {
  email: EMAIL,
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// Registered after fakeWorld, so this route answers /v1/me before the fake world's own catch-all does.
const routeMe = async (page: Page, sw: Switch): Promise<void> => {
  await page.route('**/v1/me', async (route: Route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({
      status: 200,
      headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ...meBody, referencePapers: sw.on }),
    });
  });
};

const buildPdf = async (pages: readonly (string | null)[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pages) {
    const page = doc.addPage([595.28, 841.89]);
    if (text !== null) page.drawText(text, { x: 50, y: 700, size: 12, font });
  }
  return Buffer.from(await doc.save());
};

const area = (page: Page) => page.locator('#reference-papers');
const paperHeading = (page: Page, name: string) => page.getByRole('heading', { level: 3, name: new RegExp(name.replace('.pdf', '')) });

const openCase = async (page: Page, title: string, size: { width: number; height: number }): Promise<void> => {
  const sw: Switch = { on: true };
  await page.setViewportSize(size);
  await fakeWorld(page);
  await routeMe(page, sw);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
};

const addPaper = async (page: Page, name: string, pdf: Buffer): Promise<void> => {
  await area(page).getByLabel('Add papers', { exact: true }).setInputFiles({ name, mimeType: 'application/pdf', buffer: pdf });
  await expect(paperHeading(page, name)).toBeVisible({ timeout: 30_000 });
};

// One paper with a page not read (page 2 of the first file), then a decision and a set-aside choice:
// the typed page 2 is set aside when the file is replaced by a four-page file, whose page 4 is marked not needed.
const paperWithAll = async (page: Page): Promise<void> => {
  await addPaper(page, PAPER_NAME, await buildPdf([CLAUSE, null, CLAUSE]));
  const row = area(page);
  await row.getByLabel('Page 2: type its text', { exact: true }).fill(TYPED);
  await row.getByRole('button', { name: 'Save the typed text', exact: true }).click();
  await expect(row.getByText('Typed in by you: 2.', { exact: true })).toBeVisible();
  await row.getByLabel(/^Replace Invented one\.pdf/).setInputFiles({
    name: REPLACEMENT, mimeType: 'application/pdf', buffer: await buildPdf([CLAUSE, null, CLAUSE, null]),
  });
  await expect(paperHeading(page, REPLACEMENT)).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole('button', { name: 'Page 2: use this choice again', exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Page 4: not needed', exact: true }).click();
  await expect(row.getByRole('button', { name: 'Page 4: take this choice back', exact: true })).toBeVisible();
  await expect(row.getByLabel('Page 2: type its text', { exact: true })).toBeVisible();
};

interface Measured { index: number; tag: string; name: string; height: number; left: number; right: number; disabled: boolean }

// Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.
// Every shown control in #reference-papers gets a probe number, so the focus check can find it again.
const MEASURE = `(() => {
  const root = document.getElementById('reference-papers');
  if (root === null) return [];
  const shown = (el) => el.closest('[hidden]') === null && el.getClientRects().length > 0
    && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const text = clean(by.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join(' '));
      if (text !== '') return text;
    }
    if (clean(el.getAttribute('aria-label')) !== '') return clean(el.getAttribute('aria-label'));
    if (el.labels && el.labels.length > 0) {
      const text = clean(Array.from(el.labels).map((one) => one.textContent || '').join(' '));
      if (text !== '') return text;
    }
    if (clean(el.textContent) !== '') return clean(el.textContent);
    return clean(el.getAttribute('title') || el.getAttribute('placeholder'));
  };
  const selector = 'button, a[href], textarea, select, input:not([type=file]):not([type=hidden]), [role=button]';
  const out = [];
  for (const el of Array.from(root.querySelectorAll(selector))) {
    if (!shown(el)) continue;
    const index = out.length;
    el.setAttribute('data-rp-probe', String(index));
    const box = el.getBoundingClientRect();
    out.push({ index, tag: el.tagName.toLowerCase(), name: nameOf(el).slice(0, 60), height: box.height,
      left: box.left, right: box.right, disabled: el.disabled === true });
  }
  return out;
})()`;

const looksOf = (page: Page, index: number): Promise<string> => page.evaluate<string>(`(() => {
  const el = document.querySelector('[data-rp-probe="${index}"]');
  const s = getComputedStyle(el);
  return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow].join('|');
})()`);

const focusedIndex = (page: Page): Promise<string | null> => page.evaluate<string | null>(
  `(document.activeElement && document.activeElement.getAttribute('data-rp-probe')) || null`);

/** The panel fits the screen, its controls have names and a keyboard focus changes how each control looks. */
const expectPanelUsable = async (page: Page, view: string, size: { width: number; height: number }, minHeight: number | null): Promise<void> => {
  await expectNoHorizontalScroll(page, size.width, view);
  const controls = await page.evaluate<Measured[]>(MEASURE);
  expect(controls.length, `${view}: controls found in the panel`).toBeGreaterThan(5);
  for (const control of controls) {
    const label = `${view}: ${control.tag} ${control.index}`;
    expect(control.name, `${label} has an accessible name`).not.toBe('');
    expect(control.left, `${label} starts on screen`).toBeGreaterThanOrEqual(-1);
    expect(control.right, `${label} ends on screen`).toBeLessThanOrEqual(size.width + 1);
    if (minHeight !== null) {
      expect(control.height, `${label} "${control.name}" is at least ${minHeight} px high`).toBeGreaterThanOrEqual(minHeight);
    }
  }
  for (const control of controls) {
    if (control.disabled) continue;
    const label = `${view}: "${control.name}"`;
    const probe = area(page).locator(`[data-rp-probe="${control.index}"]`);
    // Focus the control, then step away and back with the keyboard, so the focus is a keyboard focus.
    await probe.focus();
    await page.keyboard.press('Shift+Tab');
    const before = await looksOf(page, control.index);
    await page.keyboard.press('Tab');
    expect(await focusedIndex(page), `${label} takes the keyboard focus`).toBe(String(control.index));
    expect(await looksOf(page, control.index), `${label} shows its focus`).not.toBe(before);
  }
};

test.describe('reference papers on a phone and a laptop', () => {
  test.skip(!BUILD_ON, 'Run with VITE_REFERENCE_PAPERS=on: the build switch is read when the dev server starts.');
  test.setTimeout(240_000);

  test('at 375 px the panel fits, every control is at least 44 px high, named and shows its focus', async ({ page }) => {
    await openCase(page, 'Invented papers phone', PHONE);
    await paperWithAll(page);
    await expectPanelUsable(page, 'phone 375 px', PHONE, MIN_HEIGHT);
  });

  test('at 1280 px the panel fits, its controls are named and show their focus', async ({ page }) => {
    await openCase(page, 'Invented papers laptop', LAPTOP);
    await paperWithAll(page);
    await expectPanelUsable(page, 'laptop 1280 px', LAPTOP, null);
  });

  test('at 1280 px in Hindi the panel fits and every control has a name', async ({ page }) => {
    const title = 'Invented papers Hindi';
    await openCase(page, title, LAPTOP);
    await paperWithAll(page);
    await openSettings(page);
    await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('button', { name: 'मसौदे', exact: true }).click();
    await page.getByRole('button', { name: title }).click();
    await expect(area(page)).toBeVisible();
    await expectNoHorizontalScroll(page, LAPTOP.width, 'Hindi laptop 1280 px');
    const controls = await page.evaluate<Measured[]>(MEASURE);
    expect(controls.length, 'Hindi: controls found in the panel').toBeGreaterThan(5);
    for (const control of controls) {
      expect(control.name, `Hindi: ${control.tag} ${control.index} has an accessible name`).not.toBe('');
    }
  });
});
