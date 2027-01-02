// A new writ petition that says nothing about an earlier petition is not downloaded: the stop stands in the verdict and
// no download button works. The advocate's own choice in Case details takes the stop away. The other browser tests let
// the fixture make that choice, so this one leaves it open. Invented data only.
import { expect, test, type Page } from '@playwright/test';
import { messageIn } from '../packages/core/src/messages';
import { NAME_A, NAME_B, expectNoHorizontalScroll, fakeWorld, fillRequiredSections, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

const addParty = async (page: Page, name: string, role: 'Petitioner' | 'Respondent'): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

for (const width of [1280, 375]) {
  test(`a petition silent about an earlier petition is stopped until the advocate chooses (${String(width)}px)`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    const title = `Invented silent petition ${String(width)}`;
    await openNewDraft(page, title);
    await addParty(page, NAME_A, 'Petitioner');
    await addParty(page, NAME_B, 'Respondent');
    await fillRequiredSections(page, title, { leaveEarlierPetitionOpen: true });

    const stop = messageIn('en', 'earlier_petition_no_statement');
    const plain = page.getByRole('button', { name: 'Download Word file', exact: true });
    const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
    await openTab(page, 'Export');
    await expect(page.locator('.check-verdict')).toContainText('Blocked');
    await expect(page.getByText(stop).first()).toBeVisible();
    await expect(plain).toBeDisabled();
    await expect(anyway).toHaveCount(0);
    await expectNoHorizontalScroll(page, width, 'Export with the stop');

    await openTab(page, 'Entry');
    await openStep(page, 'Court and counsel');
    await page.getByRole('radio', { name: 'No earlier petition was filed', exact: true }).check();
    await openTab(page, 'Export');
    await expect(page.getByText(stop)).toHaveCount(0);
    await expect(plain.or(anyway).first()).toBeEnabled();
  });
}
