// C1 repair: with the verification rule on, a fact's basis changed after the verification was written, and the
// advocate's Draft again on the verification writes a new clause at once, with no "Nothing has changed" question.
// English and Hindi screens, 1280 and 390 px. Only the outside world is faked (fixtures/flow.ts). Invented data only.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  NAME_A, NAME_B, addParty, expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings,
  openStep, openTab, setCaseDetail, signIn, type World,
} from './fixtures/flow';

const SWITCH_ON = (process.env.VITE_VERIFICATION_RULE ?? '').trim().toLowerCase() === 'on';
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.';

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

const setBasis = async (card: Locator, t: (key: string) => string, labelKey: string, value: string): Promise<void> => {
  const select = card.getByRole('combobox', { name: t('polish_paper.basis_of_verification') }).first();
  await expect(select).toBeVisible();
  await select.selectOption({ label: t(labelKey) });
  await expect(select).toHaveValue(value);
};

const enterPetition = async (page: Page, world: World, title: string): Promise<void> => {
  await openNewDraft(page, title);
  await addParty(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father',
    address: 'Invented Lane' });
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Court', 'Invented High Court of Qorvath');
  await setCaseDetail(page, 'Bench', 'Invented Bench at Qorvath');
  await page.getByLabel('Case number', { exact: true }).fill('Writ Petition No. 12 of 2031');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-12-12');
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
    test(`a changed basis and Draft again give a new verification clause on the ${lang} screens at ${width}px`,
      async ({ page }) => {
        test.setTimeout(180_000);
        await page.setViewportSize({ width, height: 900 });
        const world = await fakeWorld(page);
        await page.goto('/');
        await signIn(page);
        const title = `Invented basis again ${lang} ${width}`;
        await enterPetition(page, world, title);

        await openTab(page, 'Draft');
        const en = langOf('en');
        await openCards(page, en);
        await setBasis(await draftSection(page, world, en, en('sections.title.facts')), en,
          'sections.basis.personal_knowledge', 'personal_knowledge');
        await setBasis(await draftSection(page, world, en, en('sections.title.affidavit')), en,
          'sections.basis.personal_knowledge', 'personal_knowledge');
        const verification = page.getByRole('region', { name: en('sections.title.verification'), exact: true });
        await verification.getByRole('button', { name: new RegExp(en('stagesix_paper.draft_section')) }).click();
        await expect(verification).toContainText(CLAUSE);

        if (lang === 'hi') await switchToHindiScreens(page, title);
        const tr = langOf(lang);
        await openCards(page, tr);
        const verificationCard = page.getByRole('region', { name: tr('sections.title.verification'), exact: true });
        const factsCard = page.getByRole('region', { name: tr('sections.title.facts'), exact: true });
        await expect(verificationCard).toContainText(CLAUSE);

        // Only the basis of the fact changes: its words stay as they were.
        await setBasis(factsCard, tr, 'sections.basis.records', 'records');
        await expect(verificationCard).toContainText(tr('sections.stale_verification_source'));

        // Draft again writes the new clause at once, with no model call and no "Nothing has changed" question.
        const calls = modelCalls(world, 'draft_section');
        await verificationCard.getByRole('button', { name: new RegExp(tr('stagesix_paper.draft_section')) }).click();
        await expect(verificationCard).not.toContainText(CLAUSE);
        await expect(verificationCard).toContainText('do hereby verify');
        await expect(verificationCard).not.toContainText(tr('sections.stale_verification_source'));
        await expect(page.getByText(tr('stagesix_paper.draft_again_ask'))).toHaveCount(0);
        expect(modelCalls(world, 'draft_section')).toBe(calls);
        await expectNoHorizontalScroll(page, width, `Draft (${lang})`);
      });
  }
}
