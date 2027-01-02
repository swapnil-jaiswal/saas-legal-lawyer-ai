// Draft all paused by a possible name (1.62.0). The run stops at the section whose request carries a new possible
// name and opens that section's preview. The preview is current (not "The matter changed"), answering the question
// sends nothing, the advocate's own Confirm and send sends it, and the run then goes on by itself; no section is sent
// twice. English and Hindi screens, 1280 and 390 px. Runs only with Draft all switched on. Invented data only.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { expectNoHorizontalScroll, fakeWorld, signIn, type World } from './fixtures/flow';

const SWITCH_ON = (process.env.VITE_DRAFT_ALL ?? '').trim().toLowerCase() === 'on';
test.skip(!SWITCH_ON, 'Draft all is switched off unless VITE_DRAFT_ALL is on');

const FACT = 'The suit was filed in the invented year 2091 and is pending.';
const WORD = 'Tavenor';
const K: Record<string, string> = {
  Drafts: 'nav.drafts', Menu: 'frame.layout.menu', Overview: 'stagesix_brief.step.overview',
  'Case title': 'polish_due_drafts.form.case_title', 'Create and open draft': 'stagesix_home.form.create',
  Parties: 'stagesix_brief.step.parties', 'Add party': 'parties.register.add', 'Choose the role': 'stagesix_parties.choose_role',
  Petitioner: 'parties.role.petitioner', Name: 'parties.register.name', Close: 'stagesix_parties.close',
  'The order and the facts': 'stagesix_brief.step.order', 'Bare facts': 'facts.bare_facts',
  'Check what will be sent': 'polish_entry.check_sent', 'Confirm and send': 'masking.confirm',
  Brief: 'workspace.tab.entry', 'Check facts and dates': 'polish_entry.step.facts', Facts: 'facts.heading',
  Confirm: 'stagesix_brief.confirm_this_fact', Draft: 'workspace.tab.sections',
  'Edit sections': 'stagesix_paper.view_edit', 'Steps of the brief': 'stagesix_brief.rail_label',
  'Draft all': 'sections.draft_all.button', 'Draft all sections': 'sections.draft_all.title',
  'Confirm and send all': 'sections.draft_all.confirm', 'Go on': 'sections.draft_all.go_on',
  'Go on without': 'sections.draft_all.without_judgments',
};

const draftCalls = (world: World): string[] => world.sent.filter((s) => s.body.includes('"task":"draft_section"'))
  .map((s) => (JSON.parse(s.body) as { sectionId: string }).sectionId);

const toHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radiogroup').first().getByRole('radio', { name: translate('hi', 'settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
};

for (const lang of ['en', 'hi'] as const) {
  for (const width of [1280, 390]) {
    test(`a paused run goes on after the advocate's own send, ${lang} screens at ${width}px`, async ({ page }) => {
      test.setTimeout(240_000);
      const L = (en: string, params?: Readonly<Record<string, string | number>>): string =>
        translate(lang, K[en] ?? en, params);
      // The brief is entered at desktop width; Draft all and the paused preview are checked at the test's width.
      await page.setViewportSize({ width: 1280, height: 900 });
      const world = await fakeWorld(page, {
        draftWords: (id) => (id === 'grounds' ? `Relief was refused by ${WORD} at the hearing.` : ''),
      });
      await page.goto('/');
      await signIn(page);
      if (lang === 'hi') await toHindi(page);
      const menu = page.getByRole('button', { name: L('Menu') });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole('navigation').first().getByRole('button', { name: L('Drafts'), exact: true }).click();
      await page.getByRole('textbox', { name: L('Case title') }).fill(`Invented pause ${lang} ${width}`);
      await page.getByRole('button', { name: L('Create and open draft') }).click();
      await expect(page.getByRole('heading', { name: new RegExp(`^${L('Overview')}`) }).first())
        .toBeVisible({ timeout: 10_000 });
      const rail = page.getByRole('navigation', { name: L('Steps of the brief') });
      const step = async (en: string): Promise<void> => {
        const name = new RegExp(`^\\s*${L(en).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
        const railMenu = page.getByRole('button', { name: L('Menu') });
        if (!(await rail.isVisible()) && await railMenu.isVisible()) await railMenu.click();
        await rail.getByRole('button', { name }).click();
      };
      const tab = async (en: string): Promise<void> => {
        await page.getByRole('tab', { name: L(en), exact: true }).click({ timeout: 10_000 });
      };
      await step('Parties');
      await page.getByRole('button', { name: L('Add party') }).click();
      const dialog = page.getByRole('dialog');
      await page.getByLabel(L('Choose the role')).last().selectOption({ label: L('Petitioner') });
      await page.getByLabel(L('Name'), { exact: true }).last().fill('Zorvan Quillfeather');
      await dialog.getByRole('button', { name: L('Close') }).click();
      await step('The order and the facts');
      await page.getByLabel(L('Bare facts')).fill(FACT);
      await page.getByRole('button', { name: L('Check what will be sent') }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: L('Confirm and send') }).first().click();
      await expect(sheet).toBeHidden();
      await tab('Brief');
      await step('Check facts and dates');
      const facts = page.getByRole('list', { name: L('Facts') });
      const confirmButtons = facts.getByRole('button', { name: L('Confirm') });
      await expect(confirmButtons.first()).toBeVisible({ timeout: 10_000 });
      while (await confirmButtons.count() > 0) await confirmButtons.first().click();
      await tab('Draft');
      await page.setViewportSize({ width, height: 900 });
      const edit = page.getByRole('button', { name: L('Edit sections') });
      if (await edit.isVisible()) await edit.click();

      await page.getByRole('button', { name: L('Draft all') }).click();
      const panel = page.getByRole('region', { name: L('Draft all sections') });
      await panel.getByRole('button', { name: L('Confirm and send all') }).click();
      await expect(panel.getByRole('button', { name: L('Go on without') })).toBeVisible({ timeout: 30_000 });
      await panel.getByRole('button', { name: L('Go on without') }).click();

      // The run pauses on the section whose request carries the new word, and its preview is current.
      await expect(panel.getByRole('button', { name: L('Go on') })).toBeVisible({ timeout: 30_000 });
      await expect(panel).toContainText(WORD);
      const before = draftCalls(world);
      const preview = page.getByRole('region', { name: translate(lang, 'sections.preview.heading'), exact: true });
      await expect(preview).toBeVisible();
      await expect(page.getByText(translate(lang, 'sections.preview.out_of_date'))).toHaveCount(0);
      const send = preview.getByRole('button', { name: translate(lang, 'sections.preview.confirm'), exact: true }).last();
      await expect(send).toBeEnabled();

      // Answering the question (hiding the word) remakes the preview and sends nothing.
      await preview.getByRole('button', { name: translate(lang, 'masking.hide_word', { word: WORD }) }).click();
      await expect(send).toBeEnabled();
      await expect(page.getByText(translate(lang, 'sections.preview.out_of_date'))).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(draftCalls(world)).toEqual(before);
      await expectNoHorizontalScroll(page, width, `Draft all paused (${lang})`);

      // The advocate's own send: that section goes, and the run goes on to the end without Go on.
      await send.click();
      await expect.poll(() => draftCalls(world).length, { timeout: 30_000 }).toBe(before.length + 1);
      // The hidden word changes the later requests beyond their words, so a later section may stop once more with its
      // own current preview: each such send is the advocate's own, and sends exactly that one section. No press of
      // Go on is needed at any point.
      for (let round = 0; round < 4; round += 1) {
        await page.waitForTimeout(1500);
        if (!(await preview.isVisible())) break;
        await expect(page.getByText(translate(lang, 'sections.preview.out_of_date'))).toHaveCount(0);
        const count = draftCalls(world).length;
        await expect(send).toBeEnabled();
        await send.click();
        await expect.poll(() => draftCalls(world).length, { timeout: 30_000 }).toBe(count + 1);
      }
      const sent = draftCalls(world);
      expect(sent).toContain('affidavit');
      expect(new Set(sent).size, 'no section is sent twice').toBe(sent.length);
    });
  }
}
