// End-to-end review of a document (piece OR-3). Same fakes as e2e/reading.spec.ts: Google and the relay are faked
// with page.route and every body sent to /v1/** is recorded. The PDF is made here with pdf-lib: page 1 has text,
// page 2 is blank (scanned). Labels come from the catalogue areas reading and reading_result in English.
// Steps: sign in, open a draft, add a party, open "Summarise a document", choose the PDF, click Review (matched by its
// start, so the longer wording another piece gives it still matches), see what will be sent (masked), confirm, then
// check the six review headings in their fixed order, the page and quote on every point, the point whose quote is not
// on its page kept apart under "Not found in the document", and the text Copy puts on the clipboard.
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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0003', exp }), 'sig'].join('.');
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
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS (no wildcard, E21).
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});


// The relay is faked by page.route; every body that reaches it is recorded.
type Sent = { path: string; body: string };
const fakeGoogleAndRelay = async (page: Page, answer: (path: string, body: unknown) => { status: number; json: unknown }) => {
  const sent: Sent[] = [];
  let meCalls = 0;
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
      meCalls += 1;
      return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const a = answer(path, body === '' ? null : JSON.parse(body));
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent, meCalls: () => meCalls };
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
const LINE = `${NAME} filed the suit for recovery of rent in the year 2018.`;

const makePdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText(LINE, { x: 50, y: 780, size: 11, font });
  pdf.addPage([595, 842]);
  return Buffer.from(await pdf.save());
};

// The six review headings in the fixed order of the screen: the first five labels are settled; the missing-document
// heading may still read "Documents not mentioned" before the wording piece lands, so only that one is a pattern.
const HEADING_PATTERNS: readonly RegExp[] = [
  /^Admitted$/,
  /^Denied$/,
  /^Not answered$/,
  /^Contradictions$/,
  /^(Documents not mentioned|Missing documents)$/,
  /^Citations to check$/,
];

const reviewBody = (b: { task: string; requestId: string }, points: unknown[]) => ({
  task: b.task,
  requestId: b.requestId,
  truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 10, remaining: 10 },
  output: { points },
});

const openReviewAndConfirm = async (page: Page): Promise<void> => {
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Rent suit review');
  await addParty(page, NAME);
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'written-statement.pdf', mimeType: 'application/pdf', buffer: await makePdf() });
  await expect(page.getByText(/page 2 was not read/i)).toBeVisible();
  await page.getByRole('button', { name: /^Review/ }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  const region = page.getByRole('region', { name: 'What will be sent' });
  await expect(region).toContainText('[[PARTY_1]] filed the suit');
  await expect(region).not.toContainText('Quillfeather');
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
};

// One point per review heading, each with a quote that really is on page 1 of the PDF (the citation one goes out
// masked and is checked against the original page after the name is put back).
const SIX_POINTS = [
  { heading: 'admitted', text: '[[PARTY_1]] admitted that the suit was filed for rent.', page: 1,
    quote: 'filed the suit for recovery of rent' },
  { heading: 'denied', text: 'The year of the filing is denied.', page: 1,
    quote: 'in the year 2018' },
  { heading: 'unanswered', text: 'Nothing is said about the amount claimed.', page: 1,
    quote: 'the suit for recovery' },
  { heading: 'contradiction', text: 'The date is contradicted by the same paper.', page: 1,
    quote: 'for recovery of rent in the year' },
  { heading: 'missing_document', text: 'The tenancy agreement is not mentioned.', page: 1,
    quote: 'recovery of rent in the year 2018' },
  { heading: 'citation_to_check', text: 'The ruling relied on must be checked.', page: 1,
    quote: '[[PARTY_1]] filed the suit for recovery' },
];

const NOTE_QUOTE_LINE = 'page 1, quote: filed the suit for recovery of rent';

test('a review lists every heading in order with page and quote, and Copy carries the same headings', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    return { status: 200, json: reviewBody(body as { task: string; requestId: string }, SIX_POINTS) };
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openReviewAndConfirm(page);

  // The result is a review: the kind label starts with "Review" and the points live under it.
  const result = page.getByRole('region', { name: /^Review/ });
  await expect(result).toBeVisible();
  await expect(result.getByRole('heading', { level: 3, name: /^Review/ })).toBeVisible();

  const good = result.getByRole('region', { name: 'Points' });
  await expect(good).toBeVisible();
  await expect(good).toContainText(`${NAME} admitted that the suit was filed for rent.`);
  await expect(good).toContainText(`${NAME} filed the suit for recovery`);

  // Every heading, in the fixed order, one point under each.
  const headings = (await good.locator('h4').allTextContents()).map((text) => text.trim());
  expect(headings).toHaveLength(HEADING_PATTERNS.length);
  for (let i = 0; i < HEADING_PATTERNS.length; i += 1) {
    expect(headings[i], `heading ${i + 1}`).toMatch(HEADING_PATTERNS[i] as RegExp);
  }

  // Each point shows its sentence, its page, the word Quote and the quotation in a block quote.
  for (const point of SIX_POINTS) {
    const sentence = point.text.replace('[[PARTY_1]]', NAME);
    const quote = point.quote.replace('[[PARTY_1]]', NAME);
    const item = good.locator('li').filter({ hasText: sentence });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('page 1');
    await expect(item).toContainText('Quote');
    await expect(item.locator('blockquote')).toHaveText(quote);
  }
  await expect(result.getByRole('region', { name: 'Not found in the document' })).toHaveCount(0);

  // Copy puts the same note on the clipboard, heading by heading in the same order.
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const copied = await page.evaluate<string>('navigator.clipboard.readText()');
  let at = -1;
  for (const heading of headings) {
    const next = copied.indexOf(heading, at + 1);
    expect(next, `Copy carries "${heading}" after the heading before it`).toBeGreaterThan(at);
    at = next;
  }
  for (const point of SIX_POINTS) {
    expect(copied).toContain(point.quote.replace('[[PARTY_1]]', NAME));
  }
  expect(copied).toContain(NOTE_QUOTE_LINE);

  // Only the review call was made, with the masked page, and the party's name never left the browser.
  const toRelay = sent.filter((s) => s.path === '/v1/reading');
  expect(toRelay).toHaveLength(1);
  expect(toRelay[0]?.body).toContain('"task":"reading_review"');
  for (const s of sent) expect(s.body).not.toContain('Quillfeather');
  await expectNoHorizontalScroll(page, page.viewportSize()?.width ?? 1280, 'review');
});

// A point whose quote is not on the page it names is never mixed with the points that were found: it moves, alone,
// into its own named region, and the same split shows in the copied note.
test('a review point whose quote is not on its page stays in Not found in the document', async ({ page }) => {
  const points = [
    { heading: 'admitted', text: 'The suit was filed for rent.', page: 1,
      quote: 'filed the suit for recovery of rent' },
    { heading: 'denied', text: 'The suit was decreed with costs.', page: 1,
      quote: 'the suit is decreed with costs' },
  ];
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    return { status: 200, json: reviewBody(body as { task: string; requestId: string }, points) };
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openReviewAndConfirm(page);

  const result = page.getByRole('region', { name: /^Review/ });
  await expect(result).toBeVisible();
  const good = result.getByRole('region', { name: 'Points' });
  const bad = result.getByRole('region', { name: 'Not found in the document' });
  await expect(good).toContainText('The suit was filed for rent.');
  await expect(good).toContainText('filed the suit for recovery of rent');
  await expect(good).not.toContainText('The suit was decreed with costs.');
  await expect(bad).toContainText('The suit was decreed with costs.');
  await expect(bad).toContainText('page 1');
  await expect(bad.locator('blockquote')).toHaveText('the suit is decreed with costs');
  await expect(bad).not.toContainText('The suit was filed for rent.');
  // The failed point's heading prints only with the good points, so "Denied" is in the good list, not the bad one,
  // and the good list keeps its single point.
  await expect(good.locator('li')).toHaveCount(1);
  await expect(bad.locator('li')).toHaveCount(1);

  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const copied = await page.evaluate<string>('navigator.clipboard.readText()');
  const mark = copied.indexOf('Not found in the document');
  expect(mark).toBeGreaterThan(-1);
  expect(copied.indexOf('The suit was decreed with costs.', mark)).toBeGreaterThan(mark);
  expect(copied.slice(0, mark)).toContain('The suit was filed for rent.');
  expect(copied.slice(0, mark)).not.toContain('The suit was decreed with costs.');

  const toRelay = sent.filter((s) => s.path === '/v1/reading');
  expect(toRelay).toHaveLength(1);
  expect(toRelay[0]?.body).toContain('"task":"reading_review"');
  for (const s of sent) expect(s.body).not.toContain('Quillfeather');
  await expectNoHorizontalScroll(page, page.viewportSize()?.width ?? 1280, 'review');
});
