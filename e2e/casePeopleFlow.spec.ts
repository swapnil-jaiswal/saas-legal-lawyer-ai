// Browser tests for the case-people questions of a draft: three invented people of one case with one word shared
// by two; a paper linked to the case; a request that waits with the question card while a word is unanswered; Hide,
// Leave and answering later; the body that is really sent; the paper showing the names again; the answer kept
// across a reload; a document request; the spellings changed on the case page; keyboard only; and pictures at
// 360 x 780, 390 x 844 and 1366 x 768 in English and Hindi. Only the outside world is faked: the relay and Google sign-in of
// fixtures/flow.ts, and the hidden Drive folder, Drive token client and reading reply in memory below. The app, its
// screens are the real ones. Every person is invented. The switch is off in the normal build, so the spec skips
// itself unless VITE_CASE_REGISTER is 'on'. Pictures go to CASE_PEOPLE_SHOTS or the system's temporary folder.
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  addParty, fakeWorld, openNewDraft, openSettings, openStep, reopenDraft, showDrafts, signIn, type World,
} from './fixtures/flow';

const SHOTS = process.env.CASE_PEOPLE_SHOTS ?? join(tmpdir(), 'case-people-shots');
const CASE = 'Invented people case';
const TITLE = 'Invented people draft';
const LINKED = 'Invented linked draft';
const SHARED = 'Janaki';
const OTHER_WORD = 'Verma';
const PERSON_ONE = 'Janaki Verma';
const PERSON_TWO = 'Janaki Rao';
const PERSON_THREE = 'Mohan Lal';
const FACTS = `${SHARED} came to the rented shop and met ${PERSON_THREE} there on a Tuesday.`;
const READ_DOC = `The notice was served on ${SHARED} at the rented shop in the invented market.`;
const CARD_TITLE = 'Is this a person in your case?';
// Every name of the case, as the user typed it: no request body may carry any of them once the word is answered Hide.
const ALL_NAMES = [SHARED, 'Verma', 'Rao', 'Mohan', 'Lal'];

const hi = (key: string): string => translate('hi', key);

const bodiesOf = (world: World, path: string): string[] =>
  world.sent.filter((s) => s.path === path).map((s) => s.body);
const modelBodies = (world: World): string[] => bodiesOf(world, '/v1/model');

const EMAIL = ['advocate', 'example.com'].join('@');

/** The fake Google Identity Services script: sign-in as in fixtures/flow.ts, plus the Drive token client. */
const fakeGis = (): string => `
(() => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
  let cb = null;
  const token = () => ({ access_token: 'test-drive-token', expires_in: 3600 });
  window.google = { accounts: {
    id: {
      initialize: (cfg) => { cb = cfg.callback; },
      renderButton: (el) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'Sign in with Google (test)';
        b.onclick = () => {
          const exp = Math.floor(Date.now() / 1000) + 3600;
          const jwt = [b64url({ alg: 'RS256', typ: 'JWT' }),
            b64url({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: 'sub-e2e-0001', exp }), 'sig'].join('.');
          cb && cb({ credential: jwt });
        };
        el.appendChild(b);
      },
      prompt: () => {}, disableAutoSelect: () => {},
    },
    oauth2: {
      initTokenClient: (cfg) => ({ requestAccessToken: () => { cfg.callback(token()); } }),
      revoke: () => {},
    },
  } };
})();
`;

/** Fakes the hidden Drive folder in memory: about, list, download, upload (multipart) and delete of case files. */
const fakeDrive = async (page: Page): Promise<void> => {
  const files = new Map<string, { id: string; name: string; appProperties: Record<string, string>; body: string }>();
  let seq = 0;
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeGis() }));
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? 'http://127.0.0.1:5527';
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
      'Content-Type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const url = new URL(req.url());
    if (url.pathname === '/drive/v3/about') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { emailAddress: EMAIL } }) });
    }
    if (url.pathname === '/drive/v3/files' && req.method() === 'GET') {
      const list = [...files.values()].map(({ id, name, appProperties }) => ({ id, name, appProperties }));
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ files: list }) });
    }
    if (url.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
      // A multipart body: metadata (name and appProperties), then the record as the last JSON part.
      const body = req.postData() ?? '';
      const name = /"name":"([^"]+)"/.exec(body)?.[1] ?? 'file';
      const appProperties: Record<string, string> = {};
      const props = /"appProperties":\{([^}]*)\}/.exec(body)?.[1] ?? '';
      for (const kv of props.matchAll(/"([^"]+)":"([^"]*)"/g)) appProperties[kv[1] as string] = kv[2] as string;
      const parts = body.split(/\r?\n--/).filter((p) => p.includes('{'));
      const recordText = parts.length > 0 ? (parts[parts.length - 1] as string).trim() : '{}';
      const record = recordText.slice(recordText.indexOf('{'), recordText.lastIndexOf('}') + 1);
      seq += 1;
      const id = `file-${seq}`;
      files.set(id, { id, name, appProperties, body: record });
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ id, name, appProperties }) });
    }
    const fileMatch = /^\/drive\/v3\/files\/(.+)$/.exec(url.pathname);
    if (fileMatch !== null) {
      const id = decodeURIComponent(fileMatch[1] as string);
      if (req.method() === 'DELETE') {
        files.delete(id);
        return route.fulfill({ status: 204, headers });
      }
      const rec = files.get(id);
      if (rec === undefined) return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'not found' } }) });
      return route.fulfill({ status: 200, headers, body: rec.body });
    }
    return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: { message: 'unknown drive path' } }) });
  });
};

/** Fakes POST /v1/reading: a fixed reading response with no points, and the follow-up count from /v1/me. */
let readingSent: string[] = [];

const fakeReading = async (page: Page): Promise<void> => {
  readingSent = [];
  await page.route('**/v1/reading**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/estimate')) return route.fallback();
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const raw = req.postData() ?? '';
    readingSent.push(raw);
    const body = raw === '' ? {} : (JSON.parse(raw) as Record<string, unknown>);
    const origin = (await req.headerValue('origin')) ?? 'http://127.0.0.1:5527';
    return route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: body.task ?? 'summary', requestId: body.requestId ?? 'r1', truncated: false,
        followUps: { used: 0, limit: 15, remaining: 15 },
        output: { points: [] },
      }),
    });
  });
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  if (!(await more.isVisible())) return;
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

/** Opens "Add to a case" from the header or the More menu. */
const openAddToCase = async (page: Page): Promise<void> => {
  const direct = page.getByRole('button', { name: 'Add to a case', exact: true });
  if (!(await direct.isVisible())) {
    await openMore(page);
    await page.getByRole('button', { name: 'Add to a case', exact: true }).click();
    return;
  }
  await direct.click();
};

/** Three invented people on the paper, the words typed, the case made from the paper (which stays linked to it). */
const makeCaseFromPaper = async (page: Page): Promise<void> => {
  await addParty(page, PERSON_ONE, 'Petitioner');
  await addParty(page, PERSON_TWO, 'Respondent');
  await addParty(page, PERSON_THREE, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACTS);
  await openAddToCase(page);
  await page.getByLabel('Name of the case', { exact: true }).fill(CASE);
  await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
  // The give view of the new case: Cancel goes back to the paper, which stays linked to the case.
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeVisible({ timeout: 10_000 });
  await cancel.click();
};

/** Makes a second paper in the same case: a draft linked to the case, with the three people hidden in it. */
const makeLinkedPaper = async (page: Page): Promise<void> => {
  await showDrafts(page);
  const plus = page.getByRole('button', { name: '+ New draft', exact: true });
  if (await plus.isVisible()) await plus.click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(LINKED);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await openAddToCase(page);
  await page.getByRole('radio', { name: CASE, exact: true }).click();
  await page.getByRole('button', { name: /^Join/ }).click();
  // The joined paper opens its give view; Cancel goes to the paper.
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeVisible({ timeout: 10_000 });
  await cancel.click();
  // The joined paper has a party of its own so its text can be read; the name is one already in the case.
  await addParty(page, PERSON_THREE, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACTS);
};

/** Signs in on a fresh account, makes the paper and the case, and a second paper joined to the case. */
const setUp = async (page: Page, width = 1366, height = 768): Promise<World> => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await fakeDrive(page);
  await fakeReading(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await makeCaseFromPaper(page);
  await makeLinkedPaper(page);
  return world;
};

/** Asks for the facts from the order step: the preview sheet, then Confirm and send. */
const confirmExtract = async (page: Page, send = 'Confirm and send', check = 'Check what will be sent'): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: check }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent', exact: true })).toBeVisible();
  // The preview names the visible part of a party's name and asks for the tick before sending.
  const tick = sheet.getByRole('checkbox', { name: 'I have checked this' });
  if (await tick.isVisible().catch(() => false)) await tick.check();
  await sheet.getByRole('button', { name: send, exact: true }).click();
};

/** Once the last word is answered the preview comes back by itself, and the text goes out on the advocate's own press. */
const sendFromPreview = async (page: Page, send = 'Confirm and send'): Promise<void> => {
  const sheet = page.getByRole('dialog').filter({ hasText: 'This is what will be sent' });
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  const tick = sheet.getByRole('checkbox', { name: 'I have checked this' });
  if (await tick.isVisible().catch(() => false)) await tick.check();
  await sheet.getByRole('button', { name: send, exact: true }).click();
};

/** The question card on screen. */
const card = (page: Page) => page.getByRole('dialog').filter({ hasText: CARD_TITLE });

const openCasePage = async (page: Page): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: 'Case register', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Case register', level: 1 })).toBeVisible({ timeout: 10_000 });
};

/** The name of the focused control: its label, its aria-label, its text or its value. */
const focusedName = (page: Page): Promise<string> => page.evaluate<string>(`(() => {
  const el = document.activeElement;
  if (el === null || el === document.body) return '';
  const labels = el.labels || null;
  const fromLabel = labels !== null && labels.length > 0 ? labels[0].innerText : '';
  const text = fromLabel || el.getAttribute('aria-label') || el.innerText || el.value || '';
  return text.trim().replace(/ +/g, ' ');
})()`);

/** Tabs (or Shift+Tabs) until the focused control's name matches, and fails after `max` presses. */
const tabTo = async (page: Page, name: RegExp, opts: { back?: boolean; max?: number } = {}): Promise<void> => {
  const key = opts.back === true ? 'Shift+Tab' : 'Tab';
  const max = opts.max ?? 200;
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    const label = await focusedName(page);
    if (name.test(label)) return;
    seen.push(label);
    await page.keyboard.press(key);
  }
  throw new Error(`no control named ${name} within ${max} presses; the last ones: ${seen.slice(-6).join(' | ')}`);
};

test.describe('the people of a case and the questions of a paper', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');
  test.use({ actionTimeout: 15_000 });

  test('a request waits with the question card: Hide sends no name, and the paper shows the names again', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page);

    await confirmExtract(page);
    // The card opens with the shared word and nothing was sent.
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    expect(modelBodies(world), 'nothing is sent while the word is unanswered').toHaveLength(0);
    await expect(card(page)).toContainText(SHARED);
    // The word may name two of the three people, and the card says the two share it.
    await expect(card(page)).toContainText(`${PERSON_ONE}, ${PERSON_TWO}`);
    await expect(card(page)).toContainText('Two or more people you hid have this word');

    await card(page).getByRole('button', { name: `Hide in this case: ${SHARED}`, exact: true }).click();
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    expect(modelBodies(world), 'the preview waits for the press').toHaveLength(0);
    await sendFromPreview(page);
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(1);
    const sent = modelBodies(world)[0] as string;
    for (const name of ALL_NAMES) expect(sent, `the sent body carries no "${name}"`).not.toContain(name);
    expect(sent, 'the sent body is the extract request').toContain('"task":"extract"');

    // The paper shows the names again after the answer came back.
    await openStep(page, 'Check facts and dates');
    const facts = page.getByRole('list', { name: 'Facts' });
    await expect(facts).toContainText(SHARED, { timeout: 10_000 });
  });

  test('answer later: Cancel sends nothing and the question comes back; Leave sends the word as it stands', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page);

    await confirmExtract(page);
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await card(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(card(page)).toBeHidden();
    expect(modelBodies(world), 'Cancel sends nothing').toHaveLength(0);

    // The same press asks again, with the same word.
    await confirmExtract(page);
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await expect(card(page)).toContainText(SHARED);
    expect(modelBodies(world), 'still nothing sent').toHaveLength(0);

    await card(page).getByRole('button', { name: `Leave ${SHARED}`, exact: true }).click();
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    await sendFromPreview(page);
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(1);
    expect(modelBodies(world)[0], 'Leave keeps the word in the body').toContain(SHARED);
  });

  test('the answer is kept after a reload: the next request goes straight through', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page);

    await confirmExtract(page);
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await card(page).getByRole('button', { name: `Hide in this case: ${SHARED}`, exact: true }).click();
    await sendFromPreview(page);
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(1);

    await page.reload();
    await signIn(page);
    await reopenDraft(page, LINKED);
    await confirmExtract(page);
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(2);
    await expect(card(page)).toBeHidden();
    const second = modelBodies(world)[1] as string;
    for (const name of ALL_NAMES) expect(second, `the second body carries no "${name}"`).not.toContain(name);
  });

  test('the spellings on the case page can be changed and are kept', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page);
    await openCasePage(page);

    const section = page.locator('section.case-page__people');
    await expect(section.getByRole('heading', { name: 'People and spellings' })).toBeVisible({ timeout: 10_000 });
    // Three people of the case: the two who share the word and the third one.
    await expect(section.getByRole('heading', { name: `Spellings for ${PERSON_ONE}` })).toBeVisible();
    await expect(section.getByRole('heading', { name: `Spellings for ${PERSON_TWO}` })).toBeVisible();
    await expect(section.getByRole('heading', { name: `Spellings for ${PERSON_THREE}` })).toBeVisible();

    // A spelling typed and added on the first person's row.
    const row = section.locator('.spellings-row').first();
    const saved = () => page.waitForResponse((r) =>
      r.url().includes('/upload/drive/v3/files') && r.request().method() === 'POST', { timeout: 15_000 });
    await row.getByLabel('Add a spelling').fill('Janaki V.');
    const spellingSaved = saved();
    await row.getByRole('button', { name: 'Add', exact: true }).click();
    await spellingSaved;
    await expect(row).toContainText('Janaki V.');
    // The shared word's choice: hide it wherever it stands alone.
    const words = row.getByRole('group', { name: SHARED });
    const choiceSaved = saved();
    // The radio is controlled by the stored answer, so it turns checked once the save has gone through.
    await words.getByRole('radio', { name: 'Hide wherever it stands alone' }).click();
    await choiceSaved;
    await expect(words.getByRole('radio', { name: 'Hide wherever it stands alone' })).toBeChecked();

    await page.reload();
    await signIn(page);
    await reopenDraft(page, LINKED);
    await openCasePage(page);
    const again = page.locator('section.case-page__people .spellings-row').first();
    await expect(again).toContainText('Janaki V.', { timeout: 10_000 });
    await expect(again.getByRole('group', { name: SHARED }).getByRole('radio', { name: 'Hide wherever it stands alone' }))
      .toBeChecked();
  });

  test('words chosen for hiding: the first preview stays and is what the reading request holds', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await fakeWorld(page);
    await fakeDrive(page);
    await fakeReading(page);
    await page.goto('/');
    await signIn(page);
    const hideWords = ['Kavya', 'Nandwani', 'Dilip', 'Baghel'];
    const notice = 'Kavya Nandwani wrote to Dilip Baghel about the invented shop.';
    await openNewDraft(page, 'Invented petition draft');
    await addParty(page, 'Kavya Nandwani', 'Petitioner');
    await addParty(page, 'Dilip Baghel', 'Respondent');
    await openStep(page, 'The order and the facts');
    await openAddToCase(page);
    await page.getByLabel('Name of the case', { exact: true }).fill('Invented case Alpha');
    await page.getByRole('button', { name: 'Start a new case', exact: true }).click();
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel).toBeVisible({ timeout: 10_000 });
    await cancel.click();
    await showDrafts(page);
    const plus = page.getByRole('button', { name: '+ New draft', exact: true });
    if (await plus.isVisible()) await plus.click();
    await page.getByRole('textbox', { name: 'Case title' }).fill('Invented stay application draft');
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
    await openAddToCase(page);
    await page.getByRole('radio', { name: 'Invented case Alpha', exact: true }).click();
    await page.getByRole('button', { name: /^Join/ }).click();
    const cancel2 = page.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel2).toBeVisible({ timeout: 10_000 });
    await cancel2.click();

    await openCasePage(page);
    const section = page.locator('section.case-page__people');
    await expect(section.getByRole('heading', { name: 'People and spellings' })).toBeVisible({ timeout: 10_000 });
    for (const word of hideWords) {
      const group = section.getByRole('group', { name: word, exact: true }).first();
      const choiceSaved = page.waitForResponse((r) =>
        r.url().includes('/upload/drive/v3/files') && r.request().method() === 'POST', { timeout: 15_000 });
      await group.getByRole('radio', { name: 'Hide wherever it stands alone' }).click();
      await choiceSaved;
      await expect(group.getByRole('radio', { name: 'Hide wherever it stands alone' })).toBeChecked();
    }
    await page.getByRole('button', { name: 'Back to this paper', exact: true }).click();
    await openStep(page, 'The order and the facts');
    await page.getByRole('button', { name: 'Read a document', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Read a document', exact: true })).toBeVisible();
    await page.getByLabel('Document to read').setInputFiles({
      name: 'Kavya Nandwani notice.txt', mimeType: 'text/plain', buffer: Buffer.from(notice, 'utf8'),
    });
    await expect(page.getByText('Kavya Nandwani notice.txt', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Reading the file', { exact: true })).toHaveCount(0, { timeout: 30_000 });
    const summary = page.getByRole('button', { name: 'Summary', exact: true });
    await expect(summary).toBeEnabled({ timeout: 30_000 });
    await summary.click();
    await page.getByRole('button', { name: 'See what will be sent', exact: true }).click();
    const region = page.getByRole('region', { name: 'What will be sent' });
    await expect(region).toBeVisible({ timeout: 15_000 });
    const shown = await region.locator('li p').nth(1).textContent();
    expect(shown).toContain('[[PARTY_');
    for (const word of hideWords) expect(shown ?? '', `the preview shows no "${word}"`).not.toContain(word);
    const confirm = page.getByRole('button', { name: 'Confirm and send', exact: true }).last();
    const tick = page.getByRole('checkbox', { name: 'I have checked this' });
    if (await tick.isVisible().catch(() => false)) await tick.check();
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    await confirm.click();
    await expect.poll(() => readingSent.length, { timeout: 15_000 }).toBe(1);
    const sent = JSON.parse(readingSent[0] as string) as { pages?: { text?: string }[] };
    expect(sent.pages?.map((page) => page.text ?? '').join('')).toBe(shown ?? '');
    const allBodies = [...readingSent, ...bodiesOf(world, '/v1/model')];
    for (const body of allBodies) {
      for (const word of hideWords) expect(body, `the request body carries no "${word}"`).not.toContain(word);
    }
  });

  test('the notice opens the people, and a finished check is kept after a reload', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page);
    // The case page is still open from joining the case; the notice stands on the paper itself.
    await page.getByRole('button', { name: 'Back to this paper', exact: true }).click();
    const open = page.getByRole('button', { name: 'Check the spellings', exact: true });
    await expect(page.getByText('3 names of this case are not checked yet.')).toBeVisible({ timeout: 10_000 });
    if (process.env.CASE_PEOPLE_SHOTS) {
      await mkdir(SHOTS, { recursive: true });
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(SHOTS, 'notice-1366.png') });
      await page.setViewportSize({ width: 360, height: 780 });
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(SHOTS, 'notice-360.png') });
      await page.setViewportSize({ width: 1366, height: 768 });
    }
    await open.click();
    await expect(page.getByRole('heading', { name: 'People and spellings' })).toBeFocused({ timeout: 10_000 });
    for (const name of [PERSON_ONE, PERSON_TWO]) {
      await page.getByRole('button', { name: `I have checked these spellings: ${name}`, exact: true }).click();
    }
    await expect(page.getByText('Spellings checked', { exact: true })).toHaveCount(2, { timeout: 10_000 });
    if (process.env.CASE_PEOPLE_SHOTS) await page.screenshot({ path: join(SHOTS, 'checked-1366.png') });
    await page.getByRole('button', { name: 'Back to this paper', exact: true }).click();
    await expect(page.getByText('One name of this case is not checked yet.')).toBeVisible();

    await page.reload();
    await signIn(page);
    await reopenDraft(page, LINKED);
    await expect(page.getByText('One name of this case is not checked yet.')).toBeVisible({ timeout: 10_000 });
  });

  test('a document request waits too: Hide sends no shared word to the reading path', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page);
    await page.getByRole('button', { name: 'Read a document', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Read a document', exact: true })).toBeVisible();
    await page.getByLabel('Document to read').setInputFiles({ name: 'invented-notice.txt', mimeType: 'text/plain', buffer: Buffer.from(READ_DOC, 'utf8') });
    await expect(page.getByText('invented-notice.txt', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Reading the file', { exact: true })).toHaveCount(0, { timeout: 30_000 });
    const summary = page.getByRole('button', { name: 'Summary', exact: true });
    await expect(summary).toBeEnabled({ timeout: 30_000 });
    await summary.click();
    await page.getByRole('button', { name: 'See what will be sent', exact: true }).click();

    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await expect(card(page)).toContainText(SHARED);
    expect(readingSent, 'nothing is sent while the word is unanswered').toHaveLength(0);

    await card(page).getByRole('button', { name: `Hide in this case: ${SHARED}`, exact: true }).click();
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    // The preview comes back by itself once the word has its answer: no second press of the preview button.
    const region = page.getByRole('region', { name: 'What will be sent' });
    await expect(region).toBeVisible({ timeout: 15_000 });
    await expect(region).not.toContainText('Nothing in this document can be sent.');
    const confirm = page.getByRole('button', { name: 'Confirm and send', exact: true }).last();
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    await confirm.click();
    await expect.poll(() => readingSent.length, { timeout: 15_000 }).toBe(1);
    const sent = readingSent[0] as string;
    for (const name of ALL_NAMES) expect(sent, `the reading body carries no "${name}"`).not.toContain(name);

    // A question about the document waits for the card too: another word of the case in the question opens it,
    // and nothing is sent for the question until it is answered.
    const questionBox = page.getByLabel('Your question', { exact: true });
    await expect(questionBox).toBeVisible({ timeout: 15_000 });
    await questionBox.fill(`Did ${OTHER_WORD} sign the notice?`);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await expect(card(page)).toContainText(OTHER_WORD);
    expect(readingSent, 'the question is held while the word is unanswered').toHaveLength(1);

    await card(page).getByRole('button', { name: `Hide in this case: ${OTHER_WORD}`, exact: true }).click();
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    // A held question that still needs a tick is ticked; one that needs none goes on its own.
    const sendAsIs = page.getByRole('button', { name: 'Send it as it is', exact: true });
    if (await sendAsIs.isVisible({ timeout: 2000 }).catch(() => false)) {
      const tick = page.getByRole('checkbox', { name: 'I have checked this' });
      if (await tick.isVisible().catch(() => false)) await tick.check();
      await sendAsIs.click();
    }
    await expect.poll(() => readingSent.length, { timeout: 15_000 }).toBe(2);
    const asked = readingSent[1] as string;
    expect(asked, 'the question body is the follow-up').toContain('Did [[PARTY_');
    for (const name of ALL_NAMES) expect(asked, `the question body carries no "${name}"`).not.toContain(name);
  });

  test('keyboard only: reach the preview, the question card and the request', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page);
    await page.getByRole('heading', { level: 1 }).first().click();

    await tabTo(page, /^Check what will be sent$/);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Confirm and send$/);
    await page.keyboard.press('Enter');

    const open = card(page);
    await expect(open).toBeVisible({ timeout: 10_000 });
    // The card takes the focus when it opens and keeps Tab inside it.
    const inside = await page.evaluate<boolean>(`(() => {
      const el = document.activeElement;
      return el !== null && el.closest('[role="dialog"]') !== null;
    })()`);
    expect(inside, 'the focus is inside the question card').toBe(true);
    await tabTo(page, /Hide in this case: Janaki/);
    await page.keyboard.press('Enter');
    await expect(open).toBeHidden({ timeout: 10_000 });
    await tabTo(page, /^Confirm and send$/);
    expect(modelBodies(world), 'the preview waits for the press').toHaveLength(0);
    await page.keyboard.press('Enter');
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(1);
    for (const name of ALL_NAMES) expect(modelBodies(world)[0], `the sent body carries no "${name}"`).not.toContain(name);
  });
});

test.describe('pictures of the question card', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');
  test.use({ actionTimeout: 15_000 });

  for (const { lang, width, height } of [
    { lang: 'en', width: 360, height: 780 },
    { lang: 'hi', width: 360, height: 780 },
    { lang: 'en', width: 390, height: 844 },
    { lang: 'hi', width: 390, height: 844 },
    { lang: 'en', width: 1366, height: 768 },
    { lang: 'hi', width: 1366, height: 768 },
  ]) {
    test(`picture: ${lang} at ${width} x ${height}`, async ({ page }) => {
      test.setTimeout(300_000);
      await mkdir(SHOTS, { recursive: true });
      await setUp(page, width, height);
      const en = lang === 'en';
      if (!en) {
        await openSettings(page);
        await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
        const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
        if (await menu.isVisible()) await menu.click();
        await page.getByRole('navigation', { name: hi('workspace.nav.main') })
          .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
        await page.getByRole('button', { name: LINKED }).click();
        await expect(page.getByRole('tab', { name: hi('workspace.tab.entry'), exact: true })).toHaveAttribute('aria-selected', 'true');
      }
      // The step row of the rail (laptop) or its fold (phone), by its name in the language on screen.
      const stepName = en ? 'The order and the facts' : hi('stagesix_brief.step.order');
      const step = page.getByRole('button', { name: new RegExp(`^\\s*${stepName}`) }).first();
      await expect(step).toBeVisible({ timeout: 10_000 });
      const expanded = await step.getAttribute('aria-expanded');
      if (expanded === null) await step.click();
      else if (expanded !== 'true') await step.click();
      const check = page.getByRole('button', { name: en ? 'Check what will be sent' : hi('polish_entry.check_sent'), exact: true });
      await expect(check).toBeVisible({ timeout: 10_000 });
      await check.click();
      const send = page.getByRole('dialog').getByRole('button', { name: en ? 'Confirm and send' : hi('masking.confirm'), exact: true });
      await expect(send).toBeVisible({ timeout: 10_000 });
      await send.click();
      const open = page.getByRole('dialog').filter({ hasText: en ? CARD_TITLE : hi('case_names.title') });
      await expect(open).toBeVisible({ timeout: 10_000 });
      // The card may open above where the paper was scrolled: bring it into the window before the picture.
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(SHOTS, `people-questions-${lang}-${width}x${height}.png`) });
    });
  }
});
