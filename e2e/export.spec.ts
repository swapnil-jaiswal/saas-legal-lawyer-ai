// End-to-end export (P4-WEB-WIRING). Google and the relay are faked with page.route; every request to /v1/ is
// recorded. The downloaded file is unzipped with the app's REAL reader (apps/web/src/export/zip.ts readZipEntry) and
// its word/document.xml, [Content_Types].xml and relations are checked. The shipped template data is used as it is:
// no court-format value is asserted here, only structure and the matter's own text.
// Labels come from the real screens: tabs "Entry", "Export"; ExportPanel "Paper size", "Download"; ImportPanel
// "Paste text", "Import pasted text", "Keep imported text"; PartyRegister "Add party", "Name", "Role"; CaseDetails
// region "Case details" with its own labels; PasteEntry "Bare facts".
// The parties are given the roles the cause title prints (Petitioner, Respondent) through the form, and the case
// details are typed into the form, so the file can be checked for both.
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { readZipEntry } from '../apps/web/src/export/zip';
import { signedInReady, openStep, openTab, setCaseDetail, fillRequiredSections } from './fixtures/flow';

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
          b64url({ email: 'advocate' + '@' + 'example.com', email_verified: true, sub: 'sub-e2e-0045', exp }), 'sig'].join('.');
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
const fakeGoogleAndRelay = async (page: Page) => {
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
    sent.push({ path, body: req.postData() ?? '' });
    return route.fulfill({ status: 500, headers, body: JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }) });
  });
  return { sent };
};

const signIn = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await signedInReady(page);
};

const openNewDraft = async (page: Page, title: string) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  // Stage 6: the new draft opens itself on the Brief stage, at its Overview step.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const addParty = async (page: Page, name: string, role?: 'Petitioner' | 'Respondent') => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  // The role goes first and the name last: the register rebuilds the row on every change, so the value typed last
  // is the one that stays.
  if (role !== undefined) await page.getByLabel('Choose the role').last().selectOption({ label: role });
  // exact: true, so the form's own "Advocate name" box is never a match for "Name".
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  // The party sheet stays open after filling the name; close it with its own Close button.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

// Invented values only. They are typed into the real "Case details" form on the Entry tab.
const CASE_DETAILS: readonly { label: string; value: string }[] = [
  { label: 'Court', value: 'Invented Court Line' },
  { label: 'Bench', value: 'Invented Bench Line' },
  { label: 'Case number', value: 'Invented Case 42' },
  { label: 'Advocate name', value: 'Invented Advocate Name' },
  { label: 'Advocate enrolment', value: 'ENR-0-0' },
  { label: 'Counsel for', value: 'Invented Side' },
  { label: 'Deponent', value: 'Invented Deponent Name' },
  { label: 'Place', value: 'Invented Town' },
  { label: 'Date', value: '1 of Invented Month, 2030' },
];

const fillCaseDetails = async (page: Page) => {
  // Stage 6: the case details form is the "Court and counsel" step of the Brief.
  await openStep(page, 'Court and counsel');
  const form = page.getByRole('region', { name: 'Case details' });
  for (const { label, value } of CASE_DETAILS) await setCaseDetail(page, label, value, form);
};

const expectNoHorizontalScroll = async (page: Page, width: number, view: string) => {
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
};

const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(inflateRawSync(b));
const entryText = async (zip: Uint8Array, name: string): Promise<string | null> => {
  const bytes = await readZipEntry(zip, name, inflate);
  return bytes === null ? null : new TextDecoder().decode(bytes);
};

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const NAME_C = ['Orvyn', 'Pellworth'].join(' ');
const NAME_PARTS = ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar'];

for (const width of [375, 1280]) {
  test(`exports a .docx that opens, built in the browser with no relay call (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const relay = await fakeGoogleAndRelay(page);
    await page.goto('/');
    await signIn(page);
    const title = `Invented export writ ${width}`;
    await openNewDraft(page, title);
    await addParty(page, NAME_A, 'Petitioner');
    await addParty(page, NAME_B, 'Respondent');
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed by ${NAME_B} (invented).`);
    await page.getByLabel('Bare facts').blur();
    await fillCaseDetails(page);
    await fillRequiredSections(page, title);

    await openTab(page, 'Export');
    await expect(page.getByRole('tab', { name: 'Check and download', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    // The shorter check screen keeps the paper size in its one fold, "More checks and settings" (b0fdfd7f0).
    const more = page.getByRole('button', { name: 'More checks and settings' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Paper size')).toBeVisible();
    await expectNoHorizontalScroll(page, width, 'Export');
    // The required sections hold text, so nothing blocks and the download is offered directly.
    const download = page.getByRole('button', { name: 'Download Word file' });
    await expect(download).toBeEnabled();
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    const fileName = file.suggestedFilename();
    expect(fileName).toMatch(/\.docx$/);
    const path = await file.path();
    const zip = new Uint8Array(await readFile(path));
    expect(zip.length).toBeGreaterThan(0);

    const types = await entryText(zip, '[Content_Types].xml');
    expect(types).toContain('PartName="/word/document.xml"');
    expect(types).toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
    const rootRels = await entryText(zip, '_rels/.rels');
    expect(rootRels).toContain('Target="word/document.xml"');
    const docRels = (await entryText(zip, 'word/_rels/document.xml.rels')) ?? '';
    expect(docRels).toContain('<Relationships');
    for (const m of docRels.matchAll(/Target="([^"]+)"/g)) {
      if (/^https?:/.test(m[1]!)) continue;
      expect(await entryText(zip, `word/${m[1]!.replace(/^\.\//, '')}`), `relation target ${m[1]!}`).not.toBeNull();
    }
    for (const m of (types ?? '').matchAll(/PartName="\/([^"]+)"/g)) {
      expect(await entryText(zip, m[1]!), `content type part ${m[1]!}`).not.toBeNull();
    }
    const doc = (await entryText(zip, 'word/document.xml')) ?? '';
    expect(doc).toContain('<w:body>');
    expect(doc).toContain('<w:sectPr');
    expect(doc).toContain(NAME_A);   // the advocate's own file holds the real names
    expect(doc).toContain(NAME_B);
    // The role chosen in the form decides which side of the cause title a party is printed on.
    const said = doc.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
    expect(said).toMatch(new RegExp(`1\\. ${NAME_A}\\n(?:[^\\n]*\\n)?[^\\n]*Petitioner[^\\n]*\\nVERSUS\\n1\\. ${NAME_B}\\n(?:[^\\n]*\\n)?[^\\n]*Respondent`));
    // Every case detail typed into the form is in the file, and no placeholder of any kind reached it.
    // The deponent is named by the affidavit and the verification. This draft holds neither, so nobody is named there.
    for (const { value } of CASE_DETAILS) {
      if (value === 'Invented Deponent Name') expect(doc, value).not.toContain(value);
      else expect(doc, value).toContain(value);
    }
    expect(doc).not.toMatch(/\{\{/);
    expect(doc).not.toMatch(/\}\}/);
    expect(doc).not.toMatch(/\[\[|\]\]/);

    // Export is local: nothing reached the relay, and neither the file name nor a party name was sent anywhere.
    expect(relay.sent).toHaveLength(0);
    for (const s of relay.sent) {
      expect(s.body).not.toContain(fileName);
      for (const n of NAME_PARTS) expect(s.body).not.toContain(n);
    }

    // Nothing lost between tabs.
    await openTab(page, 'Entry');
    await openStep(page, 'The order and the facts');
    await expect(page.getByLabel('Bare facts')).toHaveValue(`${NAME_A} was dismissed by ${NAME_B} (invented).`);
  });
}

test('a named party with no role blocks the download until a role is chosen, with a repair to the Party register', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const relay = await fakeGoogleAndRelay(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented role writ');
  // Both sides are named first, so the only block is the role the first party has not chosen.
  await addParty(page, NAME_A);
  await addParty(page, NAME_B, 'Respondent');
  await addParty(page, NAME_C, 'Petitioner');
  await fillRequiredSections(page, 'Invented role writ');
  await openTab(page, 'Export');
  await expect(page.getByRole('button', { name: 'Download Word file' })).toBeDisabled();
  // The blocker is named in the red panel in the open; the checks list itself stands in the fold (b0fdfd7f0) and
  // its repair reads "Repair in Brief".
  const verdict = page.locator('.check-verdict');
  await expect(verdict).toHaveClass(/callout--danger/);
  const blockers = verdict.getByRole('list', { name: 'To fix before Download' });
  await expect(blockers).toContainText('Party roles');
  await expect(blockers).toContainText(`Choose a role for ${NAME_A}`);
  // The repair opens the Brief stage at the Parties step, where the role is chosen.
  await blockers.getByRole('button', { name: 'Repair in Brief' }).click();
  await expect(page.getByRole('heading', { name: 'Party register', level: 3 })).toBeVisible();
  // The repair lands on the party the check names: that party's own sheet is open.
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue(NAME_A);
  await sheet.getByRole('combobox', { name: 'Choose the role' }).selectOption({ label: 'Petitioner' });
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Role not chosen')).toHaveCount(0);
  await expect(page.getByText('Petitioner 1')).toBeVisible();
  await openTab(page, 'Export');
  const verdictAfter = page.locator('.check-verdict');
  await expect(verdictAfter).not.toContainText('Party roles');
  await expect(verdictAfter.getByRole('list', { name: 'To fix before Download' })).toHaveCount(0);
  // Nothing blocks now, so the file is offered directly.
  await expect(page.getByRole('button', { name: 'Download Word file' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Download anyway' })).toHaveCount(0);
  expect(relay.sent).toHaveLength(0);
});

test('pasted text blocks the download until it is kept', async ({ page }) => {
  const relay = await fakeGoogleAndRelay(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented import writ');
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await fillRequiredSections(page, 'Invented import writ');
  await openStep(page, 'The order and the facts');
  // Final design polish: the order box has one text area and an "Upload the order" button that opens the import
  // panel under it, where text is pasted or a file chosen.
  await page.getByRole('button', { name: 'Upload the order' }).click();
  await page.getByLabel('Paste text').fill(`${NAME_A} was dismissed by an invented order.`);
  await page.getByRole('button', { name: 'Import pasted text' }).click();
  await expect(page.getByRole('button', { name: 'Keep imported text' })).toBeVisible();

  await openTab(page, 'Export');
  await expect(page.getByRole('button', { name: 'Download Word file' })).toBeDisabled();

  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Keep imported text' }).click();
  await expect(page.getByRole('button', { name: 'Keep imported text' })).toHaveCount(0);
  await openTab(page, 'Export');
  // Nothing blocks now, so the file is offered directly.
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const zip = new Uint8Array(await readFile(await file.path()));
  expect(await entryText(zip, 'word/document.xml')).not.toBeNull();
  expect(relay.sent).toHaveLength(0);
});

// Phone round, item 3 (390 x 844): the red panel names the blocker with its 48 px repair button, the notes card
// stays in sight on a phone while anything blocks (headed as optional items, not folded), Download stays off, and
// the laptop screen keeps its old layout.
test('a phone names the blocker in the red panel and keeps the notes in sight while Download is off', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const relay = await fakeGoogleAndRelay(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented phone check writ');
  // Both sides are named first, so the only blocker is the role this party has not chosen.
  await addParty(page, NAME_A);
  await addParty(page, NAME_B, 'Respondent');
  await addParty(page, NAME_C, 'Petitioner');
  await fillRequiredSections(page, 'Invented phone check writ');
  await openTab(page, 'Check and download');

  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeDisabled();
  const verdict = page.locator('.check-verdict');
  await expect(verdict).toHaveClass(/callout--danger/);
  await expect(verdict).toContainText('1 thing to fix before download');
  const blockers = verdict.getByRole('list', { name: 'To fix before Download' });
  await expect(blockers).toContainText('Party roles');
  const repair = blockers.getByRole('button', { name: 'Repair in Brief' });
  await expect(repair).toBeVisible();
  const box = await repair.boundingBox();
  expect(box?.height ?? 0, 'the repair button is a 48 px target').toBeGreaterThanOrEqual(48);

  // While anything blocks, the notes card stays in sight, headed as optional items and never folded.
  await expect(page.getByRole('button', { name: /^\d+ optional items?$/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^\d+ optional items$/, level: 2 })).toBeVisible();
  await expect(page.getByText(/items? to review/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Notes before the download', exact: true })).toHaveCount(0);
  await expect(page.getByText('This part is empty: List of dates.')).toBeVisible();
  // The grey place line that only repeats the note's name is dropped, and the links start at the note's left edge.
  const verifyRow = page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This part is empty: List of dates.' }).first();
  await expect(verifyRow.locator('.muted')).toHaveCount(0);
  const inset = await verifyRow.evaluate((row) => {
    const text = row.querySelector('span');
    const button = row.querySelector('button');
    if (text === null || button === null) return null;
    return button.getBoundingClientRect().left - text.getBoundingClientRect().left;
  });
  expect(Math.abs(inset ?? 99), 'the note links start at the text left edge').toBeLessThanOrEqual(1);

  // The repair clears the blocker: Download comes on and the notes heading is the open one.
  await repair.click();
  await expect(page.getByRole('heading', { name: 'Party register', level: 3 })).toBeVisible();
  // The repair lands on the party the check names: that party's own sheet is open.
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue(NAME_A);
  await sheet.getByRole('combobox', { name: 'Choose the role' }).selectOption({ label: 'Petitioner' });
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Check and download');
  // Nothing blocks now and every required section holds text, so the file is offered directly.
  await expect(page.getByRole('button', { name: 'Download Word file' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /optional items?$/ })).toHaveCount(0);
  // The verdict is no longer Not ready: no open point stands.
  await expect(page.locator('.check-verdict')).toContainText('Ready');
  await expect(page.getByRole('list', { name: 'What needs a look first' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Notes before the download', exact: true })).toBeVisible();
  expect(relay.sent).toHaveLength(0);
});

// Final design check, item 3 (laptop): the red panel names each blocker with its repair button as the phone does, the
// notes under it are headed "n optional items" while anything blocks, the panel and the notes card share one width,
// the grey line that only repeats a note's name is gone, and the note links start at the text's left edge.
test('a laptop names the blocker in the red panel, heads the notes optional items and keeps one width', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const relay = await fakeGoogleAndRelay(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented laptop check writ');
  // Both sides are named first, so the only blocker is the role this party has not chosen.
  await addParty(page, NAME_A);
  await addParty(page, NAME_B, 'Respondent');
  await addParty(page, NAME_C, 'Petitioner');
  await fillRequiredSections(page, 'Invented laptop check writ');
  await openTab(page, 'Check and download');

  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeDisabled();
  const verdict = page.locator('.check-verdict');
  await expect(verdict).toHaveClass(/callout--danger/);
  await expect(verdict).toContainText('1 thing to fix before download');
  const blockers = verdict.getByRole('list', { name: 'To fix before Download' });
  await expect(blockers).toContainText('Party roles');
  const repair = blockers.getByRole('button', { name: 'Repair in Brief' });
  await expect(repair).toBeVisible();
  const box = await repair.boundingBox();
  expect(box?.height ?? 0, 'the repair button is a 48 px target on a laptop too').toBeGreaterThanOrEqual(48);

  // While anything blocks, the notes card under the red panel is headed optional items, never "You can still download".
  const notesCard = page.locator('.notes-before-download');
  await expect(notesCard).toBeVisible();
  await expect(notesCard.getByRole('heading', { name: /^\d+ optional items?$/ })).toBeVisible();
  await expect(notesCard.getByText(/items? to review/)).toHaveCount(0);
  await expect(notesCard.getByRole('heading', { name: 'Notes before the download', exact: true })).toHaveCount(0);
  // One width for the red panel and the notes card under it.
  const widths = await page.evaluate<{ panel: number; notes: number }>(`(() => {
    const panel = document.querySelector('.check-verdict');
    const notes = document.querySelector('.notes-before-download');
    if (panel === null || notes === null) return { panel: -1, notes: -1 };
    return { panel: panel.getBoundingClientRect().width, notes: notes.getBoundingClientRect().width };
  })()`);
  expect(widths.panel).toBeGreaterThan(700);
  expect(Math.abs(widths.panel - widths.notes), 'one width for the red panel and the notes card').toBeLessThanOrEqual(1);

  // A note whose sentence already names the part draws no grey line repeating it; its links start at the text edge.
  const verifyRow = page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This part is empty: List of dates.' }).first();
  await expect(verifyRow).toBeVisible();
  await expect(verifyRow.locator('.muted')).toHaveCount(0);
  const inset = await verifyRow.evaluate((row) => {
    const text = row.querySelector('span');
    const button = row.querySelector('button');
    if (text === null || button === null) return null;
    return button.getBoundingClientRect().left - text.getBoundingClientRect().left;
  });
  expect(Math.abs(inset ?? 99), 'the note links start at the text left edge').toBeLessThanOrEqual(1);
  // A note whose place locates it (a row of the register) keeps its grey line.
  const partyRow = page.getByRole('list', { name: 'Notes', exact: true }).locator('li')
    .filter({ hasText: 'This party has no address in the register.' }).first();
  if (await partyRow.count() > 0) await expect(partyRow.locator('.muted')).toHaveCount(1);
  expect(relay.sent).toHaveLength(0);
});

for (const width of [375, 1280]) {
  test(`an empty required section stops a new draft, the red panel names it and its link opens it (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const relay = await fakeGoogleAndRelay(page);
    await page.goto('/');
    await signIn(page);
    const title = `Invented empty prayer ${width}`;
    await openNewDraft(page, title);
    await addParty(page, NAME_A, 'Petitioner');
    await addParty(page, NAME_B, 'Respondent');
    await fillRequiredSections(page, title, { leaveEmpty: ['prayer'] });
    await openTab(page, width === 375 ? 'Check and download' : 'Export');

    const download = page.getByRole('button', { name: 'Download Word file' });
    await expect(download).toBeDisabled();
    const verdict = page.locator('.check-verdict');
    await expect(verdict).toHaveClass(/callout--danger/);
    const blockers = verdict.getByRole('list', { name: 'To fix before Download' });
    await expect(blockers).toContainText('Required sections');
    await expect(blockers).toContainText('Prayer');
    await blockers.getByRole('button', { name: 'Repair in Draft' }).click();
    await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('region', { name: 'Prayer' })).toBeVisible();
    expect(relay.sent).toHaveLength(0);
  });
}
