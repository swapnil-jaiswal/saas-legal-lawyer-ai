// End-to-end walk of Draft all in English and Hindi at desktop and phone widths. Only the outside world is faked
// (fixtures/flow.ts); invented names only.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { expectNoHorizontalScroll, fakeWorld, signIn } from './fixtures/flow';

test.skip((process.env.VITE_DRAFT_ALL ?? '').trim().toLowerCase() !== 'on', 'Draft all is switched off in this build');

const FACT = 'The suit was filed in the invented year 2091 and is pending.';

const KEYS: Record<string, string> = {
  Settings: 'nav.settings', Drafts: 'nav.drafts', Menu: 'frame.layout.menu', Overview: 'stagesix_brief.step.overview',
  'Case title': 'polish_due_drafts.form.case_title', 'Create and open draft': 'stagesix_home.form.create',
  Parties: 'stagesix_brief.step.parties', 'Add party': 'parties.register.add', 'Choose the role': 'stagesix_parties.choose_role',
  Petitioner: 'parties.role.petitioner', Name: 'parties.register.name', Close: 'stagesix_parties.close',
  'The order and the facts': 'stagesix_brief.step.order', 'Bare facts': 'facts.bare_facts',
  'Check what will be sent': 'polish_entry.check_sent', 'Confirm and send': 'masking.confirm',
  Brief: 'workspace.tab.entry', 'Check facts and dates': 'polish_entry.step.facts', Facts: 'facts.heading',
  Confirm: 'stagesix_brief.confirm_this_fact', Confirmed: 'facts.confirmed', Draft: 'workspace.tab.sections',
  'Edit sections': 'stagesix_paper.view_edit', 'Basis of verification': 'polish_paper.basis_of_verification',
  'Personal knowledge': 'sections.basis.personal_knowledge', Affidavit: 'sections.title.affidavit',
  'Steps of the brief': 'stagesix_brief.rail_label', 'Draft all': 'sections.draft_all.button',
  'Draft all sections': 'sections.draft_all.title', 'Confirm and send all': 'sections.draft_all.confirm',
  'Go on': 'sections.draft_all.go_on', 'Go on without': 'sections.draft_all.without_judgments',
  'Run context note': 'sections.draft_all.context_new',
  'All the chosen sections are drafted.': 'sections.draft_all.done',
};

const draftSections = async (page: Page, lang: 'en' | 'hi', title: string): Promise<void> => {
  test.setTimeout(180_000);
  const L = (en: string): string => translate(lang, KEYS[en] ?? en);
  await page.setViewportSize({ width: 1366, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  if (lang === 'hi') {
    await page.getByRole('navigation').first().getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  }
  const menu = page.getByRole('button', { name: L('Menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation').first().getByRole('button', { name: L('Drafts'), exact: true }).click();
  await page.getByRole('textbox', { name: L('Case title') }).fill(title);
  await page.getByRole('button', { name: L('Create and open draft') }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${L('Overview')}`) }).first()).toBeVisible({ timeout: 10_000 });
  const rail = page.getByRole('navigation', { name: L('Steps of the brief') });
  const step = async (en: string): Promise<void> => {
    const name = new RegExp(`^\\s*${L(en).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    await rail.getByRole('button', { name }).click();
    await expect(page.getByRole('heading', { name, exact: false }).first()).toBeVisible();
  };
  const tab = async (en: string): Promise<void> => {
    await page.getByRole('tab', { name: L(en), exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name: L(en), exact: true })).toHaveAttribute('aria-selected', 'true');
  };
  await step('Parties');
  await page.getByRole('button', { name: L('Add party') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel(L('Choose the role')).last().selectOption({ label: L('Petitioner') });
  await page.getByLabel(L('Name'), { exact: true }).last().fill('Zorvan Quillfeather');
  await dialog.getByRole('button', { name: L('Close') }).click();
  await expect(dialog).toBeHidden();
  await step('The order and the facts');
  await page.getByLabel(L('Bare facts')).fill(FACT);
  await page.getByRole('button', { name: L('Check what will be sent') }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: L('Confirm and send') }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.body.includes('"task":"extract"')).length).toBe(1);
  await tab('Brief');
  await step('Check facts and dates');
  const facts = page.getByRole('list', { name: L('Facts') });
  await expect(facts).toBeVisible({ timeout: 10_000 });
  const confirmButtons = facts.getByRole('button', { name: L('Confirm') });
  await expect(confirmButtons.first()).toBeVisible({ timeout: 10_000 });
  while (await confirmButtons.count() > 0) {
    await confirmButtons.first().click();
  }
  await expect(facts.getByText(L('Confirmed')).first()).toBeVisible();
  await tab('Draft');
  const edit = page.getByRole('button', { name: L('Edit sections') });
  if (await edit.isVisible()) await edit.click();
  const button = page.getByRole('button', { name: L('Draft all') });
  await expect(button).toBeVisible();
  await button.click();
  const panel = page.getByRole('region', { name: L('Draft all sections') });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: L('Confirm and send all') })).toBeVisible();
  await expectNoHorizontalScroll(page, 1366, `${lang}-1366-preview`);
  await panel.getByRole('button', { name: L('Confirm and send all') }).click();
  // No judgment carries a marked passage, so the run asks once before Grounds; go on without them.
  await expect(panel.getByRole('button', { name: L('Go on without') })).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: L('Go on without') }).click();
  // Facts is drafted first; Grounds now carries that new text in its context, so the run pauses once and shows the
  // Grounds body before it leaves. Go on continues.
  const contextNote = L('Run context note');
  await expect(panel.getByText(contextNote)).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: L('Go on') }).click();
  // The run stops at the sworn verification because the facts and the affidavit carry no basis yet. Finished
  // sections are kept, and the panel offers Go on.
  await expect(panel.getByRole('button', { name: L('Go on') })).toBeVisible({ timeout: 30_000 });
  // The preview stops at the sworn verification because the facts carry no basis yet. Choose it on the facts card.
  const basis = L('Basis of verification');
  const knowledge = L('Personal knowledge');
  await page.getByRole('region', { name: L('Facts') }).getByRole('combobox', { name: basis }).selectOption({ label: knowledge });
  await panel.getByRole('button', { name: L('Go on') }).click();
  await expect(panel.getByRole('button', { name: L('Confirm and send all') })).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: L('Confirm and send all') }).click();
  // Grounds is drafted; Prayer carries its new text in context, so the body is shown once before it leaves.
  await expect(panel.getByText(contextNote)).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: L('Go on') }).click();
  await panel.getByRole('button', { name: L('Confirm and send all') }).click();
  // Prayer and Affidavit are drafted; the run stops at the sworn verification, whose affidavit carries no basis yet.
  await expect(panel.getByRole('button', { name: L('Go on') })).toBeVisible({ timeout: 30_000 });
  const nextLabel = translate(lang, 'sections.draft_all.next_section', { section: '' }).replace(/\s*:\s*$/, '');
  await expect(panel.getByRole('button', { name: new RegExp(`^\\s*${nextLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })).toBeVisible();
  await page.getByRole('region', { name: L('Affidavit') }).getByRole('combobox', { name: basis }).selectOption({ label: knowledge });
  await panel.getByRole('button', { name: L('Go on') }).click();
  await expect(panel.getByRole('button', { name: L('Confirm and send all') })).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: L('Confirm and send all') }).click();
  await expect(panel.getByText(L('All the chosen sections are drafted.'))).toBeVisible({ timeout: 30_000 });
  expect(world.sent.filter((s) => s.body.includes('"task":"draft_section"')).length).toBe(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel).toBeVisible();
  await expectNoHorizontalScroll(page, 390, `${lang}-390-done`);
  expect(world.escaped, 'no real network').toEqual([]);
};

test('Draft all walk in English at 1366 and 390 px', async ({ page }) => {
  await draftSections(page, 'en', 'Invented draft all walk en');
});

test('Draft all walk in Hindi at 1366 and 390 px', async ({ page }) => {
  await draftSections(page, 'hi', 'Invented draft all walk hi');
});
