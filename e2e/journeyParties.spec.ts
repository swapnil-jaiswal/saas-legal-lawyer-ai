// The Overview of a draft names the two sides: "versus" stands between the sides, never between two parties of one.
import { expect, test } from '@playwright/test';
import { NAME_A, NAME_B, addParty, fakeWorld, openNewDraft, openStep, signIn } from './fixtures/flow';

test('two respondents are one side of the Overview line', async ({ page }) => {
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented two-respondent writ');
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await addParty(page, 'Kavren Solwick', 'Respondent');
  await openStep(page, 'Overview');
  await expect(page.getByText(`${NAME_A} versus ${NAME_B}, Kavren Solwick`, { exact: true })).toBeVisible();
});
