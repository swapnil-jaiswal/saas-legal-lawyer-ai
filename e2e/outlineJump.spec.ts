// On a phone, a row of the reading view's Outline closed the sheet and the paper did not move: stepping back over the
// sheet's history entry put the page where it was before, and the heading that took the focus stayed off the screen.
import { expect, test } from '@playwright/test';
import { fakeWorld, openNewDraft, openTab, signIn } from './fixtures/flow';

test('an outline row on a phone brings its section into view', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented outline writ');
  await openTab(page, 'Draft');
  await page.getByRole('button', { name: 'Reading view' }).click();
  for (const name of ['Prayer', 'Facts', 'Verification']) {
    await page.getByRole('button', { name: 'Outline' }).click();
    const dialog = page.getByRole('dialog', { name: 'Outline' });
    await dialog.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(dialog).toBeHidden();
    const section = page.locator('article.paper-sheet').getByRole('region', { name, exact: true });
    // Wait out the history step that follows the sheet, then look.
    await page.waitForTimeout(600);
    await expect(section, name).toBeInViewport();
    const top = await section.evaluate((el) => el.getBoundingClientRect().top);
    expect(top, `${name} stands near the top`).toBeLessThan(250);
  }
});
