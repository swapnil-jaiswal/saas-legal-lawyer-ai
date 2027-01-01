// End-to-end: a single first name in a document answer and a confirmed fact is marked as a possible name in the
// section send preview, hidden on a press, put back on Show again, and the exact body follows both. Only the outside
// world is faked (fixtures/flow.ts). Invented names and facts only.
import { expect, test } from '@playwright/test';
import { addParty, fakeWorld, NAME_A, openStep, openTab, signIn, showDrafts } from './fixtures/flow';
import { answerNoNames, NAME_QUESTION } from './nameQuestion';

const DOC = 'substitution_application';
const ANSWER = 'The heir is Ramesh today.';
const POSSIBLE = 'Ramesh';

const openDraftOfType = async (page: Parameters<typeof addParty>[0], title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(DOC);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

test('a possible name in the send preview hides on a press and shows again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openDraftOfType(page, 'Invented possible names draft');
  await addParty(page, NAME_A, 'Applicant');

  await openStep(page, 'Questions about the case');
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  await panel.getByLabel('Who should take the place of that party?').fill(ANSWER);

  // One confirmed fact with the same single name.
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(ANSWER);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  // The single name is asked about first, and nothing is sent while the question is open.
  const confirm = sheet.getByRole('button', { name: 'Confirm and send' }).first();
  await expect(sheet.getByRole('heading', { name: NAME_QUESTION })).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(sheet.getByText('Answer the question about names first.')).toBeVisible();
  expect(world.sent.filter((s) => s.body.includes('"task":"extract"'))).toHaveLength(0);
  await answerNoNames(sheet);
  await confirm.click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.body.includes('"task":"extract"')).length).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();

  // Draft the first section: its send preview marks the name as a possible name.
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section' }).first().click();
  const preview = page.getByRole('region', { name: 'What will be sent' });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole('heading', { name: 'Possible names in your text' })).toBeVisible();
  const possibleList = preview.getByRole('list', { name: 'Possible names in your text' });
  await expect(possibleList.getByText(POSSIBLE, { exact: true })).toBeVisible();
  await expect(possibleList.getByText('Possible name')).toBeVisible();
  await expect(preview.getByRole('button', { name: `Hide ${POSSIBLE}` })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
  expect(world.sent.filter((s) => s.body.includes('"task":"draft_section"'))).toHaveLength(0);

  // Nothing is hidden until Hide is pressed.
  const fold = preview.getByRole('button', { name: 'View exact technical text' });
  await fold.click();
  await expect(preview.getByLabel('Body to be sent')).toContainText(POSSIBLE);

  await preview.getByRole('button', { name: `Hide ${POSSIBLE}` }).click();
  await expect(preview.getByRole('heading', { name: 'Words you hid' })).toBeVisible();
  await expect(preview.getByRole('button', { name: `Show again: ${POSSIBLE}` })).toBeVisible();
  await expect(preview.getByLabel('Body to be sent')).not.toContainText(POSSIBLE);
  await expect(preview.getByLabel('Body to be sent')).toContainText('[[PARTY_');

  // Show again undoes it and the body holds the name as typed again.
  await preview.getByRole('button', { name: `Show again: ${POSSIBLE}` }).click();
  await expect(preview.getByRole('button', { name: `Hide ${POSSIBLE}` })).toBeVisible();
  await expect(preview.getByLabel('Body to be sent')).toContainText(POSSIBLE);
  await expect(preview.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();

  // A single name typed only in the words of a revision is marked the same way, and hidden on a press.
  await preview.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(preview).toBeHidden();
  const words = page.getByLabel('Tell Arzi what to change').first();
  await words.fill('Correct the name of the client to Suresh.');
  await page.getByRole('button', { name: 'Redraft', exact: true }).first().click();
  await expect(preview.getByRole('button', { name: 'Hide Suresh' })).toBeVisible();
  await fold.click();
  await expect(preview.getByLabel('Body to be sent')).toContainText('Suresh');
  await preview.getByRole('button', { name: 'Hide Suresh' }).click();
  await expect(preview.getByLabel('Body to be sent')).not.toContainText('Suresh');
  // The answer is kept with the draft: no model request carries it.
  expect(world.sent.filter((one) => one.body.includes('nameAnswers'))).toHaveLength(0);
  expect(world.escaped, 'no real network').toEqual([]);
});
