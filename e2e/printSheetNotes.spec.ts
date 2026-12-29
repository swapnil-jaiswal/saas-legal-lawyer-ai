// The paper printed with Ctrl+P in the reading view: the first-draft note still prints under the sheet
// (theme.css says it prints with the sheet), a relay fault notice prints although its wrapper is a plain div, and
// the screen's "Reading view, not the final Word layout" label is not printed on the paper. Checked by the computed
// style and layout in Chromium under print media, beside the private panels that stay off the page.
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, NAME_A, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

/** Opens a new draft at this viewport and shows the Draft stage's paper in the reading view. */
const openReadingView = async (page: Page, title: string, width: number): Promise<void> => {
  await page.setViewportSize({ width, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await openTab(page, 'Draft');
  const reading = page.getByRole('button', { name: 'Reading view' });
  if (await reading.isVisible()) await reading.click();
  await expect(page.locator('article.paper-sheet')).toBeVisible();
};

// The browser's own names, for code that runs in the page: this project is typed without the DOM.
interface PageElement { parentElement: PageElement | null; className: unknown; tagName: string }
declare const getComputedStyle: (el: unknown) => { display: string; visibility: string };

/** Every ancestor of `el` (itself included) whose computed style takes it off the page. */
const hiddenChain = (node: unknown): { display: string; off: string[] } => {
  const el = node as PageElement;
  const off: string[] = [];
  for (let n: PageElement | null = el; n !== null; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden') {
      const cls = String(n.className).trim() === '' ? '' : `.${String(n.className).trim().split(/\s+/).join('.')}`;
      off.push(`${n.tagName.toLowerCase()}${cls}`);
    }
  }
  return { display: getComputedStyle(el).display, off };
};

test('the first-draft note prints with the paper, and the private panels stay off the page', async ({ page }) => {
  await openReadingView(page, 'Invented print note writ', 1366);
  const note = page.locator('#panel-draft .first-draft-note');
  await expect(note).toContainText('Every output is a first draft');
  await page.emulateMedia({ media: 'print' });
  const print = await note.evaluate(hiddenChain);
  expect(print.display).not.toBe('none');
  expect(print.off).toEqual([]);
  await expect(note).toBeVisible();
  // The panels beside the paper (questions for the client, the view switch, the outline, the buttons) stay off.
  await expect(page.locator('#questions-in-draft')).toBeHidden();
  await expect(page.locator('.draft-view-switch')).toBeHidden();
  await expect(page.locator('.paper-sheet__outline')).toBeHidden();
  await expect(page.locator('button:visible, select:visible, input:visible, textarea:visible')).toHaveCount(0);
});

test('a relay fault alert inside a plain wrapper div prints with the paper', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 });
  await fakeWorld(page);
  // The newest route wins: a model call fails with a timeout, so RelayFaultNotice is drawn inside a plain div.
  await page.route('**/v1/model', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Content-Type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({
      status: 504, headers,
      body: JSON.stringify({ error: { code: 'upstream_timeout', message: 'Owner: provider timed out', retryable: true } }),
    });
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented print alert writ');
  // One party, so the name map has a name to hide and the request can be built.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Draft');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section', disabled: false }).first().click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  const notice = page.locator('[role="alert"]').filter({ hasText: 'The service took too long to answer' });
  await expect(notice).toBeVisible();
  // Back to the reading view, where the paper is in the page beside the alert's plain wrapper div.
  await page.getByRole('button', { name: 'Reading view' }).click();
  await expect(page.locator('article.paper-sheet')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const print = await notice.evaluate(hiddenChain);
  expect(print.display).not.toBe('none');
  expect(print.off).toEqual([]);
  await expect(notice).toBeVisible();
  const box = await notice.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(0);
  // Private panels still stay off the printed page.
  await expect(page.locator('#questions-in-draft')).toBeHidden();
  await expect(page.locator('.draft-view-switch')).toBeHidden();
});

test('the reading-view label of the screen is not printed on the paper', async ({ page }) => {
  await openReadingView(page, 'Invented print label writ', 1366);
  const label = page.locator('article.paper-sheet .paper-sheet__label');
  await expect(label).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const print = await label.evaluate((el) => getComputedStyle(el).display);
  expect(print).toBe('none');
  await expect(label).toBeHidden();
});
