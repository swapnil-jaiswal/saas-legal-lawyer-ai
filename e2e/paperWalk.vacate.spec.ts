// The application to vacate the interim order, walked the way an advocate would: a new draft of the paper, its
// parties, the court and counsel details, the dates, the paper's questions with invented answers, the bare facts
// sent to the fake model, the facts confirmed, the three sections drafted, the check and the downloaded Word file.
// The file is read back for its title, the cause title sides, every section heading and the advocate block. The
// same walk runs in Hindi (Hindi title on the screen, Hindi side words and headings in the file), at 390 px with
// no sideways scroll, and the draft is reopened to prove every answer is kept. Only the outside world is faked
// (fixtures/flow.ts); the app, its store, its masking and its export are the real ones. The switch is off in the
// normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'. Invented names and words only.
// Screenshots and the downloaded files go to PAPERS_SHOT_DIR (default /tmp/r-paper-vacate).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import {
  addParty, BARE_FACTS, expectNoHorizontalScroll, fakeWorld, NAME_A, NAME_B, openSettings, openStep, openTab,
  readDocxPart, reopenDraft, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/r-paper-vacate';
const DOCTYPE = 'interim_order_application';
const TITLE_EN = 'Invented vacate order draft';
const TITLE_HI = 'काल्पनिक आदेश निरस्त आवेदन';
const HI_A = 'ज़ोरवन क्विलफ़ेदर';
const HI_B = 'मिरेल टंडकर';
const FILED_UNDER = 'Filed under (section, order or rule, and the Act)';
const FILED_UNDER_EN = 'Invented provision of the Invented Act';
const FILED_UNDER_HI = 'काल्पनिक अधिनियम का काल्पनिक प्रावधान';
const ORDER_DATE = '2026-11-02';
const COPY_DATE = '2026-11-10';
const ADVOCATE_EN = 'Invented Mira';
const ENROLMENT_EN = 'UP 0000/2020';
const COUNSEL_EN = 'Counsel for the Invented Board';
const PLACE_EN = 'Invented Town';
const SIGN_DATE = '2026-12-02';
const ADVOCATE_HI = 'काल्पनिक मीरा';
const ENROLMENT_HI = 'काल्पनिक नामांकन ४/२०२०';
const COUNSEL_HI = 'काल्पनिक पक्ष';
const PLACE_HI = 'काल्पनिक नगर';
// The party who swears the affidavit in support: the opening line prints these from the party register.
const DEPONENT_PARTICULARS = { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' };

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('hi', key, params);

/** The exact catalogue key docQuestionName reads for one question of this document type. */
const questionKey = (key: string): string => {
  const typed = `doctype.question.${DOCTYPE}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};
const questionHi = (key: string): string => hi(questionKey(key));

const sectionKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
const sectionHi = (title: string): string => hi(sectionKey(title));

const SECTIONS = [
  { key: 'application', title: 'Application', basis: true },
  { key: 'application_prayer', title: 'Prayer', basis: false },
  { key: 'application_affidavit', title: 'Affidavit in support', basis: true },
] as const;

const EN_ANSWERS: Readonly<Record<string, string>> = {
  [FILED_UNDER]: FILED_UNDER_EN,
  'In which pending case is this application filed?': 'Invented writ petition of 2026',
  'What does the interim order say?': 'Invented order of the court',
  'Why should the order be vacated or changed?': 'Invented ground for the change',
};
const EN_YES_NO: Readonly<Record<string, boolean>> = {
  'Were copies of the petition and its papers given to you before the order?': true,
  'Were you heard before the order was made?': false,
};
const HI_ANSWERS: Readonly<Record<string, string>> = {
  filed_under: FILED_UNDER_HI,
  main_case: 'सन् २०२६ की काल्पनिक रिट याचिका',
  interim_order: 'न्यायालय का काल्पनिक अंतरिम आदेश',
  grounds_to_vacate: 'परिवर्तन का काल्पनिक आधार',
};
const HI_YES_NO: Readonly<Record<string, boolean>> = {
  copies_received: true,
  heard_before_order: false,
};

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 1 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const open = async (page: Page, title: string): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(DOCTYPE);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  return world;
};

const answerEnglishQuestions = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  for (const [label, value] of Object.entries(EN_ANSWERS)) {
    const box = page.getByLabel(label, { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  for (const [label, yes] of Object.entries(EN_YES_NO)) {
    await page.getByRole('group', { name: label, exact: true })
      .getByLabel(yes ? en('doctype.answer.yes') : en('doctype.answer.no'), { exact: true }).check();
  }
};

const fillEnglishDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  await page.getByLabel('Date of the interim order', { exact: true }).fill(ORDER_DATE);
  await page.getByLabel('Date a copy of this application was given to the other side', { exact: true }).fill(COPY_DATE);
  await page.getByLabel('Advocate name', { exact: true }).fill(ADVOCATE_EN);
  await page.getByLabel('Advocate enrolment', { exact: true }).fill(ENROLMENT_EN);
  await page.getByLabel('Counsel for', { exact: true }).fill(COUNSEL_EN);
  // The petitioner swears the affidavit in support.
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill(PLACE_EN);
  await page.getByLabel('Date', { exact: true }).fill(SIGN_DATE);
};

/** The bare facts sent to the fake model and the send confirmed, as newPapersExport walks it. */
const sendFacts = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
};

const confirmFacts = async (page: Page): Promise<void> => {
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
};

const draftEnglishSections = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const section of SECTIONS) {
    const before = modelCalls(world, 'draft_section');
    const card = page.getByRole('region', { name: section.title, exact: true });
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${section.key}"`))).toBe(true);
    if (section.basis) {
      const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
      await expect(bases.first()).toBeVisible();
      for (const select of await bases.all()) await select.selectOption({ label: en('sections.basis.records') });
    }
    // An unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: en('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: en('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
};

/** Downloads the Word file from Check and download, saves it and returns its document XML. */
const downloadDocx = async (page: Page, name: string, buttonName: string): Promise<string> => {
  await expect(page.getByRole('button', { name: buttonName, exact: true })).toBeEnabled();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  await file.saveAs(`${SHOTS}/${name}.docx`);
  const bytes = new Uint8Array(await readFile(`${SHOTS}/${name}.docx`));
  expect(String.fromCharCode(...bytes.subarray(0, 2)), 'a zip file').toBe('PK');
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return xml ?? '';
};

interface WordPara {
  style: string;
  text: string;
}

/** The paragraphs of a WordprocessingML part, each with its style and its visible text. */
const wordParagraphs = (xml: string): WordPara[] =>
  Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), (m) => {
    const para = m[0];
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(para)?.[1] ?? '';
    const text = Array.from(para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g), (t) => t[1] ?? '').join('')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    return { style, text };
  });

/** The index of a heading paragraph: a Heading-styled paragraph whose text is exactly the heading. */
const headingIndex = (paras: WordPara[], heading: string): number => {
  const index = paras.findIndex((p) => p.style === 'Heading' && p.text === heading);
  expect(index, `heading paragraph printed: ${heading}`).toBeGreaterThanOrEqual(0);
  return index;
};

/** The text of the paragraphs under a heading, up to the next heading. */
const sectionBody = (paras: WordPara[], heading: string): string => {
  const start = headingIndex(paras, heading);
  const next = paras.findIndex((p, i) => i > start && p.style === 'Heading');
  return paras.slice(start + 1, next < 0 ? paras.length : next).map((p) => p.text).join('\n');
};

// ---- Hindi steps, copied from e2e/injunctionHindiFlow.spec.ts --------------------------------------------------

const tabHi = (which: 'entry' | 'sections' | 'export'): string => hi(`workspace.tab.${which}`);

/** Switches the app's screen language to Hindi and the next-draft language to Hindi with Devanagari numerals. */
const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  const ui = page.getByRole('radiogroup').first();
  await ui.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
  const draftLang = page.getByRole('radiogroup', { name: hi('settings.draft_language') });
  await draftLang.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  const numerals = page.getByLabel(hi('settings.devanagari_numerals'));
  await expect(numerals).toBeEnabled();
  await numerals.check();
  await expect(numerals).toBeChecked();
  await expect(draftLang.getByRole('radio', { name: hi('settings.lang.hi') })).toBeChecked();
};

const showDraftsHi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
};

/** Creates and opens the new-papers draft in the Hindi screen and Hindi draft language. */
const createDraftHi = async (page: Page, title: string): Promise<void> => {
  await showDraftsHi(page);
  await page.getByRole('textbox', { name: hi('polish_due_drafts.form.case_title') }).fill(title);
  await page.getByRole('radio', { name: hi('stagesix_home.type.other'), exact: true }).check();
  await page.getByRole('combobox', { name: hi('doctype.label'), exact: true }).selectOption(DOCTYPE);
  await page.getByRole('button', { name: hi('polish_due_drafts.form.more_choices') }).click();
  const language = page.getByRole('radio', { name: hi('settings.lang.hi'), exact: true });
  await language.check();
  await expect(language).toBeChecked();
  await page.getByRole('button', { name: hi('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('tab', { name: tabHi('entry'), exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: new RegExp(`^${hi('stagesix_brief.step.overview')}`) }).first())
    .toBeVisible({ timeout: 10_000 });
  // The paper's Hindi title is on the Hindi screen; the header line also carries the court filled from the profile.
  await expect(page.getByText(`${hi(`doctype.title.${DOCTYPE}`)} · Allahabad High Court`, { exact: true })).toBeVisible();
};

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const openStepHi = async (page: Page, name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: hi('stagesix_brief.rail_label') });
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
    await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
    return;
  }
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

const openTabHi = async (page: Page, which: 'entry' | 'sections' | 'export'): Promise<void> => {
  const name = tabHi(which);
  await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

const addPartyHi = async (page: Page, name: string, role: 'petitioner' | 'respondent',
  particulars?: { age: string; parentage: string; address: string }): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.parties'));
  await page.getByRole('button', { name: hi('parties.register.add') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(hi('stagesix_parties.choose_role')).last()
    .selectOption({ label: hi(`parties.role.${role}`) });
  await page.getByLabel(hi('parties.register.name'), { exact: true }).last().fill(name);
  // Age, parentage and address live in the sheet's fold, which starts closed.
  if (particulars !== undefined) {
    const fold = dialog.getByRole('button', { name: hi('stagesix_parties.address_details') });
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await page.getByLabel(hi('parties.register.age'), { exact: true }).last().fill(particulars.age);
    await page.getByLabel(hi('parties.register.parentage'), { exact: true }).last().fill(particulars.parentage);
    await page.getByLabel(hi('parties.register.address'), { exact: true }).last().fill(particulars.address);
  }
  await dialog.getByRole('button', { name: hi('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();
};

const HI_FACTS = `${HI_A} को ${HI_B} ने ३ मार्च २०३१ को सेवा से हटा दिया।`;

const startHindi = async (page: Page, title: string): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await switchToHindi(page);
  await createDraftHi(page, title);
  return world;
};

const enterPartiesAndDetailsHi = async (page: Page): Promise<void> => {
  await addPartyHi(page, HI_A, 'petitioner', DEPONENT_PARTICULARS);
  await addPartyHi(page, HI_B, 'respondent');
  await openStepHi(page, hi('stagesix_brief.step.court'));
  await page.getByLabel(hi('doctype.date.interim_order_date'), { exact: true }).fill(ORDER_DATE);
  await page.getByLabel(hi('doctype.date.copy_given_date'), { exact: true }).fill(COPY_DATE);
  await page.getByLabel(hi('parties.case.advocate_name'), { exact: true }).fill(ADVOCATE_HI);
  await page.getByLabel(hi('parties.case.advocate_enrolment'), { exact: true }).fill(ENROLMENT_HI);
  await page.getByLabel(hi('parties.case.counsel_for'), { exact: true }).fill(COUNSEL_HI);
  // The petitioner swears the affidavit in support.
  await page.getByLabel(hi('parties.case.deponent'), { exact: true }).fill(HI_A);
  await page.getByLabel(hi('parties.case.place'), { exact: true }).fill(PLACE_HI);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).fill(SIGN_DATE);
};

const answerQuestionsHi = async (page: Page): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.questions'));
  const panel = page.getByRole('region', { name: hi('doctype.questions_heading') });
  await expect(panel).toBeVisible();
  for (const key of Object.keys(HI_ANSWERS)) {
    await expect(panel.getByText(questionHi(key), { exact: true }).first(), `question ${key} in Hindi`).toBeVisible();
  }
  for (const [key, value] of Object.entries(HI_ANSWERS)) {
    const box = panel.getByLabel(questionHi(key), { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  for (const [key, yes] of Object.entries(HI_YES_NO)) {
    await page.getByRole('group', { name: questionHi(key), exact: true })
      .getByLabel(yes ? hi('doctype.answer.yes') : hi('doctype.answer.no'), { exact: true }).check();
  }
};

const draftSectionsHi = async (page: Page, world: World): Promise<void> => {
  await openTabHi(page, 'sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  for (const section of SECTIONS) {
    const title = sectionHi(section.title);
    const card = page.getByRole('region', { name: title, exact: true });
    await expect(card).toBeVisible();
    const before = modelCalls(world, 'draft_section');
    await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${title}`, exact: true }).click();
    const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: hi('sections.preview.confirm') }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${section.key}"`))).toBe(true);
    if (section.basis) {
      const select = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
      await expect(select.first()).toBeVisible({ timeout: 10_000 });
      for (const one of await select.all()) await one.selectOption('records');
    }
    // An unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: hi('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: hi('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
};

// ---- the walks -------------------------------------------------------------------------------------------------

test('the application to vacate the interim order walks from a new draft to its Word file, keeps every answer, and prints its titles and block', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await open(page, TITLE_EN);

  await addParty(page, NAME_A, 'Petitioner', DEPONENT_PARTICULARS);
  await addParty(page, NAME_B, 'Respondent');
  await fillEnglishDetails(page);
  await answerEnglishQuestions(page);
  await page.screenshot({ path: `${SHOTS}/1-en-questions.png`, fullPage: true });

  // Reopening the draft keeps every answer, the dates and the parties.
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE_EN);
  await openStep(page, 'Court and counsel');
  await expect(page.getByLabel('Date of the interim order', { exact: true })).toHaveValue(ORDER_DATE);
  await expect(page.getByLabel('Date a copy of this application was given to the other side', { exact: true }))
    .toHaveValue(COPY_DATE);
  // The case details the advocate typed stay in the draft; the step shows them as saved lines with Change buttons.
  const details = page.getByRole('region', { name: 'Case details' });
  await expect(details.getByText(`Advocate name: ${ADVOCATE_EN}`)).toBeVisible();
  await expect(details.getByText(`Advocate enrolment: ${ENROLMENT_EN}`)).toBeVisible();
  await expect(details.getByText(`Counsel for: ${COUNSEL_EN}`)).toBeVisible();
  await expect(details.getByText(`Place: ${PLACE_EN}`)).toBeVisible();
  await expect(details.getByText(`Date: ${SIGN_DATE}`)).toBeVisible();
  await openStep(page, 'Questions about the case');
  for (const [label, value] of Object.entries(EN_ANSWERS)) {
    await expect(page.getByLabel(label, { exact: true }), `answer kept: ${label}`).toHaveValue(value);
  }
  for (const [label, yes] of Object.entries(EN_YES_NO)) {
    await expect(page.getByRole('group', { name: label, exact: true })
      .getByLabel(yes ? en('doctype.answer.yes') : en('doctype.answer.no'), { exact: true }),
    `answer kept: ${label}`).toBeChecked();
  }
  await openStep(page, 'Parties');
  const parties = page.getByRole('region', { name: 'Parties' });
  await expect(parties.getByText(NAME_A)).toBeVisible();
  await expect(parties.getByText(NAME_B)).toBeVisible();
  await expect(parties.getByText('Petitioner 1', { exact: true })).toBeVisible();
  await expect(parties.getByText('Respondent 1', { exact: true })).toBeVisible();

  await sendFacts(page, world);
  await confirmFacts(page);
  await draftEnglishSections(page, world);
  await openTab(page, 'Export');
  await page.screenshot({ path: `${SHOTS}/2-en-export.png`, fullPage: true });
  const xml = await downloadDocx(page, 'vacate-en', en('stagesix_check.download_button'));
  const text = wordText(xml);
  const paras = wordParagraphs(xml);

  // The title heading is a heading paragraph, after the cause title; the cause title pairs each side with its party.
  const titleIdx = headingIndex(paras, 'Application to vacate the interim order');
  const causeParas = paras.slice(0, titleIdx);
  const cause = causeParas.map((p) => p.text).join('\n');
  expect(cause).toContain(FILED_UNDER_EN);
  const partyA = causeParas.findIndex((p) => p.text.includes(NAME_A));
  const partyB = causeParas.findIndex((p) => p.text.includes(NAME_B));
  expect(partyA, 'the first party in the cause title').toBeGreaterThanOrEqual(0);
  expect(partyB, 'the second party in the cause title').toBeGreaterThan(partyA);
  expect(causeParas[partyA + 1]?.text, 'the Petitioner word follows the first party').toContain('Petitioner');
  expect(causeParas[partyB + 1]?.text, 'the Respondent word follows the second party').toContain('Respondent');
  const versus = causeParas.findIndex((p) => p.text === 'VERSUS');
  expect(versus, 'VERSUS between the parties').toBeGreaterThan(partyA);
  expect(versus).toBeLessThan(partyB);
  // Every section heading is a heading paragraph in the order the paper prints them, and prints its drafted body.
  const headings = ['Application', 'Prayer', 'Affidavit in support'] as const;
  const applicationAt = headingIndex(paras, headings[0]);
  const prayerAt = headingIndex(paras, headings[1]);
  const affidavitAt = headingIndex(paras, headings[2]);
  expect(applicationAt).toBeGreaterThan(titleIdx);
  expect(applicationAt).toBeLessThan(prayerAt);
  expect(prayerAt).toBeLessThan(affidavitAt);
  for (const heading of headings) {
    expect(sectionBody(paras, heading), `drafted words under ${heading}`).toContain(BARE_FACTS);
  }
  // The advocate block closing the paper: name, enrolment, counsel, place and date, after the verification.
  const verificationAt = headingIndex(paras, 'VERIFICATION');
  expect(verificationAt).toBeGreaterThan(affidavitAt);
  const advocateAt = paras.findIndex((p) => p.text.includes(ADVOCATE_EN));
  expect(advocateAt, 'the advocate block closes the paper').toBeGreaterThan(verificationAt);
  const block = paras.slice(advocateAt).map((p) => p.text).join('\n');
  expect(block).toContain(ENROLMENT_EN);
  expect(block).toContain(COUNSEL_EN);
  expect(block).toContain(`Place: ${PLACE_EN}`);
  // A new draft (paperLayout 2) prints its own Date in words, not the ISO value the box holds.
  expect(block).toContain('Date: 2 December 2026');
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped, 'no real network').toEqual([]);
});

test('the same paper in Hindi prints the Hindi side words and headings and shows its Hindi title', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await startHindi(page, TITLE_HI);

  await enterPartiesAndDetailsHi(page);
  await answerQuestionsHi(page);
  await page.screenshot({ path: `${SHOTS}/3-hi-questions.png`, fullPage: true });

  // Bare facts, send check and facts, all in Hindi.
  await openStepHi(page, hi('stagesix_brief.step.order'));
  await page.getByLabel(hi('facts.bare_facts')).fill(HI_FACTS);
  await page.getByRole('button', { name: hi('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: hi('polish_q5.sheet_title') })).toBeVisible();
  await sheet.getByRole('button', { name: hi('masking.confirm') }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTabHi(page, 'entry');
  await openStepHi(page, hi('polish_entry.step.facts'));
  const facts = page.getByRole('list', { name: hi('facts.heading') });
  const confirmButton = facts.getByRole('button', {
    name: new RegExp(`^(${escapeRe(hi('facts.confirm'))}|${escapeRe(hi('stagesix_brief.confirm_this_fact'))})$`),
  });
  await expect(confirmButton.first()).toBeVisible();
  while ((await confirmButton.count()) > 0) await confirmButton.first().click();
  await expect(facts.getByText(hi('facts.confirmed'), { exact: true }).first()).toBeVisible();

  await draftSectionsHi(page, world);
  await openTabHi(page, 'export');
  const xml = await downloadDocx(page, 'vacate-hi', hi('stagesix_check.download_button'));
  const text = wordText(xml);
  const paras = wordParagraphs(xml);

  // The paper's own printed title: the Hindi catalogue title carries the English in brackets, so the paper prints
  // the English title until a translator gives a Hindi title without brackets (docs/hindi-translator-questions.md).
  expect(text).toContain('Application to vacate the interim order');
  // The cause title in Hindi, before the title heading: the provision typed, the names and the paired Hindi sides.
  const titleIdx = headingIndex(paras, 'Application to vacate the interim order');
  const causeParas = paras.slice(0, titleIdx);
  const cause = causeParas.map((p) => p.text).join('\n');
  expect(cause).toContain(FILED_UNDER_HI);
  const partyA = causeParas.findIndex((p) => p.text.includes(HI_A));
  const partyB = causeParas.findIndex((p) => p.text.includes(HI_B));
  expect(partyA, 'the first party in the Hindi cause title').toBeGreaterThanOrEqual(0);
  expect(partyB, 'the second party in the Hindi cause title').toBeGreaterThan(partyA);
  expect(causeParas[partyA + 1]?.text, 'the petitioner word follows the first party')
    .toContain(hi('parties.role.petitioner'));
  expect(causeParas[partyB + 1]?.text, 'the respondent word follows the second party')
    .toContain(hi('parties.role.respondent'));
  const versus = causeParas.findIndex((p) => p.text === 'VERSUS');
  expect(versus, 'VERSUS between the Hindi parties').toBeGreaterThan(partyA);
  expect(versus).toBeLessThan(partyB);
  // The Hindi section headings are heading paragraphs in order after the title, each with its drafted body.
  const headings = ['Application', 'Prayer', 'Affidavit in support'] as const;
  const applicationAt = headingIndex(paras, sectionHi(headings[0]));
  const prayerAt = headingIndex(paras, sectionHi(headings[1]));
  const affidavitAt = headingIndex(paras, sectionHi(headings[2]));
  expect(applicationAt).toBeGreaterThan(titleIdx);
  expect(applicationAt).toBeLessThan(prayerAt);
  expect(prayerAt).toBeLessThan(affidavitAt);
  for (const title of headings) {
    expect(sectionBody(paras, sectionHi(title)), `drafted words under ${sectionHi(title)}`).toContain(HI_FACTS);
  }
  // The सत्यापन heading and the शपथकर्ता label print before the advocate block, which closes the Hindi paper.
  const verificationAt = headingIndex(paras, hi('sections.title.verification'));
  expect(verificationAt).toBeGreaterThan(affidavitAt);
  expect(paras.slice(affidavitAt, verificationAt).some((p) => p.text === hi('parties.role.deponent')),
    'the deponent label prints under the affidavit').toBe(true);
  expect(paras.slice(verificationAt + 1).some((p) => p.text === hi('parties.role.deponent')),
    'the deponent label prints under the verification').toBe(true);
  const advocateAt = paras.findIndex((p) => p.text.includes(ADVOCATE_HI));
  expect(advocateAt, 'the advocate block closes the Hindi paper').toBeGreaterThan(verificationAt);
  const block = paras.slice(advocateAt).map((p) => p.text).join('\n');
  expect(block).toContain(ENROLMENT_HI);
  expect(block).toContain(COUNSEL_HI);
  expect(block).toContain(`Place: ${PLACE_HI}`);
  // A new draft (paperLayout 2) prints its own Date in words, in Devanagari numerals for a Hindi draft.
  expect(block).toContain(`Date: २ ${hi('facts.month.december')} २०२६`);
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped, 'no real network').toEqual([]);
});

test('the paper walks at 390 px with no sideways scroll', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await open(page, 'Invented phone vacate draft');
  await expectNoHorizontalScroll(page, 390, 'the new draft');
  await addParty(page, NAME_A, 'Petitioner', DEPONENT_PARTICULARS);
  await addParty(page, NAME_B, 'Respondent');
  // The interim order's date is a required date of this paper: the download stays off until it is filled.
  await openStep(page, 'Court and counsel');
  await page.getByLabel('Date of the interim order', { exact: true }).fill(ORDER_DATE);
  // The petitioner swears the affidavit in support.
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await openStep(page, 'Questions about the case');
  await expectNoHorizontalScroll(page, 390, 'the questions step');
  await answerEnglishQuestions(page);
  await expectNoHorizontalScroll(page, 390, 'the questions step with answers');
  await page.screenshot({ path: `${SHOTS}/4-phone-questions.png`, fullPage: true });
  await sendFacts(page, world);
  await confirmFacts(page);
  await draftEnglishSections(page, world);
  await expectNoHorizontalScroll(page, 390, 'the sections step');
  await openTab(page, 'Export');
  await expectNoHorizontalScroll(page, 390, 'the check and download screen');
  await page.screenshot({ path: `${SHOTS}/5-phone-export.png`, fullPage: true });
  const xml = await downloadDocx(page, 'vacate-phone', en('stagesix_check.download_button'));
  expect(wordText(xml)).toContain('Application to vacate the interim order');
  expect(world.escaped, 'no real network').toEqual([]);
});
