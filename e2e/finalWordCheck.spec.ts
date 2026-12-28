// The check of the final Word file (apps/web/src/features/finalWord), in the browser at 1280 x 800 and 375 x 812, in
// English and in Hindi. Only the outside world is faked (fixtures/flow.ts); the app, its export and its panel are the
// real ones. The edited file is the draft's own .docx download, changed inside the test with the repository's zip
// writer and reader: one paragraph wording only, one paragraph removed, one citation changed and one date changed.
// Each screen is checked for no sideways scroll, no cut-off text, no control over another and 44 px tap targets. The
// spec skips itself unless VITE_FINAL_WORD_CHECK is 'on'. Screenshots are written only when FINAL_WORD_SHOTS names a
// folder. Invented names and words only.
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { readZipEntry, writeZipStore } from '../apps/web/src/export/zip';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn } from './fixtures/flow';

const SHOTS = process.env.FINAL_WORD_SHOTS ?? '';
const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const TITLE = 'Invented final word draft';
const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');

// The draft's own file holds the cause title and the case details as paragraphs, so the edits are made there: the
// counsel's wording, a removed date and a changed date. A citation typed into the case details is held by the export
// until it is an authority in the Authorities tab, so no citation is changed in this file.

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

// The parts of a Word file the draft writes. Any part the writer leaves out is skipped.
const PARTS = [
  '[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml',
  'word/settings.xml', 'word/numbering.xml', 'word/fontTable.xml', 'word/webSettings.xml', 'word/theme/theme1.xml',
  'docProps/core.xml', 'docProps/app.xml',
];

const en = (key: string): string => translate('en', key);
const hi = (key: string): string => translate('hi', key);

const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(inflateRawSync(b));
const textOf = (bytes: Uint8Array | null): string | null => (bytes === null ? null : new TextDecoder().decode(bytes));

// The page is checked in the browser by a script string, as in the other specs. It returns a list of faults.
const auditScript = `(() => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const root = document.querySelector('[data-testid="draft-tool"]') || document.body;
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const labelOf = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return l;
    }
    return el.closest('label');
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim() !== '');

  const targets = root.querySelectorAll('button, select, input[type=radio], input[type=checkbox], input[type=file], [role=button]');
  for (const el of targets) {
    let box = null;
    let label = null;
    if (el.tagName === 'INPUT' && el.type !== 'file') {
      const lab = labelOf(el);
      if (lab && shown(lab)) { box = lab.getBoundingClientRect(); label = lab; }
      else if (shown(el)) box = el.getBoundingClientRect();
    } else if (shown(el)) {
      box = el.getBoundingClientRect();
    }
    if (box !== null && box.height < 43.5) out.push('tap target ' + Math.round(box.height) + ' px: ' + nameOf(label ?? el));
  }

  const edge = root.getBoundingClientRect();
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (root !== document.body && (r.left < edge.left - 0.5 || r.right > edge.right + 0.5)) out.push('outside the panel: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, p, h1, h2, h3, h4, li, span, strong, blockquote')) {
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')) continue;
    if (!shown(el)) continue;
    if (!(el.matches('button, select, textarea, input, label') || ownText(el))) continue;
    cands.push(el);
  }
  // An inline piece that wraps has one box per line, so each line is compared, not the box round the whole piece.
  const linesOf = (el) => Array.from(el.getClientRects());
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    for (let j = i + 1; j < cands.length; j += 1) {
      const b = cands[j];
      if (a.contains(b) || b.contains(a)) continue;
      const hit = linesOf(a).some((ra) => linesOf(b).some((rb) => {
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        return w > 2 && h > 2;
      }));
      if (hit) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;

/** The panel has no sideways scroll on the page and no fault from the audit. */
const check = async (page: Page, width: number, view: string): Promise<void> => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
  expect.soft(await page.evaluate<string[]>(auditScript), `${view} at ${width}px`).toEqual([]);
};

/** A screenshot of the panel for the report, only when a folder is named. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS === '') return;
  await page.locator('[data-testid="draft-tool"]').screenshot({ path: `${SHOTS}/${name}.png` });
};

const addParty = async (page: Page, name: string, role: 'Petitioner' | 'Respondent'): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** Signs in, makes the draft with two parties and the case details, and leaves it on the Export tab. */
const makeDraft = async (page: Page, width: number, title = TITLE): Promise<void> => {
  await page.setViewportSize({ width, height: width === PHONE.width ? PHONE.height : WIDE.height });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts', { exact: true }).fill('Invented petitioner was dismissed without notice on the invented day.');
  await page.getByLabel('Bare facts', { exact: true }).blur();
  await openStep(page, 'Court and counsel');
  const form = page.getByRole('region', { name: 'Case details' });
  for (const { label, value } of CASE_DETAILS) await form.getByLabel(label, { exact: true }).fill(value);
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

const documentXml = async (zip: Uint8Array): Promise<string> => {
  const text = textOf(await readZipEntry(zip, 'word/document.xml', inflate));
  if (text === null) throw new Error('the downloaded file has no word/document.xml');
  return text;
};

/** Changes the file's document part with edit and writes every part back, with the repository's zip writer. */
const rewrite = async (zip: Uint8Array, edit: (xml: string) => string): Promise<Uint8Array> => {
  const encoder = new TextEncoder();
  const entries: { name: string; data: Uint8Array }[] = [];
  for (const name of PARTS) {
    const data = await readZipEntry(zip, name, inflate);
    if (data === null) continue;
    entries.push({ name, data: name === 'word/document.xml' ? encoder.encode(edit(textOf(data) ?? '')) : data });
  }
  return writeZipStore(entries);
};

/** Puts other text where one stood; the test fails if the words are not in the file. */
const replaceWords = (xml: string, from: string, to: string): string => {
  if (!xml.includes(from)) throw new Error(`the draft's file has no "${from}"`);
  return xml.replace(from, to);
};

/** Takes out the whole paragraph that holds the words. */
const removeParagraph = (xml: string, words: string): string => {
  const at = xml.indexOf(words);
  if (at < 0) throw new Error(`the draft's file has no paragraph with "${words}"`);
  const start = Math.max(xml.lastIndexOf('<w:p>', at), xml.lastIndexOf('<w:p ', at));
  const end = xml.indexOf('</w:p>', at) + '</w:p>'.length;
  return xml.slice(0, start) + xml.slice(end);
};

/** The edited file: a wording change, a removed date paragraph and a changed date. */
const editedFrom = (zip: Uint8Array): Promise<Uint8Array> => rewrite(zip, (xml) => {
  let out = replaceWords(xml, 'Invented Side', 'Invented Client');
  out = removeParagraph(out, '12 March 2030');
  out = replaceWords(out, 'sitting of 3 March 2026', 'sitting of 13 March 2026');
  return out;
});

/** Opens the check from the More menu of the draft. */
const openCheck = async (page: Page, label: string, moreLabel: string): Promise<void> => {
  const more = page.getByRole('button', { name: moreLabel, exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByTestId('draft-tool')).toBeVisible();
};

/** Chooses a file in the check, as the advocate does with the file box. */
const choose = async (page: Page, label: string, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> => {
  await page.getByLabel(label, { exact: true }).setInputFiles(file);
};

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test.describe('the check of the final Word file', () => {
  test.skip(process.env.VITE_FINAL_WORD_CHECK !== 'on', 'the check of the final Word file is switched off unless VITE_FINAL_WORD_CHECK is on');
  test.use({ deviceScaleFactor: 2 });

  test('1280 with the mouse: the edited file gives the differences, and the draft is unchanged after the check', async ({ page }) => {
    test.setTimeout(300_000);
    await makeDraft(page, WIDE.width);
    const original = await documentXml(await downloadDocx(page));
    const edited = await editedFrom(await downloadDocx(page));

    await openCheck(page, en('final_word.open'), 'More');
    await choose(page, en('final_word.file'), { name: 'edited-invented.docx', mimeType: DOCX, buffer: Buffer.from(edited) });
    const list = page.getByTestId('draft-tool').getByRole('list');
    await expect(page.getByText(/Look at these places \(\d+\)/)).toBeVisible({ timeout: 20_000 });
    await expect(list).toContainText('Date no longer in the file: 12 March 2030');
    await expect(list).toContainText('Date no longer in the file: 3 March 2026');
    await expect(list).toContainText('Date not in the draft: 13 March 2026');
    await expect(list, 'a changed wording is not a finding').not.toContainText('Invented Client');
    await expect(list, 'the removed paragraph is named by its date only').not.toContainText('Invented Town');
    await check(page, WIDE.width, 'the findings');
    await shot(page, 'final-word-en-1280');

    await page.getByRole('button', { name: en('final_word.close'), exact: true }).click();
    await expect(page.getByTestId('draft-tool')).toBeHidden();
    // Closing the check writes nothing: the draft's file is the same as before.
    expect(await documentXml(await downloadDocx(page))).toBe(original);
  });

  test('the unchanged download gives no differences', async ({ page }) => {
    test.setTimeout(240_000);
    await makeDraft(page, WIDE.width);
    const unchanged = await downloadDocx(page);
    await openCheck(page, en('final_word.open'), 'More');
    await choose(page, en('final_word.file'), { name: 'unchanged-invented.docx', mimeType: DOCX, buffer: Buffer.from(unchanged) });
    await expect(page.getByText(en('final_word.none'))).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Look at these places/)).toHaveCount(0);
  });

  test('a file that is not a Word file, an older .doc and an empty file are each refused with their own message', async ({ page }) => {
    test.setTimeout(240_000);
    await makeDraft(page, WIDE.width);
    await openCheck(page, en('final_word.open'), 'More');
    const field = en('final_word.file');

    await choose(page, field, { name: 'plain-invented.docx', mimeType: DOCX, buffer: Buffer.from('Invented plain words, not a zip file.') });
    await expect(page.getByTestId('draft-tool').getByRole('alert')).toHaveText(en('final_word.not_read'));

    await choose(page, field, { name: 'old-invented.doc', mimeType: 'application/msword', buffer: Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.from('WordDocument', 'utf16le'),
      Buffer.from([0xec, 0xa5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]) });
    await expect(page.getByTestId('draft-tool').getByRole('alert')).toHaveText(en('final_word.old_doc'));

    await choose(page, field, { name: 'empty-invented.docx', mimeType: DOCX, buffer: Buffer.alloc(0) });
    await expect(page.getByTestId('draft-tool').getByRole('alert')).toHaveText(en('final_word.not_read'));
    await expect(page.getByText(en('final_word.none'))).toHaveCount(0);
  });

  test('keyboard only at 1280: focus goes into the check, stays visible, and comes back on closing', async ({ page }) => {
    test.setTimeout(300_000);
    await makeDraft(page, WIDE.width);
    const unchanged = await downloadDocx(page);
    await page.getByRole('button', { name: 'More', exact: true }).focus();
    await page.keyboard.press('Enter');
    // Tab until the check's button has the focus, as a keyboard user would.
    for (let i = 0; i < 40; i += 1) {
      if (await page.getByRole('button', { name: en('final_word.open'), exact: true }).evaluate((el) => el === el.ownerDocument.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    const panel = page.getByTestId('draft-tool');
    await expect(panel).toBeVisible();
    await expect.poll(() => panel.evaluate((el) => el.contains(el.ownerDocument.activeElement))).toBe(true);

    // Focus is on the file box; the file is attached to it. The keyboard's Enter did not open a chooser in this browser.
    await page.getByLabel(en('final_word.file'), { exact: true }).setInputFiles({ name: 'unchanged-invented.docx', mimeType: DOCX, buffer: Buffer.from(unchanged) });
    await expect(page.getByText(en('final_word.none'))).toBeVisible({ timeout: 20_000 });

    // Tab reaches Close, and Enter closes the check.
    for (let i = 0; i < 10; i += 1) {
      if (await page.getByRole('button', { name: en('final_word.close'), exact: true }).evaluate((el) => el === el.ownerDocument.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(page.getByRole('button', { name: en('final_word.close'), exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    // Focus must not fall to the page body when the check closes.
    await expect.poll(() => page.evaluate<string>("document.activeElement?.tagName ?? 'NONE'")).not.toBe('BODY');
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(WIDE.width);
  });

  test('375 in English: the findings fit and the audit finds nothing', async ({ page }) => {
    test.setTimeout(300_000);
    await makeDraft(page, PHONE.width);
    const original = await downloadDocx(page);
    const edited = await editedFrom(original);
    await openCheck(page, en('final_word.open'), 'More');
    await choose(page, en('final_word.file'), { name: 'edited-invented.docx', mimeType: DOCX, buffer: Buffer.from(edited) });
    await expect(page.getByText(/Look at these places \(\d+\)/)).toBeVisible({ timeout: 20_000 });
    await check(page, PHONE.width, 'the findings');
    await shot(page, 'final-word-en-375');
  });

  for (const width of [WIDE.width, PHONE.width]) {
  test(`${width} in Hindi: the findings are in Hindi and the audit finds nothing`, async ({ page }) => {
    test.setTimeout(300_000);
    await makeDraft(page, width);
    const edited = await editedFrom(await downloadDocx(page));
    await openSettings(page);
    await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
    await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
    const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation', { name: hi('workspace.nav.main') })
      .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
    await page.getByRole('button', { name: TITLE }).click();
    await openCheck(page, hi('final_word.open'), hi('polish_shell.more'));
    await choose(page, hi('final_word.file'), { name: 'edited-invented.docx', mimeType: DOCX, buffer: Buffer.from(edited) });
    await expect(page.getByText(/इन जगहों को देखें/)).toBeVisible({ timeout: 20_000 });
    await check(page, width, 'the findings in Hindi');
    const panelText = await page.getByTestId('draft-tool').innerText();
    for (const key of ['final_word.open', 'final_word.intro', 'final_word.limits', 'final_word.file', 'final_word.close']) {
      expect(panelText, `the English of ${key} is not on the panel`).not.toContain(en(key));
    }
    if (width === WIDE.width) await shot(page, 'final-word-hi-1280');
  });
  }
});
