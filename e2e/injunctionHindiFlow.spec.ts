// End-to-end: an injunction application in Hindi, from a new Hindi draft to its downloaded Word file.
// Only the outside world is faked (fixtures/flow.ts); the app, its store, document type definition, screens, export
// gate and .docx writer are the real ones. Expected words come from the i18n catalogue by key, never retyped.
//
// Run it on port 4414:   ARZI_WEB_PORT=4414 npx playwright test e2e/injunctionHindiFlow.spec.ts --workers=1 --trace off
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import { APPLICATION_DEFINITIONS, INJUNCTION_FILED_UNDER_DEFAULT } from '../packages/core/src/doctypes/applications';
import { fakeWorld, openSettings, readDocxPart, signIn, wordText, type World } from './fixtures/flow';

const DOCTYPE = 'injunction_application';
const TITLE = 'काल्पनिक निषेधाज्ञा आवेदन';
const NAME_A = 'ज़ोरवन क्विलफ़ेदर';
const NAME_B = 'मिरेल टंडकर';
const HINDI_FACTS = `${NAME_A} को ${NAME_B} ने ३ मार्च २०३१ को सेवा से हटा दिया।`;
const COURT_LINE = 'मेरिडियनपुर सिविल न्यायालय, वरिष्ठ प्रभाग';
const SUIT_NUMBER = 'मूल वाद संख्या १७ सन् २०३१';

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('hi', key, params);
const en = (key: string): string => translate('en', key);

/** The exact catalogue key docQuestionName reads for one question of this document type. */
const questionKey = (key: string): string => {
  const typed = `doctype.question.${DOCTYPE}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};
const questionHi = (key: string): string => hi(questionKey(key));

const sectionKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
const sectionHi = (title: string): string => hi(sectionKey(title));

const INJUNCTION = APPLICATION_DEFINITIONS.find((definition) => definition.id === DOCTYPE);
if (INJUNCTION === undefined) throw new Error('the injunction definition is absent');

const SECTIONS: readonly { key: string; title: string; basis: boolean }[] = [
  { key: 'brief_facts', title: 'Brief facts', basis: true },
  { key: 'prima_facie_case', title: 'Prima facie case', basis: true },
  { key: 'balance_of_convenience', title: 'Balance of convenience', basis: true },
  { key: 'irreparable_injury', title: 'Irreparable injury', basis: true },
  { key: 'injunction_prayer', title: 'Prayer', basis: false },
  { key: 'application_affidavit', title: 'Affidavit in support', basis: true },
];

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const tabHi = (which: 'entry' | 'sections' | 'authorities' | 'export'): string =>
  hi(`workspace.tab.${which === 'entry' ? 'entry' : which === 'sections' ? 'sections' : which === 'authorities' ? 'authorities' : 'export'}`);

/** Switches the app's screen language to Hindi and the next-draft language to Hindi with Devanagari numerals. */
const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  // The interface choice is the first radiogroup on Settings; the draft language the second.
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

/** Creates and opens an injunction draft in the Hindi screen and Hindi draft language. */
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
  await expect(page.locator('.draft-header__main').getByText(`${hi(`doctype.title.${DOCTYPE}`)} · Allahabad High Court`, { exact: true })).toBeVisible();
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
  const name = tabHi(which);
  await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

const questionsPanel = (page: Page) => page.getByRole('region', { name: hi('doctype.questions_heading') });

/** Opens Brief > Questions about the case and returns the document-type questions panel. */
const openQuestionsHi = async (page: Page) => {
  await openTabHi(page, 'entry');
  await openStepHi(page, hi('stagesix_brief.step.questions'));
  const panel = questionsPanel(page);
  await expect(panel).toBeVisible();
  return panel;
};

const answerQuestionsHi = async (
  page: Page,
  values: {
    court?: string; suitNumber?: string; filedUnder?: string; subjectMatter?: string; actRestrained?: string;
  },
): Promise<void> => {
  const panel = await openQuestionsHi(page);
  if (values.court !== undefined) {
    // A court that is not in the list is typed in its own line, and prints as typed.
    await panel.getByLabel(questionHi('court'), { exact: true }).selectOption('__other__');
    const court = panel.getByLabel(translate('hi', 'doctype.court.other'), { exact: true });
    await court.fill(values.court);
    await expect(court).toHaveValue(values.court);
  }
  if (values.suitNumber !== undefined) {
    const suit = panel.getByLabel(questionHi('suit_number'), { exact: true });
    await suit.fill(values.suitNumber);
    await expect(suit).toHaveValue(values.suitNumber);
  }
  if (values.subjectMatter !== undefined) {
    const subject = panel.getByLabel(questionHi('subject_matter'), { exact: true });
    await subject.fill(values.subjectMatter);
    await expect(subject).toHaveValue(values.subjectMatter);
  }
  if (values.actRestrained !== undefined) {
    const act = panel.getByLabel(questionHi('act_restrained'), { exact: true });
    await act.fill(values.actRestrained);
    await expect(act).toHaveValue(values.actRestrained);
  }
  if (values.filedUnder !== undefined) {
    const filed = panel.getByLabel(questionHi('filed_under'), { exact: true });
    await filed.fill(values.filedUnder);
    await expect(filed).toHaveValue(values.filedUnder);
  }
};

const addPartyHi = async (page: Page, name: string, role: 'petitioner' | 'respondent',
  particulars?: { age: string; parentage: string; address: string }): Promise<void> => {
  await openStepHi(page, hi('stagesix_brief.step.parties'));
  await page.getByRole('button', { name: hi('parties.register.add') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(hi('stagesix_parties.choose_role')).last()
    .selectOption(role);
  await page.getByLabel(hi('parties.register.name'), { exact: true }).last().fill(name);
  if (particulars !== undefined) {
    const more = dialog.getByRole('button', { name: hi('stagesix_parties.address_details') });
    if (await more.getAttribute('aria-expanded') === 'false') await more.click();
    await dialog.getByLabel(hi('parties.register.age'), { exact: true }).fill(particulars.age);
    await dialog.getByLabel(hi('parties.register.parentage'), { exact: true }).fill(particulars.parentage);
    await dialog.getByLabel(hi('parties.register.address'), { exact: true }).fill(particulars.address);
  }
  await dialog.getByRole('button', { name: hi('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();
};

const enterPartiesAndFactsHi = async (page: Page, world: World): Promise<void> => {
  await addPartyHi(page, NAME_A, 'petitioner',
    { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addPartyHi(page, NAME_B, 'respondent');
  await openStepHi(page, hi('stagesix_brief.step.court'));
  await page.getByLabel(hi('parties.case.advocate_name'), { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel(hi('parties.case.advocate_enrolment'), { exact: true }).fill('ENR-11-11');
  await page.getByLabel(hi('parties.case.counsel_for'), { exact: true }).fill(hi('parties.role.petitioner'));
  await page.getByLabel(hi('parties.case.deponent'), { exact: true }).fill(NAME_A);
  await page.getByLabel(hi('parties.case.place'), { exact: true }).fill('Invented Qorvath');
  await page.getByLabel(hi('parties.case.date'), { exact: true }).fill('10 February 2027');
  await page.getByLabel(hi('parties.case.date'), { exact: true }).blur();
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
  while ((await confirmButton.count()) > 0) {
    await confirmButton.first().click();
  }
  await expect(facts.getByText(hi('facts.confirmed'), { exact: true }).first()).toBeVisible();
};

/** Opens the Draft stage's section cards in Hindi, leaving the paper view when it opens on paper. */
const openSectionCardsHi = async (page: Page): Promise<void> => {
  await openTabHi(page, 'sections');
  const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
};

const draftSectionHi = async (page: Page, section: { title: string; basis: boolean }): Promise<void> => {
  const title = sectionHi(section.title);
  const card = page.getByRole('region', { name: title, exact: true });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${title}`, exact: true }).click();
  const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: hi('sections.preview.confirm') }).first().click();
  await expect(card.getByRole('button', { name: hi('sections.approve'), exact: true }))
    .toBeVisible({ timeout: 10_000 });
  if (section.basis) {
    const select = card.getByRole('combobox', { name: hi('polish_paper.basis_of_verification') });
    await select.selectOption('records');
    await expect(select).toHaveValue('records');
  }
};

const draftSectionsHi = async (page: Page, sections: readonly { title: string; basis: boolean }[]): Promise<void> => {
  await openSectionCardsHi(page);
  for (const section of sections) await draftSectionHi(page, section);
};

// The one Download control, named for the paper's state: the plain Word-file button while the gate blocks, and the
// deliberate "Download anyway" (asks once) while points stand open on a released paper.
const downloadPlain = (page: Page) =>
  page.getByRole('button', { name: hi('stagesix_check.download_button'), exact: true });
const downloadAnyway = (page: Page) =>
  page.getByRole('button', { name: hi('export_panel.download_anyway'), exact: true });

const expectDownloadBlockedHi = async (page: Page) => {
  await openTabHi(page, 'export');
  await expect(downloadPlain(page)).toBeDisabled();
  await expect(downloadAnyway(page)).toHaveCount(0);
  await expect(page.getByText(hi('export_panel.download_off_blocked'))).toBeVisible();
  return page.getByRole('list', { name: hi('export_panel.checks_label') });
};

const downloadXmlHi = async (page: Page): Promise<string> => {
  await openTabHi(page, 'export');
  // The drafted sections are unapproved, so the paper still stands open: the deliberate "Download anyway".
  const download = downloadAnyway(page);
  await expect(downloadPlain(page)).toHaveCount(0);
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    await download.click();
    const ask = page.getByRole('region', { name: hi('export_panel.download_anyway_ask') });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: hi('export_panel.download_anyway_yes') }).click();
  })()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return xml ?? '';
};

const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

// English words that must not stay on a Hindi screen when the catalogue holds Hindi for them.
const EN_TO_HI: ReadonlyMap<string, string> = new Map(
  Object.entries(UI_CATALOGUE).flatMap(([, entry]) =>
    entry === undefined || entry.en === entry.hi || !/[\u0900-\u097F]/.test(entry.hi)
      ? [] : [[entry.en, entry.hi] as const]),
);

/** Visible text and read-aloud labels on the current screen that are still an English catalogue word. */
const englishLabelsLeft = async (page: Page): Promise<string[]> => {
  const shown = await page.evaluate<string[]>(`(() => {
    const out = [];
    const add = (value) => {
      const text = String(value ?? '').replace(/\\s+/g, ' ').trim();
      if (text !== '') out.push(text);
    };
    const hidden = (el) => el.closest('[hidden]') !== null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent === null || hidden(parent)) continue;
      const style = getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      add(node.textContent);
    }
    for (const el of document.querySelectorAll('[aria-label], [placeholder], [title], [alt]')) {
      if (hidden(el)) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) add(el.getAttribute(name));
    }
    return out;
  })()`);
  const left = new Set<string>();
  for (const text of shown) {
    const expected = EN_TO_HI.get(text);
    if (expected !== undefined) left.add(text);
  }
  return [...left];
};

const startHindi = async (page: Page, title: string): Promise<World> => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await switchToHindi(page);
  await createDraftHi(page, title);
  return world;
};

test('a Hindi injunction draft walks to its Word file and names every missing answer and section in Hindi', async ({ page }) => {
  test.setTimeout(180_000);
  const world = await startHindi(page, TITLE);

  // The document type name and every question the type asks are on the Hindi screen.
  const panel = await openQuestionsHi(page);
  for (const key of ['filed_under', 'court', 'suit_number', 'subject_matter', 'act_restrained',
    'ex_parte_ad_interim']) {
    await expect(panel.getByText(questionHi(key), { exact: true }).first(), `question ${key} in Hindi`).toBeVisible();
  }
  const filedUnder = panel.getByLabel(questionHi('filed_under'), { exact: true });
  await expect(filedUnder).toHaveValue(INJUNCTION_FILED_UNDER_DEFAULT);
  await expect(panel.getByRole('note').filter({ hasText: hi(`doctype.guidance.${DOCTYPE}.filed_under`) })).toBeVisible();
  await expect(panel.getByLabel(questionHi('court'), { exact: true })).toHaveValue('');
  await expect(panel.getByLabel(questionHi('suit_number'), { exact: true })).toHaveValue('');
  expect(await englishLabelsLeft(page), 'English labels left on the Hindi Questions screen').toEqual([]);

  // The two new-draft questions of 1.58 are answered first, so only Court and the suit number are in play.
  await answerQuestionsHi(page, { subjectMatter: 'काल्पनिक भूखंड सात', actRestrained: 'गली में दीवार खड़ी करना' });

  await enterPartiesAndFactsHi(page, world);

  // Every section title of the definition is on the Hindi Draft screen.
  await openSectionCardsHi(page);
  for (const title of ['Brief facts', 'Prima facie case', 'Balance of convenience', 'Irreparable injury',
    'Urgency and ex parte relief', 'Prayer', 'Affidavit in support']) {
    await expect(page.getByRole('region', { name: sectionHi(title), exact: true }), `${title} card in Hindi`).toBeVisible();
  }
  await draftSectionsHi(page, SECTIONS);
  expect(await englishLabelsLeft(page), 'English labels left on the Hindi Draft screen').toEqual([]);

  // Court and suit number empty: the download is blocked and the Hindi message names both.
  let checks = await expectDownloadBlockedHi(page);
  const requiredName = hi('export_panel.check.required_answer_missing');
  const blockedWord = hi('export_panel.status.block');
  let required = checks.getByRole('listitem').filter({ hasText: requiredName });
  await expect(required).toContainText(blockedWord);
  let missingAnswers = page.getByRole('list', { name: hi('export_panel.places.required_answer_missing') });
  await expect(missingAnswers.getByRole('listitem')).toHaveCount(2);
  await expect(missingAnswers).toContainText(questionHi('court'));
  await expect(missingAnswers).toContainText(questionHi('suit_number'));
  expect(await englishLabelsLeft(page), 'English labels left on the blocked Hindi Export screen').toEqual([]);

  // Only the court typed: the download is still blocked and only the suit number is named.
  await answerQuestionsHi(page, { court: COURT_LINE });
  checks = await expectDownloadBlockedHi(page);
  required = checks.getByRole('listitem').filter({ hasText: requiredName });
  await expect(required).toContainText(blockedWord);
  missingAnswers = page.getByRole('list', { name: hi('export_panel.places.required_answer_missing') });
  await expect(missingAnswers.getByRole('listitem')).toHaveCount(1);
  await expect(missingAnswers).toContainText(questionHi('suit_number'));
  await expect(missingAnswers).not.toContainText(questionHi('court'));

  // With the suit number typed too, the file is written and opened as its XML.
  await answerQuestionsHi(page, { suitNumber: SUIT_NUMBER });
  const xml = await downloadXmlHi(page);
  const text = wordText(xml);
  expect(text, 'the typed court line is unchanged').toContain(COURT_LINE);
  expect(text, 'the typed suit number is unchanged').toContain(SUIT_NUMBER);
  expect(text.indexOf(COURT_LINE)).toBeLessThan(text.indexOf(SUIT_NUMBER));
  expect(text, 'the provision is printed once').toContain(INJUNCTION_FILED_UNDER_DEFAULT);
  expect(occurrences(text, INJUNCTION_FILED_UNDER_DEFAULT)).toBe(1);
  expect(text, 'no High Court heading in English').not.toMatch(/HIGH\s*COURT/i);
  expect(text, 'no High Court heading in Hindi').not.toMatch(/उच्च\s*न्यायालय|हाई\s*कोर्ट/);
  expect(text, 'no mask token left').not.toMatch(/\[\[PARTY_\d+\]\]|\[\[|\]\]/);
  expect(text, 'no placeholder braces left').not.toContain('{{');
  expect(text, 'no closing placeholder braces left').not.toContain('}}');
  // The draft chose Devanagari numerals, so every drafted paragraph number is in Devanagari digits, with the
  // full stop the injunction definition's own numbering gives a new draft.
  const devanagariParagraph = new RegExp(`[०-९]{1,3}\\.\\s+${escapeRe(HINDI_FACTS)}`, 'g');
  expect((text.match(devanagariParagraph) ?? []).length, 'every drafted paragraph is numbered in Devanagari')
    .toBe(SECTIONS.length);
  expect(text, 'no paragraph number in Latin digits before the drafted text')
    .not.toMatch(new RegExp(`[0-9]{1,3}\\.\\s+${escapeRe(HINDI_FACTS)}`));

  // Clearing Filed under blocks the download again, with the Hindi check naming it.
  await answerQuestionsHi(page, { filedUnder: '' });
  checks = await expectDownloadBlockedHi(page);
  await expect(checks.getByRole('listitem').filter({ hasText: hi('export_panel.check.filed_under_missing') }))
    .toContainText(blockedWord);
  await expect(checks.getByText(blockedWord, { exact: true })).toHaveCount(1);
  expect(await englishLabelsLeft(page), 'English labels left on the Hindi Filed under block').toEqual([]);

  // The Hindi draft's printed headings and labels come from the code's Hindi strings, with no English headings left.
  const headings = ['Brief facts', 'Prima facie case', 'Balance of convenience', 'Irreparable injury',
    'Prayer', 'Affidavit in support', 'Verification'];
  const expectedHindi = [
    ...headings.map((title) => sectionHi(title)),
    hi(`doctype.print_title.${DOCTYPE}`),
    hi('parties.side.plaintiff'),
    hi('parties.side.defendant'),
    hi('parties.role.deponent'),
  ];
  const englishForbidden = [
    ...headings.flatMap((title) => {
      const key = sectionKey(title);
      const english = en(key);
      return english !== hi(key) && /[\u0900-\u097F]/.test(hi(key)) ? [english] : [];
    }),
    en('parties.role.deponent'),
  ].filter((word) => word !== '');
  // Exact English left in a Hindi injunction Word file: template lines only; the printed title and the suit side
  // words now come from the Hindi catalogue (commit c39a3a0e "Suit papers: sides, court heading and Hindi words").
  const STILL_ENGLISH = [
    'VERSUS',
    'UNDER',
    'Place:',
    'Date:',
    'I, the deponent above named, do hereby verify',
    'the deponent, do hereby solemnly affirm and state as under:',
  ];
  const missingHindi = expectedHindi.filter((label) => !text.includes(label));
  // The exact English phrases still printed are left out before looking for English labels that should be gone.
  const withoutStillEnglish = STILL_ENGLISH.reduce((shown, phrase) => shown.split(phrase).join(' '), text);
  const englishLeftInFile = [...new Set(englishForbidden)].filter((label) =>
    new RegExp(`\\b${escapeRe(label)}\\b`, 'i').test(withoutStillEnglish));
  const missingStillEnglish = STILL_ENGLISH.filter((label) => !text.includes(label));

  expect(world.escaped, 'no real network').toEqual([]);
  expect({ missingHindi, englishLeftInFile, missingStillEnglish },
    'Hindi headings and labels in word/document.xml, with the exact English still printed')
    .toEqual({ missingHindi: [], englishLeftInFile: [], missingStillEnglish: [] });
});

for (const condition of [
  { key: 'prima_facie_case', title: 'Prima facie case' },
  { key: 'balance_of_convenience', title: 'Balance of convenience' },
  { key: 'irreparable_injury', title: 'Irreparable injury' },
] as const) {
  test(`the Hindi screen blocks and names ${condition.title} when that condition alone is empty`, async ({ page }) => {
    test.setTimeout(150_000);
    const world = await startHindi(page, `काल्पनिक अपूर्ण ${condition.key}`);
    await enterPartiesAndFactsHi(page, world);
    await draftSectionsHi(page, SECTIONS.filter((section) => section.title !== condition.title));
    await answerQuestionsHi(page, {
      court: COURT_LINE, suitNumber: SUIT_NUMBER,
      subjectMatter: 'काल्पनिक भूखंड सात', actRestrained: 'गली में दीवार खड़ी करना',
    });

    const checks = await expectDownloadBlockedHi(page);
    const row = checks.getByRole('listitem').filter({ hasText: hi('export_panel.check.sections_missing') });
    await expect(row).toContainText(hi('export_panel.status.block'));
    const places = page.getByRole('list', { name: hi('export_panel.places.sections_missing') });
    await expect(places.getByRole('listitem')).toHaveCount(1);
    await expect(places).toContainText(sectionHi(condition.title));
    await expect(checks.getByText(hi('export_panel.status.block'), { exact: true })).toHaveCount(1);
    expect(await englishLabelsLeft(page), 'English labels left on the missing section message').toEqual([]);
    expect(world.escaped, 'no real network').toEqual([]);
  });
}

test('the Hindi send preview shows the question box labels while the request keeps the English labels', async ({ page }) => {
  test.setTimeout(150_000);
  const world = await startHindi(page, 'काल्पनिक हिंदी पूर्वावलोकन');
  await enterPartiesAndFactsHi(page, world);
  await answerQuestionsHi(page, { court: COURT_LINE, suitNumber: SUIT_NUMBER });
  await openSectionCardsHi(page);
  const card = page.getByRole('region', { name: sectionHi('Brief facts'), exact: true });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: `${hi('stagesix_paper.draft_section')} ${sectionHi('Brief facts')}`, exact: true })
    .click();
  const preview = page.getByRole('region', { name: hi('sections.preview.heading') });
  await expect(preview).toBeVisible();
  const shown = await preview.innerText();
  expect({
    typeLineShown: shown.includes(`${hi('doctype.label')}: ${hi(`doctype.title.${DOCTYPE}`)}`),
    rawIdShown: shown.includes(DOCTYPE),
  }, 'the send preview names the document type in Hindi, not its raw id').toEqual({
    typeLineShown: true, rawIdShown: false,
  });
  const lines = shown.split('\n').map((line) => line.replace(/·$/, '').trim());
  const answerFor = (label: string): string => {
    const line = lines.find((one) => one.startsWith(`${label} — `));
    expect(line, `preview line for ${label}`).toBeDefined();
    return (line ?? '').slice(`${label} — `.length);
  };
  const filed = answerFor(questionHi('filed_under'));
  const court = answerFor(questionHi('court'));
  const suit = answerFor(questionHi('suit_number'));
  expect(filed, 'filed under answer').toBe(INJUNCTION_FILED_UNDER_DEFAULT);
  expect(shown, 'no English Filed under label').not.toContain('Filed under (section, order or rule, and the Act)');
  // The readable preview names a hidden name in words (commit e053af9d); the request carries its [[PARTYn]] code.
  expect(shown, 'no raw mask code in the readable preview').not.toContain('[[PARTY_');
  const readableHidden = hi('masking.hidden_not_in_parties', { n: '__N__' });
  const readableMaskPattern = new RegExp(escapeRe(readableHidden).replace('__N__', '(\\d+)'), 'g');
  const maskCodes = (text: string): string => text.replace(readableMaskPattern, '[[PARTY_$1]]');
  const tick = preview.getByRole('checkbox');
  if (await tick.count() > 0) await tick.first().check();
  await preview.getByRole('button', { name: hi('sections.preview.confirm') }).first().click();
  await expect.poll(() => world.sent.filter((sent) => sent.path === '/v1/model'
    && sent.body.includes('"task":"draft_section"')).length).toBe(1);
  const sent = world.sent.filter((entry) => entry.path === '/v1/model'
    && entry.body.includes('"task":"draft_section"'));
  const body = JSON.parse(sent[0]?.body ?? '{}') as {
    matter?: { answers?: { question: string; answer: string }[] };
  };
  const answers = body.matter?.answers ?? [];
  expect(answers).toContainEqual({
    question: 'Filed under (section, order or rule, and the Act)', answer: filed,
  });
  expect(answers).toContainEqual({ question: 'Court', answer: maskCodes(court) });
  expect(answers).toContainEqual({ question: 'Suit number and date of filing', answer: maskCodes(suit) });
  expect(world.escaped, 'no real network').toEqual([]);
});
