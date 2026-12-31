// "Dates under section 138", beside the date boxes of a section 138 notice, checked in the real app: the days worked
// out from invented dates, a typed date kept after the draft is closed and opened again, the calendar file, the
// keyboard, a phone and Hindi. The switch is off in the normal build, so the spec skips itself unless
// VITE_CHEQUE_DATES is 'on'. Screenshots go to CHEQUE_SHOT_DIR (default /tmp/cheque-dates).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  expectNoHorizontalScroll, fakeWorld, openSettings, openStep, openTab, readDocxPart, removeStoredPaperLayout,
  reopenDraft, showDrafts, signIn, wordText,
} from './fixtures/flow';

const SHOTS = process.env.CHEQUE_SHOT_DIR ?? '/tmp/cheque-dates';
const TITLE = 'Invented cheque draft';
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

test.skip((process.env.VITE_CHEQUE_DATES ?? '').trim().toLowerCase() !== 'on', 'the cheque dates box is switched off in this build');
test.use({ deviceScaleFactor: 2 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const open = async (page: Page, docType = 'notice_ni_138'): Promise<void> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, en('stagesix_brief.step.court'));
};
const box = (page: Page) => page.getByRole('region', { name: en('cheque.heading') });
// The date the cheque was presented sits in the closed "More details" fold of the notice's date fields.
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: en('doctype.more_details') });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};
const fill = async (page: Page): Promise<void> => {
  await openMore(page);
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-10-01');
  await page.getByLabel(en('doctype.date.presentation_date')).fill('2026-10-20');
  await page.getByLabel(en('doctype.date.return_memo_date')).fill('2026-10-22');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-10');
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-25');
};
const row = (page: Page, step: string) => box(page).getByRole('listitem').filter({ hasText: en(`cheque.step.${step}`) }).first();

test('shows each day, keeps the typed dates and makes the calendar file', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(box(page).locator('time')).toHaveCount(0);
  await expect(page.getByText(en('doctype.limitation_notice'))).toHaveCount(0);
  await box(page).screenshot({ path: `${SHOTS}/1-empty.png` });

  await fill(page);
  // Received 25 November: 15 days end 10 December, a complaint from 11 December; 30 days end 10 January 2027,
  // a month ends 11 January, so the last day is 10 January 2027, a Sunday.
  await expect(row(page, 'present').locator('time')).toHaveText('1 January 2027');
  await expect(row(page, 'notice').locator('time')).toHaveText('21 November 2026');
  await expect(row(page, 'pay').locator('time')).toHaveText('10 December 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('11 December 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('10 January 2027');
  await expect(row(page, 'complaint_by')).toContainText(en('cheque.sunday'));
  await row(page, 'complaint_by').locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(row(page, 'complaint_by').locator('details')).toHaveAttribute('open', '');
  await box(page).screenshot({ path: `${SHOTS}/2-dates.png` });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: en('cheque.calendar') }).click();
  const file = await readFile(await (await download).path(), 'utf8');
  expect([...file.matchAll(/DTSTART;VALUE=DATE:(\d+)/g)].map((m) => m[1])).toEqual(['20270107', '20270110']);
  await expect(box(page).getByRole('status')).toHaveText(en('cheque.calendar_saved'));

  // A receipt before the notice shows no day at all.
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-09');
  await expect(row(page, 'complaint_by').locator('time')).toHaveCount(0);
  await expect(box(page).getByText(en('cheque.problem.before_earlier_step', {
    field: en('cheque.field.notice_received_date'), than: en('cheque.field.notice_date') }))).toBeVisible();
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-25');
  await page.waitForTimeout(2500);
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE);
  await openStep(page, en('stagesix_brief.step.court'));
  await expect(page.getByLabel(en('cheque.label.notice_received_date'))).toHaveValue('2026-11-25');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('10 January 2027');
  expect(errors).toEqual([]);
});

test('fits a phone, and speaks Hindi', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await fill(page);
  await expectNoHorizontalScroll(page, 390, 'cheque dates');
  const low = await box(page).locator('button, summary, input').evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().height < 43.5).length);
  expect(low).toBe(0);
  await box(page).screenshot({ path: `${SHOTS}/3-phone.png` });
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') }).getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: TITLE }).click();
  await openStep(page, hi('stagesix_brief.step.court'));
  const hindi = page.getByRole('region', { name: hi('cheque.heading') });
  await expect(hindi).toBeVisible();
  await expect(hindi).toContainText('10 जनवरी 2027');
  await expectNoHorizontalScroll(page, 390, 'cheque dates in Hindi');
  await hindi.screenshot({ path: `${SHOTS}/4-phone-hindi.png` });
});

test('a notice counted from the return memo is told as maybe late', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await fill(page);
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-23');
  // The notice is counted from the return memo here, so the warning is the milder one.
  await expect(box(page).getByRole('alert')).toHaveText(en('cheque.maybe_late'));
  await expect(box(page).getByText(en('cheque.status.held_maybe_late'))).toHaveCount(3);
  await box(page).screenshot({ path: `${SHOTS}/5-late.png` });
});

test('a notice dated before the return memo holds the days until it is corrected', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await openMore(page);
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-10-01');
  await page.getByLabel(en('doctype.date.presentation_date')).fill('2026-11-02');
  await page.getByLabel(en('doctype.date.return_memo_date')).fill('2026-11-10');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-05');
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-28');
  // The cheque is presented within three months of its date, so the first row still shows its day.
  await expect(row(page, 'present').locator('time')).toHaveText('1 January 2027');
  await expect(box(page).getByText(en('cheque.problem.before_earlier_step', {
    field: en('cheque.field.notice_date'), than: en('cheque.field.return_memo_date') }))).toBeVisible();
  // The days are still worked out, but each one is held: the box says not to rely on it.
  await expect(row(page, 'pay')).toContainText(en('cheque.status.held_date_problem'));
  await expect(row(page, 'complaint_from')).toContainText(en('cheque.status.held_date_problem'));
  await expect(row(page, 'complaint_by')).toContainText(en('cheque.status.held_date_problem'));

  // Nothing is left to put in the calendar while the dates are held, so the button is not shown at all.
  await expect(page.getByRole('button', { name: en('cheque.calendar') })).toHaveCount(0);

  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-12');
  await expect(box(page).getByText(en('cheque.problem.before_earlier_step', {
    field: en('cheque.field.notice_date'), than: en('cheque.field.return_memo_date') }))).toHaveCount(0);
  // Received 28 November: 15 days end 13 December, a complaint from 14 December; 30 days end 13 January 2027,
  // a month ends 14 January, so the last day is 13 January 2027.
  await expect(row(page, 'pay').locator('time')).toHaveText('13 December 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('14 December 2026');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('13 January 2027');

  const back = page.waitForEvent('download');
  await page.getByRole('button', { name: en('cheque.calendar') }).click();
  const file = await readFile(await (await back).path(), 'utf8');
  // The calendar file folds long lines, so the names are checked on the unfolded text.
  const unfolded = file.replace(/\r?\n /g, '');
  // The pay day, 13 December, is already past, so only the complaint's last day comes into the file.
  expect(unfolded).toContain(en('cheque.step.complaint_by'));
  expect(unfolded).not.toContain(en('cheque.step.pay'));
  expect([...file.matchAll(/DTSTART;VALUE=DATE:(\d+)/g)].map((m) => m[1])).toContain('20270113');
});

test('a missing date asks for it, and month ends and leap years use the last day', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-11-30');
  await expect(row(page, 'present').locator('time')).toHaveText('28 February 2027');
  await expect(row(page, 'present')).toContainText(en('cheque.count.month_end'));
  // The later rows ask for the dates they need.
  await expect(row(page, 'notice')).toContainText(en('cheque.needs', { field: en('cheque.field.bank_information_date') }));
  await expect(row(page, 'pay')).toContainText(en('cheque.needs', { field: en('cheque.field.notice_received_date') }));
  await expect(row(page, 'complaint_by').locator('time')).toHaveCount(0);
  // A second cheque dated in a leap year: three months end on 29 February 2028.
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2027-11-30');
  await expect(row(page, 'present').locator('time')).toHaveText('29 February 2028');
});

test('a return memo on the last day to present shows the cheque presented in time', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-09-20');
  await page.getByLabel(en('doctype.date.return_memo_date')).fill('2026-12-20');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-12-23');
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-12-23');
  await expect(row(page, 'present').locator('time')).toHaveText('20 December 2026');
  // Information 21 December: 30 days end 20 January 2027.
  await page.getByLabel(en('cheque.label.bank_information_date')).fill('2026-12-21');
  await expect(row(page, 'notice').locator('time')).toHaveText('20 January 2027');
  // Nothing holds the pay and complaint rows: the memo on the last day shows the cheque presented in time.
  await expect(box(page).getByRole('alert')).toHaveText('');
  await expect(row(page, 'pay').locator('time')).toHaveText('7 January 2027');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('7 February 2027');
});

test('a notice whose receipt date is unknown keeps its day and asks for the receipt date', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.getByLabel(en('cheque.label.bank_information_date')).fill('2026-12-01');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-12-10');
  await expect(row(page, 'notice').locator('time')).toHaveText('31 December 2026');
  const needs = en('cheque.needs', { field: en('cheque.field.notice_received_date') });
  await expect(row(page, 'pay')).toContainText(needs);
  await expect(row(page, 'complaint_from')).toContainText(needs);
  await expect(row(page, 'complaint_by')).toContainText(needs);
  await expect(row(page, 'pay').locator('time')).toHaveCount(0);
  await expect(box(page).getByRole('alert')).toHaveText('');
});

// An old draft (no paperLayout) keeps the rule it shipped with: the box shows and warns, the paper prints neither of
// the box's own dates, and blank required notice dates only warn so the download stays open (a new draft blocks).
test('an old draft shows the box, warns without blocking, and its paper carries neither box date', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.waitForTimeout(2500);
  await removeStoredPaperLayout(page, TITLE);
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE);
  await openStep(page, en('stagesix_brief.step.court'));
  await expect(box(page)).toBeVisible();

  // Only the box's own two dates typed, the required notice dates left blank: the old draft warns, the download
  // stays open, and the box says the notice time could not be checked.
  await page.getByLabel(en('cheque.label.bank_information_date')).fill('2026-11-15');
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-12-21');
  await expect(row(page, 'notice').locator('time')).toHaveText('15 December 2026');
  await openTab(page, 'Check and download');
  await expect(page.locator('.check-verdict')).toContainText(/^Not ready/);
  await expect(page.getByText(en('export_panel.verdict.cheque_unchecked'))).toBeVisible();
  // The old draft only warns for the blank required dates, so the download is offered (a new draft blocks here).
  const requiredRow = page.locator('#panel-check').getByRole('list', { name: en('export_panel.checks_label') })
    .getByRole('listitem').filter({ hasText: en('export_panel.check.required_date_missing') });
  await expect(requiredRow).toContainText(en('export_panel.status.warn'));
  await expect(requiredRow).not.toContainText(en('export_panel.status.block'));
  await expect(page.getByRole('button', { name: 'Download Word file' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download anyway' })).toBeEnabled();

  // The notice dates typed too: information 15 November makes the last day 15 December, so a notice dated
  // 20 December is late. The verdict says Not ready and asks once; the download is still offered.
  await openTab(page, 'Brief');
  await openMore(page);
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-10-01');
  await page.getByLabel(en('doctype.date.presentation_date')).fill('2026-10-20');
  await page.getByLabel(en('doctype.date.return_memo_date')).fill('2026-10-22');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-12-20');
  await expect(box(page).getByRole('alert')).toHaveText(en('cheque.late'));
  await openTab(page, 'Check and download');
  await expect(page.locator('.check-verdict')).toContainText(/^Not ready/);
  await expect(page.getByRole('button', {
    name: 'The notice is out of time: it is dated 2026-12-20, after its last day 2026-12-15',
  })).toBeVisible();
  const anyway = page.getByRole('button', { name: 'Download anyway' });
  await expect(anyway).toBeEnabled();
  await anyway.click();
  const ask = page.getByRole('region', { name: 'Download anyway?' });
  const [file] = await Promise.all([page.waitForEvent('download'),
    ask.getByRole('button', { name: 'Yes, download anyway' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const text = wordText((await readDocxPart(new Uint8Array(await readFile(await file.path())), 'word/document.xml')) ?? '');
  // The paper's date line prints blank for this draft (no signature date typed), and neither box date is printed.
  expect(text).toContain('Date:');
  expect(text).not.toContain('15 November 2026');
  expect(text).not.toContain('21 December 2026');
  expect(text).not.toContain('2026-11-15');
  expect(text).not.toContain('2026-12-21');
});

test('another document type has no such box', async ({ page }) => {
  await open(page, 'notice_tpa_106');
  await expect(box(page)).toHaveCount(0);
});
