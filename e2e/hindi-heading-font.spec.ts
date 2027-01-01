// Piece W1: the Hindi heading face (Arzi Serif Devanagari) is used by headings on screen only. In Hindi at
// 1440 x 900 a page heading names the serif face and the committed font file loads; the paper and print keep the
// old serif stack for paper text. Only the outside world is faked (fixtures/flow.ts); every name is invented.
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn, type World,
} from './fixtures/flow';

const OLD_SERIF = '"Arzi Serif", "Arzi Sans", Georgia, "Nirmala UI", serif';
const TITLE = 'रामेश काल्पनिक बनाम राज्य';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const enterMatter = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Not applicable' }).first().click();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

const draftFacts = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText(NAME_A);
};

const styleOf = (page: Page, selector: string): Promise<{ fontFamily: string; serif: string }> =>
  page.evaluate<{ fontFamily: string; serif: string }>(`((selector) => {
    const el = document.querySelector(selector);
    if (el === null) return { fontFamily: '', serif: '' };
    const s = getComputedStyle(el);
    return { fontFamily: s.fontFamily, serif: s.getPropertyValue('--font-serif').trim() };
  })(${JSON.stringify(selector)})`);

test('Hindi headings use the serif Devanagari face on screen and the paper/print keep the old font', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const world = await fakeWorld(page);
  const fontResponses: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/fonts/noto-serif-devanagari.woff2') && response.status() === 200) fontResponses.push(response.url());
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await enterMatter(page, world);
  await draftFacts(page, world);

  // Switch the interface to Hindi; the Settings heading is a real h1 in Hindi.
  await openSettings(page);
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  // The face is optional (font-display), so a browser may leave it out when it comes late. The page asks for it here,
  // so the checks below read whether the face and its file are there and not how fast this computer is.
  await page.evaluate(`document.fonts.load('16px "Arzi Serif Devanagari"', 'देय').then(() => document.fonts.ready).then(() => true)`);
  // Wait for the heading face itself: document.fonts.ready can resolve before the lazy face is requested.
  await expect
    .poll(() => page.evaluate<boolean>(
      "Array.from(document.fonts).some((f) => f.family.includes('Arzi Serif Devanagari') && f.status === 'loaded')",
    ), { message: 'the Arzi Serif Devanagari face reaches loaded' })
    .toBe(true);

  const heading = await styleOf(page, 'h1');
  expect(heading.fontFamily, 'the page heading names the serif heading stack').toContain('Arzi Serif');
  expect(heading.fontFamily, 'the page heading names the Devanagari serif face').toContain('Arzi Serif Devanagari');
  expect(heading.fontFamily, 'the Latin serif still comes first').toMatch(/^"Arzi Serif", "Arzi Serif Devanagari"/);

  const loaded = await page.evaluate<{ face: boolean; check: boolean }>(`(() => {
    const faces = Array.from(document.fonts);
    const face = faces.some((f) => f.family.includes('Arzi Serif Devanagari') && f.status === 'loaded');
    const check = document.fonts.check('16px "Arzi Serif Devanagari"', 'देय');
    return { face, check };
  })()`);
  expect(loaded.face, 'the Devanagari serif face is loaded').toBe(true);
  expect(loaded.check, 'document.fonts.check finds the face for Hindi letters').toBe(true);
  expect(fontResponses.length, 'the committed font file came over the network').toBeGreaterThan(0);

  // Open the draft's Draft screen in Hindi: a paper paragraph is drafted from the confirmed fact.
  const nav = page.getByRole('navigation', { name: 'मुख्य' });
  await nav.getByRole('button', { name: 'मसौदे', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'मसौदे', exact: true, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: TITLE }).click();
  await page.getByRole('tab', { name: 'मसौदा', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'मसौदा', exact: true })).toHaveAttribute('aria-selected', 'true');
  const reading = page.getByRole('button', { name: 'पढ़ने का रूप' });
  if (await reading.isVisible()) await reading.click();
  await expect(page.locator('.paper-sheet')).toBeVisible();
  await expect(page.locator('.paper-sheet__para').first()).toBeVisible();
  const screenPaper = await styleOf(page, '.paper-sheet__para');
  expect(screenPaper.fontFamily, 'paper paragraph on screen keeps the old stack').toBe(OLD_SERIF);
  expect(screenPaper.fontFamily).not.toContain('Arzi Serif Devanagari');
  const screenHeading = await styleOf(page, 'h1.draft-header__title');
  expect(screenHeading.fontFamily).toContain('Arzi Serif Devanagari');

  // Print emulation: the paper text and the heading both keep the old serif stack.
  await page.emulateMedia({ media: 'print' });
  const printPaper = await styleOf(page, '.paper-sheet__para');
  expect(printPaper.fontFamily, 'paper paragraph in print is unchanged from main').toBe(OLD_SERIF);
  const printPaperHeading = await styleOf(page, '.paper-sheet__heading');
  expect(printPaperHeading.fontFamily, 'paper section heading in print is unchanged from main').toBe(OLD_SERIF);
  const printPageHeading = await styleOf(page, 'h1.draft-header__title');
  expect(printPageHeading.fontFamily, 'page heading in print keeps the old stack').toBe(OLD_SERIF);
  await page.emulateMedia({ media: 'screen' });
});

test('a slow heading face leaves the Hindi heading readable in the fallback face until the face arrives', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWorld(page);
  const fontResponses: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/fonts/noto-serif-devanagari.woff2') && response.status() === 200) fontResponses.push(response.url());
  });
  await page.route('**/fonts/noto-serif-devanagari.woff2', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });
  await page.goto('/');
  await signIn(page);
  await openSettings(page);
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

  const readHeading = () => page.evaluate<{ text: string; fontFamily: string; width: number; height: number; status: string; check: boolean }>(`(() => {
    const h1 = document.querySelector('h1');
    const box = h1.getBoundingClientRect();
    const faces = Array.from(document.fonts).filter((f) => f.family.includes('Arzi Serif Devanagari'));
    return {
      text: h1.textContent,
      fontFamily: getComputedStyle(h1).fontFamily,
      width: box.width,
      height: box.height,
      status: faces.length === 0 ? 'missing' : faces.map((f) => f.status).join(','),
      check: document.fonts.check('16px "Arzi Serif Devanagari"', 'देय'),
    };
  })()`);

  const early = await readHeading();
  expect(early.text).toBe('सेटिंग्स');
  expect(early.fontFamily).toContain('Arzi Serif Devanagari');
  expect(early.fontFamily).toContain('Arzi Sans');
  expect(early.width, 'the heading is laid out while the face loads').toBeGreaterThan(0);
  expect(early.height, 'the heading is laid out while the face loads').toBeGreaterThan(0);
  expect(early.status, 'the delayed face has not loaded yet').not.toBe('loaded');
  expect(early.check, 'the delayed face is not available yet').toBe(false);

  // The face is font-display: optional, so on a slow page the browser may keep the fallback and never fetch it. Ask for
  // it here, so that the arrival of the face is checked every time and not only when the browser chose to fetch it.
  await page.evaluate(`(() => { void document.fonts.load('600 16px "Arzi Serif Devanagari"', 'देय'); })()`);
  await expect
    .poll(async () => (await readHeading()).status, { message: 'the Arzi Serif Devanagari face reaches loaded' })
    .toBe('loaded');
  const late = await readHeading();
  expect(late.text).toBe(early.text);
  expect(late.fontFamily).toBe(early.fontFamily);
  expect(late.check, 'document.fonts.check finds the face once it has arrived').toBe(true);
  expect(fontResponses.length, 'the committed font file came over the network').toBeGreaterThan(0);
});
