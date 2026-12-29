// Required dates on the check screen, end to end: a paper date left empty only warns and the Word file prints a
// hand-written date line, while a fact date left empty blocks the download until it is filled through the repair
// link, which opens the Court step and puts the keyboard on the named date box. Only the outside world is faked
// (fixtures/flow.ts); the app, the gate and the .docx writer are the real ones. Invented names only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  BARE_FACTS, NAME_A, NAME_B, fakeWorld, openSettings, openStep, openTab, readDocxPart, signIn, showDrafts,
  wordText, type World,
} from './fixtures/flow';

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

const createDraft = async (page: Page, title: string, docType: string): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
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

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const extractAndConfirm = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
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
};

const draftSection = async (page: Page, world: World, title: string, basis: boolean): Promise<void> => {
  const before = modelCalls(world, 'draft_section');
  const card = page.getByRole('region', { name: title, exact: true });
  const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
  for (const one of await bases.all()) await one.selectOption({ label: en('sections.basis.records') });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  // Every sworn paragraph of the paper takes a basis before the verification can be drafted.
  if (basis) await expect(bases.first()).toBeVisible();
  for (const one of await bases.all()) await one.selectOption({ label: en('sections.basis.records') });
};

const exportRow = (page: Page, name: string): ReturnType<Page['locator']> => page.locator('#panel-check')
  .getByRole('list', { name: en('export_panel.checks_label') })
  .getByRole('listitem').filter({ hasText: name });

const readWord = async (page: Page, button = 'Download Word file'): Promise<string> => {
  const [file] = await Promise.all([page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return wordText(xml ?? '');
};

test('a notice with no notice date only warns and prints a date line to fill in by hand', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await createDraft(page, 'Invented undated notice', 'notice_tpa_106');
  await addSide(page, NAME_A, 'Sender');
  await addSide(page, NAME_B, 'Addressee');
  await openStep(page, 'Questions about the case');
  await page.getByLabel('Filed under (section, order or rule, and the Act)', { exact: true }).fill('Invented provision of the Invented Act');
  await extractAndConfirm(page, world);

  await openTab(page, 'Export');
  const row = exportRow(page, en('export_panel.check.required_date_missing'));
  await expect(row).toContainText(en('export_panel.status.warn'));
  await expect(row).toContainText(en('export_panel.check.required_date_missing'));
  const places = row.getByRole('list', { name: en('export_panel.places.required_date_missing') });
  await expect(places).toContainText(en('doctype.date.notice_date'));
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const text = await readWord(page);
  expect(text).toContain('Dated: ________');
  expect(text).not.toMatch(/\{\{/);
  expect(world.escaped, 'no real network').toEqual([]);
});

const setupRejoinder = async (page: Page, title: string): Promise<World> => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await createDraft(page, title, 'writ_rejoinder_affidavit');
  await addSide(page, NAME_A, 'Petitioner');
  await addSide(page, NAME_B, 'Respondent');
  await openStep(page, 'Questions about the case');
  await page.getByLabel('Whose counter affidavit does this answer?', { exact: true }).fill('Invented counter affidavit of 2026');
  await page.getByLabel('Does the counter affidavit raise any new fact that must be answered?', { exact: true })
    .fill('Invented new fact');
  await extractAndConfirm(page, world);
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await draftSection(page, world, 'Para-wise reply to the counter affidavit', false);
  await draftSection(page, world, 'Verification', true);
  return world;
};

test('a rejoinder with no filing date blocks, its repair opens the date box and the download works after it is typed', async ({ page }) => {
  const world = await setupRejoinder(page, 'Invented undated rejoinder');

  await openTab(page, 'Export');
  const row = exportRow(page, en('export_panel.check.required_date_missing'));
  await expect(row).toContainText(en('export_panel.status.block'));
  const places = row.getByRole('list', { name: en('export_panel.places.required_date_missing') });
  await expect(places).toContainText(en('doctype.date.filing_date'));
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeDisabled();

  await row.getByRole('button', { name: en('design_x.export.fix_in', { tab: en('workspace.tab.entry') }) }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  const dateBox = page.getByLabel(en('doctype.date.filing_date'), { exact: true });
  await expect(dateBox).toBeFocused();
  await dateBox.fill('2026-12-01');

  await openTab(page, 'Export');
  await expect(download).toBeEnabled();
  const text = await readWord(page);
  expect(text).toMatch(/rejoinder affidavit/i);
  expect(world.escaped, 'no real network').toEqual([]);
});

test('the rejoinder blocked row and repair link read in Hindi', async ({ page }) => {
  await setupRejoinder(page, 'Invented Hindi undated rejoinder');
  await page.waitForTimeout(1200);

  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: 'Invented Hindi undated rejoinder' }).click();
  await page.getByRole('tab', { name: hi('workspace.tab.export'), exact: true }).click();
  await expect(page.getByRole('tab', { name: hi('workspace.tab.export'), exact: true }))
    .toHaveAttribute('aria-selected', 'true');

  const panel = page.locator('#panel-check');
  const row = panel.getByRole('list', { name: hi('export_panel.checks_label') })
    .getByRole('listitem').filter({ hasText: hi('export_panel.check.required_date_missing') });
  await expect(row).toContainText(hi('export_panel.status.block'));
  const places = row.getByRole('list', { name: hi('export_panel.places.required_date_missing') });
  await expect(places).toContainText(hi('doctype.date.filing_date'));

  await row.getByRole('button', { name: hi('design_x.export.fix_in', { tab: hi('workspace.tab.entry') }) }).click();
  const dateBox = page.getByLabel(hi('doctype.date.filing_date'), { exact: true });
  await expect(dateBox).toBeFocused();
  await dateBox.fill('2026-12-01');

  await page.getByRole('tab', { name: hi('workspace.tab.export'), exact: true }).click();
  const download = page.getByRole('button', { name: hi('stagesix_check.download_button') });
  await expect(download).toBeEnabled();
  const text = await readWord(page, hi('stagesix_check.download_button'));
  expect(text).toMatch(/rejoinder affidavit/i);
});
