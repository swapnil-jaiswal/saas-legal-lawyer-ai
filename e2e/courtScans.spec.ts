// "Prepare scans for filing", opened from the More menu of an open draft and checked in the real app with real files: a
// photo a phone stored on its side, scans pressed the three ways scanners press them (JPEG 2000, fax G4 and JBIG2), and
// a typed PDF. The downloaded PDF is read back dot by dot. The switch is off in the normal build, so the spec skips
// itself unless VITE_COURT_SCANS is 'on'. Screenshots go to SCANS_SHOT_DIR (default /tmp/court-scans). All words and
// pictures are invented.
import { mkdir, readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, PDFName, StandardFonts, type PDFNumber, type PDFRawStream, type PDFRef } from 'pdf-lib';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openSettings, signIn } from './fixtures/flow';

const SHOTS = process.env.SCANS_SHOT_DIR ?? '/tmp/court-scans';
const TITLE = 'Invented scans draft';
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

// One invented page of 425 x 700 dots: a wide black bar near the top and a small one at the bottom left.
const SCAN = {
  jpx: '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',
  ccitt: '//////8lIGYGP/////////////////////////////////////////////////H////////////////////////////////////////////////////////////////////////////yUgeGr/////////////////////////H///////+ACACA',
  jbig2: 'AAAAADAAAQAAABMAAAGpAAACvAAAAAAAAAAAAAAAAAAAASYAAQAAAJwAAAGpAAACvAAAAAAAAAAAAAH//////yUgZgY/////////////////////////////////////////////////8f////////////////////////////////////////////////////////////////////////////JSB4av////////////////////////8f///////4AIAIA=',
};

/** A PDF of three scanned pages, one for each way of pressing, and one typed page in a font the file does not hold. */
const bundle = async (): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const scans = [
    [SCAN.jpx, { Filter: 'JPXDecode', ColorSpace: 'DeviceGray', BitsPerComponent: 8 }],
    [SCAN.ccitt, { Filter: 'CCITTFaxDecode', ColorSpace: 'DeviceGray', BitsPerComponent: 1, DecodeParms: { K: -1, Columns: 425, Rows: 700, BlackIs1: false } }],
    [SCAN.jbig2, { Filter: 'JBIG2Decode', ColorSpace: 'DeviceGray', BitsPerComponent: 1 }],
  ] as const;
  for (const [data, how] of scans) {
    const page = doc.addPage([612, 1008]);
    const stream = doc.context.stream(new Uint8Array(Buffer.from(data, 'base64')), { Type: 'XObject', Subtype: 'Image', Width: 425, Height: 700, ...how });
    const name = page.node.newXObject('Scan', doc.context.register(stream));
    page.node.addContentStream(doc.context.register(doc.context.stream(`q 612 0 0 1008 0 0 cm ${name.toString()} Do Q`)));
  }
  const typed = doc.addPage([612, 1008]);
  typed.drawText('INVENTED TYPED WORDS', { x: 60, y: 900, size: 30, font: await doc.embedFont(StandardFonts.TimesRoman) });
  return Buffer.from(await doc.save());
};

/** A photo of the same page, 2550 x 4200 when upright, taken in bad light and stored on its side as phones do. */
const photo = async (page: Page): Promise<Buffer> => {
  const address = await page.evaluate<string>(`(() => {
    const c = document.createElement('canvas'); c.width = 4200; c.height = 2550;
    const g = c.getContext('2d');
    // Upright dots (x, y) are stored at (y, 2550 - x): a quarter turn to the left.
    g.translate(0, 2550); g.rotate(-Math.PI / 2);
    const light = g.createLinearGradient(0, 0, 2550, 0);
    light.addColorStop(0, 'rgb(240,238,230)'); light.addColorStop(1, 'rgb(120,118,110)');
    g.fillStyle = light; g.fillRect(0, 0, 2550, 4200);
    g.fillStyle = 'rgb(25,25,30)'; g.fillRect(240, 240, 2070, 600); g.fillRect(240, 3600, 600, 300);
    g.fillStyle = 'rgba(20,20,40,0.75)'; g.font = '90px serif';
    for (let i = 0; i < 12; i += 1) g.fillText('An invented line of a paper in bad light, number ' + (i + 1), 240, 1200 + i * 180);
    return c.toDataURL('image/jpeg', 0.9);
  })()`);
  const jpeg = Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
  // Orientation 6: turn a quarter to the right to see it upright.
  const mark = Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([jpeg.subarray(0, 2), mark, jpeg.subarray(2)]);
};

interface Bits { width: number; height: number; grey: boolean; isBlack(x: number, y: number): boolean; share(x0: number, y0: number, x1: number, y1: number): number }
/** The picture of each page of a finished PDF, in order. The dots of a page kept in grey, which is a JPEG, are not read. */
const pagesOf = async (bytes: Uint8Array): Promise<Bits[]> => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const objects = page.node.Resources()!.lookup(PDFName.of('XObject')) as unknown as { values(): unknown[] };
    const image = doc.context.lookup(objects.values()[0] as PDFRef) as PDFRawStream;
    const width = (image.dict.lookup(PDFName.of('Width')) as PDFNumber).asNumber();
    const height = (image.dict.lookup(PDFName.of('Height')) as PDFNumber).asNumber();
    const grey = image.dict.lookup(PDFName.of('Filter')) === PDFName.of('DCTDecode');
    if (grey) {
      const unread = (): never => { throw new Error('the dots of a grey page are not read'); };
      return { width, height, grey, isBlack: unread, share: unread };
    }
    const bits = inflateSync(image.contents);
    const row = Math.ceil(width / 8);
    const isBlack = (x: number, y: number): boolean => ((bits[y * row + (x >> 3)]! >> (7 - (x & 7))) & 1) === 0;
    // How much of a part of the page is black; the corners are given as parts of the page.
    const share = (x0: number, y0: number, x1: number, y1: number): number => {
      let black = 0; let all = 0;
      for (let y = Math.floor(y0 * height); y < y1 * height; y += 1) for (let x = Math.floor(x0 * width); x < x1 * width; x += 1) { all += 1; if (isBlack(x, y)) black += 1; }
      return black / all;
    };
    return { width, height, grey, isBlack, share };
  });
};
const expectBars = (one: Bits, what: string): void => {
  expect(one.share(0.12, 0.07, 0.88, 0.18), `${what}: the wide bar is black`).toBeGreaterThan(0.99);
  expect(one.share(0.12, 0.87, 0.3, 0.92), `${what}: the small bar is black`).toBeGreaterThan(0.99);
  expect(one.share(0.4, 0.87, 0.95, 0.97), `${what}: the bottom right is white`).toBeLessThan(0.01);
  expect(one.share(0.0, 0.0, 1, 0.04), `${what}: the top edge is white`).toBeLessThan(0.01);
};

// The page is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json), as in the
// other specs. It returns a list of faults; an empty list is a pass. The audit looks at the panel only.
const auditScript = `(() => {
  const out = [];
  const vw = document.documentElement.clientWidth;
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
  const root = document.querySelector('[data-testid="draft-tool"]') || document.body;

  // Tap targets: 44 px high.
  const targets = root.querySelectorAll('button, select, input[type=radio], input[type=checkbox], [role=button], [role=radio], [role=checkbox]');
  for (const el of targets) {
    let box = null;
    let label = null;
    if (el.tagName === 'INPUT') {
      const lab = labelOf(el);
      if (lab && shown(lab)) { box = lab.getBoundingClientRect(); label = lab; }
      else if (shown(el)) box = el.getBoundingClientRect();
    } else if (shown(el)) {
      box = el.getBoundingClientRect();
    }
    if (box !== null && box.height < 43.5) out.push('tap target ' + Math.round(box.height) + ' px: ' + nameOf(label ?? el));
  }

  // Off the screen, cut off, wider than its box, or touching the edge of the screen (the panel has no card of its own).
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (r.left < 8 || r.right > vw - 8) out.push('touches the edge: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  // Lying over another: two text or control boxes that cross, neither inside the other.
  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, [role=tab], [role=radio], [role=checkbox], p, h1, h2, h3, h4, li, span, legend, strong, dt, dd')) {
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')) continue;
    if (!shown(el)) continue;
    if (!(el.matches('button, select, textarea, input, label, [role=tab]') || ownText(el))) continue;
    cands.push(el);
  }
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const ra = a.getBoundingClientRect();
    for (let j = i + 1; j < cands.length; j += 1) {
      const b = cands[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;


const panelOf = (page: Page) => page.getByTestId('draft-tool');
const cardAt = (page: Page, n: number) => panelOf(page).getByTestId('scan-page').nth(n - 1);
const colourRadio = (page: Page, n: number, say: typeof en, colour: 'grey' | 'bw') => cardAt(page, n)
  .getByRole('group', { name: say('scans.colour_page', { n }) })
  .getByRole('radio', { name: say(colour === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw'), exact: true });
const greyPictures = (page: Page, say: typeof en = en) => panelOf(page)
  .getByRole('figure', { name: say('scans.colour_grey'), exact: true })
  .getByRole('img');
const check = async (page: Page, width: number, view: string, shot: string): Promise<void> => {
  // The window is made as tall as the page for the picture, so the fixed header and footer don't lie over the panel.
  const window = page.viewportSize()!;
  await page.setViewportSize({ width, height: Math.ceil(await page.evaluate<number>('document.documentElement.scrollHeight')) + 200 });
  await page.mouse.move(0, 0);
  await panelOf(page).screenshot({ path: `${SHOTS}/${shot}.png` });
  expect.soft(await page.evaluate<number>('document.documentElement.scrollWidth'), `${view} at ${width}px`).toBeLessThanOrEqual(width);
  expect.soft(await page.evaluate<string[]>(auditScript), `${view} at ${width}px`).toEqual([]);
  await page.setViewportSize(window);
};
const openTool = async (page: Page, say = en): Promise<void> => {
  const more = page.getByRole('button', { name: say('polish_shell.more'), exact: true });
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await page.getByRole('button', { name: say('scans.open'), exact: true }).click();
  await expect(page.getByRole('heading', { name: say('scans.open'), exact: true })).toBeVisible();
};
const setUp = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  return world;
};
const addFiles = async (page: Page, say = en, waitForPictures = true): Promise<void> => {
  await page.getByLabel(say('scans.add')).setInputFiles([
    { name: 'phone-photo.jpg', mimeType: 'image/jpeg', buffer: await photo(page) },
    { name: 'scanned-bundle.pdf', mimeType: 'application/pdf', buffer: await bundle() },
  ]);
  await expect(page.getByTestId('scan-page')).toHaveCount(5);
  if (waitForPictures) await expect(greyPictures(page, say)).toHaveCount(5);
};
const download = async (page: Page): Promise<Uint8Array> => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: en('scans.download') }).click()]);
  expect(file.suggestedFilename()).toBe('invented-scans-draft-scans.pdf');
  return new Uint8Array(await readFile(await file.path()));
};

test.describe('prepare scans for filing', () => {
  test.skip(process.env.VITE_COURT_SCANS !== 'on', 'the tool is switched off unless VITE_COURT_SCANS is on');
  test.use({ deviceScaleFactor: 2 });
  test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

  test('reads every kind of scan, makes a clean 300 dpi PDF and sends nothing', async ({ page }) => {
    await setUp(page, 1280, 800);
    await openTool(page);
    await check(page, 1280, 'the empty tool', 'laptop-1-empty');
    const asked: string[] = [];
    page.on('request', (one) => { if (!/^(data|blob):/.test(one.url())) asked.push(`${one.method()} ${new URL(one.url()).pathname}`); });
    await addFiles(page);
    await check(page, 1280, 'the pages', 'laptop-2-pages');
    // Every page stays grey by default; black and white is chosen by hand for the four scanned pages.
    expect(await colourRadio(page, 1, en, 'grey').isChecked()).toBe(true);
    for (const n of [2, 3, 4, 5]) await colourRadio(page, n, en, 'bw').check();
    await expect(page.getByTestId('scan-kept-grey')).toHaveCount(4);
    await expect(panelOf(page).getByTestId('scan-page').nth(1).getByTestId('scan-kept-grey')).toContainText(en('scans.kept_grey_warning'));
    await page.getByLabel(en('scans.limit')).fill('20');
    await page.getByRole('button', { name: en('scans.make') }).click();
    await expect(page.getByRole('button', { name: en('scans.download') })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(en('scans.report.low_pages', { pages: '2-4' }))).toBeVisible();
    await expect(page.getByText(en('scans.report.typed_page', { pages: '5' }))).toBeVisible();
    await check(page, 1280, 'the finished PDF', 'laptop-3-finished');
    const made = await pagesOf(await download(page));
    expect(made).toHaveLength(5);
    expect([made[0]!.width, made[0]!.height]).toEqual([2550, 4200]);
    // Page 1 was not chosen black and white, so it stays grey by default. The pages chosen by hand are black and white.
    expect(made.map((one) => one.grey)).toEqual([true, false, false, false, false]);
    await expect(page.getByText(en('scans.report.colour_mixed'))).toBeVisible();
    await expect(page.getByText('is kept in grey')).toHaveCount(0);
    // A small scan is not blown up.
    for (const [at, what] of [[1, 'JPEG 2000'], [2, 'fax G4'], [3, 'JBIG2']] as const) {
      expect([made[at]!.width, made[at]!.height], what).toEqual([425, 700]);
      expectBars(made[at]!, what);
    }
    expect(made[4]!.share(0.1, 0.08, 0.75, 0.11), 'the typed words are drawn').toBeGreaterThan(0.05);
    // Only this site's own files were asked for while the scans were read and made.
    expect(asked.filter((one) => !/^GET \/(assets|node_modules|@fs|src|@vite|@id|packages)\b/.test(one))).toEqual([]);
  });

  test('turns, cuts, reorders and removes pages, and the PDF follows', async ({ page }) => {
    await setUp(page, 1280, 800);
    await openTool(page);
    await addFiles(page);
    const press = (action: string, n: number) => page.getByRole('button', { name: en('scans.on_page', { action: en(`scans.${action}`), n }), exact: true }).click();
    await press('remove', 5);
    await press('remove', 2);
    await press('earlier', 3);
    // Now: photo, JBIG2, fax G4.
    await press('turn_right', 2);
    await press('trim', 3);
    await page.getByLabel(en('scans.cut_top')).fill('40');
    await page.getByLabel(en('scans.tilt')).fill('3');
    await expect(greyPictures(page)).toHaveCount(3);
    await check(page, 1280, 'straighten and cut', 'laptop-4-cut');
    // The clean scans are chosen black and white so the PDF's dots are read back; the photo stays grey.
    await colourRadio(page, 2, en, 'bw').check();
    await colourRadio(page, 3, en, 'bw').check();
    await page.getByRole('button', { name: en('scans.make') }).click();
    const made = await pagesOf(await download(page));
    expect(made.map((one) => [one.width, one.height])).toEqual([[2550, 4200], [700, 425], [425, 420]]);
    // The wide bar of the turned page now stands at the right.
    expect(made[1]!.share(0.82, 0.12, 0.93, 0.88)).toBeGreaterThan(0.99);
    // The wide bar of the cut page is gone.
    expect(made[2]!.share(0, 0, 1, 0.5)).toBeLessThan(0.01);
  });

  test('a grey PDF keeps to the size limit', async ({ page }) => {
    await setUp(page, 1280, 800);
    await openTool(page);
    // Make is pressed while the small pictures are still being drawn.
    await addFiles(page, en, false);
    for (const n of [1, 2, 3, 4, 5]) expect(await colourRadio(page, n, en, 'grey').isChecked(), `page ${n}`).toBe(true);
    await page.getByRole('button', { name: en('scans.make') }).click();
    const open = await download(page);
    await page.getByLabel(en('scans.limit')).fill('1');
    await page.getByRole('button', { name: en('scans.make') }).click();
    const held = await download(page);
    expect(open.length).toBeGreaterThan(held.length - 1);
    expect(held.length).toBeLessThanOrEqual(1_000_000);
  });

  test('works on a phone in English', async ({ page }) => {
    await setUp(page, 390, 844);
    await openTool(page);
    await addFiles(page);
    await check(page, 390, 'the pages', 'phone-1-pages');
    await check(page, 375, 'the pages', 'phone-1-pages-375');
    await page.getByRole('button', { name: en('scans.make') }).click();
    await expect(page.getByRole('button', { name: en('scans.download') })).toBeVisible({ timeout: 60_000 });
    await check(page, 390, 'the finished PDF', 'phone-2-finished');
    await check(page, 375, 'the finished PDF', 'phone-2-finished-375');
    await page.getByRole('button', { name: en('scans.close'), exact: true }).click();
    await page.getByRole('button', { name: en('scans.close_yes') }).click();
    await expect(panelOf(page)).toHaveCount(0);
  });

  test('works on a phone in Hindi', async ({ page }) => {
    await setUp(page, 390, 844);
    await openSettings(page);
    await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('navigation', { name: hi('workspace.nav.main') }).getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
    await page.getByRole('button', { name: TITLE }).click();
    await openTool(page, hi);
    await addFiles(page, hi);
    // Choosing black and white for one page shows the Hindi line with the grey picture beside it; one press goes back.
    const firstCard = panelOf(page).getByTestId('scan-page').first();
    await colourRadio(page, 1, hi, 'bw').check();
    await expect(firstCard.getByTestId('scan-kept-grey')).toContainText(hi('scans.kept_grey_warning'));
    await check(page, 390, 'the pages in Hindi with the warning line', 'phone-1b-pages-hi');
    await check(page, 375, 'the pages in Hindi with the warning line', 'phone-1b-pages-hi-375');
    await colourRadio(page, 1, hi, 'grey').check();
    await expect(firstCard.getByTestId('scan-kept-grey')).toHaveCount(0);
    await page.getByRole('button', { name: hi('scans.make') }).click();
    await expect(page.getByRole('button', { name: hi('scans.download') })).toBeVisible({ timeout: 60_000 });
    await check(page, 390, 'the finished PDF in Hindi', 'phone-3-hindi');
    await check(page, 375, 'the finished PDF in Hindi', 'phone-3-hindi-375');
  });
});
