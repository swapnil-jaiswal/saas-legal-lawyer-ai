// The full final Word check at 1280 x 800, 390 x 844 and 375 x 812: the empty state (no file chosen yet) and the
// same edited file with long invented names and a long title, each opened from the More menu of a draft. Every screen
// is checked for no sideways scroll, no control under another element, no text cut off, 44 px tap targets, the same
// words at every width, the file box by click and by keyboard, and focus after Close. The helpers follow
// finalWordCheck.spec.ts; the outside world is faked by fixtures/flow.ts. The spec skips itself unless
// VITE_FINAL_WORD_CHECK is 'on'. Invented names and words only.
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { readZipEntry, writeZipStore } from '../apps/web/src/export/zip';
import { translate } from '../packages/core/src/i18n';
import { addParty, fakeWorld, fillRequiredSections, openNewDraft, openStep, openTab, setCaseDetail, signIn } from './fixtures/flow';
import { AUDIT } from './fixtures/widthAudit';

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const SMALL = { width: 375, height: 812 };
const WIDTHS = [WIDE, PHONE, SMALL] as const;
const TITLE = 'Invented width check draft';
const LONG_TITLE = 'Invented width check draft with a very long invented title that keeps on running across the whole check panel';
const SHORT_A = ['Zorvan', 'Quillfeather'].join(' ');
const SHORT_B = ['Mirel', 'Tandakar'].join(' ');
const LONG_A = 'Invented Longname Zorvanthal Quillfeatherstone Ambrewood Kestrelmoor Hallowmere';
const LONG_B = 'Invented Longname Mirelessa Tandakarovich Belgrandine Osterwynd Pellingstone';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const en = (key: string): string => translate('en', key);
const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(inflateRawSync(b));
const textOf = (bytes: Uint8Array | null): string | null => (bytes === null ? null : new TextDecoder().decode(bytes));

// The parts of a Word file the draft writes; a part the writer leaves out is skipped.
const PARTS = [
  '[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml',
  'word/settings.xml', 'word/numbering.xml', 'word/fontTable.xml', 'word/webSettings.xml', 'word/theme/theme1.xml',
  'docProps/core.xml', 'docProps/app.xml',
];

const CASE_DETAILS: readonly { label: string; value: string }[] = [
  { label: 'Court', value: 'Invented Court Line' },
  { label: 'Bench', value: 'Invented Bench, sitting of 3 March 2026' },
  { label: 'Case number', value: 'Invented Case 42' },
  { label: 'Advocate name', value: 'Invented Advocate Name' },
  { label: 'Advocate enrolment', value: 'ENR-0-0' },
  { label: 'Counsel for', value: 'Invented Side' },
  { label: 'Deponent', value: 'Invented Deponent Name' },
  { label: 'Place', value: 'Invented Town' },
  { label: 'Date', value: '12 March 2030' },
];

/** No sideways scroll on the page and no fault from the audit, at this width. */
const check = async (page: Page, width: number, view: string): Promise<void> => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(width);
  expect(await page.evaluate<string[]>(AUDIT('document.querySelector(\'[data-testid="draft-tool"]\')')), `${view} at ${width}px`).toEqual([]);
};

/** The panel's words, with the spacing of each width folded, so the widths can be compared. */
const wordsOf = async (page: Page): Promise<string> =>
  (await page.getByTestId('draft-tool').innerText()).replace(/\s+/g, ' ').trim();

/** Signs in, makes a draft with two parties and the case details, and leaves it on the Export tab. */
const makeDraft = async (page: Page, title: string, nameA: string, nameB: string): Promise<void> => {
  await page.setViewportSize(WIDE);
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await addParty(page, nameA, 'Petitioner');
  await addParty(page, nameB, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts', { exact: true }).fill('Invented petitioner was dismissed without notice on the invented day.');
  await page.getByLabel('Bare facts', { exact: true }).blur();
  await openStep(page, 'Court and counsel');
  const form = page.getByRole('region', { name: 'Case details' });
  for (const { label, value } of CASE_DETAILS) await setCaseDetail(page, label, value, form);
  // The required sections get text and the earlier-petition choice is made, so nothing stops the download; the case
  // details typed above stay (the helper fills only empty ones).
  await fillRequiredSections(page, title);
};

/** The draft's own Word file, as the Export tab downloads it. */
const downloadDocx = async (page: Page): Promise<Uint8Array> => {
  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  return new Uint8Array(await readFile(await file.path()));
};

/** The draft's file with one date changed: the check then lists differences to draw. */
const editedFrom = async (zip: Uint8Array): Promise<Uint8Array> => {
  const encoder = new TextEncoder();
  const entries: { name: string; data: Uint8Array }[] = [];
  for (const name of PARTS) {
    const data = await readZipEntry(zip, name, inflate);
    if (data === null) continue;
    if (name !== 'word/document.xml') {
      entries.push({ name, data });
      continue;
    }
    const xml = textOf(data) ?? '';
    if (!xml.includes('sitting of 3 March 2026')) throw new Error('the draft\'s file has no "sitting of 3 March 2026"');
    entries.push({ name, data: encoder.encode(xml.replace('sitting of 3 March 2026', 'sitting of 13 March 2026')) });
  }
  return writeZipStore(entries);
};

/** Opens the check from the More menu of the draft. */
const openCheck = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  // The More menu's own item: the Check and download tab offers a button with the same words.
  await page.locator('button[data-closes-menu]').getByText(en('final_word.open'), { exact: true }).click();
  await expect(page.getByTestId('draft-tool')).toBeVisible();
};

const fileBox = (page: Page) => page.getByLabel(en('final_word.file'), { exact: true });
const closeButton = (page: Page) => page.getByRole('button', { name: en('final_word.close'), exact: true });
const countLine = (page: Page) => page.getByTestId('draft-tool').getByText(/\d+ differences, \d+ of them small \(spaces or quote marks\)/);

/** Chooses the edited file in the file box; the count line is shown when the file is read. */
const chooseEdited = async (page: Page, edited: Uint8Array): Promise<void> => {
  await fileBox(page).setInputFiles({ name: 'edited-invented.docx', mimeType: DOCX, buffer: Buffer.from(edited) });
  await expect(countLine(page)).toBeVisible({ timeout: 20_000 });
};

/** Tab from wherever the panel has the focus until the file box has it, as a keyboard user reaches it. */
const tabToFileBox = async (page: Page): Promise<void> => {
  const panel = page.getByTestId('draft-tool');
  await expect.poll(() => panel.evaluate((el) => el.contains(el.ownerDocument.activeElement))).toBe(true);
  for (let i = 0; i < 30; i += 1) {
    if (await fileBox(page).evaluate((el) => el === el.ownerDocument.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(fileBox(page)).toBeFocused();
};

test.describe('the check of the final Word file at 375, 390 and 1280', () => {
  test.skip(process.env.VITE_FINAL_WORD_CHECK !== 'on', 'the check of the final Word file is switched off unless VITE_FINAL_WORD_CHECK is on');
  test.use({ deviceScaleFactor: 1 });

  test('the empty state (no file chosen) fits at each width, with the same words and a Close that works', async ({ page }) => {
    test.setTimeout(240_000);
    await makeDraft(page, TITLE, SHORT_A, SHORT_B);
    const seen: string[] = [];
    for (const { width, height } of WIDTHS) {
      await page.setViewportSize({ width, height });
      await openCheck(page);
      await expect(page.getByText(en('final_word.intro'))).toBeVisible();
      await expect(page.getByText(en('final_word.full.compared'))).toBeVisible();
      await expect(fileBox(page)).toBeVisible();
      await expect(countLine(page), 'no count before a file is chosen').toHaveCount(0);
      await check(page, width, 'the empty state');
      seen.push(await wordsOf(page));
      await closeButton(page).click();
      await expect(page.getByTestId('draft-tool')).toBeHidden();
    }
    expect(seen[1], 'the same words at 390 and at 1280').toBe(seen[0]);
    expect(seen[2], 'the same words at 375 and at 1280').toBe(seen[0]);
  });

  test('long invented names and a long title: the differences fit at each width, the file box works by click and by keyboard', async ({ page }) => {
    test.setTimeout(420_000);
    await makeDraft(page, LONG_TITLE, LONG_A, LONG_B);
    const edited = await editedFrom(await downloadDocx(page));
    const seen: string[] = [];
    for (const { width, height } of WIDTHS) {
      await page.setViewportSize({ width, height });
      // By click: the file is chosen with the mouse-driven file box, and the list fits.
      await openCheck(page);
      await chooseEdited(page, edited);
      await expect(page.getByTestId('draft-tool').getByRole('list')).toContainText('3 March 2026');
      await expect(page.getByTestId('draft-tool').getByRole('list')).toContainText('13 March 2026');
      await check(page, width, 'the differences (click)');
      seen.push(await wordsOf(page));
      await closeButton(page).click();
      await expect(page.getByTestId('draft-tool')).toBeHidden();

      // By keyboard: the panel is reopened, Tab reaches the file box, and the same file gives the same differences.
      await openCheck(page);
      await tabToFileBox(page);
      await fileBox(page).setInputFiles({ name: 'edited-invented.docx', mimeType: DOCX, buffer: Buffer.from(edited) });
      await expect(countLine(page)).toBeVisible({ timeout: 20_000 });
      await check(page, width, 'the differences (keyboard)');
      expect(await wordsOf(page), `the keyboard differences at ${width}px`).toBe(seen[seen.length - 1]);
      await closeButton(page).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('draft-tool')).toBeHidden();
    }
    expect(seen[1], 'the same words at 390 and at 1280').toBe(seen[0]);
    expect(seen[2], 'the same words at 375 and at 1280').toBe(seen[0]);
  });

  test('Close gives the focus back to the More button at each width', async ({ page }) => {
    test.setTimeout(240_000);
    await makeDraft(page, TITLE, SHORT_A, SHORT_B);
    for (const { width, height } of WIDTHS) {
      await page.setViewportSize({ width, height });
      await openCheck(page);
      await closeButton(page).click();
      await expect(page.getByTestId('draft-tool')).toBeHidden();
      await expect(page.getByRole('button', { name: 'More', exact: true }), `focus back on More at ${width}px`).toBeFocused();
    }
  });
});
