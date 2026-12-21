// End-to-end "one PDF for e-filing" for an appeal: the ticked impugned order comes first after the main paper, the
// impugned order's file is required, an appeal with no tick is blocked, one PDF per application keeps the impugned
// order in the appeal's own file, old stored settings with both checkboxes off still make one joined PDF, and a reload
// gives the same file once the files are chosen again. Every name, word and page is invented here; the input PDFs
// are built with pdf-lib and the finished file is read back with the project's pdfjs-dist (text and bookmarks).
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ACCOUNT_SUB, expectNoHorizontalScroll, fakeWorld, openStep, openTab, reopenDraft, showDrafts, signIn,
  waitForPdfFilesRead,
} from './fixtures/flow';

const IMPUGNED_REASON = 'No annexure is ticked as the impugned order or decree. Tick it in the annexure list; the appeal cannot be exported until you do.';
const MISSING_REASON = 'The PDF is not made yet: choose the file of every annexure and of the main paper first.';
const NOT_READ_REASON = 'The PDF is not made yet: a file is still being read.';

const buildPdf = async (words: readonly string[]): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of words) doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
};

interface OutlineEntry { title: string; page: number }
interface PdfRead { pageCount: number; pageTexts: string[]; outline: OutlineEntry[] }

/** Reads each page's text and the outline of a finished PDF with the project's own PDF reader. */
const readPdf = async (bytes: Uint8Array): Promise<PdfRead> => {
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const pageTexts: string[] = [];
  for (let at = 1; at <= pdf.numPages; at += 1) {
    const page = await pdf.getPage(at);
    const content = await page.getTextContent();
    pageTexts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  const outline: OutlineEntry[] = [];
  for (const entry of (await pdf.getOutline()) ?? []) {
    const dest = entry.dest;
    const named = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(named)) throw new Error('a bookmark points nowhere');
    outline.push({ title: entry.title, page: (await pdf.getPageIndex(named[0] as never)) + 1 });
  }
  const pageCount = pdf.numPages;
  await pdf.cleanup();
  return { pageCount, pageTexts, outline };
};

/** Every invented word appears once, on its own page, in exactly this order. */
const expectPageWords = (result: PdfRead, words: readonly string[]): void => {
  expect(result.pageCount).toBe(words.length);
  words.forEach((word, at) => expect(result.pageTexts[at], `page ${at + 1} holds ${word}`).toContain(word));
  const all = result.pageTexts.join(' ');
  for (const word of words) expect(all.split(word).length - 1, `${word} appears once`).toBe(1);
};

const createDraft = async (page: Page, title: string, appeal: boolean): Promise<void> => {
  await showDrafts(page);
  const newDraft = page.getByRole('button', { name: '+ New draft' });
  if (await newDraft.isVisible()) await newDraft.click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  if (appeal) {
    await page.getByRole('radio', { name: 'Other document types', exact: true }).check();
    await page.getByLabel('Document type', { exact: true }).selectOption('first_appeal');
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

interface AnnexureInput { description: string; impugned?: boolean; filedWith?: string }

const addAnnexures = async (page: Page, annexures: readonly AnnexureInput[]): Promise<void> => {
  await openStep(page, 'Annexures');
  for (const annexure of annexures) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(annexure.description);
    if (annexure.filedWith !== undefined) {
      await page.getByLabel('Filed with', { exact: true }).last().selectOption({ label: annexure.filedWith });
    }
  }
  for (let at = 0; at < annexures.length; at += 1) {
    if (annexures[at]?.impugned === true) {
      await page.getByLabel('This is the impugned order or decree').nth(at).check();
    }
  }
};

const openPanel = async (page: Page): Promise<Locator> => {
  await openTab(page, 'Check and download');
  const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
  const toggle = page.getByRole('button', { name: 'One PDF for e-filing' });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(panel.getByLabel('The finished Word file, saved as PDF')).toBeVisible();
  return panel;
};

const rowOf = (panel: Locator, description: string): Locator =>
  panel.getByRole('listitem').filter({ hasText: description });

const choose = async (panel: Locator, input: Locator, name: string, words: readonly string[]): Promise<void> => {
  await input.setInputFiles({ name, mimeType: 'application/pdf', buffer: await buildPdf(words) });
  await waitForPdfFilesRead(panel);
};

/** Clicks Make, waits for the saved line and reads every downloaded file. */
const makeAndRead = async (page: Page, panel: Locator, count: number): Promise<{ name: string; read: PdfRead }[]> => {
  const downloads: { name: string; bytes: Promise<Uint8Array> }[] = [];
  page.on('download', (download) => {
    downloads.push({
      name: download.suggestedFilename(),
      bytes: download.path().then(async (path) => {
        if (path === null) throw new Error('the download has no file');
        return new Uint8Array(await readFile(path));
      }),
    });
  });
  await panel.getByRole('button', { name: 'Make the PDF' }).click();
  await expect(panel.getByText(`Files made: ${count}`, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => downloads.length, { timeout: 30_000 }).toBe(count);
  const read: { name: string; read: PdfRead }[] = [];
  for (const download of downloads) read.push({ name: download.name, read: await readPdf(await download.bytes) });
  return read;
};

/** Patches a stored draft's annexure count check: waits until the autosave has written the annexures. */
const storedAnnexureCount = (page: Page, title: string): Promise<number> =>
  page.evaluate<number>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readonly');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    db.close();
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return 0;
    const annexures = record.body && Array.isArray(record.body.annexures) ? record.body.annexures : [];
    return annexures.filter((a) => typeof a.description === 'string' && a.description !== '').length;
  })(${JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title })})`);

/** Writes an old filing record straight into the stored draft, as an older copy would hold it. */
const setStoredFiling = async (page: Page, title: string, filing: Record<string, unknown>): Promise<void> => {
  const done = await page.evaluate<boolean>(`(async ({ dbName, title, filing }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    store.put({ ...record, body: { ...record.body, 'pdf-filing': filing } }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, filing })})`);
  expect(done, 'the stored draft was found').toBe(true);
};

const D_UNDER = 'Notice to Zorvan Quillfeather';
const D_ORDER = 'Impugned decree of Mirel Tandakar';
const D_REPLY = 'Reply of Mira Vellomar';

const MAIN_WORDS = ['zephyrmainone', 'zephyrmaintwo'];
const UNDER_WORDS = ['zephyrfirstone', 'zephyrfirsttwo', 'zephyrfirstthree'];
const ORDER_WORDS = ['zephyrorderone', 'zephyrordertwo'];
const REPLY_WORDS = ['zephyrreplyone'];
const JOINED_WORDS = [...MAIN_WORDS, ...ORDER_WORDS, ...UNDER_WORDS, ...REPLY_WORDS];

interface AppealBook { title: string; panel: Locator }

/** A first appeal with three annexures, the second ticked as the impugned order and every file chosen. */
const readyAppeal = async (page: Page, title: string): Promise<AppealBook> => {
  await createDraft(page, title, true);
  await addAnnexures(page, [
    { description: D_UNDER },
    { description: D_ORDER, impugned: true },
    { description: D_REPLY },
  ]);
  const panel = await openPanel(page);
  const boxes = panel.getByLabel(/^The file of /);
  await expect(boxes).toHaveCount(3);
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', MAIN_WORDS);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', UNDER_WORDS);
  await choose(panel, rowOf(panel, D_ORDER).getByLabel(/^The file of /), 'order.pdf', ORDER_WORDS);
  await choose(panel, rowOf(panel, D_REPLY).getByLabel(/^The file of /), 'reply.pdf', REPLY_WORDS);
  return { title, panel };
};

test('appeal: one joined PDF puts the main paper, the impugned order once, then the other annexures, in order, with bookmarks', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const { title, panel } = await readyAppeal(page, 'Invented appeal joined order');

  // Default mode: one joined PDF for the whole filing.
  await expect(panel.getByLabel('One file for the whole filing')).toBeChecked();
  await expect(panel.getByLabel('One PDF per application')).not.toBeChecked();
  // The order rows: main paper, then the ticked impugned order first, then the rest in list order.
  const headings = await panel.getByRole('heading', { level: 3 }).allTextContents();
  expect(headings).toHaveLength(4);
  expect(headings[0]).toBe(title);
  const labels = headings.slice(1).map((one) => one.trim());
  expect(labels.every((one) => /^Annexure No\. \d+$/.test(one))).toBe(true);
  expect(new Set(labels).size).toBe(3);

  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const files = await makeAndRead(page, panel, 1);
  expect(files).toHaveLength(1);
  expect(files[0]?.name).toMatch(/-filing\.pdf$|\.pdf$/);

  const joined = files[0]!.read;
  expectPageWords(joined, JOINED_WORDS);
  expect(joined.pageTexts.join(' ').split('zephyrorder').length - 1, 'the impugned order words appear as many pages as it has').toBe(2);

  // Bookmarks name the papers in the same order and point at the first page of each.
  const expectedOutline: OutlineEntry[] = [
    { title, page: 1 },
    { title: `${labels[0]} ${D_ORDER}`, page: 1 + MAIN_WORDS.length },
    { title: `${labels[1]} ${D_UNDER}`, page: 1 + MAIN_WORDS.length + ORDER_WORDS.length },
    { title: `${labels[2]} ${D_REPLY}`, page: 1 + MAIN_WORDS.length + ORDER_WORDS.length + UNDER_WORDS.length },
  ];
  expect(joined.outline).toEqual(expectedOutline);

  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('appeal: Make is off with its reason until the impugned order file is chosen', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraft(page, 'Invented appeal missing order file', true);
  await addAnnexures(page, [
    { description: D_UNDER },
    { description: D_ORDER, impugned: true },
    { description: D_REPLY },
  ]);
  const panel = await openPanel(page);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', ['missingappealone']);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', ['missingfirstone']);
  await choose(panel, rowOf(panel, D_REPLY).getByLabel(/^The file of /), 'reply.pdf', ['missingreplyone']);
  await expect(make).toBeDisabled();
  await expect(panel.getByText(MISSING_REASON, { exact: true }).first()).toBeVisible();
  await expect(panel.getByText(NOT_READ_REASON, { exact: true })).toHaveCount(0);

  await choose(panel, rowOf(panel, D_ORDER).getByLabel(/^The file of /), 'order.pdf', ['missingorderone']);
  await expect(make).toBeEnabled();
  await expect(panel.getByText(MISSING_REASON, { exact: true })).toHaveCount(0);
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('appeal: no annexure ticked keeps Make off with the impugned-order reason (375 px)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 375, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraft(page, 'Invented appeal unticked order', true);
  await addAnnexures(page, [{ description: D_UNDER }, { description: D_ORDER }]);
  const panel = await openPanel(page);
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', ['untickedmainone']);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', ['untickedfirstone']);
  await choose(panel, rowOf(panel, D_ORDER).getByLabel(/^The file of /), 'order.pdf', ['untickedorderone']);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeDisabled();
  await expect(panel.getByText(IMPUGNED_REASON, { exact: true }).first()).toBeVisible();
  await expectNoHorizontalScroll(page, 375, 'unticked appeal panel');
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('appeal: one PDF per application keeps the impugned order in the appeal PDF and blocks it filed elsewhere', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraft(page, 'Invented appeal split packets', true);
  await addAnnexures(page, [
    { description: D_ORDER, impugned: true },
    { description: D_UNDER, filedWith: 'Condonation of delay' },
  ]);
  const panel = await openPanel(page);
  await panel.getByLabel('One PDF per application').check();
  await expect(panel.getByLabel('One PDF per application')).toBeChecked();
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'appeal.pdf', ['valleyappealone']);
  await choose(panel, rowOf(panel, D_ORDER).getByLabel(/^The file of /), 'order.pdf', ['valleyorderone', 'valleyordertwo']);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', ['valleycondannex']);
  await choose(panel, panel.getByLabel(/^The principal paper of the Condonation of delay/), 'cond.pdf', ['valleycondpaper']);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();

  const files = await makeAndRead(page, panel, 2);
  expect(files).toHaveLength(2);
  const appeal = files.find((one) => one.read.pageTexts.join(' ').includes('valleyappealone'));
  const condonation = files.find((one) => one.read.pageTexts.join(' ').includes('valleycondpaper'));
  expect(appeal, 'one output holds the appeal paper').toBeDefined();
  expect(condonation, 'one output holds the condonation paper').toBeDefined();
  expect(appeal?.name).not.toBe(condonation?.name);
  expectPageWords(appeal!.read, ['valleyappealone', 'valleyorderone', 'valleyordertwo']);
  expectPageWords(condonation!.read, ['valleycondpaper', 'valleycondannex']);
  expect(appeal!.read.pageTexts.join(' ')).not.toContain('valleycond');
  expect(condonation!.read.pageTexts.join(' ')).not.toContain('valleyorder');
  expect(condonation!.read.pageTexts.join(' ')).not.toContain('valleyappeal');

  // Assigning the impugned order to another application blocks with the impugned-elsewhere reason.
  await rowOf(panel, D_ORDER).getByLabel('Filed with', { exact: true }).selectOption({ label: 'Condonation of delay' });
  await expect(make).toBeDisabled();
  await expect(panel.getByText(/is filed with another application/).first()).toBeVisible();
  await expect(panel.getByText(/change Filed with for it to the application of the appeal's main paper/).first()).toBeVisible();
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('old stored filing with both checkboxes off still makes one joined PDF', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented old boxes filing';
  await createDraft(page, title, false);
  await addAnnexures(page, [{ description: D_UNDER }, { description: D_REPLY }]);
  await showDrafts(page);
  await expect.poll(() => storedAnnexureCount(page, title), { timeout: 15_000 }).toBe(2);
  await setStoredFiling(page, title, {
    kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: false, onePerApplication: false,
    bookmarks: true, pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1,
    labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
  });
  await page.reload();
  await signIn(page);
  await reopenDraft(page, title);
  const panel = await openPanel(page);
  await expect(panel.getByLabel('One file for the whole filing')).toBeChecked();
  await expect(panel.getByLabel('One PDF per application')).not.toBeChecked();
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', ['legacymain']);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', ['legacyfirstone', 'legacyfirsttwo']);
  await choose(panel, rowOf(panel, D_REPLY).getByLabel(/^The file of /), 'reply.pdf', ['legacyreply']);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const files = await makeAndRead(page, panel, 1);
  expect(files).toHaveLength(1);
  expectPageWords(files[0]!.read, ['legacymain', 'legacyfirstone', 'legacyfirsttwo', 'legacyreply']);
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('appeal: a changed Make reason is announced when the impugned order file is missing', async ({ page }) => {
  // Product bug, not fixed here: the reason beside Make is a plain paragraph with no role or aria-live, so a changed
  // reason is not announced to a screen reader (the same defect phonePaper.spec.ts marks at the panel's reason).
  test.fail(true, 'PdfJoinPanel.tsx renders the Make reason as a plain paragraph with no role or aria-live');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await createDraft(page, 'Invented appeal reason announced', true);
  await addAnnexures(page, [{ description: D_UNDER }, { description: D_ORDER, impugned: true }]);
  const panel = await openPanel(page);
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', ['announcemain']);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', ['announceunder']);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeDisabled();
  await expect(panel.getByText(MISSING_REASON, { exact: true })).toBeVisible();
  const announced: boolean = await panel.locator('[id$="-make-reason"]').evaluate(`((el) => {
    let node = el;
    while (node !== null) {
      const role = node.getAttribute('role') ?? '';
      const live = node.getAttribute('aria-live') ?? '';
      if (role === 'alert' || role === 'status' || live === 'polite' || live === 'assertive') return true;
      node = node.parentElement;
    }
    return false;
  })`);
  expect(announced, 'the Make reason is a live region or a status/alert').toBe(true);
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});

test('appeal: after a reload the files chosen again give the same joined PDF', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented appeal reload same';
  const first = await readyAppeal(page, title);
  expect(await first.panel.getByRole('button', { name: 'Make the PDF' }).isEnabled()).toBe(true);
  const before = await makeAndRead(page, first.panel, 1);
  expect(before).toHaveLength(1);
  expectPageWords(before[0]!.read, JOINED_WORDS);

  await page.reload();
  await signIn(page);
  await reopenDraft(page, title);
  const panel = await openPanel(page);
  // Files are not stored with the draft: Make is off until they are chosen again.
  await expect(panel.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
  await expect(panel.getByText(MISSING_REASON, { exact: true }).first()).toBeVisible();
  await choose(panel, panel.getByLabel('The finished Word file, saved as PDF'), 'main.pdf', MAIN_WORDS);
  await choose(panel, rowOf(panel, D_UNDER).getByLabel(/^The file of /), 'under.pdf', UNDER_WORDS);
  await choose(panel, rowOf(panel, D_ORDER).getByLabel(/^The file of /), 'order.pdf', ORDER_WORDS);
  await choose(panel, rowOf(panel, D_REPLY).getByLabel(/^The file of /), 'reply.pdf', REPLY_WORDS);
  const make = panel.getByRole('button', { name: 'Make the PDF' });
  await expect(make).toBeEnabled();
  const after = await makeAndRead(page, panel, 1);
  expect(after).toHaveLength(1);
  expectPageWords(after[0]!.read, JOINED_WORDS);
  expect(after[0]!.read.pageTexts).toEqual(before[0]!.read.pageTexts);
  expect(after[0]!.read.outline).toEqual(before[0]!.read.outline);
  expect(world.sent).toEqual([]);
  expect(world.escaped).toEqual([]);
});
