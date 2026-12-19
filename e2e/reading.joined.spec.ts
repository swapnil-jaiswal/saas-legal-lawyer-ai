// End-to-end: a follow-up question that hangs an honorific on the surname ("Quillfeatherji"). The name leaves the
// browser as the party's token with the ending outside it, the screen shows the question as it was sent, and not one
// letter of the name reaches the relay. Same fakes as reading.spec.ts: Google and the relay are faked with page.route
// and every body sent to /v1/** is recorded. The PDF is made here with pdf-lib. Invented names and cases only.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { openStep } from './fixtures/flow';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0002', exp }), 'sig'].join('.');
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
    if (path === '/v1/auth/config' && req.method() === 'GET') return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    if (path === '/v1/me') return route.fulfill({ status: 200, headers, body: JSON.stringify(meBody) });
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const a = answer(path, body === '' ? null : JSON.parse(body));
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent };
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(page.getByText(/of 10 drafts/)).toBeVisible();
};

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6 opens the new draft at once on its Brief.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const addParty = async (page: Page, name: string) => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  // The sheet stays open after Add; close it with its own Close button.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
};

// Two words, the first of five letters and the second of eleven: the masker hides the surname behind an honorific.
const SURNAME = 'Quillfeather';
const NAME = ['Zorvan', SURNAME].join(' ');
const LINE = `${NAME} filed the suit for recovery of rent in the year 2018.`;
const RENT_QUOTE = 'filed the suit for recovery of rent';

const makePdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText(LINE, { x: 50, y: 780, size: 11, font });
  return Buffer.from(await pdf.save());
};

test('a surname with an honorific joined to it leaves as the party token and the ending', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    const b = body as { task: string; requestId: string };
    const points = b.task === 'reading_followup'
      ? [{ heading: 'answer', text: '[[PARTY_1]] filed it for rent.', page: 1, quote: RENT_QUOTE }]
      : [{ heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: RENT_QUOTE }];
    return { status: 200, json: { task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 1, limit: 10, remaining: 9 },
      output: { points } } };
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Joined honorific');
  await addParty(page, NAME);

  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Read a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'judgment.pdf', mimeType: 'application/pdf',
    buffer: await makePdf() });
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(page.getByRole('region', { name: 'Points' })).toContainText(`${NAME} filed a suit for rent.`);

  // The ending joined to the surname is no part of the name: the name is the party's token and the ending stays.
  await page.getByLabel('Your question').fill('What did Quillfeatherji say about the rent?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText(/Your question, as it was sent/)).toContainText('What did [[PARTY_1]]ji say about the rent?');
  await expect(page.getByRole('region', { name: /What did Quillfeatherji say/ })).toContainText(`${NAME} filed it for rent.`);

  const asked = sent.filter((s) => s.path === '/v1/reading' && s.body.includes('"reading_followup"'));
  expect(asked).toHaveLength(1);
  expect(asked[0]?.body).toContain('What did [[PARTY_1]]ji say about the rent?');
  for (const s of sent) expect(s.body).not.toContain(SURNAME);
});
