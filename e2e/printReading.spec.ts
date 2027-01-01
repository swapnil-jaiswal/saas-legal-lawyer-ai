// Ctrl+P in the reading view printed the stage tabs, "More", Compare, Questions and the Continue button around the paper,
// and a print of an uploaded paper's reading result printed the tabs and its buttons. Only the outside world is faked.
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  BARE_FACTS, NAME_A, fakeWorld, openNewDraft, openStep, openTab, signIn, type World,
} from './fixtures/flow';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Entry, one interview topic, the send preview and the extracted fact confirmed: enough for a drafted section. */
const enterMatter = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Not applicable' }).click();
  await expect(page.getByText(/^Topic 2 of \d+$/)).toBeVisible();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** The Facts section of the petition, drafted by the fake model from the confirmed fact. */
const draftFacts = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  // Stage 6: the Draft stage opens on the paper sheet; the section cards sit behind "Edit sections".
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText(NAME_A);
};

test('printing the reading view prints the paper, not the tabs and buttons beside it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented print writ');
  await enterMatter(page, world);
  await draftFacts(page, world);
  await page.getByRole('button', { name: 'Reading view' }).click();
  const sheet = page.getByRole('article', { name: 'Reading view' });
  await expect(sheet).toContainText(NAME_A);
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ media: 'print' });
    await expect(sheet.locator('.paper-sheet__para').first()).toBeVisible();
    await expect(page.locator('.stage-stepper')).toBeHidden();
    await expect(page.getByRole('button', { name: 'More' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Compare' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Continue to Authorities' })).toBeHidden();
    // Nothing that can be pressed or typed in is left on the page, inside the paper or beside it.
    await expect(page.locator('button:visible, select:visible, input:visible, textarea:visible')).toHaveCount(0);
    // The note on the reading view is screen only, on a laptop as on a phone.
    const printed = await page.evaluate<string>('document.body.innerText');
    expect(printed).toContain(NAME_A);
    expect(printed).not.toContain('Reading view, not the final Word layout');
    await page.emulateMedia({ media: 'screen' });
  }
  // The paper stays in the page while another stage is open: that stage must still print its own words.
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByLabel('Bare facts')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

/** The fake reading service: one invented order and one point for every upload. */
const serveReading = async (page: Page): Promise<void> => {
  await page.route('**/v1/reading', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization,content-type',
      'Content-Type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const sent = JSON.parse(req.postData() ?? '{}') as { task: string; requestId: string };
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ task: sent.task, requestId: sent.requestId,
      truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 },
      followUps: { used: 0, limit: 10, remaining: 10 },
      output: { points: [{ heading: 'facts', text: 'A suit for rent was filed.', page: 1,
        quote: 'filed the suit for recovery of rent' }] } }) });
  });
};

/** Uploads an invented order in the Brief step and waits for its reading result to show. */
const readOrder = async (page: Page): Promise<void> => {
  await openStep(page, 'The order and the facts');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 842]).drawText('The plaintiff filed the suit for recovery of rent.', { x: 50, y: 780, size: 11, font });
  await page.getByRole('button', { name: 'Summarise a document' }).click();
  await page.getByLabel('Document to read')
    .setInputFiles({ name: 'order.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await page.getByRole('button', { name: 'Summary' }).click();
  await page.getByRole('button', { name: 'See what will be sent' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(page.getByRole('region', { name: 'Points' })).toBeVisible();
};

test('printing the reading result of an uploaded paper leaves out the tabs and its buttons', async ({ page }) => {
  test.setTimeout(120_000);
  await fakeWorld(page);
  await serveReading(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented reading print');
  await readOrder(page);
  const points = page.getByRole('region', { name: 'Points' });
  await expect(points).toBeVisible();
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ media: 'print' });
    await expect(points).toBeVisible();
    await expect(page.locator('.stage-stepper')).toBeHidden();
    await expect(page.getByRole('button', { name: 'More' })).toBeHidden();
    await expect(page.locator('.reading-result button:visible')).toHaveCount(0);
    // Nothing that can be pressed or typed in is left on the page, at the phone width as on a laptop.
    await expect(page.locator('button:visible, select:visible, input:visible, textarea:visible')).toHaveCount(0);
    // The reading result prints alone: its own words stay, the Brief step's boxes, headings, follow-up box,
    // the Back and Continue row and another Brief fold are left out.
    const printed = await page.evaluate<string>('document.body.innerText');
    for (const kept of [
      'Reading result',
      'An AI made working note. Check every point against the document before you rely on it.',
      'Document: order.pdf',
      'Summary',
      'Points',
      'A suit for rent was filed.',
      'filed the suit for recovery of rent',
    ]) {
      expect(printed, `print keeps ${JSON.stringify(kept)}`).toContain(kept);
    }
    for (const gone of [
      'Bare facts', 'Check what will be sent', 'Ask a follow-up question', 'Your question',
      'Add order and facts', 'Questions about the case',
    ]) {
      expect(printed, `print leaves out ${JSON.stringify(gone)}`).not.toContain(gone);
    }
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: /^Continue to / })).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
  }
});

// The browser's own words these page functions use; the tests are typed without the browser's library.
interface Drawn { parentElement: Drawn | null; tagName: string; className: unknown }
declare const getComputedStyle: (el: unknown) => { display: string; visibility: string };

/** Every ancestor of `el` (itself included) whose computed style takes it off the page. */
const hiddenChain = (el: unknown): { display: string; off: string[] } => {
  const off: string[] = [];
  for (let n = el as Drawn | null; n !== null; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden') {
      const cls = String(n.className).trim() === '' ? '' : `.${String(n.className).trim().split(/\s+/).join('.')}`;
      off.push(`${n.tagName.toLowerCase()}${cls}`);
    }
  }
  return { display: getComputedStyle(el).display, off };
};

test('printing the reading result of an uploaded paper prints a relay fault alert beside it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 860 });
  await fakeWorld(page);
  await serveReading(page);
  // The newest route wins: a section draft fails with a timeout, so RelayFaultNotice is drawn inside a plain div.
  await page.route('**/v1/model', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Content-Type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({
      status: 504, headers,
      body: JSON.stringify({ error: { code: 'upstream_timeout', message: 'Owner: provider timed out', retryable: true } }),
    });
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented reading alert print');
  // One party, so the name map has a name to hide and the section request can be built.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await readOrder(page);
  const points = page.getByRole('region', { name: 'Points' });
  await expect(points).toBeVisible();
  // Switch to Draft and fail a section draft, so the fault notice shows while the reading result stays in the Brief step.
  await openTab(page, 'Draft');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  await page.getByRole('button', { name: 'Draft this section', disabled: false }).first().click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  const notice = page.locator('[role="alert"]').filter({ hasText: 'The service took too long to answer' });
  await expect(notice).toBeVisible();
  // Back to the Brief step, where the reading result is on screen beside the alert's plain wrapper div.
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await expect(points).toBeVisible();
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ media: 'print' });
    await expect(points).toBeVisible();
    const print = await notice.evaluate(hiddenChain);
    expect(print.display).not.toBe('none');
    expect(print.off).toEqual([]);
    await expect(notice).toBeVisible();
    const box = await notice.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(0);
    const printed = await page.evaluate<string>('document.body.innerText');
    expect(printed).toContain('The service took too long to answer');
    expect(printed).toContain('A suit for rent was filed.');
    expect(printed).not.toContain('Bare facts');
    await page.emulateMedia({ media: 'screen' });
  }
});

test('printing a reading result on a tablet keeps the words of another open Brief fold', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 768, height: 860 });
  await fakeWorld(page);
  await serveReading(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented tablet reading print');
  await readOrder(page);
  // Another fold of the same Brief step is open on the screen at this width.
  const screen = await page.evaluate<string>('document.body.innerText');
  expect(screen).toContain('The interview');
  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate<string>('document.body.innerText');
  expect(printed).toContain('A suit for rent was filed.');
  expect(printed).toContain('Questions about the case');
  expect(printed).toContain('The interview');
  expect(printed).not.toContain('Bare facts');
  // The Facts fold's own empty-state line names the button in prose ("Use \"Check what will be sent\" to extract
  // facts.", 6c5f6fa55) and prose prints; the button's own label does not. So the only occurrence on paper is that line.
  const hint = 'Use "Check what will be sent" to extract facts.';
  expect(printed).toContain(hint);
  expect(printed.replace(hint, '')).not.toContain('Check what will be sent');
  // The open fold's own controls stay off paper, as do every other button, link or form control.
  await expect(page.locator(
    'button:visible, a[href]:visible, select:visible, input:visible, textarea:visible, [role="button"]:visible, [role="link"]:visible',
  )).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
});

test('printing a page with alert and status banners leaves their words off the paper', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 });
  const alertWords = 'Invented alert line for the print check.';
  const statusWords = 'Save failed';
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await page.evaluate(`(() => {
    const layout = document.querySelector('.app-layout');
    for (const [role, text] of [['alert', ${JSON.stringify(alertWords)}], ['status', ${JSON.stringify(statusWords)}]]) {
      const banner = document.createElement('div');
      banner.className = 'app-banner';
      banner.setAttribute('role', role);
      banner.textContent = text;
      layout?.appendChild(banner);
    }
  })()`);
  const alertBanner = page.locator('.app-banner[role="alert"]');
  const statusBanner = page.locator('.app-banner[role="status"]');
  await expect(alertBanner).toBeVisible();
  await expect(statusBanner).toBeVisible();
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ media: 'print' });
    await expect(alertBanner).toBeHidden();
    await expect(statusBanner).toBeHidden();
    const printed = await page.evaluate<string>('document.body.innerText');
    expect(printed).not.toContain(alertWords);
    expect(printed).not.toContain(statusWords);
    await page.emulateMedia({ media: 'screen' });
  }
  await expect(alertBanner).toBeVisible();
  await expect(statusBanner).toBeVisible();
});

test('printing a page with a banner shown leaves the banner words off the paper', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 });
  const notice = 'Invented banner line for the print check.';
  await fakeWorld(page, {
    me: {
      status: 200,
      json: {
        email: ['advocate', 'example.com'].join('@'),
        month: '2026-12',
        usage: {
          month: '2026-12',
          drafts: { used: 2, limit: 10, remaining: 8 },
          summaryReview: { used: 0, limit: 15, remaining: 15 },
        },
        limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
        announcement: { id: 'print-banner-1', text: notice },
      },
    },
  });
  await page.goto('/');
  await signIn(page);
  const banner = page.locator('.app-banner').filter({ hasText: notice });
  await expect(banner).toBeVisible();
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ media: 'print' });
    await expect(banner).toBeHidden();
    const printed = await page.evaluate<string>('document.body.innerText');
    expect(printed).not.toContain(notice);
    await page.emulateMedia({ media: 'screen' });
  }
  await expect(banner).toBeVisible();
});
