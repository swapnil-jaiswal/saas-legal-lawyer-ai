// Walk of a section 138 notice from a new draft to the downloaded Word file: the screen lines of the dates box,
// the export check for the amount demanded, and the Word text. Invented dates and words only. Screenshots go to
// CHEQUE_SHOT_DIR (default /tmp/cheque-walk).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { NAME_A, NAME_B, fakeWorld, openStep, openTab, readDocxPart, signIn, showDrafts, wordText, type World } from './fixtures/flow';

const SHOTS = process.env.CHEQUE_SHOT_DIR ?? '/tmp/cheque-walk';
const TITLE = 'Invented section 138 walk';
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

test.skip((process.env.VITE_CHEQUE_DATES ?? '').trim().toLowerCase() !== 'on', 'the cheque dates box is switched off in this build');
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const open = async (page: Page, width: number): Promise<World> => {
  await page.setViewportSize({ width, height: width < 500 ? 844 : 1200 });
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption('notice_ni_138');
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

const box = (page: Page, lang: 'en' | 'hi' = 'en') =>
  page.getByRole('region', { name: lang === 'hi' ? hi('cheque.heading') : en('cheque.heading') });
const row = (page: Page, step: string, lang: 'en' | 'hi' = 'en') =>
  box(page, lang).getByRole('listitem').filter({ hasText: (lang === 'hi' ? hi : en)(`cheque.step.${step}`) }).first();
const dateWord = (date: string, lang: 'en' | 'hi' = 'en'): string => {
  const when = new Date(`${date}T00:00:00Z`);
  const months = lang === 'hi'
    ? ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
    : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${when.getUTCDate()} ${months[when.getUTCMonth()]} ${when.getUTCFullYear()}`;
};

const fillDates = async (page: Page, values: Record<string, string>, lang: 'en' | 'hi' = 'en'): Promise<void> => {
  await openStep(page, lang === 'hi' ? 'Court and counsel' : 'Court and counsel');
  for (const [key, value] of Object.entries(values)) {
    const label = key.startsWith('box:')
      ? (lang === 'hi' ? hi(`cheque.label.${key.slice(4)}`) : en(`cheque.label.${key.slice(4)}`))
      : (lang === 'hi' ? hi(`doctype.date.${key}`) : en(`doctype.date.${key}`));
    await page.getByLabel(label).fill(value);
  }
};

/** Answers the notice's own questions and extracts one fact, leaving the draft ready to print. */
const preparePaper = async (page: Page, world: World, answers: Record<string, string>): Promise<void> => {
  await addSide(page, NAME_A, 'Sender');
  await addSide(page, NAME_B, 'Addressee');
  await openStep(page, 'Questions about the case');
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  for (const [label, value] of Object.entries(answers)) await panel.getByLabel(label, { exact: true }).fill(value);
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts', { exact: true }).fill(`${NAME_A} sent an invented cheque to ${NAME_B}.`);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"extract"')).length).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await openTab(page, 'Sections');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
  for (const title of ['Subject of the notice', 'Body of the notice']) {
    const before = world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"')).length;
    const card = page.getByRole('region', { name: title, exact: true });
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"')).length).toBe(before + 1);
  }
};

const downloadDocx = async (page: Page): Promise<Uint8Array> => {
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  return new Uint8Array(await readFile(await file.path()));
};

test('notice served: screen lines, matching amounts and the Word text', async ({ page }) => {
  test.setTimeout(240_000);
  const world = await open(page, 1366);
  await fillDates(page, {
    cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
    notice_date: '2026-11-10', 'box:notice_received_date': '2026-11-24',
  });
  await expect(row(page, 'present').locator('time')).toHaveText('1 January 2027');
  await expect(row(page, 'notice').locator('time')).toHaveText('21 November 2026');
  await expect(row(page, 'pay').locator('time')).toHaveText('9 December 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('10 December 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('9 January 2027');
  await box(page).screenshot({ path: `${SHOTS}/served-1366-en.png` });

  await preparePaper(page, world, {
    'Filed under (section, order or rule, and the Act)': 'Invented provision of the Invented Act',
    'The amount of the cheque': '1,25,000',
    'The amount demanded in the notice': '1,30,000',
  });
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const checks = page.getByRole('list', { name: 'Export checks' });
  const amountCheck = checks.getByRole('listitem').filter({ hasText: 'Amount demanded equals the cheque amount' });
  await expect(amountCheck).toContainText('Warning');
  await expect(amountCheck).toContainText('The amount demanded in the notice is not the cheque amount');
  await expect(amountCheck).not.toContainText(/then export again/i);
  await expect(amountCheck).toContainText('1,25,000');
  await expect(amountCheck).toContainText('1,30,000');

  await openTab(page, 'Brief');
  await openStep(page, 'Questions about the case');
  await page.getByRole('region', { name: 'Questions this document type asks' })
    .getByLabel('The amount demanded in the notice', { exact: true }).fill('1,25,000');
  const bytes = await downloadDocx(page);
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  const text = wordText(xml ?? '');
  expect(text).toContain('LEGAL NOTICE');
  expect(text).toContain(NAME_A);
  expect(text).toContain(NAME_B);
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped).toEqual([]);
});

test('returned unclaimed: the 15 days start on the day it came back', async ({ page }) => {
  await open(page, 1366);
  await fillDates(page, {
    cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
    notice_date: '2026-10-25',
  });
  await page.getByLabel(en('cheque.label.notice_return_date')).fill('2026-11-01');
  await expect(row(page, 'pay').locator('time')).toHaveText('16 November 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('17 November 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('17 December 2026');
});

test('refused 1 June and back 8 June: earliest 24 June, last 17 July', async ({ page }) => {
  await open(page, 1366);
  await fillDates(page, {
    cheque_date: '2026-04-01', presentation_date: '2026-05-01', return_memo_date: '2026-05-05',
    notice_date: '2026-05-20',
  });
  await page.getByLabel(en('cheque.label.notice_refusal_date')).fill('2026-06-01');
  await page.getByLabel(en('cheque.label.notice_return_date')).fill('2026-06-08');
  await expect(row(page, 'pay').locator('time')).toHaveText('23 June 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('24 June 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('17 July 2026');
  await expect(box(page).getByRole('alert')).toBeEmpty();
});

test('month ends: 31 January and 29 February', async ({ page }) => {
  await open(page, 1366);
  await fillDates(page, { cheque_date: '2025-12-01', presentation_date: '2025-12-02',
    return_memo_date: '2025-12-05', notice_date: '2026-01-04' });
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-01-15');
  await expect(row(page, 'present').locator('time')).toHaveText('1 March 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('28 February 2026');
  await fillDates(page, { cheque_date: '2023-12-01', presentation_date: '2023-12-02',
    return_memo_date: '2023-12-05', notice_date: '2024-01-04' });
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2024-02-13');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('29 March 2024');
  await expect(row(page, 'complaint_by')).toContainText(en('cheque.disputed_note', { date: dateWord('2024-03-30') }));
});

test('a notice sent more than 30 days after the return memo says so plainly', async ({ page }) => {
  await open(page, 1366);
  await fillDates(page, {
    cheque_date: '2026-09-01', presentation_date: '2026-09-20', return_memo_date: '2026-10-01',
    notice_date: '2026-11-05',
  });
  const alert = box(page).getByRole('alert');
  await expect(alert).toContainText('may be late');
  await expect(alert).not.toContainText(/lost|defeated|barred|no complaint/i);
  await expect(row(page, 'notice')).toContainText(en('cheque.status.done_late_memo', { date: dateWord('2026-11-05') }));
});

test('Hindi at 390px keeps the box in view and the days in Hindi', async ({ page }) => {
  await open(page, 390);
  await fillDates(page, {
    cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
    notice_date: '2026-11-10', 'box:notice_received_date': '2026-11-24',
  });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') }).getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: TITLE }).click();
  await openStep(page, hi('stagesix_brief.step.court'));
  await expect(box(page, 'hi')).toBeVisible();
  await expect(row(page, 'complaint_by', 'hi').locator('time')).toHaveText('9 जनवरी 2027');
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth).toBeLessThanOrEqual(390);
  await box(page, 'hi').screenshot({ path: `${SHOTS}/served-390-hi.png` });
});
