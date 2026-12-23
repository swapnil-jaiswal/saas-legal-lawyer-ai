// "Dates under section 138", beside the date boxes of a section 138 notice, checked in the real app: the days worked
// out from invented dates, a typed date kept after the draft is closed and opened again, the calendar file, the
// keyboard, a phone and Hindi. The switch is off in the normal build, so the spec skips itself unless
// VITE_CHEQUE_DATES is 'on'. Screenshots go to CHEQUE_SHOT_DIR (default /tmp/cheque-dates).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { expectNoHorizontalScroll, fakeWorld, openSettings, openStep, reopenDraft, showDrafts, signIn } from './fixtures/flow';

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
const fill = async (page: Page): Promise<void> => {
  await page.getByLabel(en('doctype.date.cheque_date')).fill('2026-10-01');
  await page.getByLabel(en('doctype.date.presentation_date')).fill('2026-10-20');
  await page.getByLabel(en('doctype.date.return_memo_date')).fill('2026-10-22');
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-10');
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-24');
};
const row = (page: Page, step: string) => box(page).getByRole('listitem').filter({ hasText: en(`cheque.step.${step}`) }).first();

test('shows each day, keeps the typed dates and makes the calendar file', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 3000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(box(page).locator('time')).toHaveCount(0);
  await expect(page.getByText(en('doctype.limitation_notice'))).toHaveCount(0);
  await box(page).screenshot({ path: `${SHOTS}/1-empty.png` });

  await fill(page);
  // Received 24 November: 15 days end 9 December, a complaint from 10 December to 10 January 2027, a Sunday.
  await expect(row(page, 'present').locator('time')).toHaveText('1 January 2027');
  await expect(row(page, 'notice').locator('time')).toHaveText('21 November 2026');
  await expect(row(page, 'pay').locator('time')).toHaveText('9 December 2026');
  await expect(row(page, 'complaint_from').locator('time')).toHaveText('10 December 2026');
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
  await page.getByLabel(en('cheque.label.notice_received_date')).fill('2026-11-24');
  await page.waitForTimeout(2500);
  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE);
  await openStep(page, en('stagesix_brief.step.court'));
  await expect(page.getByLabel(en('cheque.label.notice_received_date'))).toHaveValue('2026-11-24');
  await expect(row(page, 'complaint_by').locator('time')).toHaveText('10 January 2027');
  expect(errors).toEqual([]);
});

test('fits a phone, and speaks Hindi', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await fill(page);
  await expectNoHorizontalScroll(page, 375, 'cheque dates');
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
  await expectNoHorizontalScroll(page, 375, 'cheque dates in Hindi');
  await hindi.screenshot({ path: `${SHOTS}/4-phone-hindi.png` });
});

test('a notice counted from the return memo is told as maybe late', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 3000 });
  await open(page);
  await fill(page);
  await page.getByLabel(en('doctype.date.notice_date')).fill('2026-11-23');
  // The notice is counted from the return memo here, so the warning is the milder one.
  await expect(box(page).getByRole('alert')).toHaveText(en('cheque.maybe_late'));
  await expect(box(page).getByText(en('cheque.status.held_maybe_late'))).toHaveCount(3);
  await box(page).screenshot({ path: `${SHOTS}/5-late.png` });
});

test('another document type has no such box', async ({ page }) => {
  await open(page, 'notice_tpa_106');
  await expect(box(page)).toHaveCount(0);
});
