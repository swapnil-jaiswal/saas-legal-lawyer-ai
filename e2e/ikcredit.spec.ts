// The Indian Kanoon credit in a real browser (IKLOGO): their logo at its own size on a laptop and on a phone, on top
// of the results in reading order, and nothing at all when the service is not connected. The two files the test draws
// are its own stand-ins, served by the test for this page only, so the sizes are measured on the app's own markup; the
// real files are separately proved byte for byte, both as the site serves them and as the build holds them.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { addParty, fakeWorld, NAME_A, openNewDraft, openTab, signIn } from './fixtures/flow';

const repoRoot = process.cwd();
const CREDIT_FILES = {
  desktop: { name: 'ikanoon-desktop.png', width: 150, height: 61 },
  mobile: { name: 'ikanoon-mobile.png', width: 28, height: 42 },
} as const;

// ---- the stand-in files, drawn here ------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Buffer): number => {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])));
  return Buffer.concat([length, Buffer.from(type, 'ascii'), data, crc]);
};

/** A plain PNG of the asked size, so the browser decodes a real image and the sizes measured are the file's own. */
const pngOf = (width: number, height: number, rgb: [number, number, number]): Buffer => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // truecolour
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

/** The page is answered by these two stand-ins only: the app's own request for the real files never leaves the test. */
const serveStandIns = async (page: Page): Promise<void> => {
  await page.route('**/credits/ikanoon-desktop.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png',
      body: pngOf(CREDIT_FILES.desktop.width, CREDIT_FILES.desktop.height, [20, 40, 120]) }));
  await page.route('**/credits/ikanoon-mobile.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png',
      body: pngOf(CREDIT_FILES.mobile.width, CREDIT_FILES.mobile.height, [120, 40, 20]) }));
};

// ---- the fake relay ----------------------------------------------------------------------------------------------

const me = (ikConnected: boolean) => ({
  status: 200,
  json: {
    email: ['advocate', 'example.com'].join('@'),
    month: '2026-12',
    ikConnected,
    usage: { month: '2026-12', drafts: { used: 2, limit: 10, remaining: 8 },
      summaryReview: { used: 0, limit: 15, remaining: 15 } },
    limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
  },
});

/** Sign in, make a draft, give the register a party (a search needs one to mask), and open the Authorities tab. */
const openAuthorities = async (page: Page): Promise<void> => {
  await signIn(page);
  await openNewDraft(page, 'Credit test plea');
  await addParty(page, NAME_A);
  await openTab(page, 'Authorities');
};

const searchForResults = async (page: Page): Promise<void> => {
  await page.getByRole('searchbox', { name: 'Search Indian Kanoon' }).fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Search results' })).toContainText('Invented Board v. Invented Clerk');
};

/** The one image of the credit that is on screen, measured as the browser draws it. */
const measuredLogo = (page: Page) => page.evaluate<{ natural: string; drawn: string; count: number }>(`(() => {
  const ground = document.querySelector('.ik-credit-mark__ground');
  if (ground === null) return { natural: 'no mark', drawn: 'no mark', count: 0 };
  const shown = Array.from(ground.querySelectorAll('img')).filter((img) => {
    const style = getComputedStyle(img);
    const box = img.getBoundingClientRect();
    return style.display !== 'none' && box.width > 0 && box.height > 0;
  });
  if (shown.length !== 1) return { natural: 'not one', drawn: 'not one', count: shown.length };
  const image = shown[0];
  const box = image.getBoundingClientRect();
  return {
    natural: image.naturalWidth + 'x' + image.naturalHeight,
    drawn: Math.round(box.width) + 'x' + Math.round(box.height),
    count: shown.length,
  };
})()`);

test('the credit stands at its own size on a laptop and on a phone, before the results', async ({ page, request }) => {
  const world = await fakeWorld(page, { me: me(true) });
  await serveStandIns(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await openAuthorities(page);
  await searchForResults(page);

  // A laptop: the desktop file, at 150 x 61, drawn at exactly that size.
  await expect(page.locator('.ik-credit-mark__ground img:visible')).toHaveCount(1);
  expect(await measuredLogo(page)).toEqual({ natural: '150x61', drawn: '150x61', count: 1 });
  expect(await page.getByRole('img', { name: 'Powered by IKanoon' }).first().getAttribute('alt')).toBe('Powered by IKanoon');

  // Reading order: their logo comes before the results, not after them and not inside a row.
  const order = await page.evaluate<string>(`(() => {
    const mark = document.querySelector('.ik-credit-mark__ground');
    const list = document.querySelector('ul[aria-label="Search results"]');
    if (mark === null || list === null) return 'missing';
    const inside = list.contains(mark);
    const before = (mark.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    return inside ? 'inside the list' : before ? 'before' : 'after';
  })()`);
  expect(order).toBe('before');

  // Once for the panel: one mark on the whole screen, however many results it holds.
  await expect(page.locator('.ik-credit-mark__ground')).toHaveCount(1);

  // A phone: the mobile file, at 28 x 42, and the credit still inside its panel with no sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('.ik-credit-mark__ground img:visible')).toHaveCount(1);
  expect(await measuredLogo(page)).toEqual({ natural: '28x42', drawn: '28x42', count: 1 });
  const insidePanel = await page.evaluate<boolean>(`(() => {
    const mark = document.querySelector('.ik-credit-mark__ground');
    const section = mark === null ? null : mark.closest('section');
    if (mark === null || section === null) return false;
    const a = mark.getBoundingClientRect();
    const b = section.getBoundingClientRect();
    return a.left >= b.left - 1 && a.right <= b.right + 1;
  })()`);
  expect(insidePanel, 'the credit stays inside its panel at 375 px').toBe(true);
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth).toBeLessThanOrEqual(375);

  // Nothing was asked of any other origin, and no page-wide worker answers for the two files.
  expect(world.escaped).toEqual([]);
  const workers = await page.evaluate<number>('navigator.serviceWorker.getRegistrations().then((list) => list.length)');
  expect(workers, 'no service worker stands between the page and the credit files').toBe(0);

  // The real files are the ones in the repository, byte for byte, as the site serves them.
  for (const file of [CREDIT_FILES.desktop.name, CREDIT_FILES.mobile.name]) {
    const served = await request.get(`/credits/${file}`);
    expect(served.status()).toBe(200);
    expect(Buffer.from(await served.body()).equals(readFileSync(join(repoRoot, 'apps/web/public/credits', file))),
      `${file} served unaltered`).toBe(true);
  }
});

test('nothing of the credit is shown when the service is not connected', async ({ page }) => {
  await fakeWorld(page, { me: me(false) });
  await serveStandIns(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Not connected plea');
  await addParty(page, NAME_A);
  await openTab(page, 'Authorities');

  // The tab says search is not connected yet, and credits nothing that is not used.
  await expect(page.getByText('Search of Indian Kanoon is not connected yet.')).toBeVisible();
  await expect(page.locator('.ik-credit-mark__ground')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Powered by IKanoon' })).toHaveCount(0);
  // Nor is the Credits view offered at the foot of the screen.
  await expect(page.getByRole('button', { name: 'Credits', exact: true })).toHaveCount(0);
});

/** The width and height a PNG states in its own header: the size the owner made the file at. */
const pngHeaderSize = (bytes: Buffer): { width: number; height: number } => {
  expect(bytes.subarray(0, 8).toString('hex'), 'a PNG file').toBe('89504e470d0a1a0a');
  expect(bytes.subarray(12, 16).toString('ascii'), 'an IHDR chunk first').toBe('IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

test('the built site holds both credit files byte for byte, and nothing in it stops them loading', async () => {
  test.setTimeout(240_000);
  execFileSync('npm', ['run', 'build', '-w', '@arzi/web'], { cwd: repoRoot, stdio: 'pipe' });
  const dist = join(repoRoot, 'apps/web/dist');
  expect(existsSync(join(dist, 'index.html')), 'the build wrote the site').toBe(true);
  for (const [key, file] of [['desktop', CREDIT_FILES.desktop.name], ['mobile', CREDIT_FILES.mobile.name]] as const) {
    const source = readFileSync(join(repoRoot, 'apps/web/public/credits', file));
    const built = readFileSync(join(dist, 'credits', file));
    expect(built.equals(source), `${file} copied byte for byte`).toBe(true);
    // The file in the repository is the size the owner made it, not a copy that was re-exported on the way.
    expect(pngHeaderSize(source)).toEqual({ width: CREDIT_FILES[key].width, height: CREDIT_FILES[key].height });
  }
  // The built page carries no policy meta that leaves its own images out, and the site's own page carries none either.
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  expect(html).not.toMatch(/http-equiv=["']Content-Security-Policy/i);
  expect(readFileSync(join(repoRoot, 'apps/web/index.html'), 'utf8'))
    .not.toMatch(/http-equiv=["']Content-Security-Policy/i);
  // And no service worker is written beside the site, served by it, or started by the code the browser loads.
  for (const name of ['sw.js', 'service-worker.js']) {
    expect(existsSync(join(dist, name))).toBe(false);
    expect(existsSync(join(repoRoot, 'apps/web/public', name))).toBe(false);
  }
  const entry = readFileSync(join(repoRoot, 'apps/web/src/main.tsx'), 'utf8');
  expect(entry).not.toMatch(/serviceWorker/);
  const scriptNames = Array.from(html.matchAll(/src="([^"]+\.js)"/g), (match) => match[1] ?? '');
  expect(scriptNames.length, 'the built page loads its own scripts').toBeGreaterThan(0);
  for (const name of scriptNames) {
    const path = join(dist, name.replace(/^\//, ''));
    expect(existsSync(path), `${name} was written beside the site`).toBe(true);
    expect(readFileSync(path, 'utf8')).not.toMatch(/serviceWorker\s*\.\s*register/);
  }
});
