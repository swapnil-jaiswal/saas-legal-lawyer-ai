// End-to-end reference papers in a case: the switch off hides everything, the switch on adds a made-up paper, shows its
// page count and coverage lines, keeps a decision after a reload, refuses a paper of more than 150 pages and keeps the
// typed words of a refused or switched-off decision. The build switch is VITE_REFERENCE_PAPERS, read by the dev server
// that Playwright starts, so run this file with VITE_REFERENCE_PAPERS=on. The advocate's switch is the referencePapers
// field of /v1/me, which this file controls. The PDFs are built here with pdf-lib. Every name is made up.
import { expect, test, type Page, type Route } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { EMAIL, NAME_A, addParty, fakeWorld, openNewDraft, reopenDraft, signIn, type World } from './fixtures/flow';

const BUILD_ON = (process.env.VITE_REFERENCE_PAPERS ?? '').trim().toLowerCase() === 'on';
const CLAUSE = 'The invented clause on this page applies to a made up matter.';
const PAPER_NAME = 'Invented one.pdf';
const LONG_NAME = 'Invented long.pdf';

// The switch as the relay sends it: the test changes `on` and the next /v1/me answer carries it.
interface Switch { on: boolean; meCalls: number }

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
    sw.meCalls += 1;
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

// Page 1 and page 3 carry text; page 2 is blank, so it is not read and needs a choice.
const threePages = (): Promise<Buffer> => buildPdf([CLAUSE, null, CLAUSE]);

const area = (page: Page) => page.locator('#reference-papers');

const openCase = async (page: Page, title: string, on: boolean): Promise<{ sw: Switch; world: World }> => {
  const sw: Switch = { on, meCalls: 0 };
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await routeMe(page, sw);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  return { sw, world };
};

// A reload signs in again and opens the draft from its row, as the advocate would.
const reloadCase = async (page: Page, title: string): Promise<void> => {
  await page.reload();
  await signIn(page);
  await reopenDraft(page, title);
};

const addPaper = async (page: Page, name: string, pdf: Buffer): Promise<void> => {
  await area(page).getByLabel('Add papers', { exact: true }).setInputFiles({ name, mimeType: 'application/pdf', buffer: pdf });
  await expect(page.getByRole('heading', { level: 3, name: new RegExp(name.replace('.pdf', '')) })).toBeVisible({ timeout: 30_000 });
};

const paperHeading = (page: Page, name: string) => page.getByRole('heading', { level: 3, name: new RegExp(name.replace('.pdf', '')) });

test.describe('reference papers in a case', () => {
  test.skip(!BUILD_ON, 'Run with VITE_REFERENCE_PAPERS=on: the build switch is read when the dev server starts.');
  test.setTimeout(180_000);

  test('(1) with the switch off there is no panel and nothing about papers is sent', async ({ page }) => {
    const title = 'Invented papers off';
    const { sw, world } = await openCase(page, title, false);
    await expect(page.getByRole('heading', { name: 'Reference papers', exact: true })).toHaveCount(0);
    await expect(page.locator('#reference-papers')).toHaveCount(0);
    expect(sw.meCalls).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/reference papers|Add papers|What will be used from each paper/i);
    // A real request leaves the app with the switch off: an authorities search goes to the relay.
    await addParty(page, NAME_A);
    await page.getByRole('tab', { name: 'Authorities' }).click();
    await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('list', { name: 'Search results' })).toBeVisible();
    expect(world.sent.length, 'the relay got a request').toBeGreaterThan(0);
    // Nothing the app sent to the relay mentions the papers, the switch or their words.
    for (const sent of world.sent) expect(sent.body + sent.path, sent.path).not.toMatch(/paper|referencePapers|reference_paper/i);
  });

  test('(2) with the switch on a paper shows its pages and coverage, and a decision stays after a reload', async ({ page }) => {
    const title = 'Invented papers on';
    await openCase(page, title, true);
    await expect(area(page)).toBeVisible();
    await addPaper(page, PAPER_NAME, await threePages());
    const row = area(page);
    await expect(row.getByText('2 of 3 pages will be sent.', { exact: true })).toBeVisible();
    await expect(row.getByText('Not read: 2.', { exact: true })).toBeVisible();

    await row.getByLabel('Page 2: type its text', { exact: true }).fill('A made up line typed for page two.');
    await row.getByRole('button', { name: 'Save the typed text', exact: true }).click();
    await expect(row.getByText('3 of 3 pages will be sent.', { exact: true })).toBeVisible();
    await expect(row.getByText('Typed in by you: 2.', { exact: true })).toBeVisible();

    await reloadCase(page, title);
    await expect(paperHeading(page, PAPER_NAME)).toBeVisible();
    await expect(area(page).getByText('3 of 3 pages will be sent.', { exact: true })).toBeVisible();
    await expect(area(page).getByText('Typed in by you: 2.', { exact: true })).toBeVisible();
    await expect(area(page).getByText('A made up line typed for page two.', { exact: true })).toBeVisible();
  });

  test('(3) a paper of more than 150 pages is refused with its message and the earlier paper stays', async ({ page }) => {
    const title = 'Invented papers limit';
    await openCase(page, title, true);
    await addPaper(page, PAPER_NAME, await threePages());
    const tooLong = await buildPdf(Array.from({ length: 151 }, () => null));
    await area(page).getByLabel('Add papers', { exact: true }).setInputFiles({ name: LONG_NAME, mimeType: 'application/pdf', buffer: tooLong });
    await expect(area(page).getByText(
      `${LONG_NAME} was not added. This document has more pages than the limit. Nothing was sent.`,
      { exact: true },
    )).toBeVisible({ timeout: 60_000 });
    await expect(paperHeading(page, PAPER_NAME)).toBeVisible();
    await expect(paperHeading(page, LONG_NAME)).toHaveCount(0);
  });

  test('(4) a refused decision shows its message and keeps the typed words', async ({ page }) => {
    const title = 'Invented papers refusal';
    await openCase(page, title, true);
    await addPaper(page, PAPER_NAME, await threePages());
    const row = area(page);
    // Spaces only: the paper's own rule refuses a blank text, and the words stay in the box.
    await row.getByLabel('Page 2: type its text', { exact: true }).fill('   ');
    await row.getByRole('button', { name: 'Save the typed text', exact: true }).click();
    await expect(row.getByRole('alert')).toHaveText('Type the text first or mark it not needed.');
    await expect(row.getByLabel('Page 2: type its text', { exact: true })).toHaveValue('   ');
    await expect(row.getByText('2 of 3 pages will be sent.', { exact: true })).toBeVisible();
  });

  test('(5) the switch turned off with typed words keeps them, and they come back with the switch', async ({ page }) => {
    const title = 'Invented papers switch';
    const { sw } = await openCase(page, title, true);
    await addPaper(page, PAPER_NAME, await threePages());
    const row = area(page);
    await row.getByLabel('Page 2: type its text', { exact: true }).fill('A made up line kept across the switch.');
    await row.getByRole('button', { name: 'Save the typed text', exact: true }).click();
    await expect(row.getByText('Typed in by you: 2.', { exact: true })).toBeVisible();

    sw.on = false;
    await reloadCase(page, title);
    await expect(page.locator('#reference-papers')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Reference papers', exact: true })).toHaveCount(0);

    sw.on = true;
    await reloadCase(page, title);
    await expect(paperHeading(page, PAPER_NAME)).toBeVisible();
    await expect(area(page).getByText('Typed in by you: 2.', { exact: true })).toBeVisible();
    await expect(area(page).getByText('A made up line kept across the switch.', { exact: true })).toBeVisible();
    await expect(area(page).getByText('3 of 3 pages will be sent.', { exact: true })).toBeVisible();
  });
});
