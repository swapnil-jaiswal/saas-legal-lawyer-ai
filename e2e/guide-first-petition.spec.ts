// Walk docs/guide/01-first-petition.md in a real browser: every button, label and sentence the guide names is
// clicked or read with the exact words from the guide. Only the outside world is faked (fixtures/flow.ts): Google,
// the relay and every other off-origin request. The app, its store, masking, sections, gate, builder, .docx writer
// and backup writer are the real ones. Every name and sentence is invented.
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, PASSAGE, docMeta, fakeWorld, openStep, openTab, selectInJudgment, signIn, type World,
} from './fixtures/flow';

const FIRST_DRAFT = 'Every output is a first draft. Read it through and check it before you rely on it.';
const ORDER = 'The invented authority passed the impugned order on 3 March 2026.';
const TITLE = 'Invented first petition guide walk';
const PASSWORD = ['invented', 'pass', 'word'].join('-');

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Opens the cards of the Draft stage. */
const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections', exact: true });
  if (await edit.isVisible()) await edit.click();
};

/** One section card, drafted and sent with the fake model's answer. */
const draftSection = async (page: Page, world: World, title: string): Promise<void> => {
  const card = page.getByRole('region', { name: title, exact: true });
  const before = modelCalls(world, 'draft_section');
  await card.getByRole('button', { name: 'Draft this section', exact: true }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible({ timeout: 15_000 });
};

/** One paragraph of a card that asks for a basis gets Personal knowledge. */
const setBasis = async (page: Page, title: string): Promise<void> => {
  const card = page.getByRole('region', { name: title, exact: true });
  const select = card.getByRole('combobox', { name: 'Basis of verification' }).first();
  await expect(select).toBeVisible();
  await select.selectOption({ label: 'Personal knowledge' });
  await expect(select).toHaveValue('personal_knowledge');
};

test('the guide from sign-in to the backup, step by step', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);

  // Minutes 0 to 2: sign in.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Arzi', exact: true })).toBeVisible();
  await signIn(page);

  // Minutes 2 to 4: start the draft. The app opens on Due.
  await expect(page.getByRole('heading', { name: 'Due', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title', exact: true }).fill(TITLE);
  await expect(page.getByRole('group', { name: 'Document type' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Writ petition', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Stay application only', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Other document types', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More choices', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Draft language' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Paper size' })).toBeVisible();
  await page.getByRole('button', { name: 'Create and open draft', exact: true }).click();

  // The four stages and the steps of the Brief.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  for (const stage of ['Brief', 'Draft', 'Authorities', 'Check and download']) {
    await expect(page.getByRole('tab', { name: stage, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible();
  const rail = page.getByRole('navigation', { name: 'Steps of the brief' });
  for (const step of ['Overview', 'The order and the facts', 'Parties', 'Questions about the case',
    'Court and counsel', 'Annexures', 'Check facts and dates', 'Hearing diary']) {
    await expect(rail.getByRole('button', { name: new RegExp(`^${step}`) })).toBeVisible();
  }
  await expect(page.locator('.first-draft-note:visible').first()).toHaveText(FIRST_DRAFT);

  // Minutes 4 to 8: paste the order and the facts.
  await openStep(page, 'The order and the facts');
  await expect(page.getByText('Impugned order', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload the order', exact: true })).toBeVisible();
  await page.getByLabel('Impugned order').fill(ORDER);
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await expect(page.getByRole('button', { name: 'Continue to Parties', exact: true })).toBeVisible();

  // Parties: the side sheet, the name label, the role, spellings and Close.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party', exact: true }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await expect(partySheet.getByText('Name as it should appear on the paper', { exact: true })).toBeVisible();
  await expect(partySheet.getByText('Choose the role', { exact: true })).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: 'Petitioner' });
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await partySheet.getByRole('button', { name: 'Address and other details', exact: true }).click();
  await expect(partySheet.getByText('Other spellings of this name', { exact: true })).toBeVisible();
  await partySheet.getByRole('button', { name: 'Add another spelling', exact: true }).click();
  await partySheet.getByLabel('Other spellings of this name').fill('Z. Quillfeather');
  await partySheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(partySheet).toBeHidden();

  await page.getByRole('button', { name: 'Add party', exact: true }).click();
  const secondSheet = page.getByRole('dialog');
  await expect(secondSheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: 'Respondent' });
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_B);
  await secondSheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(secondSheet).toBeHidden();

  // Questions: one topic at a time, with Not applicable, Answer later and Next topic.
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not applicable', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Answer later', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next topic', exact: true })).toBeVisible();
  await page.getByLabel('Where did the events in this case take place?').fill('The events took place in the invented city.');
  await page.getByRole('button', { name: 'Next topic', exact: true }).click();

  // Minutes 8 to 10: read the masked text.
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Masked text', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Exact text that will be sent', exact: true })).toBeVisible();
  await expect(sheet.getByText('Names not masked', { exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);

  await openStep(page, 'Check facts and dates');
  const factsList = page.getByRole('list', { name: 'Facts', exact: true });
  await expect(factsList.getByRole('button', { name: 'Confirm this fact', exact: true })).toBeVisible();
  await factsList.getByRole('button', { name: 'Confirm this fact', exact: true }).click();
  await expect(factsList.getByText('Confirmed', { exact: true }).first()).toBeVisible();

  // Minutes 10 to 14: draft the sections.
  await openTab(page, 'Draft');
  await expect(page.locator('.first-draft-note:visible').first()).toHaveText(FIRST_DRAFT);
  await expect(page.getByRole('button', { name: 'Reading view', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openCards(page);
  const causeTitle = page.getByRole('region', { name: 'Cause title', exact: true });
  await expect(causeTitle.getByRole('button', { name: 'Draft this section', exact: true })).toHaveCount(0);

  await draftSection(page, world, 'Synopsis');
  await draftSection(page, world, 'Facts');
  await setBasis(page, 'Facts');
  await draftSection(page, world, 'Grounds');
  await draftSection(page, world, 'Prayer');
  await draftSection(page, world, 'Affidavit');
  await setBasis(page, 'Affidavit');
  await draftSection(page, world, 'Verification');
  await setBasis(page, 'Verification');

  // Change one paragraph: Tell Arzi what to change, Redraft, a new revision and the old one kept.
  const synopsis = page.getByRole('region', { name: 'Synopsis', exact: true });
  await synopsis.getByLabel('Tell Arzi what to change').fill('Make the sentence shorter.');
  const revisionsBefore = modelCalls(world, 'revise_section');
  await synopsis.getByRole('button', { name: 'Redraft', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'revise_section')).toBe(revisionsBefore + 1);
  await expect(synopsis.getByRole('button', { name: 'Earlier versions', exact: true })).toBeVisible();

  // Approve a section: the button then reads Approved.
  const prayer = page.getByRole('region', { name: 'Prayer', exact: true });
  await prayer.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(prayer.getByRole('button', { name: 'Approved', exact: true })).toBeVisible();

  // The stay application with the writ: its own tab at the top of the Draft stage.
  await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Stay application', exact: true }).click();
  await draftSection(page, world, 'Application for stay');
  await setBasis(page, 'Application for stay');
  await draftSection(page, world, 'Affidavit in support of the stay application');
  await setBasis(page, 'Affidavit in support of the stay application');

  // Minutes 14 to 17: the authorities.
  await openTab(page, 'Authorities');
  await expect(page.locator('.first-draft-note:visible').first()).toHaveText(FIRST_DRAFT);
  await expect(page.getByRole('heading', { name: 'Add from a link', exact: true })).toBeVisible();
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add', exact: true }).first().click();
  const authorities = page.getByRole('list', { name: 'Authorities' });
  await expect(authorities).toContainText(docMeta.title);
  await authorities.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);

  // Redraft Grounds now that a marked passage is on the list, so the paragraph carries a citation.
  await openTab(page, 'Draft');
  await openCards(page);
  await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Petition', exact: true }).click();
  const grounds = page.getByRole('region', { name: 'Grounds', exact: true });
  await grounds.getByLabel('Tell Arzi what to change').fill('Repeat the point plainly.');
  const groundRevisions = modelCalls(world, 'revise_section');
  await grounds.getByRole('button', { name: 'Redraft', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'revise_section')).toBe(groundRevisions + 1);

  await openTab(page, 'Authorities');
  await page.getByRole('button', { name: 'Check citations', exact: true }).click();
  const checks = page.getByRole('list', { name: 'Citation checks' });
  await expect(checks.getByRole('listitem')).toHaveCount(1);
  await checks.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('Citation checks passed');

  // Minutes 17 to 19: the Word file.
  await openTab(page, 'Check and download');
  await expect(page.locator('.first-draft-note:visible').first()).toHaveText(FIRST_DRAFT);
  await expect(page.locator('.check-verdict').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Before the file is written', exact: true })).toBeVisible();
  const exportChecks = page.getByRole('list', { name: 'Export checks' });
  await expect(exportChecks).toContainText('Warning');
  await expect(exportChecks).not.toContainText('Blocked');
  await expect(page.getByRole('button', { name: /^Show \d+ passed checks?$/ }).first()).toBeVisible();
  const document = page.getByRole('tabpanel', { name: 'Check and download' }).getByLabel('Document', { exact: true });
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });

  await document.selectOption({ label: 'Petition' });
  await expect(page.getByText('This button downloads: Petition.', { exact: true })).toBeVisible();
  await expect(download).toBeEnabled();
  const [petitionFile] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(petitionFile.suggestedFilename()).toMatch(/\.docx$/);

  await document.selectOption({ label: 'Stay application' });
  await expect(page.getByText('This button downloads: Stay application.', { exact: true })).toBeVisible();
  await expect(download).toBeEnabled();
  const [stayFile] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(stayFile.suggestedFilename()).toMatch(/\.docx$/);

  // Minutes 19 to 20: the backup.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Backup', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Export a backup', exact: true })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Export backup', exact: true }).click();
  const backupLink = page.getByRole('link', { name: 'Download backup', exact: true });
  await expect(backupLink).toBeVisible();
  const [backupFile] = await Promise.all([page.waitForEvent('download'), backupLink.click()]);
  expect(backupFile.suggestedFilename()).not.toBe('');

  expect(world.escaped, 'no real network').toEqual([]);
});

test('the not-allowed sentence the guide quotes is on screen', async ({ page }) => {
  test.setTimeout(60_000);
  const world = await fakeWorld(page, {
    me: { status: 403, json: { error: { code: 'not_allowed', message: 'This account is not on the approved list.' } } },
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Arzi', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in with Google (test)', exact: true }).click();
  // The sentence the guide quotes, word for word save the one word for who adds the account.
  await expect(page.getByText(
    /^This account is not on the approved list\. Ask the \p{L}+ to add it, then sign in again\.$/u,
  )).toBeVisible();
  expect(world.escaped, 'no real network').toEqual([]);
});
