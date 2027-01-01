// End-to-end: a new interim relief application draft walks the real screens from the document type picker to the
// downloaded Word file. Only the outside world is faked (fixtures/flow.ts): Google, the relay and the browser's
// save. The app's own store, the document type definition, the questions panel, the section cards, the closing
// verification built from the affidavit, the export gate, the builder and the .docx writer are the real ones.
// Labels come from the real screens: NewDraftForm "Case title" and the DocTypePicker "Document type", "Add party" and
// "Choose the role", the Questions step's "The interview" topics and "Questions this document type asks" with
// "Filed under (section, order or rule, and the Act)", "Bare facts", "Check what will be sent", "Confirm and send",
// the Draft tab's document tab list and section cards ("Application", "Prayer", "Affidavit in support"), "Draft this
// section", "Basis of verification", and the Export tab's "Export checks" and "Download Word file".
//
// Run on port 4401:   ARZI_WEB_PORT=4401 npx playwright test e2e/interimReliefFlow.spec.ts --workers=1 --trace off
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, addParty, fakeWorld, openStep, openTab, readDocxPart, setCaseDetail, signIn,
  showDrafts, wordText, type World,
} from './fixtures/flow';

const FILED_UNDER = 'Section 9 of the Invented Relief Act, 2031';
const MAIN_CASE = 'Writ Petition No. 11 of 2031 between the petitioner and the respondent';
const INTERIM_RELIEF = 'Stay the felling of the invented avenue trees until the writ petition is decided.';
const URGENCY_ANSWER = 'The invented avenue trees are to be cut in the coming week without any notice.';
// The closing verification built by the app from the one paragraph of the affidavit, whose basis is personal
// knowledge and whose printed paragraph number is 1.
const VERIFICATION_CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 are true '
  + 'to my personal knowledge.';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Starts a draft as the given type: the picker the new-draft form shows, then the draft opened. */
const openDraftOfType = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** The case details the filed document prints in its cause title, affidavit opening, verification and advocate block. */
const fillCaseDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Court', 'Invented High Court of Qorvath');
  await setCaseDetail(page, 'Bench', 'Invented Bench at Qorvath');
  await page.getByLabel('Case number', { exact: true }).fill('Writ Petition No. 11 of 2031');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-11-11');
  await page.getByLabel('Counsel for', { exact: true }).fill('Petitioner');
  // The applicant swears the affidavit in support, so the applicant is the deponent of this draft.
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill('Invented Qorvath');
  await page.getByLabel('Date', { exact: true }).fill('2031-04-05');
  await page.getByLabel('Date', { exact: true }).blur();
};

/** Answers the interview topic and the panel's questions, leaving Filed under for the blocked-download check. */
const answerQuestions = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  // The urgency reuses the interview topic, under this paper's own question, asked one topic at a time on a wide screen.
  const topics = page.getByRole('navigation', { name: 'Topics' });
  await topics.getByRole('button', { name: 'Urgency' }).click();
  const urgency = page.getByLabel('Why is the interim relief urgent?');
  await urgency.fill(URGENCY_ANSWER);
  await expect(urgency).toHaveValue(URGENCY_ANSWER);
  // The panel asks the pending case and the relief sought; Filed under stays empty until the blocked check below.
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  const mainCase = panel.getByLabel('In which pending case is this application filed?');
  await mainCase.fill(MAIN_CASE);
  await expect(mainCase).toHaveValue(MAIN_CASE);
  const relief = panel.getByLabel('What interim relief is sought?');
  await relief.fill(INTERIM_RELIEF);
  await expect(relief).toHaveValue(INTERIM_RELIEF);
  await expect(panel.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue('');
};

/** Enters the bare facts, lets the fake model extract them after the preview, and confirms the fact. */
const enterFacts = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** Opens the Draft tab's section cards, leaving the paper view for the cards when the screen opens on the paper. */
const openCards = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
};

/** Drafts one section with the fake model: the preview is confirmed, then the card holds the invented fact. */
const draftSection = async (page: Page, world: World, title: string): Promise<Locator> => {
  const card = page.getByRole('region', { name: title, exact: true });
  await expect(card).toBeVisible();
  const before = modelCalls(world, 'draft_section');
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card).toContainText(NAME_A);
  return card;
};

const BASIS_VALUES: Readonly<Record<string, string>> = {
  'Personal knowledge': 'personal_knowledge',
  Records: 'records',
  'Legal advice': 'legal_advice',
};

/** States the basis of the one drafted paragraph of a card that asks for it. */
const setBasis = async (card: Locator, label: 'Personal knowledge' | 'Records' | 'Legal advice'): Promise<void> => {
  const select = card.getByRole('combobox', { name: 'Basis of verification' });
  await expect(select).toHaveCount(1);
  await select.selectOption({ label });
  await expect(select).toHaveValue(BASIS_VALUES[label] ?? '');
};

/** The Export tab's checks list and its one Download button. */
const exportScreen = async (page: Page): Promise<{ checks: Locator; download: Locator }> => {
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  return {
    checks: page.getByRole('list', { name: 'Export checks' }),
    download: page.getByRole('button', { name: 'Download Word file', exact: true }),
  };
};

test('an interim relief application draft blocks until its affidavit basis and Filed under are there and downloads a Word file', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  // Every request the page makes is recorded, so the test can prove that nothing reached a real network.
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return;
    // The Google Identity Services script is the one off-origin request the shared fakes answer themselves.
    if (url.href.startsWith('https://accounts.google.com/gsi/client')) return;
    external.push(`${url.origin}${url.pathname}`);
  });

  await page.goto('/');
  await signIn(page);
  await openDraftOfType(page, 'Invented interim relief application', 'interim_relief_application');

  await addParty(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addParty(page, NAME_B, 'Respondent');
  await fillCaseDetails(page);
  await answerQuestions(page);
  await enterFacts(page, world);

  await openCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await expect(documents.getByRole('tab')).toHaveCount(1);
  await expect(documents.getByRole('tab', { name: 'Interim relief application' }))
    .toHaveAttribute('aria-selected', 'true');

  const application = await draftSection(page, world, 'Application');
  await setBasis(application, 'Personal knowledge');
  const prayer = await draftSection(page, world, 'Prayer');
  // A prayer states no fact, so it asks for no basis of verification.
  await expect(prayer.getByRole('combobox', { name: 'Basis of verification' })).toHaveCount(0);
  // The affidavit is drafted but its paragraph has no basis yet, so the closing verification cannot print, and
  // Filed under is still empty.
  await draftSection(page, world, 'Affidavit in support');

  let screen = await exportScreen(page);
  await expect(screen.checks).toContainText('Blocked');
  await expect(screen.checks).toContainText('Basis of sworn paragraphs');
  await expect(screen.checks).toContainText('has no basis');
  await expect(screen.checks).toContainText('Filed under');
  await expect(screen.download).toBeDisabled();

  // State the basis of the affidavit paragraph: the closing verification now prints, and only the required answer
  // is still missing.
  await openCards(page);
  const affidavit = page.getByRole('region', { name: 'Affidavit in support', exact: true });
  await setBasis(affidavit, 'Personal knowledge');

  screen = await exportScreen(page);
  await expect(screen.checks).toContainText('Blocked');
  await expect(screen.checks).toContainText('Filed under');
  await expect(screen.checks).not.toContainText('its verification is empty');
  await expect(screen.download).toBeDisabled();

  // Answer Filed under on the Brief; the last block clears and the download is allowed. The drafted sections are
  // still unapproved, so the paper still stands open: the screen offers the deliberate "Download anyway", which asks
  // once ("Download anyway?") and then downloads on "Yes, download anyway".
  await openTab(page, 'Brief');
  await openStep(page, 'Questions about the case');
  await page.getByLabel('Filed under (section, order or rule, and the Act)').fill(FILED_UNDER);
  screen = await exportScreen(page);
  await expect(page.getByRole('list', { name: 'To fix before Download' })).toHaveCount(0);
  await expect(page.getByText('Blocked', { exact: true })).toHaveCount(0);
  await expect(screen.download).toHaveCount(0);
  const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(anyway).toBeEnabled();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await anyway.click();
      const ask = page.getByRole('region', { name: 'Download anyway?' });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
    })(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  for (const part of NAME_PARTS) expect(file.suggestedFilename()).not.toContain(part);

  // The downloaded package is a real .docx. The document title is the type's own; the body carries the UNDER line
  // with Filed under, the three section headings, the deponent's name in the affidavit opening, the VERIFICATION
  // heading with the clause whose paragraph number matches the affidavit's paragraph, and the DEPONENT lines.
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  const core = await readDocxPart(bytes, 'docProps/core.xml');
  expect(core ?? '', 'the document title property').toContain('<dc:title>Interim relief application</dc:title>');
  const text = wordText(xml ?? '');

  expect(text).toContain(`UNDER ${FILED_UNDER}`);
  expect(text).toContain('Application');
  expect(text).toContain('Prayer');
  expect(text).toContain('Affidavit in support');
  expect(text).toContain(`I, ${NAME_A}, aged about`);
  // The affidavit section's one paragraph prints as 1, the number the verification clause cites.
  expect(text).toContain(`do hereby solemnly affirm and state as under:1 ${NAME_A}`);
  expect(text).toContain('VERIFICATION');
  expect(text).toContain(VERIFICATION_CLAUSE);
  expect(text.match(/DEPONENT/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  // No marker, placeholder or masked token survives into the file.
  expect(text).not.toContain('{{');
  expect(text).not.toMatch(/\[\[PARTY_\d+\]\]/);

  expect(external, 'no request left the mocked network').toEqual([]);
  expect(world.escaped, 'no real network').toEqual([]);
  expect(world.sent.some((s) => s.path === '/v1/model')).toBe(true);
});
