// End-to-end: drafts of the document types added for the High Court replies, the interim relief application and the
// substitution application's abatement question. Only the outside world is faked (fixtures/flow.ts); the app's own
// store, the document type definitions, the sections screen and the entry screens are the real ones.
// Steps copied from e2e/doctypes.spec.ts: sign in, start a draft through the DocTypePicker, then read the Document
// tab list and the section cards of the type. Labels come from the real screens: NewDraftForm "Title", the DocTypePicker
// "Document type", the Document tab list and the section cards.
//
// Run on port 4317:   ARZI_WEB_PORT=4317 npx playwright test e2e/doctypesN21.spec.ts --workers=1 --trace off
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, openStep, openTab, signIn, showDrafts } from './fixtures/flow';

/** Starts a draft as the given type: the picker the new-draft form shows, then the draft opened. */
const openDraftOfType = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  // The stage 6 form names the petition and the stay as rows; every other type sits behind the third.
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Opens the Draft tab's section cards, leaving the paper view for the cards when the screen opens on the paper. */
const openSectionCards = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
};

test('a counter affidavit draft shows the counter affidavit sections and no petition tab', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openDraftOfType(page, 'Invented counter affidavit reply', 'counter_affidavit');

  // The Document tab list is the definition's own: one tab named by the type, and no petition or stay tabs.
  await openSectionCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await expect(documents.getByRole('tab')).toHaveCount(1);
  await expect(documents.getByRole('tab', { name: 'Counter affidavit' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Stay application' })).toHaveCount(0);

  // The three sections of a counter affidavit, in the definition's order, and no petition-only section.
  await expect(page.getByRole('region', { name: 'Preliminary submissions' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Para-wise reply to the writ petition' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Verification' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Synopsis' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Grounds' })).toHaveCount(0);
  expect(world.escaped, 'no real network').toEqual([]);
});

test('an interim relief application draft shows its application, prayer and affidavit sections', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openDraftOfType(page, 'Invented interim relief application', 'interim_relief_application');

  await openSectionCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await expect(documents.getByRole('tab')).toHaveCount(1);
  await expect(documents.getByRole('tab', { name: 'Interim relief application' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Stay application' })).toHaveCount(0);

  await expect(page.getByRole('region', { name: 'Application' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Prayer' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Affidavit in support' })).toBeVisible();
  expect(world.escaped, 'no real network').toEqual([]);
});

test('answering yes to setting aside abatement changes the substitution application title', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openDraftOfType(page, 'Invented substitution application', 'substitution_application');

  // The questions the document type asks are on the Brief's questions step.
  await openStep(page, 'Questions about the case');
  // The question is the legend of its own fieldset (DocQuestionsPanel); the same words also appear in the check list.
  const question = page.getByRole('group', { name: 'Is setting aside of abatement also sought?' });
  await expect(question).toBeVisible();
  await question.getByRole('radio', { name: 'Yes', exact: true }).check();

  // With the answer yes, the title the document type carries changes, and its Document tab shows that title.
  await openSectionCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await expect(documents.getByRole('tab'))
    .toHaveAccessibleName('Application for substitution and for setting aside abatement');
  expect(world.escaped, 'no real network').toEqual([]);
});
