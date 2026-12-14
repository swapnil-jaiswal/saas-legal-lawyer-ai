// End-to-end reading of a document (stream S1, wiring piece S1-11). Same fakes as matter.spec.ts: Google and the relay
// are faked with page.route and every body sent to /v1/** is recorded. The PDF is made here with pdf-lib: page 1 has
// text, page 2 is blank (scanned). Labels come from the catalogue areas reading and reading_result in English.
// Steps: sign in, open a draft, add a party, open "Read a document", choose the PDF, see that page 2 was not read,
// choose Summary, see what will be sent (masked), confirm, see the point with its page and quote, and a point whose
// quote is not on its page shown apart under "Not found in the document". The party's name never reaches the relay.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';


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
  await expect(page.getByText(/of 10 drafts/)).toBeVisible();
};

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'Entry' })).toHaveAttribute('aria-selected', 'true');
};

const addParty = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Add party' }).click();
  await page.getByLabel('Name', { exact: true }).last().fill(name);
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

test('reads a PDF, sends only masked text and keeps points not found apart', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    const b = body as { task: string; requestId: string };
    return { status: 200, json: { task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 10, remaining: 10 },
      output: { points: [
        { heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: 'filed the suit for recovery of rent' },
        { heading: 'order', text: 'The suit was decreed.', page: 1, quote: 'the suit is decreed with costs' },
      ] } } };
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Rent suit reading');
  await addParty(page, NAME);

  await page.getByRole('button', { name: 'Read a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'judgment.pdf', mimeType: 'application/pdf', buffer: await makePdf() });
  await expect(page.getByText(/page 2 was not read/i)).toBeVisible();
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  const region = page.getByRole('region', { name: 'What will be sent' });
  await expect(region).toContainText('[[PARTY_1]] filed the suit');
  await expect(region).not.toContainText('Quillfeather');
  await page.getByRole('button', { name: 'Confirm and send' }).click();

  const good = page.getByRole('region', { name: 'Points' });
  await expect(good).toContainText(`${NAME} filed a suit for rent.`);
  await expect(good).toContainText('filed the suit for recovery of rent');
  await expect(good).not.toContainText('The suit was decreed.');
  await expect(page.getByRole('region', { name: 'Not found in the document' })).toContainText('The suit was decreed.');

  const toRelay = sent.filter((s) => s.path === '/v1/reading');
  expect(toRelay).toHaveLength(1);
  for (const s of sent) expect(s.body).not.toContain('Quillfeather');
  await expectNoHorizontalScroll(page, page.viewportSize()?.width ?? 1280, 'reading');
});

// The ordinary way an advocate asks: a surname alone. The question leaves the browser as the party's token, the answer
// comes back with the name in it, and the screen shows the question as it was sent.
test('a follow-up question with a surname alone leaves as the party token', async ({ page }) => {
  const { sent } = await fakeGoogleAndRelay(page, (path, body) => {
    if (path !== '/v1/reading') return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
    const b = body as { task: string; requestId: string };
    const points = b.task === 'reading_followup'
      ? [{ heading: 'answer', text: '[[PARTY_1]] filed it for rent.', page: 1, quote: 'filed the suit for recovery of rent' }]
      : [{ heading: 'facts', text: '[[PARTY_1]] filed a suit for rent.', page: 1, quote: 'filed the suit for recovery of rent' }];
    return { status: 200, json: { task: b.task, requestId: b.requestId, truncated: false,
      summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 1, limit: 10, remaining: 9 },
      output: { points } } };
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Surname question');
  await addParty(page, NAME);

  await page.getByRole('button', { name: 'Read a document' }).click();
  await page.getByLabel('Document to read').setInputFiles({ name: 'judgment.pdf', mimeType: 'application/pdf', buffer: await makePdf() });
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(page.getByRole('region', { name: 'Points' })).toContainText(`${NAME} filed a suit for rent.`);

  await page.getByLabel('Your question').fill('What did Quillfeather say about the rent?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  // The answer is unmasked in this browser, and the question is the one the advocate typed.
  await expect(page.getByRole('region', { name: /What did Quillfeather say/ })).toContainText(`${NAME} filed it for rent.`);
  await expect(page.getByText(/Your question, as it was sent/)).toContainText('What did [[PARTY_1]] say');

  const asked = sent.filter((s) => s.path === '/v1/reading' && s.body.includes('"reading_followup"'));
  expect(asked).toHaveLength(1);
  expect(asked[0]?.body).toContain('What did [[PARTY_1]] say about the rent?');
  for (const s of sent) expect(s.body).not.toContain('Quillfeather');
});
