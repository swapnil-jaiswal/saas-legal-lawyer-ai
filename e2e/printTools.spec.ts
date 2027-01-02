// The hearing sheet and the client questions panels are screen tools: the browser's own Print must leave them and their
// buttons off the paper and the PDF, while the sheet's own Print still prints the sheet alone. All names are invented.
import { expect, test, type Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addParty, fakeWorld, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';
import { answerNoNames } from './nameQuestion';

const ON = process.env.VITE_HEARING_SHEET === 'on' && process.env.VITE_CLIENT_QUESTIONS === 'on';
const TITLE = 'Invented print tools draft';
const NAME_A = 'Invented Petitioner Vaidehi';
const NAME_B = 'Invented Respondent Bhoomi';
const ASKED = ['Did the respondent give any written notice before the dismissal?', 'Was the petitioner paid for the last month of work?'];
const OPENING = 'Dear client, please answer these questions:';

const pdfText = async (bytes: Buffer): Promise<string> => {
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  let text = '';
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    text += content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
  }
  return text;
};

const answerWith = async (page: Page, questions: readonly string[]): Promise<void> => {
  await page.route('**/v1/model', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const parsed = JSON.parse(req.postData() ?? '{}') as { task?: string; requestId?: string; maskedText?: string };
    if (parsed.task !== 'extract') return route.fallback();
    const line = String(parsed.maskedText).trim();
    const body = { task: parsed.task, requestId: parsed.requestId, truncated: true,
      output: { facts: [{ text: line, quote: line }], chronology: [], questions: questions.map((text) => ({ text })) },
      usage: { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
      drafts: { used: 3, limit: 10, remaining: 7 } };
    return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
  });
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

test.describe('tools on a printed page', () => {
  test.skip(!ON, 'runs with both VITE_HEARING_SHEET and VITE_CLIENT_QUESTIONS on');

  test('client questions panel and buttons stay off the print page and the PDF', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await fakeWorld(page);
    await answerWith(page, ASKED);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await addParty(page, NAME_A, 'Petitioner');
    await openTab(page, 'Entry');
    await openStep(page, 'The order and the facts');
    await page.getByLabel('Bare facts').fill(`${NAME_A} was dismissed by ${NAME_B} on 3 March 2026.`);
    await page.getByRole('button', { name: 'Check what will be sent' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
    await answerNoNames(sheet);
    const tick = sheet.getByRole('checkbox', { name: 'I have checked this' });
    if (await tick.count() > 0) await tick.check();
    await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect(sheet).toBeHidden();
    await openTab(page, 'Entry');
    await openStep(page, 'Check facts and dates');
    await expect(page.getByRole('list', { name: 'Facts' }).getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
    await openTab(page, 'Check and download');
    await openMore(page);
    await page.getByRole('button', { name: 'Questions for my client', exact: true }).click();
    const panel = page.locator('.client-questions');
    await expect(panel).toBeVisible();
    await panel.getByLabel('First line of the message', { exact: true }).fill(OPENING);
    await page.emulateMedia({ media: 'print' });
    await expect(panel).toBeHidden();
    await expect(page.locator('.client-questions button:visible')).toHaveCount(0);
    const text = await pdfText(await page.pdf({ format: 'A4' }));
    expect(text).not.toContain(OPENING);
    expect(text).not.toContain(ASKED[0] as string);
    await page.emulateMedia({ media: 'screen' });
  });

  test('hearing sheet panel and buttons stay off the browser print page, while its own Print prints the sheet', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await addParty(page, NAME_A, 'Petitioner');
    await openTab(page, 'Check and download');
    await openMore(page);
    await page.getByRole('button', { name: 'Hearing sheet', exact: true }).click();
    const panel = page.locator('.hearing-sheet-panel');
    await expect(panel).toBeVisible();
    await expect(panel.locator('article.hearing-sheet')).toContainText(NAME_A);
    await page.emulateMedia({ media: 'print' });
    await expect(panel).toBeHidden();
    await expect(page.locator('.hearing-sheet-panel button:visible')).toHaveCount(0);
    await page.emulateMedia({ media: 'screen' });
    // The sheet's own Print still prints the sheet alone.
    await page.evaluate("window.__printed = []; window.print = () => { window.__printed.push({ copies: document.querySelectorAll('body > .hearing-sheet-print').length, text: (document.querySelector('body > .hearing-sheet-print') || { textContent: '' }).textContent }); };");
    await panel.getByRole('button', { name: 'Print', exact: true }).click();
    const printed = await page.evaluate<{ copies: number; text: string }[]>('window.__printed');
    expect(printed).toHaveLength(1);
    expect(printed[0]?.copies).toBe(1);
    expect(printed[0]?.text).toContain(NAME_A);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('body > .hearing-sheet-print article.hearing-sheet')).toBeVisible();
    await expect(panel).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
  });
});

test.describe('tools switched off', () => {
  test.skip(ON, 'runs with both switches off');

  test('neither tool nor its panel is on the page or in the printed PDF', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await openTab(page, 'Check and download');
    await openMore(page);
    await expect(page.getByRole('button', { name: 'Hearing sheet', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Questions for my client', exact: true })).toHaveCount(0);
    await expect(page.locator('.hearing-sheet-panel, .client-questions')).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    const text = await pdfText(await page.pdf({ format: 'A4' }));
    expect(text).not.toContain('Questions for my client');
    expect(text).not.toContain('Hearing sheet');
    await page.emulateMedia({ media: 'screen' });
  });
});
