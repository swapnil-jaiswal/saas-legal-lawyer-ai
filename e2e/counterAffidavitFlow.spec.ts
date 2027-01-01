// End-to-end: a new counter affidavit draft walks the real screens from the document type picker to the downloaded
// Word file. Only the outside world is faked (fixtures/flow.ts): Google, the relay and the browser's save. The app's
// own store, the document type definition, the questions panel, the section cards, the verification block, the export
// gate, the builder and the .docx writer are the real ones.
// Labels come from the real screens: NewDraftForm "Case title" and the DocTypePicker "Document type", "Add party" and
// "Choose the role", the Questions step's "The interview" topics and "Questions this document type asks", "Bare
// facts", "Check what will be sent", "Confirm and send", the Draft tab's document tab list and section cards
// ("Preliminary submissions", "Para-wise reply to the writ petition", "Verification"), "Draft this section",
// "Basis of verification", "Edit", "Paragraph text", "Save", and the Export tab's "Export checks" and
// "Download Word file".
//
// Run on port 4401:   ARZI_WEB_PORT=4401 npx playwright test e2e/counterAffidavitFlow.spec.ts --workers=1 --trace off
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, addParty, fakeWorld, openStep, openTab, readDocxPart, setCaseDetail, signIn,
  showDrafts, wordText, type World,
} from './fixtures/flow';

const REPLY_BEING_ANSWERED = 'Writ Petition No. 7 of 2031 between the petitioner and the respondent';
const DEPONENT_AUTHORITY_ANSWER = 'The deponent is the respondent and knows the facts from the record.';
// A verification drafted by the advocate's own hand: it names the deponent and the paragraph of each narrative
// section the verification reads, the numbers the file prints beside those paragraphs. The two narrative sections
// share one continuous run, so preliminary submissions is 1 and the para-wise reply follows at 2.
const VERIFICATION_TEXT = `I, ${NAME_B}, the respondent above named, do hereby verify that the contents of paragraph 1 `
  + 'of the preliminary submissions and paragraph 2 of the para-wise reply are true to my personal knowledge and belief.';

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

/** The case details the filed document prints in its cause title, verification block and advocate block. */
const fillCaseDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Court', 'Invented High Court of Qorvath');
  await setCaseDetail(page, 'Bench', 'Invented Bench at Qorvath');
  // A counter affidavit's date of filing is a fact date of this type: an empty one blocks the download.
  await page.getByLabel('Date of filing', { exact: true }).fill('2031-04-05');
  await page.getByLabel('Case number', { exact: true }).fill('Writ Petition No. 7 of 2031');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-11-11');
  await page.getByLabel('Counsel for', { exact: true }).fill('Respondent');
  // The respondent swears the counter affidavit, so the respondent is the deponent of this draft.
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_B);
  await page.getByLabel('Place', { exact: true }).fill('Invented Qorvath');
  await page.getByLabel('Date', { exact: true }).fill('2031-04-05');
  await page.getByLabel('Date', { exact: true }).blur();
};

/** Answers the questions the counter affidavit asks: the interview topic and the panel's own question. */
const answerQuestions = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  // The deponent's authority reuses the interview topic, asked one topic at a time on a wide screen.
  const topics = page.getByRole('navigation', { name: 'Topics' });
  await topics.getByRole('button', { name: "Deponent's authority" }).click();
  const authority = page.getByLabel('Whether the deponent is the respondent or an officer authorised by the respondent');
  await authority.fill(DEPONENT_AUTHORITY_ANSWER);
  await expect(authority).toHaveValue(DEPONENT_AUTHORITY_ANSWER);
  // The panel asks which writ petition the counter affidavit answers.
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  const reply = panel.getByLabel('Which writ petition this answers');
  await reply.fill(REPLY_BEING_ANSWERED);
  await expect(reply).toHaveValue(REPLY_BEING_ANSWERED);
};

/** Enters the bare facts, lets the fake model extract them after the preview, and confirms the fact. */
const enterFacts = async (page: Page, world: World): Promise<void> => {
  // A counter affidavit answers a petition: its order step is named for the petition and the facts (EntrySteps labelKeyOf).
  await openStep(page, 'The petition and the facts');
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

/** The Export tab's checks section and its one Download button, named for each state of the paper. */
const exportScreen = async (page: Page): Promise<{ checks: Locator; plain: Locator; anyway: Locator }> => {
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  return {
    // The checks list itself is drawn only while something needs fixing; the section that holds it is always drawn.
    checks: page.locator('section[aria-labelledby="doctype-checks-heading"]'),
    // A hard block shows the plain button; open points on a released paper show "Download anyway".
    plain: page.getByRole('button', { name: 'Download Word file', exact: true }),
    anyway: page.getByRole('button', { name: 'Download anyway', exact: true }),
  };
};

test('a counter affidavit draft drafts its sections, blocks until its verification is there and downloads a Word file', async ({ page }) => {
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
  await openDraftOfType(page, 'Invented counter affidavit reply', 'counter_affidavit');

  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await fillCaseDetails(page);
  await answerQuestions(page);
  await enterFacts(page, world);

  await openCards(page);
  const documents = page.getByRole('tablist', { name: 'Document' });
  await expect(documents.getByRole('tab')).toHaveCount(1);
  await expect(documents.getByRole('tab', { name: 'Counter affidavit' })).toHaveAttribute('aria-selected', 'true');

  const preliminary = await draftSection(page, world, 'Preliminary submissions');
  await setBasis(preliminary, 'Personal knowledge');
  const reply = await draftSection(page, world, 'Para-wise reply to the writ petition');
  await setBasis(reply, 'Records');

  // With the narrative sections drafted and no verification text in the file, the download is blocked and the check
  // names the missing verification.
  let screen = await exportScreen(page);
  await expect(screen.checks).toContainText('Blocked');
  await expect(screen.checks).toContainText('its verification is empty');
  await expect(screen.plain).toBeDisabled();
  await expect(screen.anyway).toHaveCount(0);

  // Draft the verification, type the advocate's own verification paragraph naming the deponent and the paragraph of
  // each section it verifies, and state its basis.
  await openCards(page);
  const verification = await draftSection(page, world, 'Verification');
  await verification.getByRole('button', { name: 'Edit', exact: true }).click();
  const box = verification.getByRole('textbox', { name: 'Paragraph text' });
  await box.fill(VERIFICATION_TEXT);
  await verification.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(verification).toContainText(NAME_B);
  await expect(verification).toContainText('paragraph 1 of the preliminary submissions');
  await expect(verification).toContainText('paragraph 2 of the para-wise reply');
  await setBasis(verification, 'Personal knowledge');

  // The block is cleared: the checks have no blocked row and the download is allowed.
  screen = await exportScreen(page);
  await expect(screen.checks).not.toContainText('Blocked');
  // The drafted sections are not approved yet, so the paper still stands open: the deliberate "Download anyway".
  await expect(screen.plain).toHaveCount(0);
  await expect(screen.anyway).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    await screen.anyway.click();
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
  })()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  for (const part of NAME_PARTS) expect(file.suggestedFilename()).not.toContain(part);

  // The downloaded package is a real .docx. The document title is the type's own; the body carries the two narrative
  // sections, the VERIFICATION heading, the deponent's name in the verification, the DEPONENT line and the paragraph
  // numbers the verification refers to.
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  const core = await readDocxPart(bytes, 'docProps/core.xml');
  expect(core ?? '', 'the document title property').toContain('<dc:title>Counter affidavit</dc:title>');
  const text = wordText(xml ?? '');

  expect(text).toContain('Preliminary submissions');
  expect(text).toContain('Para-wise reply to the writ petition');
  expect(text).toContain('VERIFICATION');
  expect(text).toContain('DEPONENT');
  // The two narrative sections print their paragraphs in one continuous run: preliminary submissions 1, the
  // para-wise reply 2, the numbers the verification cites. A new draft prints its numbering with the template's
  // marks, "1." and "2.", where the bare number stood before.
  expect(text).toContain(`Preliminary submissions1. ${NAME_A}`);
  expect(text).toContain(`Para-wise reply to the writ petition2. ${NAME_A}`);
  // The verification clause typed by the advocate sits between the VERIFICATION heading and the DEPONENT line.
  const verificationText = text.slice(text.lastIndexOf('VERIFICATION'), text.lastIndexOf('DEPONENT'));
  expect(verificationText).toContain(`I, ${NAME_B}, the respondent above named`);
  expect(verificationText).toContain(
    'paragraph 1 of the preliminary submissions and paragraph 2 of the para-wise reply are true to my personal knowledge and belief.',
  );
  expect(verificationText).not.toContain('paragraph 1 of the para-wise reply');
  // No marker, placeholder or masked token survives into the file.
  expect(text).not.toContain('{{');
  expect(text).not.toMatch(/\[\[PARTY_\d+\]\]/);

  expect(external, 'no request left the mocked network').toEqual([]);
  expect(world.escaped, 'no real network').toEqual([]);
  expect(world.sent.some((s) => s.path === '/v1/model')).toBe(true);
});
