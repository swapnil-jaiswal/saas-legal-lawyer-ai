// Shared fakes for the stage 5 browser tests (P5-E2E-FLOW, P5-A11Y). Only the outside world is faked: the Google
// Identity Services script, the relay (/v1/me, /v1/model, /v1/ik/*) and every other off-origin request, which is
// refused and recorded so a test can prove that nothing left the browser. The app, its store, its masking and its
// export are the real ones. Labels come from the real screens (MatterWorkspace, PasteEntry, MaskPreview,
// FactsAndDates, AuthoritiesPanel, JudgmentViewer, SectionCard, CitationCheckPanel, ExportPanel).
// Every name here is made up; the only email is advocate@example.com, assembled from parts.
import { inflateRawSync } from 'node:zlib';
import { expect, type Locator, type Page } from '@playwright/test';
import { readZipEntry } from '../../apps/web/src/export/zip';

export const EMAIL = ['advocate', 'example.com'].join('@');
export const ACCOUNT_SUB = ['sub', 'e2e', '0001'].join('-');
export const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
export const NAME_B = ['Mirel', 'Tandakar'].join(' ');
export const NAME_PARTS = ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar'];
export const BARE_FACTS = `${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.`;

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
  usage: {
    month: '2026-12',
    drafts: { used: 2, limit: 10, remaining: 8 },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

// The fake relay echoes the page's origin, as the real relay does for ALLOWED_ORIGINS.
const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

// ---- the invented judgment ------------------------------------------------------------------------------------

export const PASSAGE = 'A dismissal without notice is void.';
export const DOC_TEXT = `First paragraph of the invented judgment.\n\n${PASSAGE}\n\nLast paragraph.`;
const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
const permissions = { allowModelTransfer: true, allowSessionCache: true };
export const docMeta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const hit = { docId: docMeta.docId, title: docMeta.title, court: docMeta.court, date: docMeta.date,
  citation: null, snippet: 'invented snippet' };

// ---- the fake model -------------------------------------------------------------------------------------------

const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const counter = { used: 3, limit: 10, remaining: 7 };

type Json = Record<string, unknown>;
const ok = (req: Json, output: unknown) => ({ status: 200, json: { task: req.task, requestId: req.requestId,
  truncated: false, usage, drafts: counter, output } });

export type DraftWords = (sectionId: string, lang: 'en' | 'hi') => string;

/**
 * Answers like a model that follows the rules: extract quotes the masked line back as one fact; a section is one
 * paragraph made of the first confirmed (masked) fact plus a cite marker for the first marked passage it was given;
 * a support check says the passage supports the point. Everything it returns comes from the masked request. A caller
 * may pass the words to add for each section, keyed off the request's sectionId and language, so sections can be told
 * apart in the printed paper.
 */
export const modelAnswer = (req: Json, draftWords?: DraftWords): { status: number; json: unknown } => {
  if (req.task === 'extract') {
    const line = String(req.maskedText).trim();
    return ok(req, { facts: [{ text: line, quote: line }], chronology: [], questions: [] });
  }
  if (req.task === 'draft_section' || req.task === 'revise_section') {
    const matter = req.matter as { facts: { id: string; text: string }[] };
    const authorities = (req.authorities ?? []) as { id: string; passages: { id: string }[] }[];
    const fact = matter.facts[0];
    if (fact === undefined) return ok(req, { paragraphs: [], questions: [] });
    const first = authorities[0];
    const cite = first === undefined || first.passages[0] === undefined ? ''
      : ` {{cite:${first.id}#${first.passages[0].id}}}`;
    const sectionId = typeof req.sectionId === 'string' ? req.sectionId : '';
    const lang = req.language === 'hi' ? 'hi' : 'en';
    const extra = draftWords?.(sectionId, lang) ?? '';
    const text = `${fact.text}${extra === '' ? '' : ` ${extra}`}${cite}`;
    return ok(req, { paragraphs: [{ id: 'new-1', text, factIds: [fact.id] }], questions: [] });
  }
  if (req.task === 'support_check') return ok(req, { verdict: 'supports', reason: 'The invented passage states it.' });
  return { status: 400, json: { error: { code: 'bad_request', message: 'generic' } } };
};

export const ikAnswer = (path: string): { status: number; json: unknown } => {
  if (path === '/v1/ik/search') return { status: 200, json: { attribution, costMicroUsd: 1, permissions, hits: [hit] } };
  if (path === '/v1/ik/meta') return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta } };
  if (path === '/v1/ik/doc') {
    return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta, text: DOC_TEXT } };
  }
  return { status: 404, json: { error: { code: 'not_found', message: 'generic' } } };
};

// ---- the outside world ----------------------------------------------------------------------------------------

export type Sent = { path: string; body: string };
export interface World {
  /** Every body that reached the fake relay, /v1/me excluded. */
  sent: Sent[];
  /** Every off-origin request that was not one of the fakes; each one was refused. */
  escaped: string[];
  meCalls(): number;
}

export interface WorldOptions {
  me?: { status: number; json: unknown };
  /** Words the fake model adds to each drafted section, by the request's sectionId and draft language. */
  draftWords?: DraftWords;
}

/**
 * Fakes Google and the relay and refuses every other request that leaves the app's origin. Routes are matched
 * newest first, so the catch-all is registered before the fakes.
 */
export const fakeWorld = async (page: Page, opts: WorldOptions = {}): Promise<World> => {
  const sent: Sent[] = [];
  const escaped: string[] = [];
  let meCalls = 0;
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
    // The older button: these tests are about the screens that came before one sign-in.
    if (path === '/v1/auth/config' && req.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ oneSignIn: false }) });
    }
    if (path === '/v1/me') {
      meCalls += 1;
      const me = opts.me ?? { status: 200, json: meBody };
      return route.fulfill({ status: me.status, headers, body: JSON.stringify(me.json) });
    }
    const body = req.postData() ?? '';
    sent.push({ path, body });
    const parsed = body === '' ? {} : (JSON.parse(body) as Json);
    const a = path === '/v1/model' ? modelAnswer(parsed, opts.draftWords) : ikAnswer(path);
    return route.fulfill({ status: a.status, headers, body: JSON.stringify(a.json) });
  });
  return { sent, escaped, meCalls: () => meCalls };
};

// ---- steps taken from the real screens ------------------------------------------------------------------------

/**
 * The signed-in workspace is open: the Main navigation and the Due heading (the first view) are on screen. The usage
 * meter moved to Settings (final design polish), so it is no longer the sign-in's landmark.
 */
export const signedInReady = async (page: Page): Promise<void> => {
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  // The view the signed-in app opens after a reload can be any of them (Due, Drafts, Backup, Settings, or an open
  // draft): every one of them shows its own level-one heading under the Main navigation.
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
};

export const signIn = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

/** Opens the Settings view from the Main navigation; the usage meter ("n of 10 drafts used") lives there. */
export const openSettings = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
};

export const showDrafts = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
};

export const openNewDraft = async (page: Page, title: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  // At 375 px the fold heading carries the status word ("Overview Done"); match by its start.
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/**
 * Opens a draft from its Drafts row. The row resumes the draft on the stage it was left on (review 27), so the caller
 * names that stage; a draft left on Brief (or never moved) opens on Brief with its Overview.
 */
export const reopenDraft = async (page: Page, title: string, stage = 'Brief'): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: stage, exact: true })).toHaveAttribute('aria-selected', 'true');
  if (stage === 'Brief') {
    await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  }
};

/** Opens one step of the Brief: the rail row on a laptop, the fold on a phone (only if it is closed). */
export const openStep = async (page: Page, name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const rail = page.getByRole('navigation', { name: 'Steps of the brief' });
  // A fold button is a button that carries aria-expanded; the rail row has none, so it is never taken for a fold.
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  // The wide layout settles from the window's width a moment after a draft opens: wait for the rail or a fold.
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
    await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
    return;
  }
  // The fold heading is always visible; aria-expanded on its button says whether the body is open.
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

/**
 * The one fold of the shorter Check and download screen: page settings, the joined PDF and the other checks sit under
 * "More checks and settings" (Hindi: "और जाँचें और सेटिंग"), closed at first. One press.
 */
export const openMore = async (page: Page, opts: { startsClosed?: boolean } = {}): Promise<void> => {
  const more = page.getByRole('button', { name: /^(More checks and settings|और जाँचें और सेटिंग)$/ });
  if (opts.startsClosed === true) {
    await expect(more, 'the fold starts closed').toHaveAttribute('aria-expanded', 'false');
  } else if ((await more.count()) === 0) {
    // A blocked check screen shows everything open: it draws no fold at all.
    return;
  }
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

export type PartyRoleLabel = 'Petitioner' | 'Respondent' | 'Plaintiff' | 'Defendant' | 'Applicant' | 'Opposite party'
  | 'Person to be added';

export interface PartyParticulars { age?: string; parentage?: string; address?: string }

export const addParty = async (page: Page, name: string, role: PartyRoleLabel = 'Petitioner',
  particulars?: PartyParticulars): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Stage 6: a new party's role starts unchosen and the Word export stays held until one is picked, so every party
  // added here chooses a role (Petitioner unless the caller names another).
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  // exact: true, so the Case details box "Advocate name" is never the match for "Name".
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  // Age, parentage and address live in the sheet's fold "Address and other details", which starts closed.
  if (particulars !== undefined) {
    const fold = dialog.getByRole('button', { name: 'Address and other details' });
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
  }
  // The deponent's affidavit opening line prints the register entry's age, parentage and address.
  if (particulars?.age !== undefined) await page.getByLabel('Age', { exact: true }).last().fill(particulars.age);
  if (particulars?.parentage !== undefined) {
    await page.getByLabel('Parentage (for example son of ...)', { exact: true }).last().fill(particulars.parentage);
  }
  if (particulars?.address !== undefined) await page.getByLabel('Address', { exact: true }).last().fill(particulars.address);
  // The sheet stays open after Add; close it with its own Close button and wait until it is gone.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
};

/**
 * Types one case detail on the Court and counsel step. A detail that already holds a value (the template's court and
 * bench, or a detail kept from My details) shows as a read-only "Label: value" line with a Change button, so the
 * line's own Change is pressed first to turn it back into its box. `scope` is the Case details region when the page
 * holds another box with the same label.
 */
export const setCaseDetail = async (page: Page, label: string, value: string, scope?: Locator): Promise<void> => {
  const root = scope ?? page;
  const box = root.getByLabel(label, { exact: true });
  if (!(await box.isVisible())) {
    const line = root.getByText(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `)).first();
    await line.locator('..').getByRole('button', { name: 'Change', exact: true }).click();
  }
  await box.fill(value);
};

export const openTab = async (page: Page, name: string): Promise<void> => {
  if (name === 'Entry' || name === 'Brief') {
    await page.getByRole('tab', { name: 'Brief', exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  if (name === 'Sections' || name === 'Draft') {
    await page.getByRole('tab', { name: 'Draft', exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  if (name === 'Questions') {
    // The questions panel lives in Draft behind its own head. With no open questions the head reads "No open
    // questions" and is disabled, so it is clicked only when enabled; the panel itself is there either way.
    await openTab(page, 'Draft');
    const panel = page.locator('#questions-in-draft');
    await expect(panel).toBeVisible();
    const head = panel.getByRole('button').first();
    if (await head.isEnabled()) await head.click();
    return;
  }
  if (name === 'Authorities') {
    await page.getByRole('tab', { name: 'Authorities', exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name: 'Authorities', exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  if (name === 'Export' || name === 'Check and download') {
    await page.getByRole('tab', { name: 'Check and download', exact: true }).click({ timeout: 10_000 });
    await expect(page.getByRole('tab', { name: 'Check and download', exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  if (name === 'Preview') {
    await openTab(page, 'Brief');
    await openStep(page, 'The order and the facts');
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    return;
  }
  await page.getByRole('tablist', { name: 'Workspace' }).getByRole('tab', { name, exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

/** Selects `needle` inside the judgment text, as a mouse would, so the viewer's own offsets are used. */
export const selectInJudgment = async (page: Page, needle: string): Promise<void> => {
  // Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.
  await expect(page.getByRole('region', { name: 'Judgment text' })).toBeVisible();
  const found = await page.evaluate<boolean>(`((text) => {
    const root = document.querySelector('[role="region"][aria-label="Judgment text"]');
    if (root === null) return false;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = (node.textContent || '').indexOf(text);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + text.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }
    return false;
  })(${JSON.stringify(needle)})`);
  expect(found, 'passage text is in the judgment').toBe(true);
};

/**
 * Waits until no PDF file chosen in the panel is still being read: the panel's reading reason is gone and no file
 * row says it is reading (or waiting for a previous read). A check of the Make button after a file is chosen must
 * not race the read.
 */
export const waitForPdfFilesRead = async (panel: Locator): Promise<void> => {
  await expect(panel.getByText('The PDF is not made yet: a file is still being read.', { exact: true })).toHaveCount(0, { timeout: 30_000 });
  await expect(panel.getByText('The app is waiting for the previous read of this part to finish before it reads this file.', { exact: true })).toHaveCount(0, { timeout: 30_000 });
  await expect(panel.getByText('Making the file.', { exact: true })).toHaveCount(0, { timeout: 30_000 });
};

export const expectNoHorizontalScroll = async (page: Page, width: number, view: string): Promise<void> => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};

export const expectNoNameSent = (world: World): void => {
  for (const s of world.sent) {
    if (!s.path.startsWith('/v1/model') && !s.path.startsWith('/v1/ik')) continue;
    for (const n of NAME_PARTS) expect(s.body, `${s.path} carries no client name`).not.toContain(n);
  }
};

/**
 * Rewrites one stored draft's templateId straight in the account's IndexedDB, as an older or foreign copy of the
 * draft would carry it. The database name comes from the account key (the session's sub), as draftStore.ts does.
 */
export const setStoredTemplateId = async (page: Page, title: string, templateId: string): Promise<void> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, templateId });
  const done = await page.evaluate<boolean>(`(async ({ dbName, title, templateId }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    store.put({ ...record, body: { ...record.body, templateId } }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${args})`);
  expect(done, 'the stored draft was found').toBe(true);
};

/**
 * Takes the paperLayout mark off one stored draft straight in the account's IndexedDB, so the reopened draft is an
 * old draft (no paperLayout) as a draft written in an earlier build would be.
 */
export const removeStoredPaperLayout = async (page: Page, title: string): Promise<void> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title });
  const done = await page.evaluate<boolean>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const records = await new Promise((resolve, reject) => {
      const all = store.getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
    const record = records.find((r) => r.meta.title === title);
    if (record === undefined) return false;
    const body = { ...record.body };
    delete body.paperLayout;
    store.put({ ...record, body }, record.meta.id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  })(${args})`);
  expect(done, 'the stored draft was found').toBe(true);
};

// ---- the downloaded file --------------------------------------------------------------------------------------

/** Node's raw inflate stands in for the browser's DecompressionStream('deflate-raw'); the reader is the app's own. */
const inflateRaw = (b: Uint8Array): Promise<Uint8Array> => Promise.resolve(new Uint8Array(inflateRawSync(b)));

export const readDocxPart = async (bytes: Uint8Array, name: string): Promise<string | null> => {
  const entry = await readZipEntry(bytes, name, inflateRaw);
  return entry === null ? null : new TextDecoder().decode(entry);
};

/** The visible text of a WordprocessingML part: every w:t run joined, so a name split across runs still matches. */
export const wordText = (xml: string): string =>
  Array.from(xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g), (m) => m[1] ?? '').join('')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
