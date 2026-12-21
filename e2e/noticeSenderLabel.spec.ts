// One notice draft from the picker to Brief > Questions: the sender's label is prefilled Sender, an edit is saved
// with the draft and comes back after a reload, and a cleared field stays cleared without blocking the form.
// Only the outside world is faked (fixtures/flow.ts); the app's store, definitions and screens are real.
import { expect, test } from '@playwright/test';
import { fakeWorld, openStep, signIn, showDrafts } from './fixtures/flow';

const FIELD = "The sender's label";
const TITLE = 'Invented sender label notice';

test('a notice sender label defaults to Sender, saves an edit and survives a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption('notice_tpa_106');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  await openStep(page, 'Questions about the case');
  const field = page.getByLabel(FIELD);
  await expect(field).toHaveValue('Sender');
  await field.fill('Landlord');
  await field.blur();
  await page.waitForTimeout(400);

  await page.reload();
  const signInButton = page.getByRole('button', { name: 'Sign in with Google (test)' });
  await signInButton.waitFor({ state: 'visible', timeout: 5000 }).catch(() => null);
  if (await signInButton.isVisible()) await signIn(page);
  await showDrafts(page);
  await page.getByRole('button', { name: TITLE }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'Questions about the case');
  await expect(page.getByLabel(FIELD)).toHaveValue('Landlord');

  await page.getByLabel(FIELD).fill('');
  await page.getByLabel(FIELD).blur();
  await page.waitForTimeout(400);
  await expect(page.getByLabel(FIELD)).toHaveValue('');
});
