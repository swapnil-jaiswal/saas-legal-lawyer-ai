// Return visit: a draft reopened on this device starts on the Brief step it was last left on, read from
// localStorage 'arzi.place.<draftId>' before the first paint. Nothing scrolls and nothing moves afterwards. English at
// 1280 px, Hindi at 390 px. Every name made up; the only email is advocate@example.com.
import { expect, test } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openStep, showDrafts, signIn } from './fixtures/flow';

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
  await signIn(page);
  await expect(page.locator('.entry-steps__pane:not([hidden])')).toHaveAttribute('id', 'step-facts', { timeout: 10_000 });
  await expect(page.locator('#step-facts-heading')).toContainText('Check facts and dates');
  await expect(page.locator('#step-overview')).not.toBeVisible();
});

test('opening the draft again from the Drafts list lands on the stored step (English, 1280 px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await openStep(page, 'Check facts and dates');
  const hash = new URL(page.url()).hash;
  const id = /^#\/draft\/([A-Za-z0-9_-]+)\//.exec(hash)?.[1] ?? '';
  expect(id).not.toBe('');
  expect(await page.evaluate<string>(`window.localStorage.getItem('arzi.place.${id}')`)).toBe('facts');

  await showDrafts(page);
  await page.getByRole('button', { name: TITLE }).click();
  await expect(page.locator('.entry-steps__pane:not([hidden])')).toHaveAttribute('id', 'step-facts', { timeout: 10_000 });
  await expect(page.locator('#step-overview')).not.toBeVisible();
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
  const fold = page.locator('#step-facts-fold-button');
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate<string>(`window.localStorage.getItem('arzi.place.${id}')`)).toBe('facts');
  await page.evaluate(`window.localStorage.setItem('arzi.uiLang', 'hi')`);

  await page.reload();
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(fold).toContainText(hi('polish_entry.step.facts'), { timeout: 10_000 });
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#step-facts')).toBeVisible();
});
