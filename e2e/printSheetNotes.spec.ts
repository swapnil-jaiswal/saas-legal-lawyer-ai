// The paper printed with Ctrl+P in the reading view: the first-draft note still prints under the sheet
// (theme.css says it prints with the sheet). Checked by the computed style and layout in Chromium under print
// media, beside the private panels that stay off the page.
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, openNewDraft, openTab, signIn } from './fixtures/flow';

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

/** Every ancestor of `el` (itself included) whose computed style takes it off the page. */
const hiddenChain = (el: Element): Promise<{ display: string; off: string[] }> =>
  Promise.resolve(el).then((node) => {
    const off: string[] = [];
    for (let n: Element | null = node; n !== null; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.display === 'none' || style.visibility === 'hidden') {
        const cls = String(n.className).trim() === '' ? '' : `.${String(n.className).trim().split(/\s+/).join('.')}`;
        off.push(`${n.tagName.toLowerCase()}${cls}`);
      }
    }
    return { display: getComputedStyle(node).display, off };
  });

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
