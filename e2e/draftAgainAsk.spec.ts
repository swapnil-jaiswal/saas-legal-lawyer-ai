// End-to-end: pressing "Draft this section" on a section already drafted by the AI, with nothing changed, asks
// once inline. Cancel sends nothing; "Draft again" sends one request and leaves Revision 2. Only the outside world
// is faked (fixtures/flow.ts); invented names and words only. At 1280 and 390 px, English and Hindi.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { expectNoHorizontalScroll, fakeWorld, signIn, type World } from './fixtures/flow';

// No capitalised word outside the party list: such a word opens the send sheet's name question, which is not
// what this spec walks.
const FACT = 'The order was passed on 3 March 2031 in an invented town.';
const NAME = 'Zorvan Quillfeather';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const run = async (page: Page, lang: 'en' | 'hi', width: number): Promise<void> => {
  test.setTimeout(180_000);
  const L = (key: string, params?: Readonly<Record<string, string | number>>): string =>
    translate(lang, key, params);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  if (lang === 'hi') {
    await page.getByRole('navigation').first().getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radiogroup').first().getByRole('radio', { name: L('settings.lang.hi') }).check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  }
  const menu = page.getByRole('button', { name: L('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: L('workspace.nav.main') })
    .getByRole('button', { name: L('nav.drafts'), exact: true }).click();
  await page.getByRole('textbox', { name: L('polish_due_drafts.form.case_title') })
    .fill(`Invented draft again ${lang} ${String(width)}`);
  await page.getByRole('button', { name: L('stagesix_home.form.create') }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${escapeRe(L('stagesix_brief.step.overview'))}`) }).first())
    .toBeVisible({ timeout: 10_000 });

  const rail = page.getByRole('navigation', { name: L('stagesix_brief.rail_label') });
  const step = async (key: string): Promise<void> => {
    const name = new RegExp(`^\\s*${escapeRe(L(key))}`);
    const fold = page.getByRole('button', { name }).and(page.locator('button[aria-expanded]')).first();
    await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
    if (await rail.isVisible()) {
      await rail.getByRole('button', { name }).click();
      await expect(page.getByRole('heading', { name }).first()).toBeVisible();
      return;
    }
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('heading', { name }).first()).toBeVisible();
  };
  const tab = async (key: string): Promise<void> => {
    const name = L(key);
    await page.getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
  };

  await step('stagesix_brief.step.parties');
  await page.getByRole('button', { name: L('parties.register.add') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(L('stagesix_parties.choose_role')).last()
    .selectOption({ label: L('parties.role.petitioner') });
  await page.getByLabel(L('parties.register.name'), { exact: true }).last().fill(NAME);
  await dialog.getByRole('button', { name: L('stagesix_parties.close') }).click();
  await expect(dialog).toBeHidden();

  await step('stagesix_brief.step.order');
  await page.getByLabel(L('facts.bare_facts')).fill(FACT);
  await page.getByRole('button', { name: L('polish_entry.check_sent') }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: L('masking.confirm') }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);

  await tab('workspace.tab.entry');
  await step('polish_entry.step.facts');
  const facts = page.getByRole('list', { name: L('facts.heading') });
  await expect(facts).toBeVisible({ timeout: 10_000 });
  const confirm = facts.getByRole('button', { name: L('stagesix_brief.confirm_this_fact') });
  await expect(confirm.first()).toBeVisible({ timeout: 10_000 });
  while (await confirm.count() > 0) await confirm.first().click();
  await expect(facts.getByText(L('facts.confirmed')).first()).toBeVisible();

  await tab('workspace.tab.sections');
  const edit = page.getByRole('button', { name: L('stagesix_paper.view_edit'), exact: true });
  if (await edit.isVisible()) {
    if ((await edit.getAttribute('aria-pressed')) !== 'true') await edit.click();
    await expect(edit).toHaveAttribute('aria-pressed', 'true');
  }
  const title = L('sections.title.synopsis');
  const card = page.getByRole('region', { name: title, exact: true });
  const draftButton = card.getByRole('button', {
    name: new RegExp(`^${escapeRe(L('stagesix_paper.draft_section'))}\\s`),
  });
  const before = modelCalls(world, 'draft_section');
  await draftButton.click();
  await expect(page.getByRole('region', { name: L('sections.preview.heading'), exact: true })).toBeVisible();
  // The section preview's own button: it reads like the send sheet's in English, not in Hindi.
  await page.getByRole('region', { name: L('sections.preview.heading'), exact: true })
    .getByRole('button', { name: L('sections.preview.confirm'), exact: true }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card.getByRole('button', { name: L('sections.approve'), exact: true })).toBeVisible({ timeout: 15_000 });

  // Press again with nothing changed: the inline question stands, no preview opens and nothing is sent.
  await draftButton.click();
  const question = card.getByRole('group', { name: L('stagesix_paper.draft_again_ask') });
  await expect(question).toBeVisible();
  await expect(question.getByText(L('stagesix_paper.draft_again_ask'))).toBeVisible();
  await expect(page.getByRole('region', { name: L('sections.preview.heading'), exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page, width, `${lang}-${String(width)}-ask`);
  await question.getByRole('button', { name: L('paragraph_edit.cancel'), exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);

  // Press again and go ahead: one more request and Revision 2 stands in the card.
  await draftButton.click();
  const againQuestion = card.getByRole('group', { name: L('stagesix_paper.draft_again_ask') });
  await againQuestion.getByRole('button', { name: L('stagesix_paper.draft_again_go'), exact: true }).click();
  await expect(page.getByRole('region', { name: L('sections.preview.heading'), exact: true })).toBeVisible();
  // The section preview's own button: it reads like the send sheet's in English, not in Hindi.
  await page.getByRole('region', { name: L('sections.preview.heading'), exact: true })
    .getByRole('button', { name: L('sections.preview.confirm'), exact: true }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 2);
  await card.getByRole('button', { name: L('polish_paper.earlier_versions'), exact: true }).click();
  const picker = card.getByRole('combobox', { name: L('sections.revision'), exact: true });
  await expect(picker).toHaveValue('2');
  await expect(picker.getByRole('option', { name: L('sections.revision_number', { rev: 2 }) })).toHaveCount(1);
  expect(modelCalls(world, 'draft_section'), 'one request for the "Draft again"').toBe(before + 2);
  await expectNoHorizontalScroll(page, width, `${lang}-${String(width)}-done`);
  expect(world.escaped, 'no real network').toEqual([]);
};

for (const lang of ['en', 'hi'] as const) {
  for (const width of [1280, 390]) {
    test(`draft again asks inline (${lang}, ${String(width)} px)`, async ({ page }) => {
      await run(page, lang, width);
    });
  }
}
