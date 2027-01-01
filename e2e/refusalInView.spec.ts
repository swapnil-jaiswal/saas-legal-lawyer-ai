// A refused drafting press says why at the head of the Draft stage. On a laptop the button can be a long way below it.
import { expect, test } from '@playwright/test';
import { addParty, fakeWorld, NAME_A, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

test('a refused Verification press brings its reason into view (1366px)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented refusal writ');
  await addParty(page, NAME_A);
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed on 3 March 2026.`);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm and send' }).first().click();
  await openStep(page, 'Check facts and dates');
  await page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).first().click();
  await openTab(page, 'Draft');
  await page.getByRole('button', { name: 'Edit sections' }).click();
  await page.getByRole('region', { name: 'Facts', exact: true }).getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  const button = page.getByRole('region', { name: 'Verification', exact: true })
    .getByRole('button', { name: 'Draft this section' });
  const reason = page.getByRole('alert').filter({ hasText: 'A sworn paragraph has no basis yet' }).first();
  for (let press = 0; press < 2; press += 1) {
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(reason).toBeInViewport();
  }
});
