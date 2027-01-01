// Required dates on the check screen, end to end: a required date left empty blocks the download until it is filled
// through the repair link, which opens the Court step and puts the keyboard on the named date box; a notice left
// undated blocks too, and the Word file prints the typed date in words. Only the outside world is faked
// (fixtures/flow.ts); the app, the gate and the .docx writer are the real ones. Invented names only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  BARE_FACTS, NAME_A, NAME_B, fakeWorld, fillRequiredSections, openSettings, openStep, openTab, readDocxPart, setCaseDetail, signIn,
  showDrafts, wordText, type World,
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

const addSide = async (page: Page, name: string, role: string, address?: string,
  particulars?: { age: string; parentage: string; address: string }): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  if (address !== undefined || particulars !== undefined) {
    const more = sheet.getByRole('button', { name: 'Address and other details' });
    if (await more.getAttribute('aria-expanded') === 'false') await more.click();
    if (address !== undefined) await page.getByLabel('Address', { exact: true }).last().fill(address);
    if (particulars !== undefined) {
      await page.getByLabel('Age', { exact: true }).last().fill(particulars.age);
      await page.getByLabel('Parentage (for example son of ...)', { exact: true }).last().fill(particulars.parentage);
      await page.getByLabel('Address', { exact: true }).last().fill(particulars.address);
    }
  }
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
};

const draftSection = async (page: Page, world: World, title: string, basis: boolean): Promise<void> => {
  const before = modelCalls(world, 'draft_section');
  const card = page.getByRole('region', { name: title, exact: true });
  const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
  for (const one of await bases.all()) await one.selectOption({ label: en('sections.basis.records') });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  // Every sworn paragraph of the paper takes a basis before the verification can be drafted.
  if (basis) await expect(bases.first()).toBeVisible();
  for (const one of await bases.all()) await one.selectOption({ label: en('sections.basis.records') });
};

const exportRow = (page: Page, name: string): ReturnType<Page['locator']> => page.locator('#panel-check')
  .getByRole('list', { name: en('export_panel.checks_label') })
  .getByRole('listitem').filter({ hasText: name });

// The one enabled download control on Check and download. A paper that still stands open (here: a filled section
// left drafted and not approved) offers the deliberate "Download anyway" in place of the plain button; it asks once,
// naming the same open points, and the file is made on "Yes, download anyway". Blank case details do not keep a paper
// open.
const downloadControl = (page: Page, lang: 'en' | 'hi' = 'en'): ReturnType<Page['locator']> => page
  .getByRole('button', { name: lang === 'en' ? en('export_panel.download_anyway') : hi('export_panel.download_anyway'), exact: true });

const pressDownload = async (page: Page, lang: 'en' | 'hi' = 'en'): Promise<void> => {
  const plain = lang === 'en' ? 'Download Word file' : hi('stagesix_check.download_button');
  await expect(page.getByRole('button', { name: plain, exact: true })).toHaveCount(0);
  const anyway = lang === 'en' ? en('export_panel.download_anyway') : hi('export_panel.download_anyway');
  await page.getByRole('button', { name: anyway, exact: true }).click();
  const ask = page.getByRole('region', { name: lang === 'en' ? en('export_panel.download_anyway_ask') : hi('export_panel.download_anyway_ask') });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: lang === 'en' ? en('export_panel.download_anyway_yes') : hi('export_panel.download_anyway_yes') }).click();
};

const readWord = async (page: Page, lang: 'en' | 'hi' = 'en'): Promise<string> => {
  const [file] = await Promise.all([page.waitForEvent('download'), pressDownload(page, lang)]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return wordText(xml ?? '');
};

test('a notice with no notice date blocks, its repair opens the date box and the Word file prints the typed date', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await createDraft(page, 'Invented undated notice', 'notice_tpa_106');
  // A notice prints the sender's and the addressee's address, so both go in the party register.
  await addSide(page, NAME_A, 'Sender', '1 Invented Chambers');
  await addSide(page, NAME_B, 'Addressee', '2 Invented Street');
  await openStep(page, 'Questions about the case');
  await page.getByLabel('Filed under (section, order or rule, and the Act)', { exact: true }).fill('Invented provision of the Invented Act');
  await extractAndConfirm(page, world);
  // A new draft stops while a required section is empty; give the required sections text, leaving one drafted and
  // not approved, so the paper still stands open after the date is typed. Blank case details do not keep it open.
  await fillRequiredSections(page, 'Invented undated notice', { leaveOneUnapproved: true });

  await openTab(page, 'Export');
  const row = exportRow(page, en('export_panel.check.required_date_missing'));
  await expect(row).toContainText(en('export_panel.status.block'));
  await expect(row).toContainText(en('export_panel.check.required_date_missing'));
  const places = row.getByRole('list', { name: en('export_panel.places.required_date_missing') });
  await expect(places).toContainText(en('doctype.date.notice_date'));
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeDisabled();

  await row.getByRole('button', { name: en('design_x.export.fix_in', { tab: en('workspace.tab.entry') }) }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  const dateBox = page.getByLabel(en('doctype.date.notice_date'), { exact: true });
  await expect(dateBox).toBeFocused();
  await dateBox.fill('2026-12-01');

  await openTab(page, 'Export');
  await expect(downloadControl(page)).toBeEnabled();
  const text = await readWord(page);
  expect(text).toContain('Dated: 1 December 2026');
  expect(text).not.toMatch(/\{\{/);
  expect(world.escaped, 'no real network').toEqual([]);
});

// The rejoinder to a replication is offered to everyone. The writ rejoinder affidavit is a trial paper, offered only
// with its build switch on, so its two cases run in a build with VITE_NEW_PAPERS=on.
interface RejoinderCase {
  readonly name: string; readonly docType: string; readonly date: string; readonly answers: readonly (readonly [string, string])[];
  readonly sections: readonly (readonly [string, boolean])[]; readonly prints: readonly string[];
}
const REJOINDERS: readonly RejoinderCase[] = [
  { name: 'rejoinder', docType: 'rejoinder', date: 'doctype.date.reply_served_date',
    answers: [['Which reply this answers', 'Invented reply to the written statement']],
    sections: [['Reply to the replication', true], ['Affidavit in support of the rejoinder', true]],
    prints: ['Reply to the replication', 'Affidavit in support of the rejoinder'] },
  ...((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() === 'on' ? [{
    name: 'writ rejoinder affidavit', docType: 'writ_rejoinder_affidavit', date: 'doctype.date.filing_date',
    answers: [['Whose counter affidavit does this answer?', 'Invented counter affidavit of 2026'],
      ['Does the counter affidavit raise any new fact that must be answered?', 'Invented new fact']],
    sections: [['Para-wise reply to the counter affidavit', true], ['Verification', true]],
    prints: ['Rejoinder affidavit', 'Para-wise reply to the counter affidavit'],
  } as const] : []),
];

const setupRejoinder = async (page: Page, title: string, paper: RejoinderCase): Promise<World> => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await createDraft(page, title, paper.docType);
  await addSide(page, NAME_A, 'Petitioner', undefined,
    { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addSide(page, NAME_B, 'Respondent');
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
  await openStep(page, 'Questions about the case');
  for (const [question, answer] of paper.answers) await page.getByLabel(question, { exact: true }).fill(answer);
  await extractAndConfirm(page, world);
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const [section, sworn] of paper.sections) await draftSection(page, world, section, sworn);
  return world;
};

for (const paper of REJOINDERS) {
  test(`${paper.name}: a missing date blocks, its repair opens the date box and the download works after it is typed`, async ({ page }) => {
    const world = await setupRejoinder(page, 'Invented undated rejoinder', paper);

    await openTab(page, 'Export');
    const row = exportRow(page, en('export_panel.check.required_date_missing'));
    await expect(row).toContainText(en('export_panel.status.block'));
    const places = row.getByRole('list', { name: en('export_panel.places.required_date_missing') });
    await expect(places).toContainText(en(paper.date));
    const download = page.getByRole('button', { name: 'Download Word file' });
    await expect(download).toBeDisabled();

    await row.getByRole('button', { name: en('design_x.export.fix_in', { tab: en('workspace.tab.entry') }) }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    const dateBox = page.getByLabel(en(paper.date), { exact: true });
    await expect(dateBox).toBeFocused();
    await dateBox.fill('2026-12-01');

    await openTab(page, 'Export');
    await expect(downloadControl(page)).toBeEnabled();
    const text = await readWord(page);
    for (const words of paper.prints) expect(text).toContain(words);
    expect(world.escaped, 'no real network').toEqual([]);
  });

  test(`${paper.name}: the blocked row and repair link read in Hindi`, async ({ page }) => {
    await setupRejoinder(page, 'Invented Hindi undated rejoinder', paper);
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
    await expect(places).toContainText(hi(paper.date));

    await row.getByRole('button', { name: hi('design_x.export.fix_in', { tab: hi('workspace.tab.entry') }) }).click();
    const dateBox = page.getByLabel(hi(paper.date), { exact: true });
    await expect(dateBox).toBeFocused();
    await dateBox.fill('2026-12-01');

    await page.getByRole('tab', { name: hi('workspace.tab.export'), exact: true }).click();
    await expect(downloadControl(page, 'hi')).toBeEnabled();
    const text = await readWord(page, 'hi');
    for (const words of paper.prints) expect(text).toContain(words);
  });
}
