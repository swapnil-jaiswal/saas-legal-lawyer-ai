import { expect, test } from '@playwright/test';

test('serves index', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Arzi');
});
