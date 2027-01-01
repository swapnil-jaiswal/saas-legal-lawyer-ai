// Return visit: a draft reopened on this device starts on the Brief step it was last left on, read from
// localStorage 'arzi.place.<draftId>' before the first paint. Nothing scrolls and nothing moves afterwards. English at
// 1280 px, Hindi at 390 px. Every name made up; the only email is advocate@example.com.
import { expect, test } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openStep, signIn } from './fixtures/flow';

const TITLE = 'Invented return visit writ';
const hi = (key: string): string => translate('hi', key);

test.setTimeout(60000);

test('reload lands on the stored step (English, 1280 px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);

  // The advocate leaves the draft on the facts step: the step id is kept under the draft's own id.
  await openStep(page, 'Check facts and dates');
  const hash = new URL(page.url()).hash;
  const id = /^#\/draft\/([A-Za-z0-9_-]+)\//.exec(hash)?.[1] ?? '';
  expect(id).not.toBe('');
  expect(await page.evaluate<string>(`window.localStorage.getItem('arzi.place.${id}')`)).toBe('facts');

  await page.reload();
  await expect(page.locator('.entry-steps__pane:not([hidden])')).toHaveAttribute('id', 'step-facts', { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Check facts and dates', exact: true })).toBeVisible();
  await expect(page.getByLabel('Note for order')).toHaveCount(0);
});

test('reload lands on the stored step (Hindi, 390 px)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);

  const hash = new URL(page.url()).hash;
  const id = /^#\/draft\/([A-Za-z0-9_-]+)\//.exec(hash)?.[1] ?? '';
  expect(id).not.toBe('');
  await page.evaluate(`window.localStorage.setItem('arzi.place.${id}', 'facts'); window.localStorage.setItem('arzi.uiLang', 'hi')`);

  await page.reload();
  const fold = page.locator('#step-facts-fold-button');
  await expect(fold).toContainText(hi('polish_entry.step.facts'), { timeout: 10_000 });
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#step-facts')).toBeVisible();
  await expect(page.locator('#step-parties-fold-button')).toHaveAttribute('aria-expanded', 'false');
});
