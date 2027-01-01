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

test('an outline row on a laptop brings its section into view, with no sheet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented outline desk');
  await openTab(page, 'Draft');
  const rail = page.getByRole('navigation', { name: 'Outline' });
  await expect(rail).toBeVisible();
  await expect(page.getByRole('button', { name: 'Outline' })).toHaveCount(0);
  for (const name of ['Prayer', 'Facts', 'Verification']) {
    // From the foot of the paper, so the jump has somewhere to travel (on a short paper the sections already fit).
    await page.evaluate<void>('window.scrollTo(0, document.documentElement.scrollHeight)');
    await rail.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(page.getByRole('dialog', { name: 'Outline' })).toHaveCount(0);
    const section = page.locator('article.paper-sheet').getByRole('region', { name, exact: true });
    await expect(section, name).toBeInViewport();
    const heading = section.getByRole('heading', { name, exact: true });
    if (await heading.count() > 0) await expect(heading).toBeFocused();
  }
});

test('the phone Back with the Outline open closes only the sheet, and the page stays', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented outline back');
  await openTab(page, 'Draft');
  await page.getByRole('button', { name: 'Reading view' }).click();
  await page.evaluate<void>('window.scrollTo(0, 120)');
  const before = await page.evaluate<number>('window.scrollY');
  await page.getByRole('button', { name: 'Outline' }).click();
  const dialog = page.getByRole('dialog', { name: 'Outline' });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(600);
  // The draft is still shown, on the reading view, at the same place on the page.
  await expect(page.locator('article.paper-sheet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Outline' })).toBeVisible();
  expect(await page.evaluate<number>('window.scrollY')).toBe(before);
});
