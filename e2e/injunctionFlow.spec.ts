// End-to-end: an injunction application (suits) from a new draft to its downloaded Word file through the real
// screens. Only the outside world is faked (fixtures/flow.ts): Google, the relay and every off-origin request, which
// is refused and recorded so the test proves nothing left the browser. The app, its store, its document type
// definition, the questions screen, the section cards, the export gate and the .docx writer are the real ones.
// Labels come from the real screens: NewDraftForm "Case title" and "Document type", the Questions step's
// "Filed under (section, order or rule, and the Act)", "Court", "Suit number and date of filing", the section cards
// "Draft this section", "Confirm and send", "Basis of verification", "Export checks", "Blocked", "Required answers",
// "Required sections", "Sections still to write", "Questions still to answer", "Filed under" and
// "Download Word file". The downloaded .docx is opened with the app's own zip reader and its word/document.xml read.
//
// Run on port 4402:   ARZI_WEB_PORT=4402 npx playwright test e2e/injunctionFlow.spec.ts --workers=1 --trace off
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, addParty, fakeWorld, openStep, openTab, readDocxPart, signIn, showDrafts,
  wordText, type World,
} from './fixtures/flow';

const DOCTYPE = 'injunction_application';
const DOC_TITLE = 'Application for temporary injunction';
const DEFAULT_PROVISION =
  'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908';
const PROVISION_WITHOUT_151 = 'Order XXXIX Rules 1 and 2 of the Code of Civil Procedure, 1908';
const PROVISION_HINT = 'Section 151 is optional; it asks the court to use its inherent power.';
const COURT_LINE = 'In the Court of the Civil Judge (Senior Division), Meridianpur';
const SUIT_NUMBER = 'Original Suit No. 17 of 2031';
const FILED_UNDER_LABEL = 'Filed under (section, order or rule, and the Act)';

type Basis = 'Records' | null;

const SECTIONS: readonly { title: string; basis: Basis }[] = [
  { title: 'Brief facts', basis: 'Records' },
  { title: 'Prima facie case', basis: 'Records' },
  { title: 'Balance of convenience', basis: 'Records' },
  { title: 'Irreparable injury', basis: 'Records' },
  { title: 'Prayer', basis: null },
  { title: 'Affidavit in support', basis: 'Records' },
];

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Starts a draft as an injunction application: the picker the new-draft form shows, then the draft opened. */
const openInjunctionDraft = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(DOCTYPE);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const questionsPanel = (page: Page) =>
  page.getByRole('region', { name: 'Questions this document type asks' });

/** Opens the Brief's Questions step and returns its document-type questions panel. */
const openQuestions = async (page: Page) => {
  await openTab(page, 'Brief');
  await openStep(page, 'Questions about the case');
  const panel = questionsPanel(page);
  await expect(panel).toBeVisible();
  return panel;
};

/** Types the answers this document type asks for on the Questions step. */
const answerQuestions = async (
  page: Page,
  values: { court?: string; suitNumber?: string; filedUnder?: string; subjectMatter?: string; actRestrained?: string },
): Promise<void> => {
  const panel = await openQuestions(page);
  if (values.court !== undefined) {
    // A court that is not in the list is typed in its own line, and prints as typed.
    await panel.getByLabel('Court', { exact: true }).selectOption('__other__');
    const court = panel.getByLabel('Other court, as typed', { exact: true });
    await court.fill(values.court);
    await expect(court).toHaveValue(values.court);
  }
  if (values.suitNumber !== undefined) {
    const suit = panel.getByLabel('Suit number and date of filing', { exact: true });
    await suit.fill(values.suitNumber);
    await expect(suit).toHaveValue(values.suitNumber);
  }
  if (values.subjectMatter !== undefined) {
    const subject = panel.getByLabel('What is the property or subject matter?', { exact: true });
    await subject.fill(values.subjectMatter);
    await expect(subject).toHaveValue(values.subjectMatter);
  }
  if (values.actRestrained !== undefined) {
    const act = panel.getByLabel('What act is to be restrained?', { exact: true });
    await act.fill(values.actRestrained);
    await expect(act).toHaveValue(values.actRestrained);
  }
  if (values.filedUnder !== undefined) {
    const filed = panel.getByLabel(FILED_UNDER_LABEL, { exact: true });
    await filed.fill(values.filedUnder);
    await expect(filed).toHaveValue(values.filedUnder);
  }
};

/** Adds the two sides with their roles, pastes the bare facts, extracts them and confirms the fact. */
const enterPartiesAndFacts = async (page: Page, world: World): Promise<void> => {
  await addParty(page, NAME_A, 'Plaintiff', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addParty(page, NAME_B, 'Defendant');
  await openStep(page, 'Court and counsel');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-11-11');
  await page.getByLabel('Counsel for', { exact: true }).fill('Plaintiff');
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill('Invented Qorvath');
  await page.getByLabel('Date', { exact: true }).fill('10 February 2027');
  await page.getByLabel('Date', { exact: true }).blur();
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
  while ((await facts.getByRole('button', { name: 'Confirm' }).count()) > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** Opens the Draft tab's section cards, leaving the paper view for the cards when the screen opens on paper. */
const openSectionCards = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
};

/** Drafts one section with the fake model, then chooses its basis of verification where the card asks for one. */
const draftSection = async (page: Page, title: string, basis: Basis): Promise<void> => {
  const card = page.getByRole('region', { name: title, exact: true });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible({ timeout: 10_000 });
  if (basis !== null) {
    const select = card.getByRole('combobox', { name: 'Basis of verification' });
    await select.selectOption({ label: basis });
    await expect(select).toHaveValue('records');
  }
};

/** Fills the sections in the given order; the caller leaves out the one that must stay empty. */
const draftSections = async (page: Page, sections: readonly { title: string; basis: Basis }[]): Promise<void> => {
  await openSectionCards(page);
  for (const section of sections) await draftSection(page, section.title, section.basis);
};

/** Opens the download tab, proves the download is blocked, and returns the checks list. */
const expectDownloadBlocked = async (page: Page) => {
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });
  await expect(download).toBeDisabled();
  await expect(page.getByText('Download is off until the blocked points above are cleared.')).toBeVisible();
  return page.getByRole('list', { name: 'Export checks' });
};

/** Clicks the deliberate Download (open points stand: the drafted sections are unapproved) and returns the document.xml. */
const downloadDocumentXml = async (page: Page): Promise<string> => {
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    await download.click();
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
  })()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return xml ?? '';
};

const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

test('an injunction application walks from a new draft to a downloaded Word file, blocks on missing answers and provision', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openInjunctionDraft(page, 'Invented injunction application');

  // The provision is pre-filled and the hint names Section 151 as optional.
  const panel = await openQuestions(page);
  const filedUnder = panel.getByLabel(FILED_UNDER_LABEL, { exact: true });
  await expect(filedUnder).toHaveValue(DEFAULT_PROVISION);
  await expect(panel.getByRole('note').filter({ hasText: PROVISION_HINT })).toBeVisible();
  await expect(panel.getByLabel('Court', { exact: true })).toHaveValue('');
  await expect(panel.getByLabel('Suit number and date of filing', { exact: true })).toHaveValue('');

  // The two new-draft questions of 1.58 are answered first, so only Court and the suit number are in play.
  await answerQuestions(page, { subjectMatter: 'Invented plot 7 in the revenue village', actRestrained: 'raising a wall across the lane' });

  await enterPartiesAndFacts(page, world);
  await draftSections(page, SECTIONS);

  // Court and suit number both empty: the download is blocked and the message names both.
  let checks = await expectDownloadBlocked(page);
  let required = checks.getByRole('listitem').filter({ hasText: 'Required answers' });
  await expect(required).toContainText('Blocked');
  let missingAnswers = page.getByRole('list', { name: 'Questions still to answer' });
  await expect(missingAnswers.getByRole('listitem')).toHaveCount(2);
  await expect(missingAnswers).toContainText('Court');
  await expect(missingAnswers).toContainText('Suit number and date of filing');

  // Only the court typed: the download is still blocked and only the suit number is named.
  await answerQuestions(page, { court: COURT_LINE });
  checks = await expectDownloadBlocked(page);
  required = checks.getByRole('listitem').filter({ hasText: 'Required answers' });
  await expect(required).toContainText('Blocked');
  missingAnswers = page.getByRole('list', { name: 'Questions still to answer' });
  await expect(missingAnswers.getByRole('listitem')).toHaveCount(1);
  await expect(missingAnswers).toContainText('Suit number and date of filing');
  await expect(missingAnswers).not.toContainText('Court');
  // The repair button leads from the blocked row to the one box that is still empty.
  await required.getByRole('button', { name: 'Fix this in Brief' }).click();
  await expect(page.getByLabel('Suit number and date of filing', { exact: true })).toBeFocused();

  // With the suit number typed too, every answer and section is filled: the download is allowed.
  await answerQuestions(page, { suitNumber: SUIT_NUMBER });
  const xml = await downloadDocumentXml(page);
  const text = wordText(xml);
  expect(text).toContain(COURT_LINE);
  expect(text).toContain(SUIT_NUMBER);
  expect(text.indexOf(COURT_LINE)).toBeLessThan(text.indexOf(SUIT_NUMBER));
  expect(text).not.toMatch(/HIGH COURT/i);
  expect(text).toContain(`UNDER ${DEFAULT_PROVISION}`);
  expect(occurrences(text, DEFAULT_PROVISION)).toBe(1);
  expect(text).toContain(DOC_TITLE);
  const order = [DOC_TITLE, 'Brief facts', 'Prima facie case', 'Balance of convenience', 'Irreparable injury',
    'Prayer', 'Affidavit in support', 'VERIFICATION'];
  let from = -1;
  for (const heading of order) {
    const at = text.indexOf(heading, from + 1);
    expect(at, `${heading} in order`).toBeGreaterThan(from);
    from = at;
  }
  expect(text).toContain('I, the deponent above named, do hereby verify');
  expect(text).toContain('DEPONENT');
  expect(text).toContain('Plaintiff');
  expect(text).toContain('Defendant');

  // Clearing Filed under blocks the download again, with the check naming it.
  await answerQuestions(page, { filedUnder: '' });
  checks = await expectDownloadBlocked(page);
  await expect(checks.getByRole('listitem').filter({ hasText: 'Filed under' })).toContainText('Blocked');
  await expect(checks.getByText('Blocked', { exact: true })).toHaveCount(1);

  // The provision without Section 151 is allowed again and prints exactly once.
  await answerQuestions(page, { filedUnder: PROVISION_WITHOUT_151 });
  const withoutXml = await downloadDocumentXml(page);
  const withoutText = wordText(withoutXml);
  expect(withoutText).toContain(`UNDER ${PROVISION_WITHOUT_151}`);
  expect(occurrences(withoutText, PROVISION_WITHOUT_151)).toBe(1);
  expect(withoutText).not.toContain(DEFAULT_PROVISION);
  expect(world.escaped, 'no real network').toEqual([]);
});

const necessaryConditions = [
  { key: 'prima_facie_case', title: 'Prima facie case' },
  { key: 'balance_of_convenience', title: 'Balance of convenience' },
  { key: 'irreparable_injury', title: 'Irreparable injury' },
] as const;

for (const condition of necessaryConditions) {
  test(`the download is blocked and names ${condition.title} when that condition is the one still empty`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const world = await fakeWorld(page);
    await page.goto('/');
    await signIn(page);

    await openInjunctionDraft(page, `Invented injunction missing ${condition.key}`);
    await answerQuestions(page, { court: COURT_LINE, suitNumber: SUIT_NUMBER,
      subjectMatter: 'Invented plot 7 in the revenue village', actRestrained: 'raising a wall across the lane' });
    await enterPartiesAndFacts(page, world);
    await draftSections(page, SECTIONS.filter((section) => section.title !== condition.title));

    const checks = await expectDownloadBlocked(page);
    const row = checks.getByRole('listitem').filter({ hasText: 'Required sections' });
    await expect(row).toContainText('Blocked');
    const places = page.getByRole('list', { name: 'Sections still to write' });
    await expect(places.getByRole('listitem')).toHaveCount(1);
    await expect(places).toContainText(condition.title);
    await expect(checks.getByText('Blocked', { exact: true })).toHaveCount(1);
    expect(world.escaped, 'no real network').toEqual([]);
  });
}


test('an injunction draft with its case details filled shows the Court and counsel step as done and never shows Bench', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  await openInjunctionDraft(page, 'Invented injunction details');
  await openTab(page, 'Brief');
  await openStep(page, 'Court and counsel');

  const details = [
    { label: 'Advocate name', value: 'Zq Invented Advocate' },
    { label: 'Advocate enrolment', value: 'ENR-9-9' },
    { label: 'Counsel for', value: 'Plaintiff' },
    { label: 'Deponent', value: 'Zq Invented Deponent' },
    { label: 'Place', value: 'Invented Town' },
    { label: 'Date', value: '10 February 2027' },
  ];
  for (const one of details) {
    const box = page.getByRole('textbox', { name: one.label, exact: true });
    await expect(box).toBeVisible();
    await box.fill(one.value);
    await expect(box).toHaveValue(one.value);
  }

  // The three cause-title fields are not asked for this type: none of them is a box or a stored line.
  await expect(page.getByRole('textbox', { name: 'Bench', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Court', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Case number', exact: true })).toHaveCount(0);
  await expect(page.getByText('Bench', { exact: true })).toHaveCount(0);

  // All the details this type needs are filled, so the Court and counsel step shows as done.
  const rail = page.getByRole('navigation', { name: 'Steps of the brief' });
  const row = rail.getByRole('button', { name: /Court and counsel/ });
  await expect(row).toContainText('Done');
  expect(world.escaped, 'no real network').toEqual([]);
});
