// Paper walks: the two applications that went live for everyone in 1.56.0 (other_party_application and
// interim_order_application). Each paper is walked once per width (360, 390 and 1280 px), in English and then in
// Hindi, from 'New draft' to the downloaded Word file: its parties, court and counsel, its own dates, every question
// (the paper's panel and the interview topic it reuses), the bare facts and the confirmed fact, its three sections
// drafted by the fake model with the basis of each sworn paragraph, the export check list with no blocked row, and
// the download. No link is clicked and no row of the check list is read one by one. The Word file
// is read back: the title heading, the cause title with each side, every section heading with its drafted body, the
// verification and the advocate block. Every screen is also checked for sideways scroll at its own width. Only the
// outside world is faked (fixtures/flow.ts); the app, its store, screens, masking, numbering, export gate, builder
// and .docx writer are the real ones. Labels come from the real screens and the i18n catalogue.
// The papers are offered where VITE_READY_PAPERS names them (or VITE_NEW_PAPERS is 'on'), so the spec skips a paper
// the build does not offer. Invented names and words only. Screenshots go to PAPERS_SHOT_DIR (default /tmp/live-papers).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import {
  addParty, BARE_FACTS, expectNoHorizontalScroll, fakeWorld, NAME_A, NAME_B, openSettings, openStep, openTab,
  readDocxPart, signIn, showDrafts, wordText, type World,
} from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/live-papers';
const TITLE_EN = 'Invented live paper draft';
const TITLE_HI = 'काल्पनिक जीवित आवेदन मसौदा';
const NAME_C = 'Oren Thirsk';
const HI_A = 'ज़ोरवन क्विलफ़ेदर';
const HI_B = 'मिरेल टंडकर';
const HI_C = 'ओरेन थिर्स्क';
const HI_FACTS = `${HI_A} को ${HI_B} ने ३ मार्च २०३१ को सेवा से हटा दिया।`;
const ADVOCATE_EN = 'Invented Mira';
const ENROLMENT_EN = 'UP 0000/2020';
const COUNSEL_EN = 'Counsel for the Invented Board';
const PLACE_EN = 'Invented Town';
const SIGN_DATE = '2026-12-02';
const ADVOCATE_HI = 'काल्पनिक मीरा';
const ENROLMENT_HI = 'काल्पनिक नामांकन ४/२०२०';
const COUNSEL_HI = 'काल्पनिक पक्ष';
const PLACE_HI = 'काल्पनिक नगर';
const FILED_UNDER_EN = 'Invented provision of the Invented Act';
const FILED_UNDER_HI = 'काल्पनिक अधिनियम का काल्पनिक प्रावधान';
const MAIN_CASE_EN = 'Invented writ petition of 2026';
const MAIN_CASE_HI = 'सन् २०२६ की काल्पनिक रिट याचिका';

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('hi', key, params);

const SECTIONS = [
  { key: 'application', title: 'Application', basis: true },
  { key: 'application_prayer', title: 'Prayer', basis: false },
  { key: 'application_affidavit', title: 'Affidavit in support', basis: true },
] as const;

const SECTION_WORDS: Record<string, { en: string; hi: string }> = {
  application: { en: 'Invented application sentence.', hi: 'काल्पनिक आवेदन वाक्य।' },
  application_prayer: { en: 'Invented prayer sentence.', hi: 'काल्पनिक प्रार्थना वाक्य।' },
  application_affidavit: { en: 'Invented affidavit sentence.', hi: 'काल्पनिक शपथपत्र वाक्य।' },
};
const draftWords = (sectionId: string, lang: 'en' | 'hi'): string => SECTION_WORDS[sectionId]?.[lang] ?? '';

const sectionHi = (title: string): string =>
  hi(`sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`);

/** The exact catalogue key docQuestionName reads for one question of a document type. */
const questionKey = (id: string, key: string): string => {
  const typed = `doctype.question.${id}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};

interface SideDef {
  roleEn: 'Petitioner' | 'Respondent' | 'Person to be added';
  roleHi: string;
  nameEn: string;
  nameHi: string;
  sideEn: string;
  sideHi: string;
}
interface DateDef { labelEn: string; labelHi: string; value: string }
// A question with interviewKey is asked in the interview topic it names, never in the paper's own panel.
interface QuestionDef { key: string; labelEn: string; answer: string | boolean; interview?: string }
interface PaperDef {
  id: string;
  titleEn: string;
  parties: readonly SideDef[];
  dates: readonly DateDef[];
  questions: readonly QuestionDef[];
}

const PETITIONER: SideDef = {
  roleEn: 'Petitioner', roleHi: hi('parties.role.petitioner'), nameEn: NAME_A, nameHi: HI_A,
  sideEn: 'Petitioner', sideHi: hi('parties.role.petitioner'),
};
const RESPONDENT: SideDef = {
  roleEn: 'Respondent', roleHi: hi('parties.role.respondent'), nameEn: NAME_B, nameHi: HI_B,
  sideEn: 'Respondent', sideHi: hi('parties.role.respondent'),
};

const PAPERS: readonly PaperDef[] = [
  {
    id: 'other_party_application',
    titleEn: 'Application for impleadment',
    parties: [PETITIONER, RESPONDENT, {
      roleEn: 'Person to be added', roleHi: hi('doctype.side.other_person'), nameEn: NAME_C, nameHi: HI_C,
      sideEn: 'Person to be added', sideHi: hi('doctype.side.other_person'),
    }],
    dates: [],
    questions: [
      { key: 'filed_under', labelEn: 'Filed under (section, order or rule, and the Act)', answer: FILED_UNDER_EN },
      { key: 'main_case', labelEn: 'In which pending case is this application filed?', answer: MAIN_CASE_EN },
      { key: 'made_by_new_party', labelEn: 'Is the person to be added making this application?', answer: false },
      { key: 'added_as', labelEn: 'Is the person to be added as a petitioner or as a respondent?',
        answer: 'Invented respondent side' },
      { key: 'connection', labelEn: 'How is this person connected with the case?', answer: 'Invented neighbour' },
      { key: 'why_needed', labelEn: 'Why can the case not be decided fully without this person?',
        answer: 'Invented necessary for the relief' },
    ],
  },
  {
    id: 'interim_order_application',
    titleEn: 'Application to vacate the interim order',
    parties: [PETITIONER, RESPONDENT],
    dates: [
      { labelEn: 'Date of the interim order', labelHi: hi('doctype.date.interim_order_date'), value: '2026-11-02' },
      { labelEn: 'Date a copy of this application was given to the other side',
        labelHi: hi('doctype.date.copy_given_date'), value: '2026-11-10' },
    ],
    questions: [
      { key: 'filed_under', labelEn: 'Filed under (section, order or rule, and the Act)', answer: FILED_UNDER_EN },
      { key: 'main_case', labelEn: 'In which pending case is this application filed?', answer: MAIN_CASE_EN },
      { key: 'interim_order', labelEn: 'What does the interim order say?', answer: 'Invented order of the court' },
      { key: 'copies_received',
        labelEn: 'Were copies of the petition and its papers given to you before the order?', answer: true },
      { key: 'heard_before_order', labelEn: 'Were you heard before the order was made?', answer: false },
      { key: 'grounds_to_vacate', labelEn: 'Why should the order be vacated or changed?',
        answer: 'Invented ground for the change' },
      // The stay vacation asks its harm question in its own question panel, never in the interview topic of the
      // same name (core interviewTopics: one question has one answer place), so this one is not an interview question.
      { key: 'urgency', labelEn: 'What harm does the order cause while it stands?',
        answer: 'Invented harm the order causes' },
    ],
  },
];

const HI_ANSWERS: Record<string, Record<string, string>> = {
  other_party_application: {
    filed_under: FILED_UNDER_HI, main_case: MAIN_CASE_HI, added_as: 'काल्पनिक प्रतिवादी पक्ष',
    connection: 'काल्पनिक पड़ोसी', why_needed: 'काल्पनिक राहत के लिए आवश्यक',
  },
  interim_order_application: {
    filed_under: FILED_UNDER_HI, main_case: MAIN_CASE_HI, interim_order: 'न्यायालय का काल्पनिक अंतरिम आदेश',
    grounds_to_vacate: 'परिवर्तन का काल्पनिक आधार', urgency: 'काल्पनिक हानि जो आदेश से हो रही है',
  },
};
const HI_YES_NO: Record<string, Record<string, boolean>> = {
  other_party_application: { made_by_new_party: false },
  interim_order_application: { copies_received: true, heard_before_order: false },
};

const WIDTHS = [360, 390, 1280] as const;

const offered = (id: string): boolean => {
  const newOn = (process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() === 'on';
  const ready = (process.env.VITE_READY_PAPERS ?? '').trim().toLowerCase();
  if (newOn || ready === 'on' || ready === 'try') return true;
  return new Set(ready.split(/[\s,]+/)).has(id);
};

test.use({ deviceScaleFactor: 1 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const fits = async (page: Page, width: number, view: string): Promise<void> => {
  if (width < 1280) await expectNoHorizontalScroll(page, width, view);
};

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- shared steps, written once and reused for every paper ------------------------------------------------

const answerQuestionEn = async (page: Page, q: QuestionDef): Promise<void> => {
  if (typeof q.answer === 'boolean') {
    await page.getByRole('group', { name: q.labelEn, exact: true })
      .getByLabel(q.answer ? en('doctype.answer.yes') : en('doctype.answer.no'), { exact: true }).check();
    return;
  }
  const scoped = page.getByRole('region', { name: en('doctype.questions_heading') })
    .getByLabel(q.labelEn, { exact: true });
  const box = (await scoped.count()) > 0 ? scoped : page.getByLabel(q.labelEn, { exact: true });
  await box.fill(q.answer);
  await expect(box).toHaveValue(q.answer);
};

/** Opens one interview topic: its button under the Topics row on a laptop, the full form on a phone. */
const openInterviewEn = async (page: Page, topic: string): Promise<void> => {
  const topics = page.getByRole('navigation', { name: en('stagesix_questions.topics_label') });
  if (await topics.isVisible()) {
    await topics.getByRole('button', { name: en(`interview.topic.${topic}`), exact: true }).click();
    return;
  }
  const full = page.getByRole('button', { name: en('interview.mode.full_form'), exact: true });
  if (await full.isVisible()) await full.click();
};

const openInterviewHi = async (page: Page, topic: string): Promise<void> => {
  const topics = page.getByRole('navigation', { name: hi('stagesix_questions.topics_label') });
  if (await topics.isVisible()) {
    await topics.getByRole('button', { name: hi(`interview.topic.${topic}`), exact: true }).click();
    return;
  }
  const full = page.getByRole('button', { name: hi('interview.mode.full_form'), exact: true });
  if (await full.isVisible()) await full.click();
};

/** Fills the interview box of a question the paper asks through an interview topic. */
const answerInterview = async (page: Page, label: string, answer: string): Promise<void> => {
  const box = page.getByLabel(label, { exact: true });
  await box.fill(answer);
  await expect(box).toHaveValue(answer);
};

const downloadDocx = async (page: Page, name: string, buttonName: string): Promise<string> => {
  const button = page.getByRole('button', { name: buttonName, exact: true });
  await expect(button).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  await file.saveAs(`${SHOTS}/${name}.docx`);
  const bytes = new Uint8Array(await readFile(`${SHOTS}/${name}.docx`));
  expect(String.fromCharCode(...bytes.subarray(0, 2)), 'a zip file').toBe('PK');
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return xml ?? '';
};

interface WordPara { style: string; text: string }

const wordParagraphs = (xml: string): WordPara[] =>
  Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), (m) => {
    const para = m[0];
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(para)?.[1] ?? '';
    const text = Array.from(para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g), (t) => t[1] ?? '').join('')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    return { style, text };
  });

const headingIndex = (paras: WordPara[], heading: string): number => {
  const index = paras.findIndex((p) => p.style === 'Heading' && p.text === heading);
  expect(index, `heading paragraph printed: ${heading}`).toBeGreaterThanOrEqual(0);
  return index;
};

const sectionBody = (paras: WordPara[], heading: string): string => {
  const start = headingIndex(paras, heading);
  const next = paras.findIndex((p, i) => i > start && p.style === 'Heading');
  return paras.slice(start + 1, next < 0 ? paras.length : next).map((p) => p.text).join('\n');
};

/** The title, cause title, sections, verification and advocate block of the downloaded Word file. */
const expectPaper = (xml: string, paper: PaperDef, lang: 'en' | 'hi'): void => {
  const text = wordText(xml);
  const paras = wordParagraphs(xml);
  const titleIdx = headingIndex(paras, paper.titleEn);
  const causeParas = paras.slice(0, titleIdx);
  const cause = causeParas.map((p) => p.text).join('\n');
  expect(cause, 'the provision typed on the cause title').toContain(lang === 'en' ? FILED_UNDER_EN : FILED_UNDER_HI);
  let prev = -1;
  for (const side of paper.parties) {
    const name = lang === 'en' ? side.nameEn : side.nameHi;
    const word = lang === 'en' ? side.sideEn : side.sideHi;
    const at = causeParas.findIndex((p) => p.text.includes(name));
    expect(at, `party ${name} in the cause title`).toBeGreaterThan(prev < 0 ? -1 : prev);
    expect(causeParas[at + 1]?.text, `the side word ${word} follows ${name}`).toContain(word);
    prev = at;
  }
  const versus = causeParas.findIndex((p) => p.text === 'VERSUS');
  expect(versus, 'VERSUS between the parties').toBeGreaterThan(0);
  expect(versus).toBeLessThan(prev);
  let at = titleIdx;
  for (const section of SECTIONS) {
    const heading = lang === 'en' ? section.title : sectionHi(section.title);
    const headAt = headingIndex(paras, heading);
    expect(headAt, `the heading ${heading} after the one before it`).toBeGreaterThan(at);
    const words = SECTION_WORDS[section.key]?.[lang] ?? '';
    expect(sectionBody(paras, heading), `drafted words under ${heading}`)
      .toContain(`${lang === 'en' ? BARE_FACTS : HI_FACTS} ${words}`);
    at = headAt;
  }
  const verificationAt = headingIndex(paras, lang === 'en' ? 'VERIFICATION' : hi('sections.title.verification'));
  expect(verificationAt, 'the verification after the affidavit').toBeGreaterThan(at);
  const advocate = lang === 'en' ? ADVOCATE_EN : ADVOCATE_HI;
  const advocateAt = paras.findIndex((p) => p.text.includes(advocate));
  expect(advocateAt, 'the advocate block closes the paper').toBeGreaterThan(verificationAt);
  const block = paras.slice(advocateAt).map((p) => p.text).join('\n');
  expect(block).toContain(lang === 'en' ? ENROLMENT_EN : ENROLMENT_HI);
  expect(block).toContain(lang === 'en' ? COUNSEL_EN : COUNSEL_HI);
  expect(block).toContain(`Place: ${lang === 'en' ? PLACE_EN : PLACE_HI}`);
  // 1.58.0: a new draft (paperLayout 2) prints its dates in words, so 2026-12-02 reads as 2 December 2026; the
  // Hindi walk has Devanagari numerals on, so the day and the year are in Devanagari digits there.
  const signWords = lang === 'en' ? '2 December 2026' : `२ ${hi('facts.month.december')} २०२६`;
  expect(block).toContain(`Date: ${signWords}`);
  expect(text, 'no mask token left').not.toContain('[[');
  expect(text, 'no placeholder braces left').not.toContain('{{');
};

// ---- the English walk -------------------------------------------------------------------------------------

const walkEnglish = async (page: Page, world: World, paper: PaperDef, width: number, title: string): Promise<void> => {
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(paper.id);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await fits(page, width, 'the new draft');

  // Parties: every side the paper names, each with its role chosen; the petitioner carries the particulars the
  // affidavit opening line prints from the register.
  for (const [at, side] of paper.parties.entries()) {
    await addParty(page, side.nameEn, side.roleEn, at === 0
      ? { age: '44', parentage: 'son of Invented Elder', address: 'Invented House, Invented Town' } : undefined);
  }
  await fits(page, width, 'the parties step');

  // Court and counsel: the paper's own dates and the advocate block. The deponent is the petitioner, named in the
  // case details so the export gate reads that party's particulars for the affidavit's opening line.
  await openStep(page, 'Court and counsel');
  for (const date of paper.dates) {
    const box = page.getByLabel(date.labelEn, { exact: true });
    await box.fill(date.value);
    await expect(box).toHaveValue(date.value);
  }
  await page.getByLabel('Advocate name', { exact: true }).fill(ADVOCATE_EN);
  await page.getByLabel('Advocate enrolment', { exact: true }).fill(ENROLMENT_EN);
  await page.getByLabel('Counsel for', { exact: true }).fill(COUNSEL_EN);
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill(PLACE_EN);
  await page.getByLabel('Date', { exact: true }).fill(SIGN_DATE);
  await fits(page, width, 'the court and counsel step');

  // Every question of the paper, on its own panel (and the interview topic it reuses).
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('region', { name: en('doctype.questions_heading') })).toBeVisible();
  for (const q of paper.questions) {
    if (q.interview !== undefined) {
      await openInterviewEn(page, q.interview);
      await answerInterview(page, q.labelEn, String(q.answer));
      continue;
    }
    await answerQuestionEn(page, q);
  }
  await fits(page, width, 'the questions step');
  await page.screenshot({ path: `${SHOTS}/${paper.id}-${width}-en-questions.png`, fullPage: true });

  // The bare facts, sent to the fake model after the preview, and the extracted fact confirmed.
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
  await fits(page, width, 'the facts step');

  // Every section drafted by the fake model, each sworn paragraph given its basis.
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const section of SECTIONS) {
    const before = modelCalls(world, 'draft_section');
    const card = page.getByRole('region', { name: section.title, exact: true });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${section.key}"`))).toBe(true);
    if (section.basis) {
      const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
      await expect(bases.first()).toBeVisible({ timeout: 10_000 });
      for (const select of await bases.all()) {
        await select.selectOption({ label: en('sections.basis.records') });
        await expect(select).toHaveValue('records');
      }
    }
    // 1.58.0: an unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: en('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: en('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
  await fits(page, width, 'the sections');
  await page.screenshot({ path: `${SHOTS}/${paper.id}-${width}-en-sections.png`, fullPage: true });

  // The checks pass and the Word file is downloaded.
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  await fits(page, width, 'the check and download screen');
  // 1.58.0: the verdict is Ready with every section approved; the passed checks are folded and only a warning or a
  // stop has a row in the Export checks list.
  const verdict = page.getByRole('region', { name: en('export_panel.checks_heading') });
  await expect(verdict).toContainText(en('polish_q2.verdict.ready'));
  const checks = verdict.getByRole('list', { name: 'Export checks' });
  if ((await checks.count()) > 0) await expect(checks).not.toContainText('Blocked');
  await page.screenshot({ path: `${SHOTS}/${paper.id}-${width}-en-export.png`, fullPage: true });
  const xml = await downloadDocx(page, `${paper.id}-${width}-en`, en('stagesix_check.download_button'));
  expectPaper(xml, paper, 'en');
  expect(world.escaped, 'no real network').toEqual([]);
};

// ---- the Hindi walk ---------------------------------------------------------------------------------------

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

const addPartyHi = async (page: Page, name: string, roleLabel: string, particulars?: boolean): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.parties'));
  await page.getByRole('button', { name: hi('parties.register.add') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(hi('stagesix_parties.choose_role')).last().selectOption({ label: roleLabel });
  await page.getByLabel(hi('parties.register.name'), { exact: true }).last().fill(name);
  if (particulars === true) {
    // Age, parentage and address sit in the sheet's closed fold (hi('stagesix_parties.address_details')).
    const fold = dialog.getByRole('button', { name: hi('stagesix_parties.address_details') });
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await page.getByLabel(hi('parties.register.age'), { exact: true }).last().fill('४४');
    await page.getByLabel(hi('parties.register.parentage'), { exact: true }).last().fill('काल्पनिक बड़े का पुत्र');
    await page.getByLabel(hi('parties.register.address'), { exact: true }).last().fill('काल्पनिक गृह, काल्पनिक नगर');
  }
  await dialog.getByRole('button', { name: hi('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();
};

const walkHindi = async (page: Page, world: World, paper: PaperDef, width: number, title: string): Promise<void> => {
  await switchToHindi(page);
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  // The English draft is still open, so the drafts view offers "+ New draft" first; it opens the form.
  const fresh = page.getByRole('button', { name: hi('design_a.new_draft'), exact: true });
  if (await fresh.isVisible()) await fresh.click();
  await page.getByRole('textbox', { name: hi('polish_due_drafts.form.case_title') }).fill(title);
  await page.getByRole('radio', { name: hi('stagesix_home.type.other'), exact: true }).check();
  await page.getByRole('combobox', { name: hi('doctype.label'), exact: true }).selectOption(paper.id);
  await page.getByRole('button', { name: hi('polish_due_drafts.form.more_choices') }).click();
  const language = page.getByRole('radio', { name: hi('settings.lang.hi'), exact: true });
  await language.check();
  await expect(language).toBeChecked();
  await page.getByRole('button', { name: hi('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('tab', { name: hi('workspace.tab.entry'), exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: new RegExp(`^${hi('stagesix_brief.step.overview')}`) }).first())
    .toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(`${hi(`doctype.title.${paper.id}`)} · Allahabad High Court`, { exact: true }))
    .toBeVisible();
  await fits(page, width, 'the new Hindi draft');

  for (const [at, side] of paper.parties.entries()) await addPartyHi(page, side.nameHi, side.roleHi, at === 0);
  await fits(page, width, 'the Hindi parties step');

  await openStepHi(page, hi('stagesix_brief.step.court'));
  for (const date of paper.dates) {
    const box = page.getByLabel(date.labelHi, { exact: true });
    await box.fill(date.value);
    await expect(box).toHaveValue(date.value);
  }
  await page.getByLabel(hi('parties.case.advocate_name'), { exact: true }).fill(ADVOCATE_HI);
  await page.getByLabel(hi('parties.case.advocate_enrolment'), { exact: true }).fill(ENROLMENT_HI);
  await page.getByLabel(hi('parties.case.counsel_for'), { exact: true }).fill(COUNSEL_HI);
  await page.getByLabel(hi('parties.case.deponent'), { exact: true }).fill(HI_A);
  await page.getByLabel(hi('parties.case.place'), { exact: true }).fill(PLACE_HI);
  await page.getByLabel(hi('parties.case.date'), { exact: true }).fill(SIGN_DATE);
  await fits(page, width, 'the Hindi court and counsel step');

  await openStepHi(page, hi('stagesix_brief.step.questions'));
  const panel = page.getByRole('region', { name: hi('doctype.questions_heading') });
  await expect(panel).toBeVisible();
  const answers = HI_ANSWERS[paper.id] ?? {};
  for (const q of paper.questions) {
    const label = hi(questionKey(paper.id, q.key));
    if (q.interview !== undefined) {
      // The paper asks this one in its interview topic, not in its own panel.
      await openInterviewHi(page, q.interview);
      await answerInterview(page, label, answers[q.key] ?? '');
      continue;
    }
    await expect(panel.getByText(label, { exact: true }).first(), `question ${q.key} in Hindi`).toBeVisible();
    if (typeof q.answer === 'boolean') continue;
    const box = panel.getByLabel(label, { exact: true });
    await box.fill(answers[q.key] ?? '');
    await expect(box).toHaveValue(answers[q.key] ?? '');
  }
  for (const [key, yes] of Object.entries(HI_YES_NO[paper.id] ?? {})) {
    const label = hi(questionKey(paper.id, key));
    await page.getByRole('group', { name: label, exact: true })
      .getByLabel(yes ? hi('doctype.answer.yes') : hi('doctype.answer.no'), { exact: true }).check();
  }
  await fits(page, width, 'the Hindi questions step');
  await page.screenshot({ path: `${SHOTS}/${paper.id}-${width}-hi-questions.png`, fullPage: true });

  await openStepHi(page, hi('stagesix_brief.step.order'));
  await page.getByLabel(hi('facts.bare_facts')).fill(HI_FACTS);
  await page.getByRole('button', { name: hi('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: hi('polish_q5.sheet_title') })).toBeVisible();
  await sheet.getByRole('button', { name: hi('masking.confirm') }).first().click();
  await expect(sheet).toBeHidden();
  await openTabHi(page, 'entry');
  await openStepHi(page, hi('polish_entry.step.facts'));
  const facts = page.getByRole('list', { name: hi('facts.heading') });
  const confirmButton = facts.getByRole('button', {
    name: new RegExp(`^(${escapeRe(hi('facts.confirm'))}|${escapeRe(hi('stagesix_brief.confirm_this_fact'))})$`),
  });
  await expect(confirmButton.first()).toBeVisible();
  while ((await confirmButton.count()) > 0) await confirmButton.first().click();
  await expect(facts.getByText(hi('facts.confirmed'), { exact: true }).first()).toBeVisible();
  await fits(page, width, 'the Hindi facts step');

  await openTabHi(page, 'sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  for (const section of SECTIONS) {
    const heading = sectionHi(section.title);
    const card = page.getByRole('region', { name: heading, exact: true });
    await expect(card).toBeVisible();
    const before = modelCalls(world, 'draft_section');
    await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${heading}`, exact: true }).click();
    const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: hi('sections.preview.confirm') }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${section.key}"`))).toBe(true);
    if (section.basis) {
      const bases = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
      await expect(bases.first()).toBeVisible({ timeout: 10_000 });
      for (const one of await bases.all()) {
        await one.selectOption('records');
        await expect(one).toHaveValue('records');
      }
    }
    // 1.58.0: an unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: hi('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: hi('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }
  await fits(page, width, 'the Hindi sections');
  await openTabHi(page, 'export');
  await fits(page, width, 'the Hindi check and download screen');
  // 1.58.0: the verdict is Ready with every section approved; the passed checks are folded and only a warning or a
  // stop has a row in the Export checks list.
  const verdict = page.getByRole('region', { name: hi('export_panel.checks_heading') });
  await expect(verdict).toContainText(hi('polish_q2.verdict.ready'));
  const checks = verdict.getByRole('list', { name: hi('export_panel.checks_label') });
  if ((await checks.count()) > 0) await expect(checks).not.toContainText(hi('export_panel.status.block'));
  await page.screenshot({ path: `${SHOTS}/${paper.id}-${width}-hi-export.png`, fullPage: true });
  const xml = await downloadDocx(page, `${paper.id}-${width}-hi`, hi('stagesix_check.download_button'));
  expectPaper(xml, paper, 'hi');
  expect(wordText(xml), 'the Hindi file keeps the English title until a translator confirms Hindi').toContain(paper.titleEn);
  expect(world.escaped, 'no real network').toEqual([]);
};

test.describe('the two papers live for everyone in 1.56.0', () => {
  for (const paper of PAPERS) {
    for (const width of WIDTHS) {
      test(`${paper.id} walks at ${width} px in English and in Hindi`, async ({ page }) => {
        test.skip(!offered(paper.id), `${paper.id} is not offered by this build`);
        test.setTimeout(300_000);
        await page.setViewportSize({ width, height: width < 1280 ? 844 : 1800 });
        await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
        const world = await fakeWorld(page, { draftWords });
        await walkEnglish(page, world, paper, width, `${TITLE_EN} ${paper.id} ${width}`);
        await walkHindi(page, world, paper, width, `${TITLE_HI} ${width}`);
      });
    }
  }
});
