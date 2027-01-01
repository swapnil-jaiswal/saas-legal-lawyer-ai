// Paper walk: the rejoinder affidavit (writ_rejoinder_affidavit) from a new draft to its Word file, as an advocate
// would take it: the new draft of this paper, the parties, the paper's questions (its own panel and the interview
// topic it reuses) with invented answers, the dates, the bare facts, every section drafted by the fake model, the
// check and the download. The Word file is read back: its title, the cause title sides, every section heading and the
// advocate block. The same walk runs in Hindi (Hindi headings and side words) and at a 390 px phone width with no
// sideways scroll, and the English draft is reopened to prove every answer is kept. Only the outside world is faked
// (fixtures/flow.ts): Google, the relay and the browser's save. The app, its store, screens, masking, numbering,
// export gate, builder and .docx writer are the real ones. Labels come from the real screens and the i18n catalogue.
// The switch is off in the normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'. Invented names only.
// Screenshots and the downloaded file go to PAPERS_SHOT_DIR (default /tmp/new-papers).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  BARE_FACTS, NAME_A, NAME_B, addParty, expectNoHorizontalScroll, fakeWorld, openSettings, openStep, openTab,
  readDocxPart, reopenDraft, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/new-papers';
const DOC = 'writ_rejoinder_affidavit';
const TITLE_EN = 'Invented rejoinder affidavit';
const TITLE_HI = 'काल्पनिक प्रत्युत्तर शपथपत्र';
// The paper's own questions, answered as the advocate would (no real name, number or citation).
const REPLY_ANSWER = 'Invented counter affidavit of 2026';
const AUTHORITY_ANSWER = 'The deponent is the petitioner and knows the facts from the record.';
const NEW_FACT_ANSWER = 'Invented new fact raised in the counter affidavit';
const RECEIVED_DATE = '2026-11-20';
// The paper's own Date and the date of filing are different days, so the advocate block can only print the former.
const PAPER_DATE = '2026-12-02';
const FILING_DATE = '2026-12-01';
const COURT = 'Invented High Court of Qorvath';
const BENCH = 'Invented Bench at Qorvath';
const CASE_NUMBER = 'Invented Writ Petition No. 7 of 2026';
const ADVOCATE = 'Adv. L. Wrenfield';
const ENROLMENT = 'Invented enrolment 0000/2026';
const COUNSEL_FOR = 'the petitioner';
const PLACE = 'Invented Qorvath';
// The party who swears the affidavit: the affidavit's opening line prints these from the party register.
const DEPONENT_PARTICULARS = { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' };
// The same, in Hindi, for the Hindi walk.
const NAME_A_HI = 'ज़ोरवन क्विलफ़ेदर';
const NAME_B_HI = 'मिरेल टंडकर';
const HINDI_FACTS = `${NAME_A_HI} को ${NAME_B_HI} ने ३ मार्च २०३१ को सेवा से हटा दिया।`;
const COURT_HI = 'काल्पनिक क़ोरवथ उच्च न्यायालय';
const BENCH_HI = 'काल्पनिक न्यायपीठ क़ोरवथ';
const CASE_NUMBER_HI = 'काल्पनिक रिट याचिका संख्या ७ सन् २०२६';
const ADVOCATE_HI = 'अधि. एल. रेनफ़ील्ड';
const ENROLMENT_HI = 'काल्पनिक नामांकन ००००/२०२६';
const COUNSEL_FOR_HI = 'याचिकाकर्ता की ओर';
const PLACE_HI = 'काल्पनिक क़ोरवथ';
const REPLY_ANSWER_HI = 'काल्पनिक प्रति शपथपत्र सन् २०२६';
const AUTHORITY_ANSWER_HI = 'शपथकर्ता याचिकाकर्ता है और अभिलेख से तथ्य जानता है।';
const NEW_FACT_ANSWER_HI = 'प्रति शपथपत्र में उठाया गया काल्पनिक नया तथ्य';

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

// The section cards of the Draft tab, by the title on their card and the section key the request carries.
const SECTIONS = [
  ['Reply to the preliminary submissions', 'rejoinder_preliminary'],
  ['Para-wise reply to the counter affidavit', 'rejoinder_para_wise'],
  ['Verification', 'verification'],
] as const;
type SectionKey = (typeof SECTIONS)[number][1];
// The fake model adds each section's own invented words after the confirmed fact, keyed off the request's sectionId
// and draft language, so a printed body can only stand under its own heading.
const SECTION_WORDS: Record<SectionKey, { en: string; hi: string }> = {
  rejoinder_preliminary: {
    en: 'Invented preliminary reply sentence.',
    hi: 'काल्पनिक प्रारंभिक उत्तर वाक्य।',
  },
  rejoinder_para_wise: {
    en: 'Invented para-wise counter reply sentence.',
    hi: 'काल्पनिक प्रति शपथपत्र पैरा-वार उत्तर वाक्य।',
  },
  verification: {
    en: 'Invented verification sentence.',
    hi: 'काल्पनिक सत्यापन वाक्य।',
  },
};
const draftWords = (sectionId: string, lang: 'en' | 'hi'): string => {
  const words = SECTION_WORDS[sectionId as SectionKey];
  return words === undefined ? '' : words[lang];
};
// The headings the printed paper carries: the narrative titles, and the verification block's own template heading.
const HEADINGS_EN = ['Reply to the preliminary submissions', 'Para-wise reply to the counter affidavit', 'VERIFICATION'] as const;
const english = (): { title: string; sides: readonly string[]; headings: readonly string[];
  placeLabel: string; dateLabel: string } => ({
  title: en('doctype.title.writ_rejoinder_affidavit'),
  sides: ['…Petitioner(s)', '…Respondent(s)'],
  headings: [...HEADINGS_EN],
  placeLabel: 'Place',
  dateLabel: 'Date',
});
// In Hindi the headings and the side words print in Hindi. The title stays the type's own English title: its Hindi
// catalogue word is screen text with English in brackets ('प्रत्युत्तर शपथपत्र (Rejoinder affidavit)'), which a court
// paper never prints (packages/core/src/hindiPrint.ts; pinned by writRejoinder.build.test.ts).
// Known gaps (LOW): the printed title, the cause title's "VERSUS", the affidavit opening sentence and the template's
// "Place:" / "Date:" labels are English-only today (court-delhi-hc.v1.json). They are recorded here as the current
// output, not claimed as a Hindi expectation; when the template gets its Hindi lines, move these to the Hindi words.
const hindi = (): { title: string; sides: readonly string[]; headings: readonly string[];
  placeLabel: string; dateLabel: string } => ({
  title: en('doctype.title.writ_rejoinder_affidavit'),
  sides: [`…${hi('parties.role.petitioner')}(गण)`, `…${hi('parties.role.respondent')}(गण)`],
  headings: [
    hi('sections.title.reply_to_the_preliminary_submissions'),
    hi('sections.title.para_wise_reply_to_the_counter_affidavit'),
    hi('sections.title.verification'),
  ],
  placeLabel: 'Place',
  dateLabel: 'Date',
});

test.use({ deviceScaleFactor: 1 });
// The paper is also offered on live without VITE_NEW_PAPERS: VITE_READY_PAPERS or VITE_TRY_PAPERS naming it is
// enough for the walk to run. A paper named by the trial list alone is offered in a browser carrying the trial mark.
const NEW_ON = (process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() === 'on';
const READY_VALUE = (process.env.VITE_READY_PAPERS ?? '').trim().toLowerCase();
const TRY_VALUE = (process.env.VITE_TRY_PAPERS ?? '').trim().toLowerCase();
const namesPaper = (value: string): boolean => value.split(/[\s,]+/).includes(DOC);
const READY_OFFERS = READY_VALUE === 'on' || (READY_VALUE !== 'try' && namesPaper(READY_VALUE));
const TRY_OFFERS = TRY_VALUE === 'on' || TRY_VALUE === 'try' || namesPaper(TRY_VALUE) || READY_VALUE === 'try';
const OFFERS_PAPER = NEW_ON || READY_OFFERS || TRY_OFFERS;
const NEEDS_TRIAL_MARK = !NEW_ON && !READY_OFFERS && TRY_OFFERS;
test.skip(!OFFERS_PAPER, 'the new papers are switched off in this build');
test.beforeEach(async ({ page }) => {
  if (NEEDS_TRIAL_MARK) await page.addInitScript("try { localStorage.setItem('arzi.try', '1'); } catch {}");
});
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;
const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

/** Every word is printed, and in the order an advocate reads the paper. */
const expectInOrder = (text: string, parts: readonly string[]): void => {
  let at = -1;
  for (const part of parts) {
    const found = text.indexOf(part, at + 1);
    expect(found, `${part} is printed after the part before it`).toBeGreaterThan(at);
    at = found;
  }
};

/** Each body is printed once, under its own heading (and before the next heading). */
const expectSectionsInOrder = (text: string, sections: readonly { heading: string; body: string }[]): void => {
  let at = -1;
  for (const { heading, body } of sections) {
    const headAt = text.indexOf(heading, at + 1);
    expect(headAt, `the heading ${heading} is printed after the part before it`).toBeGreaterThan(at);
    const bodyAt = text.indexOf(body, headAt + heading.length);
    expect(bodyAt, `the body ${body} is printed under ${heading}`).toBeGreaterThan(headAt);
    expect(occurrences(text, body), `the body under ${heading} prints once`).toBe(1);
    at = bodyAt;
  }
};

const questionsPanel = (page: Page, lang: 'en' | 'hi' = 'en'): Locator =>
  page.getByRole('region', { name: lang === 'en' ? en('doctype.questions_heading') : hi('doctype.questions_heading') });

/** Reads the downloaded .docx back as its word/document.xml text, and keeps a copy of the file in the shots dir. */
const docText = async (file: Download, name: string): Promise<{ xml: string; text: string }> => {
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect(Array.from(bytes.slice(0, 2)).map((b) => String.fromCharCode(b)).join('')).toBe('PK');
  await writeFile(`${SHOTS}/${name}`, bytes);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  return { xml: xml ?? '', text: wordText(xml ?? '') };
};

// ---- the English walk ------------------------------------------------------------------------------------------

const createDraftEn = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(DOC);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Court and counsel: the case details, the deponent and the paper's two dates. */
const fillCourtAndDates = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  // Court and Bench come filled from the draft's court template, each as a line behind a Change button.
  await page.getByRole('button', { name: 'Change', description: 'Court: Allahabad High Court' }).click();
  await page.getByLabel('Court', { exact: true }).fill(COURT);
  await page.getByLabel('Court', { exact: true }).blur();
  await page.getByLabel('Bench', { exact: true }).fill(BENCH);
  await page.getByLabel('Case number', { exact: true }).fill(CASE_NUMBER);
  await page.getByLabel('Advocate name', { exact: true }).fill(ADVOCATE);
  await page.getByLabel('Advocate enrolment', { exact: true }).fill(ENROLMENT);
  await page.getByLabel('Counsel for', { exact: true }).fill(COUNSEL_FOR);
  // The petitioner swears the rejoinder affidavit.
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill(PLACE);
  await page.getByLabel('Date', { exact: true }).fill(PAPER_DATE);
  await page.getByLabel('Date', { exact: true }).blur();
  await page.getByLabel('Date the counter affidavit was received', { exact: true }).fill(RECEIVED_DATE);
  await page.getByLabel('Date of filing', { exact: true }).fill(FILING_DATE);
};

/** The questions the paper asks: its own panel's two, and the deponent's authority in the interview. */
const answerQuestionsEn = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  // On a laptop the interview asks one topic at a time, under the Topics row; on a phone it asks one topic at a time
  // too, so "Show full form" lists every topic with its question.
  const topics = page.getByRole('navigation', { name: 'Topics' });
  if (await topics.isVisible()) await topics.getByRole('button', { name: "Deponent's authority" }).click();
  else await page.getByRole('button', { name: en('interview.mode.full_form'), exact: true }).click();
  const authority = page.getByLabel('Is the deponent the petitioner or a person authorised by the petitioner?');
  await authority.fill(AUTHORITY_ANSWER);
  await expect(authority).toHaveValue(AUTHORITY_ANSWER);
  const panel = questionsPanel(page);
  await expect(panel).toBeVisible();
  const reply = panel.getByLabel('Whose counter affidavit does this answer?', { exact: true });
  await reply.fill(REPLY_ANSWER);
  await expect(reply).toHaveValue(REPLY_ANSWER);
  const newFact = panel.getByLabel('Does the counter affidavit raise any new fact that must be answered?', { exact: true });
  await newFact.fill(NEW_FACT_ANSWER);
  await expect(newFact).toHaveValue(NEW_FACT_ANSWER);
  await page.screenshot({ path: `${SHOTS}/1-rejoinder-questions.png`, fullPage: true });
};

/** The bare facts, sent to the fake model after the preview, and the extracted fact confirmed. */
const enterFacts = async (page: Page, world: World, bareFacts: string): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(bareFacts);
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

/** Drafts every section of the paper with the fake model, stating the basis of each paragraph it prints. */
const draftSectionsEn = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const [title, key] of SECTIONS) {
    const before = modelCalls(world, 'draft_section');
    const sentBefore = world.sent.length;
    const card = page.getByRole('region', { name: title, exact: true });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    // The request just sent by this card names this card's own section.
    const justSent = world.sent.slice(sentBefore)
      .filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"'));
    expect(justSent, `the request sent for ${key}`).toHaveLength(1);
    expect((JSON.parse(justSent[0]?.body ?? '{}') as { sectionId?: string }).sectionId).toBe(key);
    // A later sworn section is blocked until the paragraphs before it have a basis, so each one gets its basis here,
    // once the draft has printed.
    const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
    await expect(bases.first()).toBeVisible();
    const allBases = await bases.all();
    expect(allBases.length, `the basis boxes of ${key}`).toBeGreaterThan(0);
    for (const select of allBases) {
      await select.selectOption({ label: en('sections.basis.records') });
      await expect(select).toHaveValue('records');
    }
    // An unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: en('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: en('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
};

/** The words the Word file must carry: the title, the cause title sides, every section heading and the advocate block. */
const expectPaperText = (text: string, expected: ReturnType<typeof english>,
  block: { advocate: string; enrolment: string; counselFor: string; place: string; date: string }): void => {
  // The title prints once; the party sides and the section headings each print; the advocate block closes the paper.
  expect(occurrences(text, expected.title), 'the title prints once').toBe(1);
  for (const word of expected.sides) expect(text, `the side word ${word}`).toContain(word);
  for (const heading of expected.headings) expect(text, `the heading ${heading}`).toContain(heading);
  expectInOrder(text, [expected.title, ...expected.headings, block.advocate, block.enrolment, block.counselFor,
    `${expected.placeLabel}: ${block.place}`, `${expected.dateLabel}: ${block.date}`]);
  expect(text, 'no mask token left').not.toMatch(/\[\[/);
  expect(text, 'no placeholder braces left').not.toContain('{{');
  expect(text, 'no closing placeholder braces left').not.toContain('}}');
};

test('the rejoinder affidavit walks from a new draft to its Word file and keeps every answer when reopened', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page, { draftWords });
  await page.goto('/');
  await signIn(page);

  // A new draft of this paper, opened on its Brief.
  await createDraftEn(page, TITLE_EN);
  await addParty(page, NAME_A, 'Petitioner', DEPONENT_PARTICULARS);
  await addParty(page, NAME_B, 'Respondent');
  await fillCourtAndDates(page);
  await answerQuestionsEn(page);
  await enterFacts(page, world, BARE_FACTS);
  await draftSectionsEn(page, world);

  // Check and download: the checks pass (the received date is warned about, not printed) and the Word file is downloaded.
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  const checks = page.getByRole('list', { name: 'Export checks' });
  await expect(checks).not.toContainText('Blocked');
  const unprintedDates = page.getByRole('list', { name: en('export_panel.places.dates_not_printed') });
  await expect(unprintedDates).toContainText('Date the counter affidavit was received');
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });
  await expect(download).toBeEnabled();
  await page.screenshot({ path: `${SHOTS}/2-rejoinder-export.png`, fullPage: true });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const { text } = await docText(file, 'rejoinder.docx');

  // The advocate block prints the paper's own Date in words (a new draft, paperLayout 2), not the ISO box value.
  expectPaperText(text, english(), {
    advocate: ADVOCATE, enrolment: ENROLMENT, counselFor: COUNSEL_FOR, place: PLACE, date: '2 December 2026',
  });
  // The advocate block prints the paper's own Date, not the Date of filing.
  expect(text, 'the filing date does not feed the advocate block').not.toContain('Date: 1 December 2026');
  // Each of the three drafted sections prints its own invented words under its own heading, the verification included.
  expectSectionsInOrder(text, SECTIONS.map(([, key], at) => ({
    heading: HEADINGS_EN[at] as string,
    body: `${BARE_FACTS} ${SECTION_WORDS[key].en}`,
  })));
  // The two narrative sections share one run of paragraph numbers, and the drafted fact is printed in both.
  expect(text).toContain(`1 ${BARE_FACTS}`);
  expect(text).toContain(`2 ${BARE_FACTS}`);
  expect(text).toContain(`1. ${NAME_A}`);
  expect(text).toContain(`1. ${NAME_B}`);
  expect(world.escaped, 'no real network').toEqual([]);

  // Reopened after a reload: the draft opens on the stage it was left on and keeps every answer.
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE_EN, 'Check and download');
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeEnabled();

  await openTab(page, 'Entry');
  await openStep(page, 'Parties');
  await expect(page.getByText(NAME_A, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(NAME_B, { exact: true }).first()).toBeVisible();

  await openStep(page, 'The order and the facts');
  await expect(page.getByLabel('Bare facts')).toHaveValue(BARE_FACTS);

  await openStep(page, 'Questions about the case');
  await page.getByRole('navigation', { name: 'Topics' }).getByRole('button', { name: "Deponent's authority" }).click();
  await expect(page.getByLabel('Is the deponent the petitioner or a person authorised by the petitioner?'))
    .toHaveValue(AUTHORITY_ANSWER);
  const panel = questionsPanel(page);
  await expect(panel.getByLabel('Whose counter affidavit does this answer?', { exact: true })).toHaveValue(REPLY_ANSWER);
  await expect(panel.getByLabel('Does the counter affidavit raise any new fact that must be answered?', { exact: true }))
    .toHaveValue(NEW_FACT_ANSWER);

  await openStep(page, 'Court and counsel');
  for (const line of [
    `Court: ${COURT}`, `Bench: ${BENCH}`, `Case number: ${CASE_NUMBER}`, `Advocate name: ${ADVOCATE}`,
    `Advocate enrolment: ${ENROLMENT}`, `Counsel for: ${COUNSEL_FOR}`, `Deponent: ${NAME_A}`,
    `Place: ${PLACE}`, `Date: ${PAPER_DATE}`,
  ]) await expect(page.getByText(line, { exact: true })).toBeVisible();
  await expect(page.getByLabel('Date the counter affidavit was received', { exact: true })).toHaveValue(RECEIVED_DATE);
  await expect(page.getByLabel('Date of filing', { exact: true })).toHaveValue(FILING_DATE);

  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const [title, key] of SECTIONS) {
    const card = page.getByRole('region', { name: title, exact: true });
    await expect(card).toContainText(BARE_FACTS);
    await expect(card).toContainText(SECTION_WORDS[key].en);
    const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
    await expect(bases.first()).toHaveValue('records');
    for (const select of await bases.all()) await expect(select).toHaveValue('records');
  }
  expect(world.escaped, 'no real network').toEqual([]);
});

// ---- the same walk in Hindi -----------------------------------------------------------------------------------

const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  // The Settings screen still reads in English here, so its interface picker has the English name.
  const ui = page.getByRole('radiogroup', { name: en('settings.ui_language') });
  await ui.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
  const draftLang = page.getByRole('radiogroup', { name: hi('settings.draft_language') });
  await draftLang.getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(draftLang.getByRole('radio', { name: hi('settings.lang.hi') })).toBeChecked();
};

const showDraftsHi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
};

const createDraftHi = async (page: Page, title: string): Promise<void> => {
  await showDraftsHi(page);
  await page.getByRole('textbox', { name: hi('polish_due_drafts.form.case_title') }).fill(title);
  await page.getByRole('radio', { name: hi('stagesix_home.type.other'), exact: true }).check();
  await page.getByRole('combobox', { name: hi('doctype.label'), exact: true }).selectOption(DOC);
  await page.getByRole('button', { name: hi('polish_due_drafts.form.more_choices') }).click();
  const language = page.getByRole('radio', { name: hi('settings.lang.hi'), exact: true });
  await language.check();
  await expect(language).toBeChecked();
  await page.getByRole('button', { name: hi('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('tab', { name: hi('workspace.tab.entry'), exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: new RegExp(`^${hi('stagesix_brief.step.overview')}`) }).first())
    .toBeVisible({ timeout: 10_000 });
  // The Hindi screen names the paper in Hindi; the header line also carries the court filled from the profile.
  await expect(page.getByText(`${hi(`doctype.title.${DOC}`)} · Allahabad High Court`, { exact: true })).toBeVisible();
};

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
  const name = hi(`workspace.tab.${which}`);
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

/** Court and counsel in Hindi: the case details, the deponent and the paper's two dates. */
const fillCourtAndDatesHi = async (page: Page): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.court'));
  // Court and Bench come filled from the draft's court template, each as a line behind a Change button.
  await page.getByRole('button', {
    name: hi('stagesix_entry.change'), description: `${hi('parties.case.court')}: Allahabad High Court`,
  }).click();
  await page.getByLabel(hi('parties.case.court'), { exact: true }).fill(COURT_HI);
  await page.getByLabel(hi('parties.case.court'), { exact: true }).blur();
  await page.getByLabel(hi('parties.case.bench'), { exact: true }).fill(BENCH_HI);
  await page.getByLabel(hi('parties.case.case_number'), { exact: true }).fill(CASE_NUMBER_HI);
  await page.getByLabel(hi('parties.case.advocate_name'), { exact: true }).fill(ADVOCATE_HI);
  await page.getByLabel(hi('parties.case.advocate_enrolment'), { exact: true }).fill(ENROLMENT_HI);
  await page.getByLabel(hi('parties.case.counsel_for'), { exact: true }).fill(COUNSEL_FOR_HI);
  await page.getByLabel(hi('parties.case.deponent'), { exact: true }).fill(NAME_A_HI);
  await page.getByLabel(hi('parties.case.place'), { exact: true }).fill(PLACE_HI);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).fill(PAPER_DATE);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).blur();
  await page.getByLabel(hi('doctype.date.counter_received_date'), { exact: true }).fill(RECEIVED_DATE);
  await page.getByLabel(hi('doctype.date.filing_date'), { exact: true }).fill(FILING_DATE);
};

/** The questions the paper asks, in Hindi: the panel's two and the deponent's authority in the interview. */
const answerQuestionsHi = async (page: Page): Promise<void> => {
  await openTabHi(page, 'entry');
  await openStepHi(page, hi('stagesix_brief.step.questions'));
  const topics = page.getByRole('navigation', { name: hi('stagesix_questions.topics_label') });
  await topics.getByRole('button', { name: hi('interview.topic.deponent_authority') }).click();
  const authority = page.getByLabel(hi(`doctype.question.${DOC}.deponent_authority`));
  await authority.fill(AUTHORITY_ANSWER_HI);
  await expect(authority).toHaveValue(AUTHORITY_ANSWER_HI);
  const panel = questionsPanel(page, 'hi');
  await expect(panel).toBeVisible();
  const reply = panel.getByLabel(hi(`doctype.question.${DOC}.reply_being_answered`), { exact: true });
  await reply.fill(REPLY_ANSWER_HI);
  await expect(reply).toHaveValue(REPLY_ANSWER_HI);
  const newFact = panel.getByLabel(hi(`doctype.question.${DOC}.new_facts`), { exact: true });
  await newFact.fill(NEW_FACT_ANSWER_HI);
  await expect(newFact).toHaveValue(NEW_FACT_ANSWER_HI);
  await page.screenshot({ path: `${SHOTS}/3-rejoinder-hindi-questions.png`, fullPage: true });
};

/** The bare facts in Hindi, the preview confirmed, and the extracted fact confirmed. */
const enterFactsHi = async (page: Page, world: World): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.order'));
  await page.getByLabel(hi('facts.bare_facts')).fill(HINDI_FACTS);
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
};

/** Drafts every section in Hindi with the fake model, stating the basis of each paragraph it prints. */
const draftSectionsHi = async (page: Page, world: World): Promise<void> => {
  await openTabHi(page, 'sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  const titles = [hi('sections.title.reply_to_the_preliminary_submissions'),
    hi('sections.title.para_wise_reply_to_the_counter_affidavit'), hi('sections.title.verification')];
  for (const [at, [, key]] of SECTIONS.entries()) {
    const title = titles[at] as string;
    const card = page.getByRole('region', { name: title, exact: true });
    await expect(card).toBeVisible();
    const before = modelCalls(world, 'draft_section');
    const sentBefore = world.sent.length;
    await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${title}`, exact: true }).click();
    const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: hi('sections.preview.confirm') }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    // The request just sent by this card names this card's own section.
    const justSent = world.sent.slice(sentBefore)
      .filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"'));
    expect(justSent, `the request sent for ${key}`).toHaveLength(1);
    expect((JSON.parse(justSent[0]?.body ?? '{}') as { sectionId?: string }).sectionId).toBe(key);
    await expect(card.getByRole('button', { name: hi('sections.approve'), exact: true }))
      .toBeVisible({ timeout: 10_000 });
    const bases = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
    await expect(bases.first()).toBeVisible();
    const allBases = await bases.all();
    expect(allBases.length, `the basis boxes of ${key}`).toBeGreaterThan(0);
    for (const select of allBases) {
      await select.selectOption('records');
      await expect(select).toHaveValue('records');
    }
    // An unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: hi('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: hi('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
};

test('the rejoinder affidavit in Hindi prints its Hindi headings and side words', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page, { draftWords });
  await page.goto('/');
  await signIn(page);
  await switchToHindi(page);
  await createDraftHi(page, TITLE_HI);
  await addPartyHi(page, NAME_A_HI, 'petitioner', DEPONENT_PARTICULARS);
  await addPartyHi(page, NAME_B_HI, 'respondent');
  await fillCourtAndDatesHi(page);
  await answerQuestionsHi(page);
  await enterFactsHi(page, world);
  await draftSectionsHi(page, world);

  await openTabHi(page, 'export');
  await expect(page.getByRole('list', { name: hi('export_panel.places.dates_not_printed') }))
    .toContainText(hi('doctype.date.counter_received_date'));
  const download = page.getByRole('button', { name: hi('stagesix_check.download_button'), exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const { text } = await docText(file, 'rejoinder-hi.docx');

  const expectedHi = hindi();
  // The advocate block prints the paper's own Date in words (a new draft, paperLayout 2), not the ISO box value.
  expectPaperText(text, expectedHi, {
    advocate: ADVOCATE_HI, enrolment: ENROLMENT_HI, counselFor: COUNSEL_FOR_HI, place: PLACE_HI,
    date: `2 ${hi('facts.month.december')} 2026`,
  });
  expect(text, 'the filing date does not feed the advocate block')
    .not.toContain(`Date: 1 ${hi('facts.month.december')} 2026`);
  // Each of the three drafted sections prints its own invented Hindi words under its own heading, verification included.
  expectSectionsInOrder(text, SECTIONS.map(([, key], at) => ({
    heading: expectedHi.headings[at] as string,
    body: `${HINDI_FACTS} ${SECTION_WORDS[key].hi}`,
  })));
  // The English headings stay out of the Hindi paper, and the Hindi names print.
  for (const heading of HEADINGS_EN) expect(text, `no English heading ${heading}`).not.toContain(heading);
  expect(text).toContain(NAME_A_HI);
  expect(text).toContain(NAME_B_HI);
  expect(world.escaped, 'no real network').toEqual([]);
});

// ---- the paper on a 390 px phone ------------------------------------------------------------------------------

test('the rejoinder affidavit fits a 390 px phone with no sideways scroll', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page, { draftWords });
  await page.goto('/');
  await signIn(page);

  await createDraftEn(page, 'Invented phone rejoinder affidavit');
  await expectNoHorizontalScroll(page, 390, 'the new rejoinder draft');
  await addParty(page, NAME_A, 'Petitioner', DEPONENT_PARTICULARS);
  await addParty(page, NAME_B, 'Respondent');
  await expectNoHorizontalScroll(page, 390, 'the parties step');

  await fillCourtAndDates(page);
  await expectNoHorizontalScroll(page, 390, 'the court and counsel step');

  await answerQuestionsEn(page);
  await expectNoHorizontalScroll(page, 390, 'the questions step');

  await enterFacts(page, world, BARE_FACTS);
  await expectNoHorizontalScroll(page, 390, 'the facts step');

  await draftSectionsEn(page, world);
  await expectNoHorizontalScroll(page, 390, 'the sections');
  await page.screenshot({ path: `${SHOTS}/4-rejoinder-phone-sections.png`, fullPage: true });

  await openTab(page, 'Export');
  await expectNoHorizontalScroll(page, 390, 'the export step');
  const download = page.getByRole('button', { name: 'Download Word file', exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const { text } = await docText(file, 'rejoinder-phone.docx');
  expect(occurrences(text, en('doctype.title.writ_rejoinder_affidavit'))).toBe(1);
  for (const heading of HEADINGS_EN) expect(text).toContain(heading);
  expect(world.escaped, 'no real network').toEqual([]);
});
