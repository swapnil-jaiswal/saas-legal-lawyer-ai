// PLAN3 3c: a reading stopped at a limit goes on with the same run. A document of more than 50 pages asks first
// (Choose another, then Read the document), the second part is refused by a limit with a time, the kept parts are
// shown, Go on is not offered before the time has come and goes on after it (the clock is moved): only the refused
// part and the join are then sent. The fake relay follows the nearest reading spec; invented data only.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { signedInReady, addParty, openNewDraft, openStep } from './fixtures/flow';

const fakeGisScript = `
(() => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [b64url({ alg: 'RS256', typ: 'JWT' }),
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0005', exp }), 'sig'].join('.');
        cb && cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`;

const meBody = {
  email: 'advocate' + '@' + 'example.com',
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

type Sent = { path: string; body: string };
const fakeGoogleAndRelay = async (page: Page, answer: (path: string, body: unknown) => { status: number; json: unknown }) => {
  const sent: Sent[] = [];
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGisScript }),
  );
  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(origin) });
    const path = new URL(req.url()).pathname;
    const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    if (path === '/v1/reading/estimate') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ aboutMicroUsd: 2_500_000, leftMicroUsd: 9_000_000 }) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const a = answer(path, body === '' ? null : JSON.parse(body));
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent };
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

const expectNoHorizontalScroll = async (page: Page, width: number, view: string) => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};

const NAME = ['Zorvan', 'Quillfeather'].join(' ');
const QUOTE = 'the tenant denied the claim';
const FILLER = 'The tenant denied the claim and the landlord proved the rent for the year 2018. ';
const PAGES = 51;
const PAGE_CHARS = 2_600;

// 51 pages, each with the short quote on its own line and enough filler that the reading needs two parts.
const makeLongPdf = async (): Promise<Buffer> => {
  let filler = FILLER;
  while (filler.length < PAGE_CHARS) filler += FILLER;
  filler = filler.slice(0, PAGE_CHARS);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let n = 0; n < PAGES; n += 1) {
    const sheet = pdf.addPage([595, 842]);
    sheet.drawText(QUOTE, { x: 40, y: 800, size: 8, font });
    sheet.drawText(filler, { x: 40, y: 780, size: 6, font, maxWidth: 520, lineHeight: 7 });
  }
  return Buffer.from(await pdf.save());
};

type ReadingBody = { task: string; requestId: string; docId: string; part?: { index: number; count: number } };
const reply = (b: ReadingBody, points: unknown[]) => ({
  task: b.task, requestId: b.requestId, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 10, remaining: 10 },
  output: { points },
});
const POINT = [{ heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: QUOTE }];

test('a long reading asks first, stops at a limit, keeps its parts and goes on after the time', async ({ page }) => {
  const UNTIL = Date.now() + 10 * 60_000;
  let refusedPart: { task: string } | null = null;
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    const b = body as ReadingBody;
    if (b.task === 'reading_summary' && b.part?.index === 1 && refusedPart === null) {
      refusedPart = b;
      return { status: 429, json: { error: { code: 'limit_reached', message: 'A limit stopped this call.' },
        limit: 'day_drafts', untilMs: UNTIL } };
    }
    return { status: 200, json: reply(b, POINT) };
  });
  await page.clock.install({ time: new Date() });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Long reading stop');
  await addParty(page, NAME);
  await openStep(page, 'The order and the facts');

  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({
    name: 'long-record.pdf', mimeType: 'application/pdf', buffer: await makeLongPdf(),
  });
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();

  // More than 50 pages: the cost notice asks first; Choose another sends nothing.
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(`${PAGES} pages`);
  await expect(dialog.getByRole('button', { name: 'Choose another' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Choose another' }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent.filter((s) => s.path === '/v1/reading')).toHaveLength(0);

  // Confirm again and accept: the reading starts, part 1 answers and part 2 is refused by a limit with a time.
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  const again = page.getByRole('dialog');
  await expect(again).toBeVisible();
  await again.getByRole('button', { name: 'Read the document' }).click();

  const stopped = page.getByRole('region', { name: /Stopped: .*You have reached the limit for one day.*kept \(1 of 2 parts\)/ });
  await expect(stopped).toBeVisible();
  await expect(stopped).toContainText('What was read is kept (1 of 2 parts)');
  await expect(stopped).toContainText('You have reached the limit for one day.');
  await expect(stopped).not.toContainText(/cut off|\$|dollar/i);
  await expect(page.getByText(/cut off before its end/)).toHaveCount(0);
  // A day limit names the date from which one can go on, as the drafting banner does.
  await expect(stopped.getByText(/You can go on from \d{1,2} [A-Z][a-z]+ \d{4}\./)).toBeVisible();
  await expect(stopped.getByRole('button', { name: 'Go on' })).toHaveCount(0);
  await expect(stopped.getByRole('button', { name: 'Request more' })).toBeVisible();

  const firstRun = sent.filter((s) => s.path === '/v1/reading');
  expect(firstRun).toHaveLength(2);
  expect(firstRun[0]?.body).toContain('"index":0');
  expect(firstRun[1]?.body).toContain('"index":1');
  expect(firstRun[0]?.body).toContain('"count":2');

  // Move the clock past the time the stop gave: Go on is offered, and sends only the refused part and the join.
  await page.clock.fastForward(10 * 60_000 + 60_000);
  const goOn = stopped.getByRole('button', { name: 'Go on' });
  await expect(goOn).toBeVisible();
  await goOn.click();
  await expect(page.getByRole('region', { name: 'Points' })).toContainText(`${NAME} filed a suit for rent.`);
  await expect(page.getByRole('region', { name: /Stopped:/ })).toHaveCount(0);

  const all = sent.filter((s) => s.path === '/v1/reading');
  expect(all).toHaveLength(4);
  expect(all[2]?.body).toContain('"task":"reading_summary"');
  expect(all[2]?.body).toContain('"index":1');
  expect(all[2]?.body).not.toContain('"index":0');
  expect(all[3]?.body).toContain('"task":"reading_join"');
  // The same docId runs through the stop and the Go on.
  const ids = new Set(all.map((s) => (JSON.parse(s.body) as ReadingBody).docId));
  expect(ids.size).toBe(1);

  for (const width of [1440, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalScroll(page, width, 'reading stop');
  }
});
