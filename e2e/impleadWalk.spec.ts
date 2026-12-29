// Walk of the impleadment application (doc type other_party_application) from a new draft to the downloaded Word file:
// at 1366 and 390 px, in English and in Hindi, with an invented case. Only the outside world is faked
// (fixtures/flow.ts); the app, its store, document type definition, screens, export gate and .docx writer are real.
// The downloaded file is opened as its word/document.xml (unzip -p). Invented names, sentences and data only.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate, UI_CATALOGUE } from '../packages/core/src/i18n';
import { IMPLEADMENT_FILED_UNDER_DEFAULT } from '../packages/core/src/doctypes/caseApplications';
import { fakeWorld, openSettings, signIn, wordText, type World } from './fixtures/flow';

const DOCTYPE = 'other_party_application';
const SECTIONS = ['Application', 'Prayer', 'Affidavit in support'] as const;
const BASIS_EXEMPT = new Set(['Prayer']);

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('hi', key, params);

const questionKey = (key: string): string => {
  const typed = `doctype.question.${DOCTYPE}.${key}`;
  return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
};
const questionText = (lang: 'en' | 'hi', key: string): string =>
  translate(lang, questionKey(key));
const sectionKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

interface Walk {
  lang: 'en' | 'hi';
  width: number;
  height: number;
  title: string;
  nameA: string;
  nameB: string;
  nameC: string;
  facts: string;
  rule: string;
  mainCase: string;
  addedAs: string;
  connection: string;
  whyNeeded: string;
}

const EN_WALK: Omit<Walk, 'width' | 'height'> = {
  lang: 'en',
  title: 'Invented impleadment walk',
  nameA: 'Zorvan Quillfeather',
  nameB: 'Mirel Tandakar',
  nameC: 'Kestrel Ambrewood',
  facts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar on 3 March 2026 and Kestrel Ambrewood holds the disputed ledger.',
  rule: 'Order I Rule 10 of the Code of Civil Procedure, 1908',
  mainCase: 'Invented Writ Petition No. 12 of 2030',
  addedAs: 'respondent',
  connection: 'Invented connection with the disputed ledger',
  whyNeeded: 'Invented reason the case cannot be decided without this person',
};

const HI_WALK: Omit<Walk, 'width' | 'height'> = {
  lang: 'hi',
  title: 'काल्पनिक पक्षकार आवेदन',
  nameA: 'ज़ोरवन क्विलफ़ेदर',
  nameB: 'मिरेल टंडकर',
  nameC: 'केस्ट्रेल एम्बरवुड',
  facts: 'ज़ोरवन क्विलफ़ेदर को मिरेल टंडकर ने ३ मार्च २०३१ को सेवा से हटा दिया और केस्ट्रेल एम्बरवुड के पास विवादित बहीखाता है।',
  rule: 'सिविल प्रक्रिया संहिता, १९०८ का आदेश १ नियम १०',
  mainCase: 'काल्पनिक रिट याचिका संख्या १२ सन् २०३१',
  addedAs: 'प्रतिवादी',
  connection: 'विवादित बहीखाते से काल्पनिक संबंध',
  whyNeeded: 'इस व्यक्ति के बिना मामले का निर्णय न होने का काल्पनिक कारण',
};

const WALKS: readonly Walk[] = [
  { ...EN_WALK, width: 1366, height: 768 },
  { ...EN_WALK, width: 390, height: 844 },
  { ...HI_WALK, width: 1366, height: 768 },
  { ...HI_WALK, width: 390, height: 844 },
];

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const expectNoSideScroll = async (page: Page, width: number, view: string): Promise<void> => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(width);
};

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
};

const showDraftsIn = async (page: Page, lang: 'en' | 'hi'): Promise<void> => {
  const menu = page.getByRole('button', { name: translate(lang, 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: translate(lang, 'workspace.nav.main') })
    .getByRole('button', { name: translate(lang, 'nav.drafts'), exact: true }).click();
};

const createDraft = async (page: Page, walk: Walk): Promise<World> => {
  await page.setViewportSize({ width: walk.width, height: walk.height });
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  if (walk.lang === 'hi') await switchToHindi(page);
  const t = (key: string): string => translate(walk.lang, key);
  await showDraftsIn(page, walk.lang);
  await page.getByRole('textbox', { name: t('polish_due_drafts.form.case_title') }).fill(walk.title);
  await page.getByRole('radio', { name: t('stagesix_home.type.other'), exact: true }).check();
  await page.getByRole('combobox', { name: t('doctype.label'), exact: true }).selectOption(DOCTYPE);
  if (walk.lang === 'hi') {
    await page.getByRole('button', { name: t('polish_due_drafts.form.more_choices') }).click();
    const language = page.getByRole('radio', { name: t('settings.lang.hi'), exact: true });
    await language.check();
    await expect(language).toBeChecked();
  }
  await page.getByRole('button', { name: t('stagesix_home.form.create'), exact: true }).click();
  await expect(page.getByRole('tab', { name: t('workspace.tab.entry'), exact: true })).toHaveAttribute('aria-selected', 'true');
  return world;
};

const openStepIn = async (page: Page, lang: 'en' | 'hi', name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${escapeRe(name)}`);
  const rail = page.getByRole('navigation', { name: translate(lang, 'stagesix_brief.rail_label') });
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

const openTabIn = async (page: Page, lang: 'en' | 'hi', which: 'entry' | 'sections' | 'export'): Promise<void> => {
  const key = which === 'entry' ? 'workspace.tab.entry' : which === 'sections' ? 'workspace.tab.sections' : 'workspace.tab.export';
  const name = translate(lang, key);
  await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

const addPartyIn = async (page: Page, walk: Walk, name: string, roleKey: string): Promise<void> => {
  const t = (key: string): string => translate(walk.lang, key);
  await openStepIn(page, walk.lang, t('stagesix_brief.step.parties'));
  await page.getByRole('button', { name: t('parties.register.add'), exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(t('stagesix_parties.choose_role')).last()
    .selectOption({ label: t(roleKey) });
  await page.getByLabel(t('parties.register.name'), { exact: true }).last().fill(name);
  await dialog.getByRole('button', { name: t('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();
};

const fillQuestions = async (page: Page, walk: Walk, rule: string): Promise<void> => {
  const t = (key: string): string => translate(walk.lang, key);
  await openTabIn(page, walk.lang, 'entry');
  await openStepIn(page, walk.lang, t('stagesix_brief.step.questions'));
  const panel = page.getByRole('region', { name: t('doctype.questions_heading') });
  await expect(panel).toBeVisible();
  const q = (key: string): string => questionText(walk.lang, key);
  const filed = panel.getByLabel(q('filed_under'), { exact: true });
  if (rule === '') {
    // The pre-filled suggestion carries a blank rule number and is not an answer.
    await expect(filed).toHaveValue(IMPLEADMENT_FILED_UNDER_DEFAULT);
  } else {
    await filed.fill(rule);
    await expect(filed).toHaveValue(rule);
  }
  const main = panel.getByLabel(q('main_case'), { exact: true });
  await main.fill(walk.mainCase);
  await expect(main).toHaveValue(walk.mainCase);
  const added = panel.getByLabel(q('added_as'), { exact: true });
  await added.fill(walk.addedAs);
  await expect(added).toHaveValue(walk.addedAs);
  const connection = panel.getByLabel(q('connection'), { exact: true });
  await connection.fill(walk.connection);
  await expect(connection).toHaveValue(walk.connection);
  const why = panel.getByLabel(q('why_needed'), { exact: true });
  await why.fill(walk.whyNeeded);
  await expect(why).toHaveValue(walk.whyNeeded);
  await panel.getByRole('group', { name: q('made_by_new_party'), exact: true })
    .getByLabel(t('doctype.answer.no'), { exact: true }).check();
};

const enterFacts = async (page: Page, walk: Walk, world: World): Promise<void> => {
  const t = (key: string): string => translate(walk.lang, key);
  await openTabIn(page, walk.lang, 'entry');
  await openStepIn(page, walk.lang, t('stagesix_brief.step.order'));
  await page.getByLabel(t('facts.bare_facts')).fill(walk.facts);
  await page.getByRole('button', { name: t('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: t('polish_q5.sheet_title') })).toBeVisible();
  await sheet.getByRole('button', { name: t('masking.confirm') }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTabIn(page, walk.lang, 'entry');
  await openStepIn(page, walk.lang, t('polish_entry.step.facts'));
  const facts = page.getByRole('list', { name: t('facts.heading') });
  const confirmButton = facts.getByRole('button', {
    name: new RegExp(`^(${escapeRe(t('facts.confirm'))}|${escapeRe(t('stagesix_brief.confirm_this_fact'))})$`),
  });
  await expect(confirmButton.first()).toBeVisible();
  while ((await confirmButton.count()) > 0) await confirmButton.first().click();
  await expect(facts.getByText(t('facts.confirmed'), { exact: true }).first()).toBeVisible();
};

const draftSections = async (page: Page, walk: Walk): Promise<void> => {
  const t = (key: string): string => translate(walk.lang, key);
  await openTabIn(page, walk.lang, 'sections');
  const edit = page.getByRole('button', { name: t('stagesix_paper.view_edit') });
  if (await edit.isVisible()) await edit.click();
  for (const title of SECTIONS) {
    const titleText = translate(walk.lang, sectionKey(title));
    const card = page.getByRole('region', { name: titleText, exact: true });
    await expect(card, `section card ${title}`).toBeVisible();
    await card.getByRole('button', { name: `${t('stagesix_paper.draft_section')} ${titleText}`, exact: true }).click();
    const preview = page.getByRole('region', { name: t('sections.preview.heading') });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: t('sections.preview.confirm') }).click();
    await expect(card.getByRole('button', { name: t('sections.approve'), exact: true }))
      .toBeVisible({ timeout: 10_000 });
    const bases = card.getByLabel(t('polish_paper.basis_of_verification'), { exact: true });
    if (BASIS_EXEMPT.has(title)) {
      await expect(bases).toHaveCount(0);
    } else {
      await expect(bases.first()).toBeVisible();
      for (const select of await bases.all()) await select.selectOption({ label: t('sections.basis.records') });
    }
  }
};

const downloadXml = async (page: Page, walk: Walk): Promise<string> => {
  const t = (key: string): string => translate(walk.lang, key);
  await openTabIn(page, walk.lang, 'export');
  const download = page.getByRole('button', { name: t('stagesix_check.download_button'), exact: true });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const path = await file.path();
  await readFile(path);
  const xml = execFileSync('unzip', ['-p', path, 'word/document.xml'], { encoding: 'utf8' });
  expect(xml).toContain('<w:document');
  return xml;
};

test.use({ deviceScaleFactor: 1 });
test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.skip((process.env.VITE_CASE_REGISTER ?? '').trim().toLowerCase() !== 'on', 'the case register is switched off in this build');
test.skip((process.env.VITE_CHEQUE_DATES ?? '').trim().toLowerCase() !== 'on', 'the cheque dates switch is off in this build');

for (const walk of WALKS) {
  test(`impleadment walk ${walk.lang} at ${walk.width}px: new draft to Word file`, async ({ page }) => {
    test.setTimeout(240_000);
    const world = await createDraft(page, walk);
    const t = (key: string): string => translate(walk.lang, key);

    // Parties: petitioner, respondent, and the person to be added.
    await addPartyIn(page, walk, walk.nameA, 'parties.role.petitioner');
    await addPartyIn(page, walk, walk.nameB, 'parties.role.respondent');
    await addPartyIn(page, walk, walk.nameC, 'parties.role.other_person');
    await expectNoSideScroll(page, walk.width, 'Parties');

    // The questions screen with the blank rule number left as it is.
    await fillQuestions(page, walk, '');
    await expectNoSideScroll(page, walk.width, 'Questions');
    await enterFacts(page, walk, world);
    await draftSections(page, walk);
    await expectNoSideScroll(page, walk.width, 'Draft');

    // With the pre-filled rule number left blank, the download is blocked and names the provision.
    await openTabIn(page, walk.lang, 'export');
    const blocked = page.getByRole('button', { name: t('stagesix_check.download_button'), exact: true });
    await expect(blocked).toBeDisabled();
    const checks = page.getByRole('list', { name: t('export_panel.checks_label') });
    await expect(checks.getByRole('listitem').filter({ hasText: t('export_panel.check.filed_under_missing') }))
      .toContainText(t('export_panel.status.block'));
    await expectNoSideScroll(page, walk.width, 'Export blocked');

    // The rule number typed: the download is enabled and the Word file is written.
    await fillQuestions(page, walk, walk.rule);
    const xml = await downloadXml(page, walk);
    const text = wordText(xml);

    expect(text).toContain(walk.rule);
    expect(text).not.toContain('Order I Rule __');
    expect(text).toContain(walk.mainCase);
    if (walk.lang === 'en') expect(text).toContain(IMPLEADMENT_FILED_UNDER_DEFAULT.split('__')[0]!.trim());
    expect(text).not.toContain('{{');
    expect(text).not.toContain('[[');
    expect(xml).not.toContain('{{');
    expect(xml).not.toContain('[[');
    for (const side of ['Petitioner', 'Respondent']) {
      expect(text, `side word ${side}`).toContain(translate(walk.lang, `parties.role.${side.toLowerCase()}`));
    }
    expect(text, 'person to be added side word')
      .toContain(translate(walk.lang, 'doctype.side.other_person'));
    for (const title of SECTIONS) {
      expect(text, `section heading ${title}`).toContain(translate(walk.lang, sectionKey(title)));
    }
    expect(text, 'title heading').toMatch(/Application for impleadment/i);
    for (const answer of [walk.connection, walk.whyNeeded, walk.addedAs]) {
      expect(world.sent.some((s) => s.path === '/v1/model' && s.body.includes(answer)), `answer sent: ${answer}`).toBe(true);
    }
    expect(world.escaped, 'no real network').toEqual([]);
  });
}
