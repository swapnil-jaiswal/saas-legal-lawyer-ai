// S2-FIN: the citation stream, end to end, on the real screens.
//
// The citation stands where an advocate really has one: in a section the model drafted from a marked passage of an
// authority on the advocate's own list (the cite marker the drafting flow writes, e2e/fixtures/flow.ts). Nothing is
// pasted into the import box: imported text is the impugned order, which no court paper prints, so a citation there
// is no citation the app checks.
//
// The outside world is faked with page.route and every body that reaches /v1/ is recorded: Google, the relay's
// model and the Indian Kanoon lookups. The app, its store, its checks, its gate and its export are the real ones.
// The Indian Kanoon lookups are made to fail with a service error (502, never a finding) so the advocate's own check
// is the only way through, and that is exactly the path this test follows:
//   download stopped, "I checked this citation myself", the form, download allowed, the mark "checked by you, not by
//   the app", the text changed by a revision, the check lapsed, download stopped again.
// Labels: tabs "Entry", "Authorities", "Export", "Sections"; "Search Indian Kanoon", "Search", "Add", "Open",
// "Mark passage", "Draft this section", "Confirm and send", "Check citations", "Download"; S2 words from
// packages/core/src/i18n-areas/s2cite.ts.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  BARE_FACTS, NAME_A, NAME_B, PASSAGE, docMeta, expectNoHorizontalScroll, expectNoNameSent, modelAnswer, fillRequiredSections,
  ikAnswer, openNewDraft, openStep, openTab, readDocxPart, selectInJudgment, signIn, wordText, type Sent,
} from './fixtures/flow';

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);

const EMAIL = ['advocate', 'example.com'].join('@');
const ACCOUNT_SUB = ['sub', 's2', 'fin', '0001'].join('-');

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
          b64url({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: ${JSON.stringify(ACCOUNT_SUB)}, exp }), 'sig'].join('.');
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
  email: EMAIL,
  month: '2026-12',
  usage: { month: '2026-12', drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const notConfigured = { status: 503, json: { error: { code: 'not_configured', message: 'This feature is not configured.' } } };
const serviceError = { status: 502, json: { error: { code: 'upstream_error', message: 'generic', retryable: true } } };

/** How the fake Indian Kanoon answers: a working service, a service that is down, or none configured at all. */
type IkMode = 'connected' | 'down' | 'not_configured';

type Json = Record<string, unknown>;

/**
 * The fake relay. A revision of a section adds one sentence, so the advocate's own check has text that really moved.
 * The catch-all is registered first, so every other off-origin request is refused and recorded.
 */
const fakeWorld = async (page: Page, start: IkMode) => {
  let mode: IkMode = start;
  // What the relay's /v1/me says about the service, for the whole visit: it is a fact of the account, not of this moment.
  const ikConnected = start !== 'not_configured';
  const sent: Sent[] = [];
  const escaped: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback();
    escaped.push(`${url.origin}${url.pathname}`);
    return route.abort('blockedbyclient');
  });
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
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ ...meBody, ikConnected }) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const parsed = body === '' ? {} : (JSON.parse(body) as Json);
    if (path === '/v1/model') {
      // The real answering rule of the drafting flow, with one change: a revision moves the text on.
      if (parsed.task === 'revise_section') {
        const first = modelAnswer(parsed).json as { output: { paragraphs: { id: string; text: string }[] } };
        const output = { ...first.output,
          paragraphs: first.output.paragraphs.map((p) => ({ ...p, text: p.text.replace('{{cite', 'The point was repeated. {{cite') })) };
        return route.fulfill({ status: 200, headers, body: JSON.stringify({ ...(modelAnswer(parsed).json as Json), output }) });
      }
      const a = modelAnswer(parsed);
      return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
    }
    if (mode === 'not_configured') return route.fulfill({ status: notConfigured.status, headers, body: JSON.stringify(notConfigured.json) });
    if (mode === 'down') return route.fulfill({ status: serviceError.status, headers, body: JSON.stringify(serviceError.json) });
    const a = ikAnswer(path);
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent, escaped, ik: (next: IkMode) => { mode = next; } };
};

/** Entry: two parties, bare facts, the interview answered once, the extraction confirmed fact by fact. */
const enterMatter = async (page: Page, width: number) => {
  await openStep(page, 'Parties');
  for (const [name, role] of [[NAME_A, 'Petitioner'], [NAME_B, 'Respondent']] as const) {
    await page.getByRole('button', { name: 'Add party' }).click();
    // Stage 6: a new party's role starts unchosen and holds the Word export until one is picked; a paper with a
    // first and a second party needs both named.
    await page.getByLabel('Choose the role').last().selectOption({ label: role });
    await page.getByLabel('Name', { exact: true }).last().fill(name);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  }
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  if (width >= 1024) {
    await page.getByRole('button', { name: 'Not applicable' }).click();
  } else {
    await page.getByRole('checkbox', { name: 'Not applicable' }).click();
  }
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
};

/** The advocate's own authority: found, added, opened, and the passage the section will rely on marked in it. */
const addAuthority = async (page: Page, width: number) => {
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add' }).first().click();
  const list = page.getByRole('list', { name: 'Authorities' });
  await expect(list).toContainText(docMeta.title);
  await list.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage' }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
  await expectNoHorizontalScroll(page, width, 'Authorities');
};

/** A section drafted from the confirmed fact and the marked passage: it cites the authority on the advocate's list. */
const draftFacts = async (page: Page) => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  // Facts is the context of sworn sections, so its paragraph carries a basis; the advocate chooses it in the card.
  const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
  for (const one of await bases.all()) await one.selectOption({ label: en('sections.basis.records') });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  // The card shows the real names again; the paragraph the model wrote cites the marked passage.
  await expect(card).toContainText(NAME_A);
  // The drafted paragraph starts with no basis; the advocate chooses one for it in the card.
  for (const one of await card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true }).all()) {
    await one.selectOption({ label: en('sections.basis.records') });
  }
};

/** The section's text moves on: a revision of the same section, through the same card. */
const reviseFacts = async (page: Page) => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByLabel('Tell Arzi what to change').fill('Repeat the point plainly.');
  await card.getByRole('button', { name: 'Redraft' }).click();
  // The sheet shows its confirm at the top as well as in the foot from the second preview of a draft on.
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(card).toContainText('The point was repeated.');
};

const downloadText = async (page: Page): Promise<string> => {
  // On a paper that still stands open (here: drafted sections nobody approved yet) the check screen offers
  // "Download anyway" in place of the plain button; it asks once, naming the same open points, and writes the file
  // on "Yes, download anyway".
  const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
  await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toHaveCount(0);
  await expect(anyway).toBeEnabled();
  const pressed = (async () => {
    await anyway.click();
    const ask = page.getByRole('region', { name: 'Download anyway?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
  })();
  const [file] = await Promise.all([page.waitForEvent('download'), pressed]);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml, 'word/document.xml').not.toBeNull();
  return wordText(xml ?? '');
};

for (const width of [375, 1280]) {
  test(`self-check: a drafted section citing a listed authority, block, own check, file, text moved, block (${width}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page, 'connected');
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    // Every code the app makes ends in twelve digits here, as some do by chance: such an ending reads like an identity
    // number, and hiding it would take the citation out of a redraft.
    await page.addInitScript(() => {
      const make = crypto.randomUUID.bind(crypto);
      let count = 0;
      crypto.randomUUID = () => {
        count += 1;
        return `${make().slice(0, 24)}${String(307239900000 + count)}` as ReturnType<typeof make>;
      };
    });

      await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented self check writ ${width}`);
    await enterMatter(page, width);
    // A new draft stops while a required section is empty; give the required sections text now, before any passage
    // is read, because this fixture reloads the page (which drops the session's read passages) and Facts is left
    // empty for the draft below. The drafted Facts is the paper's open point; blank case details do not keep it open.
    await fillRequiredSections(page, `Invented self check writ ${width}`, { leaveEmpty: ['facts'] });
    await addAuthority(page, width);
    await draftFacts(page);

    // The Indian Kanoon service is down now: a service error is never a finding, so only the advocate's own check
    // can open this file.
    world.ik('down');
    await openTab(page, 'Export');
    await expect(page.getByRole('list', { name: 'To fix before Download' })).toContainText('Blocked');
    await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Download Word file', exact: true }).click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(300);
    expect(downloads, 'no download while the gate blocks').toBe(0);
    await expectNoHorizontalScroll(page, width, 'Export blocked');

    // The citation list offers one check at a time, and only for a citation the advocate has in the text. There is
    // no button that confirms all of them.
    await openTab(page, 'Authorities');
    await page.getByRole('button', { name: 'Check citations' }).click();
    const open = page.getByRole('button', { name: 'I checked this citation myself' });
    await expect(open.first()).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Authorities before the check');

    // One citation, one check, entered in the form and saved by the keyboard.
    await open.first().click();
    await expect(page.getByRole('heading', { name: 'Record your own check' })).toBeVisible();
    await page.getByRole('radio', { name: 'A printed report or book' }).check();
    await page.getByLabel('Page or paragraph').fill('page 14, para 9');
    await page.getByRole('checkbox', { name: /I have read this judgment myself/ }).check();
    await page.getByRole('button', { name: 'Save my check' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Checked by you, not by the app').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Record your own check' })).toHaveCount(0);
    await expectNoHorizontalScroll(page, width, 'Authorities after the check');

    // The download checks say who checked it; the court paper says nothing of it. On the shorter screen the check
    // rows sit under the one closed fold, so it is opened first and the advocate's own check stands in sight.
    await openTab(page, 'Export');
    const more = page.getByRole('button', { name: 'More checks and settings' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#panel-check').getByText(/checked by you, not by the app/i).first()).toBeVisible();
    const text = await downloadText(page);
    expect(downloads, 'one download').toBe(1);
    expect(text).toContain(docMeta.citations[0]);
    expect(text).not.toMatch(/checked by you|not by the app|page 14, para 9/i);
    expect(text).not.toMatch(/\{\{\s*cite\s*:/);

    // The text moved under the check: the section was revised, so the paragraph the check was made for is no longer
    // in the file, the mark is gone and the download stops again. A revision writes a new paragraph id (grounding
    // renames the model's id), so this is the state the app reaches on its own: the citation is unchecked again and
    // the advocate is asked to check it once more. A lapse on the same paragraph needs the paragraph's text to be
    // edited in place, which no screen of this app offers.
    await reviseFacts(page);
    await openTab(page, 'Authorities');
    // A stage that is not open keeps its last drawing until it is shown again, so only what is on the screen counts.
    await expect(page.getByText('Checked by you, not by the app').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'I checked this citation myself' }).first()).toBeVisible();
    await openTab(page, 'Export');
    await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeDisabled();
    await expect(page.getByRole('list', { name: 'To fix before Download' })).toContainText('Blocked');
    await page.getByRole('button', { name: 'Download Word file', exact: true }).click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(300);
    expect(downloads, 'still one download after the check lapsed').toBe(1);

    // Nothing of the self-check ever reaches the relay, and no name does either.
    for (const s of world.sent) expect(s.body).not.toContain('page 14, para 9');
    expectNoNameSent({ sent: world.sent, escaped: world.escaped, meCalls: () => 0 });
    expect(world.escaped, 'no real network').toEqual([]);
  });
}

for (const width of [375, 1280]) {
  test(`self-check: with Indian Kanoon not connected, no button that cannot work and the way forward (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page, 'not_configured');
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented not connected writ ${width}`);
    // Nothing is entered: no party, no facts. The relay's /v1/me already said the service is not set up, so the tab
    // says so and no lookup is made to ask the question.

    await openTab(page, 'Authorities');
      await expect(page.getByRole('status').filter({ hasText: 'Search of Indian Kanoon is not connected yet.' })).toBeVisible();
    await expect(page.getByText(/Meanwhile you can type a citation yourself/)).toBeVisible();
    // The search that cannot run is not offered, and neither is a paid check of all citations.
    await expect(page.getByLabel('Search Indian Kanoon')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /\ball\b/i }).filter({ hasText: /confirm|check/i })).toHaveCount(0);
    // The checks that are free and local stay. Confirming a judgment manually stores only a passage digest in the
    // draft, with no network call, so it works without Indian Kanoon; "manually" must not read as "all".
    await expect(page.getByRole('button', { name: 'Check citations' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm a judgment manually' })).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Authorities not connected');

    // The export screen is still there, with its own checks and its one Download.
    await openTab(page, 'Export');
    await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Export not connected');
    // No lookup of any kind reached the relay: the field of /v1/me answered the question for free.
    expect(world.sent.map((s) => s.path)).toEqual([]);
    expectNoNameSent({ sent: world.sent, escaped: world.escaped, meCalls: () => 0 });
    expect(world.escaped, 'no real network').toEqual([]);
  });
}
