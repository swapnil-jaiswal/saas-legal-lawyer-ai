// P11 end-to-end: the optional second paper of a Review. Same fakes as reading.spec.ts: Google and the relay are
// faked with page.route and every body sent to /v1/** is recorded. The first test adds a second paper in the optional
// picker, sees both papers in the preview, confirms, checks the review request carries `reference` masked, and checks
// that a point whose reference quote is on the second paper shows its second-paper place and quote while a point whose
// reference quote is not there sits under "Not found in the document". The second test: Review without a second file
// sends no `reference` key. Invented names and text only.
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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0001', exp }), 'sig'].join('.');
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

const NAME = ['Zorvan', 'Quillfeather'].join(' ');
const LINE = `${NAME} filed the suit for recovery of rent in the year 2018.`;
const SECOND_LINE = `The plaintiff served a notice on ${NAME} on 3 March by hand.`;

const makePdf = async (line: string): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText(line, { x: 50, y: 780, size: 11, font });
  return Buffer.from(await pdf.save());
};

const REF_LABEL = 'Second paper to compare (optional)';
const REVIEW_BUTTON = "Review of the other side's draft";

const reviewAnswer = (b: { task: string; requestId: string }) => ({
  status: 200, json: { task: b.task, requestId: b.requestId, truncated: false,
    summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 10, remaining: 10 },
    output: { points: [
      { heading: 'contradiction', text: '[[PARTY_1]] was served a notice in March.', page: 1,
        quote: 'filed the suit for recovery of rent',
        refPage: 1, refQuote: 'served a notice on [[PARTY_1]] on 3 March' },
      { heading: 'contradiction', text: 'The notice was refused by post.', page: 1,
        quote: 'filed the suit for recovery of rent',
        refPage: 1, refQuote: 'the notice was refused by post' },
    ] } },
});

test('Review with a second paper sends it as reference and shows both places and quotes', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    return reviewAnswer(body as { task: string; requestId: string });
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Two paper review');
  await addParty(page, NAME);
  await openStep(page, 'The order and the facts');

  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: await makePdf(LINE) });
  await page.getByRole('button', { name: REVIEW_BUTTON }).click();
  await page.getByLabel(REF_LABEL).setInputFiles({ name: 'plaint.pdf', mimeType: 'application/pdf', buffer: await makePdf(SECOND_LINE) });
  await expect(page.getByText('plaint.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'See what will be sent' }).click();

  const region = page.getByRole('region', { name: 'What will be sent' });
  await expect(region).toContainText('[[PARTY_1]] filed the suit');
  await expect(region).toContainText('Second paper');
  await expect(region).toContainText('served a notice on [[PARTY_1]] on 3 March');
  await expect(region).not.toContainText('Quillfeather');
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();

  const good = page.getByRole('region', { name: 'Points' });
  await expect(good).toContainText(`${NAME} was served a notice in March.`);
  await expect(good).toContainText('In the second paper: page 1');
  await expect(good).toContainText('served a notice on Zorvan Quillfeather on 3 March');
  await expect(good).not.toContainText('The notice was refused by post.');
  const notFound = page.getByRole('region', { name: 'Not found in the document' });
  await expect(notFound).toContainText('The notice was refused by post.');
  await expect(notFound).toContainText('In the second paper: page 1');

  const toRelay = sent.filter((s) => s.path === '/v1/reading');
  expect(toRelay).toHaveLength(1);
  const review = JSON.parse(toRelay[0]?.body ?? '{}') as { task: string; reference?: { ref: string; n: number; text: string }[] };
  expect(review.task).toBe('reading_review');
  expect(Array.isArray(review.reference)).toBe(true);
  expect(review.reference?.[0]?.text).toContain('served a notice on [[PARTY_1]] on 3 March');
  for (const s of sent) expect(s.body).not.toContain('Quillfeather');
});

test('Review without a second paper sends no reference key', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    const b = body as { task: string; requestId: string };
    return { status: 200, json: { task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 10, remaining: 10 },
      output: { points: [
        { heading: 'admitted', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: 'filed the suit for recovery of rent' },
      ] } } };
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Review without a second paper');
  await addParty(page, NAME);
  await openStep(page, 'The order and the facts');

  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: await makePdf(LINE) });
  await page.getByRole('button', { name: REVIEW_BUTTON }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(page.getByRole('region', { name: 'Points' })).toContainText(`${NAME} filed a suit for rent.`);

  const toRelay = sent.filter((s) => s.path === '/v1/reading');
  expect(toRelay).toHaveLength(1);
  const review = JSON.parse(toRelay[0]?.body ?? '{}') as Record<string, unknown>;
  expect(review.task).toBe('reading_review');
  expect(Object.hasOwn(review, 'reference')).toBe(false);
});
