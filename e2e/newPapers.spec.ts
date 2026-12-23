// The papers on trial in the real app: the vakalatnama made from an open draft, and the three new document types. The
// switch is off in the normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'. Invented names only.
// Screenshots go to PAPERS_SHOT_DIR (default /tmp/new-papers).
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { addParty, expectNoHorizontalScroll, fakeWorld, openStep, reopenDraft, showDrafts, signIn } from './fixtures/flow';

const SHOTS = process.env.PAPERS_SHOT_DIR ?? '/tmp/new-papers';
const TITLE = 'Invented new paper';
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 2 });
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

const open = async (page: Page, docType: string | null): Promise<void> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(TITLE);
  if (docType !== null) {
    await page.getByRole('radio', { name: 'Other document types' }).check();
    await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
};
const panel = (page: Page) => page.getByRole('region', { name: en('vakalatnama.open') });
const openPanel = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
  await expect(panel(page)).toBeVisible();
};

test('the vakalatnama keeps what is typed and downloads a Word file', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1800 });
  await open(page, null);
  await openStep(page, 'Parties');
  await addParty(page, 'Invented Vaidehi');
  await addParty(page, 'Invented Board of Clerks', 'Respondent');
  await openPanel(page);
  await expect(panel(page).getByRole('checkbox', { name: 'Invented Vaidehi' })).toBeChecked();
  await panel(page).getByLabel(en('vakalatnama.advocates')).fill('Invented Mira, UP 0000/2020');
  await panel(page).getByLabel(en('vakalatnama.address')).fill('9 Invented Chambers');
  await panel(page).getByLabel(en('vakalatnama.settle')).check();
  await panel(page).screenshot({ path: `${SHOTS}/1-vakalatnama.png` });
  const waiting = page.waitForEvent('download');
  await panel(page).getByRole('button', { name: en('vakalatnama.download') }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/vakalatnama\.docx$/);
  await file.saveAs(`${SHOTS}/vakalatnama.docx`);
  expect((await readFile(`${SHOTS}/vakalatnama.docx`)).subarray(0, 2).toString()).toBe('PK');
  await expect(panel(page).getByRole('status')).toHaveText(en('vakalatnama.downloaded'));

  await page.reload();
  await signIn(page);
  await reopenDraft(page, TITLE);
  await openPanel(page);
  await expect(panel(page).getByLabel(en('vakalatnama.advocates'))).toHaveValue('Invented Mira, UP 0000/2020');
  await expect(panel(page).getByLabel(en('vakalatnama.settle'))).toBeChecked();
});

test('the vakalatnama fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, null);
  await openPanel(page);
  await expectNoHorizontalScroll(page, 360, 'the vakalatnama');
  await panel(page).screenshot({ path: `${SHOTS}/2-vakalatnama-phone.png` });
});

for (const [at, id] of ['other_party_application', 'interim_order_application', 'writ_rejoinder_affidavit'].entries()) {
  test(`${id} opens with its own questions`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1800 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await open(page, id);
    await openStep(page, 'Questions about the case');
    await page.screenshot({ path: `${SHOTS}/${at + 3}-${id}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}
