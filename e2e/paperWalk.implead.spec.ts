// The application for impleadment walked as an advocate would: a new draft of the paper, its three sides, its own
// questions answered, the facts checked and sent, its three sections drafted through the fake relay, the check and
// decision screen, and the downloaded Word file read back. The same walk runs in Hindi, and one phone width checks
// that nothing scrolls sideways. Reopening the draft keeps every answer. Invented names and words only.
// The switch is off in the normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'.
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import { BARE_FACTS, NAME_A, NAME_B, fakeWorld, openSettings, openStep, openTab, readDocxPart, reopenDraft,
  showDrafts, signIn, wordText, expectNoHorizontalScroll, type World } from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/r-paper-implead';
const DOC_TYPE = 'other_party_application';
const TITLE_EN = 'Invented impleadment application';
const TITLE_HI = 'काल्पनिक पक्षकार बनाने हेतु आवेदन';
const NAME_C = 'Tarini Moss';
const ADVOCATE = 'Adv. Invented Wren';
const ENROLMENT = 'ENR-0-0';
const COUNSEL_FOR = 'Invented Side';
const PLACE = 'Invented Town';
const DATE = '12 March 2030';
const FILED_UNDER_ANSWER = 'Invented provision of the Invented Act';
const HINDI_NAME_A = 'ज़ोरवन क्विलफ़ेदर';
const HINDI_NAME_B = 'मिरेल टंडकर';
const HINDI_NAME_C = 'तारिणी मोस';
const HINDI_FACTS = `${HINDI_NAME_A} को ${HINDI_NAME_B} ने ३ मार्च २०३१ को सेवा से हटा दिया।`;
const SECTIONS = [['Application', 'application'], ['Prayer', 'application_prayer'],
  ['Affidavit in support', 'application_affidavit']] as const;

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 1 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const questionKey = (key: string): string => {
  const typed = `doctype.question.${DOC_TYPE}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};

const openDraft = async (page: Page, title: string, inHindi: boolean): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  if (inHindi) {
    await openSettings(page);
    const ui = page.getByRole('radiogroup').first();
    await ui.getByRole('radio', { name: hi('settings.lang.hi') }).check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    const draftLang = page.getByRole('radiogroup', { name: hi('settings.draft_language') });
    await draftLang.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  }
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(DOC_TYPE);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  return world;
};

const addSide = async (page: Page, name: string, role: string): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const fillCaseDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  await page.getByLabel('Court', { exact: true }).fill('Invented High Court of Qorvath');
  await page.getByLabel('Advocate name', { exact: true }).fill(ADVOCATE);
  await page.getByLabel('Advocate enrolment', { exact: true }).fill(ENROLMENT);
  await page.getByLabel('Counsel for', { exact: true }).fill(COUNSEL_FOR);
  await page.getByLabel('Place', { exact: true }).fill(PLACE);
  await page.getByLabel('Date', { exact: true }).fill(DATE);
  await page.getByLabel('Date', { exact: true }).blur();
};

const ANSWERS: readonly (readonly [string, string])[] = [
  ['Filed under (section, order or rule, and the Act)', FILED_UNDER_ANSWER],
  ['In which pending case is this application filed?', 'Invented writ petition of 2026'],
  ['Is the person to be added as a petitioner or as a respondent?', 'respondent'],
  ['How is this person connected with the case?', 'Invented connection of the party'],
  ['Why can the case not be decided fully without this person?', 'Invented reason for the addition'],
];

const answerQuestions = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  for (const [label, value] of ANSWERS) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('group', { name: 'Is the person to be added making this application?', exact: true })
    .getByLabel(en('doctype.answer.no'), { exact: true }).check();
};

const enterFacts = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
};

const draftSections = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const [title, key] of SECTIONS) {
    const before = modelCalls(world, 'draft_section');
    const card = page.getByRole('region', { name: title, exact: true });
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${key}"`))).toBe(true);
    await expect(card).toContainText(NAME_A);
    await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
    if (await bases.count() > 0) {
      for (const select of await bases.all()) {
        await select.selectOption({ label: en('sections.basis.records') });
        await expect(select).toHaveValue('records');
      }
    }
  }
};

const downloadXml = async (page: Page): Promise<string> => {
  await openTab(page, 'Export');
  await expect(page.getByText('Ready to download.')).toBeVisible();
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled({ timeout: 10_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return xml ?? '';
};

// The paragraphs of the Word file, the unit a heading and the lines under it live in.
const paragraphsOf = (xml: string): string[] =>
  Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), (m) => wordText(m[0]));

// The fake model drafts each section from the first confirmed fact: its text is printed under each of the headings.
const expectFactUnderEachHeading = (xml: string, headings: readonly string[], fact: string): void => {
  const paragraphs = paragraphsOf(xml);
  for (const heading of headings) {
    const at = paragraphs.indexOf(heading);
    expect(at, heading).toBeGreaterThanOrEqual(0);
    let found = false;
    for (let i = at + 1; i < paragraphs.length && !headings.includes(paragraphs[i] ?? ''); i++) {
      if ((paragraphs[i] ?? '').includes(fact)) { found = true; break; }
    }
    expect(found, `the fact under ${heading}`).toBe(true);
  }
};

test('the impleadment application walks from a new draft to its Word file and keeps every answer', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await openDraft(page, TITLE_EN, false);

  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await addSide(page, NAME_C, 'Other person');
  await fillCaseDetails(page);
  await answerQuestions(page);
  await enterFacts(page, world);
  await draftSections(page, world);

  await page.screenshot({ path: `${SHOTS}/walk-en-export.png`, fullPage: true });
  const xml = await downloadXml(page);
  const text = wordText(xml);
  expect(text).toMatch(/application for impleadment/i);
  for (const side of ['Petitioner', 'Respondent', 'Person to be added']) expect(text).toContain(side);
  for (const [title] of SECTIONS) expect(text).toContain(title);
  // The fake model drafts each section from the first confirmed fact: its text is printed under each heading.
  expectFactUnderEachHeading(xml, SECTIONS.map(([title]) => title), BARE_FACTS);
  for (const value of [ADVOCATE, ENROLMENT, COUNSEL_FOR, PLACE, FILED_UNDER_ANSWER]) expect(text).toContain(value);
  expect(text).toContain('Place:');
  expect(text).toContain(`Date: ${DATE}`);
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped, 'no real network').toEqual([]);

  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE_EN, 'Check and download');
  await openTab(page, 'Brief');
  await openStep(page, 'Questions about the case');
  for (const [label, value] of ANSWERS) {
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(value);
  }
  await expect(page.getByRole('group', { name: 'Is the person to be added making this application?', exact: true })
    .getByLabel(en('doctype.answer.no'), { exact: true })).toBeChecked();
  await openStep(page, 'Parties');
  for (const name of [NAME_A, NAME_B, NAME_C]) {
    await expect(page.getByText(name).filter({ visible: true }).first()).toBeVisible();
  }
});

const walkHindiDraft = async (page: Page): Promise<string> => {
  await page.setViewportSize({ width: 1280, height: 1800 });
  // Sign in and switch the screen and draft language to Hindi before the draft is made.
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const draftLang = page.getByRole('radiogroup', { name: hi('settings.draft_language') });
  await draftLang.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('textbox', { name: hi('polish_due_drafts.form.case_title') }).fill(TITLE_HI);
  await page.getByRole('radio', { name: hi('stagesix_home.type.other'), exact: true }).check();
  await page.getByRole('combobox', { name: hi('doctype.label'), exact: true }).selectOption(DOC_TYPE);
  await page.getByRole('button', { name: hi('polish_due_drafts.form.more_choices') }).click();
  await page.getByRole('radio', { name: hi('settings.lang.hi'), exact: true }).check();
  await page.getByRole('button', { name: hi('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${hi('stagesix_brief.step.overview')}`) }).first())
    .toBeVisible({ timeout: 10_000 });

  const openStepHi = async (name: string): Promise<void> => {
    const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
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
  const openTabHi = async (which: 'entry' | 'sections' | 'export'): Promise<void> => {
    const name = hi(`workspace.tab.${which}`);
    await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
  };
  const addSideHi = async (name: string, role: string): Promise<void> => {
    await openStepHi(hi('stagesix_brief.step.parties'));
    await page.getByRole('button', { name: hi('parties.register.add') }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await page.getByLabel(hi('stagesix_parties.choose_role')).last().selectOption({ label: role });
    await page.getByLabel(hi('parties.register.name'), { exact: true }).last().fill(name);
    await sheet.getByRole('button', { name: hi('stagesix_parties.close') }).click();
    await expect(sheet).toBeHidden();
  };

  await addSideHi(HINDI_NAME_A, hi('parties.role.petitioner'));
  await addSideHi(HINDI_NAME_B, hi('parties.role.respondent'));
  await addSideHi(HINDI_NAME_C, hi('parties.role.other_person'));

  await openStepHi(hi('stagesix_brief.step.court'));
  await page.getByLabel(hi('parties.case.court'), { exact: true }).fill('काल्पनिक न्यायालय');
  await page.getByLabel(hi('parties.case.advocate_name'), { exact: true }).fill(ADVOCATE);
  await page.getByLabel(hi('parties.case.advocate_enrolment'), { exact: true }).fill(ENROLMENT);
  await page.getByLabel(hi('parties.case.counsel_for'), { exact: true }).fill(COUNSEL_FOR);
  await page.getByLabel(hi('parties.case.place'), { exact: true }).fill(PLACE);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).fill(DATE);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).blur();

  await openStepHi(hi('stagesix_brief.step.questions'));
  const hindiAnswers: readonly (readonly [string, string])[] = [
    [hi(questionKey('filed_under')), 'काल्पनिक अधिनियम का काल्पनिक प्रावधान'],
    [hi(questionKey('main_case')), 'काल्पनिक रिट याचिका'],
    [hi(questionKey('added_as')), 'प्रतिवादी'],
    [hi(questionKey('connection')), 'काल्पनिक संबंध'],
    [hi(questionKey('why_needed')), 'काल्पनिक कारण'],
  ];
  for (const [label, value] of hindiAnswers) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole('group', { name: hi(questionKey('made_by_new_party')), exact: true })
    .getByLabel(hi('doctype.answer.no'), { exact: true }).check();

  await openStepHi(hi('stagesix_brief.step.order'));
  await page.getByLabel(hi('facts.bare_facts')).fill(HINDI_FACTS);
  await page.getByRole('button', { name: hi('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: hi('polish_q5.sheet_title') })).toBeVisible();
  await sheet.getByRole('button', { name: hi('masking.confirm') }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTabHi('entry');
  await openStepHi(hi('polish_entry.step.facts'));
  const facts = page.getByRole('list', { name: hi('facts.heading') });
  const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const confirmFact = facts.getByRole('button', {
    name: new RegExp(`^(${escapeRe(hi('facts.confirm'))}|${escapeRe(hi('stagesix_brief.confirm_this_fact'))})$`),
  });
  await expect(confirmFact.first()).toBeVisible();
  while (await confirmFact.count() > 0) {
    await confirmFact.first().click();
  }

  await openTabHi('sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  for (const [title] of SECTIONS) {
    const sectionTitle = hi(`sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`);
    const card = page.getByRole('region', { name: sectionTitle, exact: true });
    const before = modelCalls(world, 'draft_section');
    await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${sectionTitle}`, exact: true }).click();
    const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: hi('sections.preview.confirm') }).click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    await expect(card.getByRole('button', { name: hi('sections.approve'), exact: true })).toBeVisible({ timeout: 10_000 });
    const select = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
    if (await select.count() > 0) await select.selectOption('records');
  }

  await openTabHi('export');
  const download = page.getByRole('button', { name: hi('stagesix_check.download_button'), exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  expect(world.escaped, 'no real network').toEqual([]);
  return xml ?? '';
};

const hindiHeading = (title: string): string =>
  hi(`sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`);

test('the impleadment application walks in Hindi with its Hindi side words, headings and title', async ({ page }) => {
  test.setTimeout(240_000);
  const xml = await walkHindiDraft(page);
  const text = wordText(xml);
  // The sides and headings read in Hindi.
  for (const side of [hi('parties.role.petitioner'), hi('parties.role.respondent'), hi('doctype.side.other_person')]) {
    expect(text).toContain(side);
  }
  for (const [title] of SECTIONS) expect(text).toContain(hindiHeading(title));
  expectFactUnderEachHeading(xml, SECTIONS.map(([title]) => hindiHeading(title)), HINDI_FACTS);
  for (const value of [ADVOCATE, ENROLMENT, COUNSEL_FOR, PLACE, `Date: ${DATE}`]) expect(text).toContain(value);
  expect(text).toContain('पक्षकार बनाए जाने हेतु आवेदन');
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
});

test('the impleadment application fits a phone at 390 px without sideways scroll', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await openDraft(page, 'Invented phone impleadment', false);
  await expectNoHorizontalScroll(page, 390, 'the impleadment draft');
  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await addSide(page, NAME_C, 'Other person');
  await answerQuestions(page);
  await expectNoHorizontalScroll(page, 390, 'the impleadment questions');
  await openTab(page, 'Export');
  await expectNoHorizontalScroll(page, 390, 'the impleadment check and download');
  expect(world.escaped, 'no real network').toEqual([]);
});
