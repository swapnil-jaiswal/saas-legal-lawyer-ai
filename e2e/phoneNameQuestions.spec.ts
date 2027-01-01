// Phone (390 x 844): the name questions stand in front of the full-screen preview sheet as a layer of their own,
// take the focus, keep the page behind out of reach and close on Escape; after answering, Confirm and send goes on.
// Only the outside world is faked: the relay and Google sign-in of fixtures/flow.ts, and the hidden Drive folder in
// memory below. The app, its screens and its masking are the real ones. Every person is invented. The case register
// switch is off in the normal build, so the spec skips itself unless VITE_CASE_REGISTER is 'on'.
import { expect, test, type Page } from '@playwright/test';
import {
  addParty, fakeWorld, openNewDraft, openStep, showDrafts, signIn, type World,
} from './fixtures/flow';

const PHONE = { width: 390, height: 844 };
const CASE = 'Invented phone names case';
const TITLE = 'Invented phone names draft';
const LINKED = 'Invented phone names linked draft';
const SHARED = 'Janaki';
const OTHER_WORD = 'Verma';
const PERSON_ONE = 'Janaki Verma';
const PERSON_TWO = 'Janaki Rao';
const PERSON_THREE = 'Mohan Lal';
const FACTS = `${SHARED} came to the rented shop and met ${PERSON_THREE} there on a Tuesday.`;
const CARD_TITLE = 'Is this a person in your case?';
const ALL_NAMES = [SHARED, OTHER_WORD, 'Rao', 'Mohan', 'Lal'];
const EMAIL = ['advocate', 'example.com'].join('@');

const modelBodies = (world: World): string[] =>
  world.sent.filter((s) => s.path === '/v1/model').map((s) => s.body);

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
    const origin = (await req.headerValue('origin')) ?? 'http://127.0.0.1:5311';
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
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeVisible({ timeout: 10_000 });
  await cancel.click();
  await addParty(page, PERSON_THREE, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACTS);
};

/** Signs in on a fresh account at 390 px, makes the paper and the case, and a second paper joined to the case. */
const setUp = async (page: Page): Promise<World> => {
  await page.setViewportSize(PHONE);
  const world = await fakeWorld(page);
  await fakeDrive(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await makeCaseFromPaper(page);
  await makeLinkedPaper(page);
  return world;
};

/** Asks for the facts from the order step: the preview sheet, then Confirm and send. */
const confirmExtract = async (page: Page): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent', exact: true })).toBeVisible();
  const tick = sheet.getByRole('checkbox', { name: 'I have checked this' });
  if (await tick.isVisible().catch(() => false)) await tick.check();
  await sheet.getByRole('button', { name: 'Confirm and send', exact: true }).first().click();
};

/** Once the last word is answered the preview comes back by itself, and the text goes out on the advocate's own press. */
const sendFromPreview = async (page: Page): Promise<void> => {
  const sheet = page.getByRole('dialog').filter({ hasText: 'This is what will be sent' });
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  const tick = sheet.getByRole('checkbox', { name: 'I have checked this' });
  if (await tick.isVisible().catch(() => false)) await tick.check();
  await sheet.getByRole('button', { name: 'Confirm and send', exact: true }).first().click();
};

/** The question card on screen. */
const card = (page: Page) => page.getByRole('dialog').filter({ hasText: CARD_TITLE });

test.describe('the name questions on a phone', () => {
  test.skip(process.env.VITE_CASE_REGISTER !== 'on', 'the case register is switched off unless VITE_CASE_REGISTER is on');
  test.use({ actionTimeout: 15_000 });

  test('the questions stand in front, take the focus, hold the page behind; Escape closes them and answering lets Confirm and send go on', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page);

    await confirmExtract(page);
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await expect(card(page)).toContainText(SHARED);
    expect(modelBodies(world), 'nothing is sent while the word is unanswered').toHaveLength(0);

    // The card is a layer of its own over the whole screen, outside any inert branch, with its title focused; the page
    // behind it, the preview sheet included, is out of reach.
    const standing = await page.evaluate<string>(`(() => {
      const card = Array.from(document.querySelectorAll('[role="dialog"]'))
        .find((el) => (el.textContent || '').includes(${JSON.stringify(CARD_TITLE)}));
      if (!card) return 'no card';
      if (card.closest('[inert]') !== null) return 'card is inert';
      const heading = card.querySelector('h2');
      if (document.activeElement !== heading) return 'title is not focused';
      const box = card.getBoundingClientRect();
      if (box.left > 0.5 || box.top > 0.5 || box.width < window.innerWidth - 1 || box.height < window.innerHeight - 1) {
        return 'card does not cover the screen';
      }
      const hit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 20);
      if (hit === null || !card.contains(hit)) return 'card is not in front';
      const sheet = Array.from(document.querySelectorAll('[role="dialog"]'))
        .find((el) => (el.textContent || '').includes('This is what will be sent'));
      if (sheet && sheet.closest('[inert]') === null) return 'preview sheet is not behind the card';
      const behind = Array.from(document.querySelectorAll('button'))
        .find((b) => (b.textContent || '').trim() === 'Check what will be sent');
      if (behind && behind.closest('[inert]') === null) return 'page behind is reachable';
      return 'ok';
    })()`);
    expect(standing).toBe('ok');

    // Escape closes the questions; nothing was sent and the preview is not left behind.
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(modelBodies(world), 'Escape sends nothing').toHaveLength(0);

    // The same press asks again; answering Hide sends no name and then Confirm and send goes on.
    await confirmExtract(page);
    await expect(card(page)).toBeVisible({ timeout: 10_000 });
    await card(page).getByRole('button', { name: `Hide in this case: ${SHARED}`, exact: true }).click();
    await expect(card(page)).toBeHidden({ timeout: 10_000 });
    expect(modelBodies(world), 'the preview waits for the press').toHaveLength(0);
    await sendFromPreview(page);
    await expect.poll(() => modelBodies(world).length, { timeout: 15_000 }).toBe(1);
    const sent = modelBodies(world)[0] as string;
    for (const name of ALL_NAMES) expect(sent, `the sent body carries no "${name}"`).not.toContain(name);
    expect(sent, 'the sent body is the extract request').toContain('"task":"extract"');
  });
});
