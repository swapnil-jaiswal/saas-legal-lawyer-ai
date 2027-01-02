// C1: petition verification built by rule, behind the off switch. The spec skips itself unless
// VITE_VERIFICATION_RULE is 'on'. English and Hindi screens, 1280 and 390 px: the clause is written by rule with no
// model call, the advocate edits a fact paragraph and sees the review note, drafts it again, approves and downloads.
// Only the outside world is faked (fixtures/flow.ts). Invented data only; the one address comes from the fixture.
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  NAME_A, NAME_B, addParty, expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings,
  openStep, openTab, readDocxPart, setCaseDetail, signIn, wordText, type World,
} from './fixtures/flow';

const SWITCH_ON = (process.env.VITE_VERIFICATION_RULE ?? '').trim().toLowerCase() === 'on';
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.';
const EDITED_FACT = 'Invented fact edited by the advocate.';

test.skip(!SWITCH_ON, 'the verification rule is switched off unless VITE_VERIFICATION_RULE is on');

const langOf = (lang: 'en' | 'hi') => (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate(lang, key, params);

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const openCards = async (page: Page, t: (key: string) => string): Promise<void> => {
  const edit = page.getByRole('button', { name: t('stagesix_paper.view_edit'), exact: true });
  if (await edit.count() > 0 && (await edit.getAttribute('aria-pressed')) !== 'true') await edit.click();
};

const draftSection = async (page: Page, world: World, t: (key: string) => string, title: string): Promise<Locator> => {
  const card = page.getByRole('region', { name: title, exact: true });
  await expect(card).toBeVisible();
  const before = modelCalls(world, 'draft_section');
  await card.getByRole('button', { name: new RegExp(t('stagesix_paper.draft_section')) }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card).toContainText(NAME_A);
  return card;
};

const setBasis = async (card: Locator, t: (key: string) => string, labelKey = 'sections.basis.personal_knowledge'):
  Promise<void> => {
  const select = card.getByRole('combobox', { name: t('polish_paper.basis_of_verification') }).first();
  await expect(select).toBeVisible();
  await select.selectOption({ label: t(labelKey) });
  await expect(select).toHaveValue('personal_knowledge');
};

/** Enters an invented petition through the real screens; the facts come back from the fake model. */
const enterPetition = async (page: Page, world: World, title: string): Promise<void> => {
  await openNewDraft(page, title);
  await addParty(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father',
    address: 'Invented Lane' });
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Court', 'Invented High Court of Qorvath');
  await setCaseDetail(page, 'Bench', 'Invented Bench at Qorvath');
  await page.getByLabel('Case number', { exact: true }).fill('Writ Petition No. 11 of 2031');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-11-11');
  await page.getByLabel('Counsel for', { exact: true }).fill('Petitioner');
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill('Invented Qorvath');
  await page.getByLabel('Date', { exact: true }).fill('2031-04-05');
  await page.getByLabel('Date', { exact: true }).blur();
  await page.getByRole('radio', { name: 'No earlier petition was filed', exact: true }).check();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.`);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

const switchToHindiScreens = async (page: Page, title: string): Promise<void> => {
  const hi = langOf('hi');
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('tablist').first()).toBeVisible({ timeout: 10_000 });
  const draftTab = page.getByRole('tab', { name: hi('workspace.tab.sections'), exact: true });
  if (await draftTab.count() > 0 && (await draftTab.getAttribute('aria-selected')) !== 'true') await draftTab.click();
};

for (const lang of ['en', 'hi'] as const) {
  for (const width of [1280, 390]) {
    test(`petition verification by rule on the ${lang} screens at ${width}px`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: 900 });
      const world = await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      const title = `Invented rule verification ${lang} ${width}`;
      await enterPetition(page, world, title);

      await openTab(page, 'Draft');
      const en = langOf('en');
      await openCards(page, en);
      const factsTitle = en('sections.title.facts');
      const affidavitTitle = en('sections.title.affidavit');
      const verificationTitle = en('sections.title.verification');
      await setBasis(await draftSection(page, world, en, factsTitle), en);
      await setBasis(await draftSection(page, world, en, affidavitTitle), en);
      await draftSection(page, world, en, en('sections.title.synopsis'));
      await draftSection(page, world, en, en('sections.title.grounds'));
      await draftSection(page, world, en, en('sections.title.prayer'));

      // The verification is written by rule with no model call and no send preview.
      const before = modelCalls(world, 'draft_section');
      const verification = page.getByRole('region', { name: verificationTitle, exact: true });
      await verification.getByRole('button', { name: new RegExp(en('stagesix_paper.draft_section')) }).click();
      await expect(verification).toContainText(CLAUSE);
      expect(modelCalls(world, 'draft_section')).toBe(before);
      // The clause states no fact of its own: its card asks no basis.
      await expect(verification.getByRole('combobox', { name: en('polish_paper.basis_of_verification') })).toHaveCount(0);

      if (lang === 'hi') await switchToHindiScreens(page, title);
      const tr = langOf(lang);
      await openCards(page, tr);

      // The advocate sees the clause on the card in this language.
      const verificationCard = page.getByRole('region', { name: tr('sections.title.verification'), exact: true });
      await expect(verificationCard).toContainText(CLAUSE);

      // Edit a fact paragraph: its basis clears and the verification shows the review note.
      const factsCard = page.getByRole('region', { name: tr('sections.title.facts'), exact: true });
      await factsCard.getByRole('button', { name: tr('paragraph_edit.edit'), exact: true }).first().click();
      await factsCard.getByRole('textbox', { name: tr('paragraph_edit.text_label') }).fill(EDITED_FACT);
      await factsCard.getByRole('button', { name: tr('paragraph_edit.save'), exact: true }).click();
      await expect(factsCard).toContainText(EDITED_FACT);
      await expect(verificationCard).toContainText(tr('sections.stale_verification_source'));
      // The clause words are the advocate's and stay as they were.
      await expect(verificationCard).toContainText(CLAUSE);
      await setBasis(factsCard, tr);

      // Drafting the verification again writes a fresh revision of the same words and closes the review note.
      await verificationCard.getByRole('button', { name: new RegExp(tr('stagesix_paper.draft_section')) }).click();
      await expect(verificationCard).not.toContainText(tr('sections.stale_verification_source'));
      await expect(verificationCard).toContainText(CLAUSE);
      await expect(verificationCard.getByRole('combobox', { name: tr('polish_paper.basis_of_verification') })).toHaveCount(0);
      const approve = verificationCard.getByRole('button', { name: tr('sections.approve'), exact: true });
      if (await approve.count() > 0) await approve.click();

      // Approve the other sections, then download the Word file.
      for (const name of [tr('sections.title.synopsis'), tr('sections.title.grounds'),
        tr('sections.title.prayer'), tr('sections.title.facts'), tr('sections.title.affidavit')]) {
        const card = page.getByRole('region', { name, exact: true });
        const button = card.getByRole('button', { name: tr('sections.approve'), exact: true });
        if (await button.count() > 0) await button.click();
      }
      await expectNoHorizontalScroll(page, width, `Draft (${lang})`);
      if (lang === 'hi') await page.getByRole('tab', { name: tr('workspace.tab.export'), exact: true }).click();
      else await openTab(page, 'Export');
      await expect(page.getByRole('heading', { name: tr('export_panel.heading'), exact: true })).toBeVisible();
      await expectNoHorizontalScroll(page, width, `Export (${lang})`);
      const download = page.getByRole('button', { name: tr('stagesix_check.download_button'), exact: true });
      await expect(download).toBeEnabled();
      const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
      expect(file.suggestedFilename()).toMatch(/\.docx$/);
      const zip = new Uint8Array(await readFile(await file.path()));
      const xml = await readDocxPart(zip, 'word/document.xml');
      expect(xml).not.toBeNull();
      const text = wordText(xml!);
      expect(text).toContain('paragraph 1 of the facts and paragraph 1 of the affidavit');
      // The verification's sentence stands in the file once.
      expect(text.split('do hereby verify').length - 1, 'the verification sentence is printed once').toBe(1);
    });
  }
}
