// A second device with Drive slow to answer: the screen says Drive is being checked, at a phone's width too, and only
// after Drive's answer offers the first draft.
import { expect, test } from '@playwright/test';
import { fakeOneSignIn } from './fixtures/oneSignIn';
import { signedInReady } from './fixtures/flow';

const CHECKING = 'Checking Google Drive. Drafts from your other devices will appear here.';

test('a slow Drive is checked before the first draft is offered', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await fakeOneSignIn(page);
  let answer = (): void => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(/\/drive\/v3\/about/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await signedInReady(page);

  await expect(page.getByText(CHECKING)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start your first draft' })).toHaveCount(0);
  await expect(page.getByText('Saved on this device only')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toHaveCount(0);

  answer();
  await expect(page.getByText(CHECKING)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start your first draft' })).toBeVisible();
});
