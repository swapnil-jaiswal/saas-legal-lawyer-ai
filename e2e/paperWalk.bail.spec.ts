// The bail application walked as an advocate walks it: a new draft of the paper, its parties, its own questions
// answered, the facts extracted and the three sections drafted by the fake relay, the Check and download tab, and
// the downloaded Word file read back for its title, the cause title's side words, every section heading and the
// advocate block (name, enrolment, counsel for, place and date). The same walk is run in Hindi (Hindi side words
// and headings), at a 390 px phone width with no sideways scroll, and once more after a reload to show the draft
// keeps every answer. Only the outside world is faked (fixtures/flow.ts); the app, its store, its document type
// definition and its .docx writer are the real ones. Invented names and answers only. The switch is off in the
// normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'. Screenshots go to PAPERS_SHOT_DIR.
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import { BAIL_APPLICATION_DEFINITIONS, BAIL_TABLE } from '../packages/core/src/doctypes/bailApplication';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, expectNoHorizontalScroll, fakeWorld, openSettings, openStep, openTab,
  readDocxPart, reopenDraft, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/r-paper-bail';
const DOCTYPE = 'criminal_application';
const TITLE = 'Invented bail application';
const FILED_UNDER = 'Filed under (section, order or rule, and the Act)';
const FILED_UNDER_ANSWER = 'Invented provision of the Invented Act';
const BEFORE_ARREST = 'Is this an application for bail before arrest (anticipatory bail)?';

// The advocate block the Court and counsel step prints at the end of the filed paper.
const ADVOCATE = 'Adv. L. Wrenfield';
const ENROLMENT = 'ENR-0-0';
const COUNSEL_FOR = 'the Applicant';
const COURT = 'Invented High Court of Qorvath';
const BENCH = 'Invented Bench at Qorvath';
const CASE_NUMBER = 'Invented Bail No. 11 of 2031';
const PLACE = 'Invented Qorvath';
const DATE = '5 April 2031';
const ADVOCATE_BLOCK = [ADVOCATE, ENROLMENT, COUNSEL_FOR, `Place: ${PLACE}`, `Date: ${DATE}`] as const;

const SECTION_TITLES = ['Application', 'Prayer', 'Affidavit in support'] as const;

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

/** The visible text of each Word paragraph in word/document.xml, in file order (one line per paragraph). */
const paraLines = (xml: string): string[] =>
  Array.from(xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g), (para) =>
    Array.from(para[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g), (m) => m[1] ?? '').join('')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'))
    .filter((line) => line !== '');

const bailQuestionLabel = (key: string): string =>
  BAIL_APPLICATION_DEFINITIONS[0]?.questions.find((q) => q.key === key)?.label ?? key;

/** Each section heading is followed by its drafted body before the next heading (or the closing verification). */
const expectSectionBodies = (lines: readonly string[], headings: readonly string[],
  body: string, closingHeading: string): void => {
  for (let i = 0; i < headings.length; i += 1) {
    const heading = headings[i] as string;
    const at = lines.indexOf(heading);
    expect(at, `section heading ${heading}`).toBeGreaterThanOrEqual(0);
    const nextHeading = i + 1 < headings.length ? headings[i + 1] as string : closingHeading;
    const next = lines.indexOf(nextHeading, at + 1);
    expect(next, `heading after ${heading}`).toBeGreaterThan(at);
    expect(lines.slice(at + 1, next).join('\n'), `drafted body under ${heading}`).toContain(body);
  }
};

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 1 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

// The paper's questions with invented answers. Typed without a name or a number, so the masking check has
// nothing to hold the send for (as e2e/newPapersExport.spec.ts does).
const ANSWERS: Readonly<Record<string, string>> = {
  [FILED_UNDER]: FILED_UNDER_ANSWER,
  'Is this the first, second or a later bail application for this FIR?': 'first bail application',
  'FIR number and date': 'the FIR given to the advocate, with its date',
  'Police station, district and State': 'the station, district and State named by the advocate',
  'Sections invoked': 'the sections named in the FIR',
  'Maximum punishment prescribed': 'the punishment named in the sections invoked',
  'Date of arrest (write Not arrested if there was no arrest)': 'the date of arrest given to the advocate',
  'Total period of custody undergone': 'the custody period given to the advocate',
  'Stage of proceedings (investigation, chargesheet, cognizance, framing of charges or trial)': 'the stage named by the advocate',
  'Total number of witnesses cited in the chargesheet': 'the witnesses cited by the advocate',
  'Number of prosecution witnesses examined': 'the witnesses examined so far',
  'Other criminal cases: FIR number and police station, sections, and status': 'none',
  'Earlier bail applications: court, case number and outcome': 'none',
  'Is any other bail application pending for this FIR, in any court?': 'none',
  'Was any non-bailable warrant issued? Give the details': 'no warrant was issued',
  'Was the applicant declared a proclaimed offender? Give the details': 'not declared a proclaimed offender',
  'Has any co-accused been given bail? Give the court, case number and date': 'no co-accused has been given bail',
  'Why should bail be granted?': 'the grounds the advocate has given',
  'Who swears the affidavit, and how is this person related to the applicant?': 'the applicant himself',
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/**
 * A preview that flags a possible name outside the party register asks the advocate to tick that this text was
 * checked before the send. The invented answer words can trip that mark; tick it as the advocate would.
 */
const tickChecked = async (root: Locator, label: string): Promise<void> => {
  const tick = root.getByRole('checkbox', { name: label });
  if (await tick.count() > 0) await tick.check();
};

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const open = async (page: Page, title: string, docType: string | null): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  if (docType !== null) {
    await page.getByRole('radio', { name: 'Other document types' }).check();
    await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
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

/** The details the filed paper prints in its cause title, affidavit opening, verification and advocate block. */
const fillCaseDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  const details: readonly (readonly [string, string])[] = [
    ['Court', COURT], ['Bench', BENCH], ['Case number', CASE_NUMBER], ['Advocate name', ADVOCATE],
    ['Advocate enrolment', ENROLMENT], ['Counsel for', COUNSEL_FOR], ['Deponent', NAME_A], ['Place', PLACE],
    ['Date', DATE],
  ];
  for (const [label, value] of details) {
    const box = page.getByLabel(label, { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  await page.getByLabel('Date', { exact: true }).blur();
};

const answerQuestions = async (page: Page, answers: Readonly<Record<string, string>>,
  yesNo: Readonly<Record<string, boolean>>): Promise<void> => {
  await openStep(page, 'Questions about the case');
  for (const [label, value] of Object.entries(answers)) {
    const box = page.getByLabel(label, { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  for (const [label, yes] of Object.entries(yesNo)) {
    await page.getByRole('group', { name: label, exact: true })
      .getByLabel(yes ? en('doctype.answer.yes') : en('doctype.answer.no'), { exact: true }).check();
  }
};

/** Enters the bare facts, sends them to the fake model after the preview, and confirms every extracted fact. */
const enterFacts = async (page: Page, world: World, factsText: string): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(factsText);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await tickChecked(sheet, en('masking.checked'));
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
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** Drafts every section of the paper with the fake model, giving a basis where the card asks for one. */
const draftSections = async (page: Page, world: World, titles: readonly string[]): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const title of titles) {
    const before = modelCalls(world, 'draft_section');
    const card = page.getByRole('region', { name: title, exact: true });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Draft this section' }).click();
    const preview = page.getByRole('region', { name: 'What will be sent' });
    await expect(preview).toBeVisible();
    await tickChecked(preview, en('masking.checked'));
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    await expect(card.getByRole('button', { name: en('sections.approve'), exact: true }))
      .toBeVisible({ timeout: 10_000 });
    const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
    for (const select of await bases.all()) await select.selectOption({ label: en('sections.basis.records') });
  }
};

const downloadXml = async (page: Page): Promise<{ name: string; xml: string; text: string }> => {
  await openTab(page, 'Check and download');
  await expect(page.getByRole('list', { name: 'Export checks' })).toBeVisible();
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const name = file.suggestedFilename();
  expect(name).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  return { name, xml: xml ?? '', text: wordText(xml ?? '') };
};

// ---- the Hindi screen walks (steps shared with e2e/injunctionHindiFlow.spec.ts) ---------------------------------

const questionKey = (key: string): string => {
  const typed = `doctype.question.${DOCTYPE}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};
const questionHi = (key: string): string => hi(questionKey(key));

const sectionKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
const sectionHi = (title: string): string => hi(sectionKey(title));

const tabHi = (which: 'entry' | 'sections' | 'export'): string =>
  hi(which === 'entry' ? 'workspace.tab.entry' : which === 'sections' ? 'workspace.tab.sections' : 'workspace.tab.export');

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

/** Creates and opens a draft of the paper in the Hindi screen and Hindi draft language. */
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
  await expect(page.getByText(hi(`doctype.title.${DOCTYPE}`), { exact: true }).first()).toBeVisible();
};

/** Opens one Brief fold in Hindi (rail row on a laptop, fold button on a phone). */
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

const addPartyHi = async (page: Page, name: string, role: 'petitioner' | 'respondent'): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.parties'));
  await page.getByRole('button', { name: hi('parties.register.add') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(hi('stagesix_parties.choose_role')).last()
    .selectOption({ label: hi(`parties.role.${role}`) });
  await page.getByLabel(hi('parties.register.name'), { exact: true }).last().fill(name);
  await dialog.getByRole('button', { name: hi('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();
};

const fillCaseDetailsHi = async (page: Page, values: Readonly<Record<string, string>>): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.court'));
  const labels: Readonly<Record<string, string>> = {
    court: hi('parties.case.court'), bench: hi('parties.case.bench'), caseNumber: hi('parties.case.case_number'),
    advocateName: hi('parties.case.advocate_name'), advocateEnrolment: hi('parties.case.advocate_enrolment'),
    counselFor: hi('parties.case.counsel_for'), deponent: hi('parties.case.deponent'), place: hi('parties.case.place'),
    date: hi('parties.case.date'),
  };
  for (const [field, value] of Object.entries(values)) {
    const label = labels[field] ?? field;
    const box = page.getByLabel(label, { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  await page.getByLabel(hi('parties.case.date'), { exact: true }).blur();
};

const answerQuestionsHi = async (page: Page, answers: Readonly<Record<string, string>>): Promise<void> => {
  await openTabHi(page, 'entry');
  await openStepHi(page, hi('stagesix_brief.step.questions'));
  const panel = page.getByRole('region', { name: hi('doctype.questions_heading') });
  await expect(panel).toBeVisible();
  for (const [key, value] of Object.entries(answers)) {
    const box = panel.getByLabel(questionHi(key), { exact: true });
    await box.fill(value);
    await expect(box).toHaveValue(value);
  }
  await panel.getByRole('group', { name: questionHi('before_arrest'), exact: true })
    .getByLabel(hi('doctype.answer.no'), { exact: true }).check();
};

const enterFactsHi = async (page: Page, world: World, factsText: string): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.order'));
  await page.getByLabel(hi('facts.bare_facts')).fill(factsText);
  await page.getByRole('button', { name: hi('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: hi('polish_q5.sheet_title') })).toBeVisible();
  await tickChecked(sheet, hi('masking.checked'));
  await sheet.getByRole('button', { name: hi('masking.confirm') }).click();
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
};

const draftSectionsHi = async (page: Page, world: World, titles: readonly string[]): Promise<void> => {
  await openTabHi(page, 'sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  for (const title of titles) {
    const localized = sectionHi(title);
    const card = page.getByRole('region', { name: localized, exact: true });
    await expect(card).toBeVisible();
    const before = modelCalls(world, 'draft_section');
    await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${localized}`, exact: true }).click();
    const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await tickChecked(preview, hi('masking.checked'));
    await preview.getByRole('button', { name: hi('sections.preview.confirm') }).click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    await expect(card.getByRole('button', { name: hi('sections.approve'), exact: true }))
      .toBeVisible({ timeout: 10_000 });
    const bases: Locator = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
    for (const select of await bases.all()) {
      await select.selectOption('records');
      await expect(select).toHaveValue('records');
    }
  }
};

const downloadXmlHi = async (page: Page): Promise<{ name: string; xml: string; text: string }> => {
  await openTabHi(page, 'export');
  const download = page.getByRole('button', { name: hi('stagesix_check.download_button'), exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const name = file.suggestedFilename();
  expect(name).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  return { name, xml: xml ?? '', text: wordText(xml ?? '') };
};

// ---- the walks --------------------------------------------------------------------------------------------------

test('the bail application walks from a new draft to its Word file with its sides, headings and advocate block', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await open(page, TITLE, DOCTYPE);

  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await fillCaseDetails(page);
  await answerQuestions(page, ANSWERS, { [BEFORE_ARREST]: false });
  await page.screenshot({ path: `${SHOTS}/1-questions.png`, fullPage: true });
  await enterFacts(page, world, BARE_FACTS);
  await draftSections(page, world, SECTION_TITLES);

  const { name, xml, text } = await downloadXml(page);
  await page.screenshot({ path: `${SHOTS}/1-download.png`, fullPage: true });
  for (const part of NAME_PARTS) expect(name, 'no party name in the file name').not.toContain(part);
  const lines = paraLines(xml);

  expect(lines, 'the paper title').toContain('Bail application');
  expect(text, 'the first side of the cause title').toContain('Applicant');
  expect(text, 'the other side of the cause title').toContain('Opposite party');
  expect(text, 'the English side words are the paper\'s own').not.toContain('Petitioner');
  for (const heading of SECTION_TITLES) expect(lines, `section heading ${heading}`).toContain(heading);
  expectSectionBodies(lines, SECTION_TITLES, BARE_FACTS, 'VERIFICATION');
  expect(lines, 'the verification heading prints').toContain('VERIFICATION');
  expect(text.indexOf(ADVOCATE), 'the advocate block stands after the verification')
    .toBeGreaterThan(text.indexOf('VERIFICATION'));
  // The advocate's own block is the tail of the file; the verification above it prints its own place and date.
  const tail = text.slice(text.indexOf(ADVOCATE));
  for (const line of ADVOCATE_BLOCK) expect(tail, `advocate block line ${line}`).toContain(line);
  for (let i = 1; i < ADVOCATE_BLOCK.length; i += 1) {
    expect(tail.indexOf(ADVOCATE_BLOCK[i - 1] as string), 'advocate block lines in order')
      .toBeLessThan(tail.indexOf(ADVOCATE_BLOCK[i] as string));
  }
  expect(text, 'the typed provision prints').toContain(FILED_UNDER_ANSWER);
  expect(text, 'a typed answer of the bail table prints').toContain(ANSWERS['FIR number and date']);
  for (const row of BAIL_TABLE.rows) {
    const label = row.label;
    const at = lines.indexOf(label);
    expect(at, `the bail table ${row.kind} label ${label}`).toBeGreaterThanOrEqual(0);
    if (row.kind === 'answer') {
      const answer = ANSWERS[bailQuestionLabel(row.question)] ?? '';
      expect(answer, `the spec answers ${row.question}`).not.toBe('');
      expect(lines[at + 1], `the bail table answer under ${label}`).toBe(answer);
    }
  }
  expect(xml).not.toContain('{{');
  expect(xml).not.toContain('[[');
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped, 'no real network').toEqual([]);
});

test('the bail application in Hindi prints its Hindi side words and headings in its Word file', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await switchToHindi(page);
  const title = 'काल्पनिक ज़मानत आवेदन';
  await createDraftHi(page, title);

  const inName = 'ज़ोरवन क्विलफ़ेदर';
  const outName = 'मिरेल टंडकर';
  const hindiFacts = `${inName} को ${outName} ने ३ मार्च २०३१ को गिरफ़्तार कराया।`;
  await addPartyHi(page, inName, 'petitioner');
  await addPartyHi(page, outName, 'respondent');
  await fillCaseDetailsHi(page, {
    court: 'काल्पनिक उच्च न्यायालय', bench: 'काल्पनिक न्यायपीठ', caseNumber: 'काल्पनिक ज़मानत वाद संख्या',
    advocateName: 'अधि. काल्पनिक नामांकन', advocateEnrolment: 'काल्पनिक नामांकन संख्या', counselFor: 'काल्पनिक पक्ष',
    deponent: inName, place: 'काल्पनिक नगर', date: '५ अप्रैल २०३१',
  });

  const answers: Readonly<Record<string, string>> = {
    filed_under: 'काल्पनिक अधिनियम का काल्पनिक प्रावधान',
    which_application: 'पहला ज़मानत आवेदन',
    fir_number_date: 'अधिवक्ता को दिया गया एफ.आई.आर. और उसकी तिथि',
    police_station: 'अधिवक्ता द्वारा बताया गया थाना, ज़िला और राज्य',
    offence_sections: 'एफ.आई.आर. में बताई गई धाराएँ',
    maximum_punishment: 'बताई गई धाराओं में निर्धारित दंड',
    arrest_date: 'अधिवक्ता को बताई गई गिरफ़्तारी की तिथि',
    custody_period: 'अधिवक्ता द्वारा बताई गई हिरासत की अवधि',
    trial_stage: 'अधिवक्ता द्वारा बताया गया चरण',
    witnesses_cited: 'अधिवक्ता द्वारा बताए गए गवाह',
    witnesses_examined: 'अब तक परीक्षित गवाह',
    other_cases: 'कोई नहीं',
    earlier_bail: 'कोई नहीं',
    pending_bail: 'कोई नहीं',
    warrant_issued: 'कोई अजमानतीय वारंट जारी नहीं हुआ',
    proclaimed: 'आवेदक को उद्घोषित अपराधी घोषित नहीं किया गया',
    co_accused_bail: 'किसी सह-अभियुक्त को ज़मानत नहीं दी गई',
    grounds_for_bail: 'अधिवक्ता द्वारा दिए गए आधार',
    affidavit_by: 'स्वयं आवेदक',
  };
  await answerQuestionsHi(page, answers);
  await page.screenshot({ path: `${SHOTS}/2-hindi-questions.png`, fullPage: true });
  await enterFactsHi(page, world, hindiFacts);
  await draftSectionsHi(page, world, SECTION_TITLES);

  const { xml, text } = await downloadXmlHi(page);
  await page.screenshot({ path: `${SHOTS}/2-hindi-download.png`, fullPage: true });
  const lines = paraLines(xml);

  // The title of a Hindi draft whose catalogue title carries its English in brackets prints in English until a
  // translator confirms the Hindi word (hindiPrint.ts); the sides and the section headings print in Hindi.
  expect(lines, 'the printed title of the Hindi paper').toContain(en(`doctype.title.${DOCTYPE}`));
  expect(lines, 'the first side in the cause title in Hindi').toContain('…आवेदक(गण)');
  expect(lines, 'the other side in the cause title in Hindi').toContain('…प्रत्यर्थी');
  expect(text, 'the English side words are not printed in a Hindi paper').not.toMatch(/Applicant/);
  expect(text, 'the English side words are not printed in a Hindi paper').not.toMatch(/Opposite party/);
  for (const title of SECTION_TITLES) {
    expect(lines, `Hindi section heading for ${title}`).toContain(sectionHi(title));
    expect(text, `English section heading ${title} is not printed`).not.toContain(title);
  }
  expectSectionBodies(lines, SECTION_TITLES.map(sectionHi), hindiFacts, hi('sections.title.verification'));
  expect(lines, 'the Hindi verification heading prints').toContain(hi('sections.title.verification'));
  expect(text, 'a Hindi typed answer of the bail table prints').toContain(answers.which_application);
  expect(text, 'the Hindi typed provision prints').toContain(answers.filed_under);
  for (const row of BAIL_TABLE.rows) {
    const label = row.labelHi;
    const at = lines.indexOf(label);
    expect(at, `the bail table ${row.kind} label ${label}`).toBeGreaterThanOrEqual(0);
    if (row.kind === 'answer') {
      const answer = answers[row.question] ?? '';
      expect(answer, `the spec answers ${row.question}`).not.toBe('');
      expect(lines[at + 1], `the bail table answer under ${label}`).toBe(answer);
    }
  }
  expect(text, 'the advocate name prints').toContain('अधि. काल्पनिक नामांकन');
  expect(text, 'the advocate enrolment prints').toContain('काल्पनिक नामांकन संख्या');
  expect(text, 'the counsel line prints').toContain('काल्पनिक पक्ष');
  expect(text, 'place line').toContain('Place: काल्पनिक नगर');
  expect(text, 'date line').toContain('Date: ५ अप्रैल २०३१');
  expect(xml).not.toContain('{{');
  expect(text).not.toContain('{{');
  expect(text).not.toMatch(/\[\[PARTY_\d+\]\]/);
  expect(world.escaped, 'no real network').toEqual([]);
});

test('the bail application at 390 px has no sideways scroll through the walk', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await open(page, 'Invented phone bail application', DOCTYPE);
  await expectNoHorizontalScroll(page, 390, 'the new bail draft');

  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await expectNoHorizontalScroll(page, 390, 'the parties step');

  await fillCaseDetails(page);
  await expectNoHorizontalScroll(page, 390, 'the Court and counsel step');

  await answerQuestions(page, ANSWERS, { [BEFORE_ARREST]: false });
  await expectNoHorizontalScroll(page, 390, 'the questions step');

  await enterFacts(page, world, BARE_FACTS);
  await expectNoHorizontalScroll(page, 390, 'the facts step');

  await draftSections(page, world, SECTION_TITLES);
  await expectNoHorizontalScroll(page, 390, 'the sections of the draft');
  await page.screenshot({ path: `${SHOTS}/3-phone-sections.png`, fullPage: true });

  const { xml, text } = await downloadXml(page);
  await expectNoHorizontalScroll(page, 390, 'the Check and download tab');
  await page.screenshot({ path: `${SHOTS}/3-phone-download.png`, fullPage: true });
  const lines = paraLines(xml);
  expect(lines, 'the paper title').toContain('Bail application');
  for (const heading of SECTION_TITLES) expect(lines, `section heading ${heading}`).toContain(heading);
  expectSectionBodies(lines, SECTION_TITLES, BARE_FACTS, 'VERIFICATION');
  expect(text).not.toContain('{{');
  expect(world.escaped, 'no real network').toEqual([]);
});

test('reopening a bail application draft keeps every answer', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await open(page, 'Invented reopened bail application', DOCTYPE);
  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await answerQuestions(page, ANSWERS, { [BEFORE_ARREST]: false });
  await expect(page.locator('.draft-header__saved')).toHaveText(/^Saved/, { timeout: 20_000 });

  await page.reload();
  await signIn(page);
  await reopenDraft(page, 'Invented reopened bail application');
  await openStep(page, 'Questions about the case');

  for (const [label, value] of Object.entries(ANSWERS)) {
    await expect(page.getByLabel(label, { exact: true }), `${label} after reopening`).toHaveValue(value);
  }
  await expect(page.getByRole('group', { name: BEFORE_ARREST, exact: true })
    .getByLabel(en('doctype.answer.no'), { exact: true }), 'the before-arrest answer after reopening').toBeChecked();
  await page.screenshot({ path: `${SHOTS}/4-reopened.png`, fullPage: true });
  expect(world.escaped, 'no real network').toEqual([]);
});
