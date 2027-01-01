// Phone design round, piece F (390 x 844): one check for each of the three items this piece owns.
//   Item 12 - new draft "More choices" starts closed with a summary; the party sheet focuses the name only on Add;
//             Remove takes a line of its own under Move up and Move down.
//   Item 13 - 48 px targets for About, Privacy and each labelled radio, 12 px under the sign-in button, no text
//             under 14 px on phones in this piece's screens, no field under 16 px, and "this device" in the words.
//   Item 14 - after a search with results the keyboard closes and "Search results" comes to the top; a long extract
//             is three lines with "More"; the Indian Kanoon logo and the attribution link are left as they were.
// Only the outside world is faked (fixtures/flow.ts). The phone is 390 x 844, the size the review measured.
import { expect, test, type Page } from '@playwright/test';
import {
  addParty, BARE_FACTS, fakeWorld, NAME_A, NAME_B, openMore, openNewDraft, openSettings, openStep, openTab, showDrafts,
  signIn,
} from './fixtures/flow';

const WIDTH = 390;
const HEIGHT = 844;

/** The height of the target a finger lands on for a labelled radio: the radio, its label and their row, the tallest. */
const radioTargetHeights = (page: Page): Promise<{ name: string; height: number }[]> => page.evaluate(`(() => {
  return Array.from(document.querySelectorAll('input[type="radio"]'))
    .filter((el) => el.getClientRects().length > 0 && el.closest('[hidden]') === null)
    .map((el) => {
      const label = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      const own = el.getBoundingClientRect();
      const lab = label === null ? own : label.getBoundingClientRect();
      const row = label === null || label.parentElement === null ? lab : label.parentElement.getBoundingClientRect();
      return {
        name: ((label === null ? '' : label.textContent) || '').trim(),
        height: Math.max(own.height, lab.height, row.height),
      };
    });
})()`) as Promise<{ name: string; height: number }[]>;

/** Every visible field's font size on the screen (or inside the scope), by its tag and accessible name. */
const fieldFontSizes = (page: Page, scope = 'body'): Promise<{ kind: string; size: number }[]> => page.evaluate(`((scope) => {
  const root = document.querySelector(scope) || document.body;
  return Array.from(root.querySelectorAll('input, select, textarea'))
    .filter((el) => el.getClientRects().length > 0 && el.closest('[hidden]') === null && el.type !== 'checkbox' && el.type !== 'radio')
    .map((el) => ({ kind: el.tagName.toLowerCase(), size: Number.parseFloat(getComputedStyle(el).fontSize) }));
})(${JSON.stringify(scope)})`) as Promise<{ kind: string; size: number }[]>;

/** Text the advocate reads inside a scope: the smallest font size among elements that hold a text node of their own. */
const smallestText = (page: Page, scope: string, ignore = ''): Promise<{ text: string; size: number }[]> => page.evaluate(`((scope, ignore) => {
  const root = document.querySelector(scope) || document.body;
  const out = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
    const text = (node.textContent || '').trim();
    if (text === '') continue;
    const el = node.parentElement;
    if (el === null || el.closest('[hidden]') !== null || el.closest('.visually-hidden') !== null) continue;
    if (ignore !== '' && el.closest(ignore) !== null) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const size = Number.parseFloat(style.fontSize);
    if (size < 14) out.push({ text: text.slice(0, 40), size });
  }
  return out;
})(${JSON.stringify(scope)}, ${JSON.stringify(ignore)})`) as Promise<{ text: string; size: number }[]>;

test('item 12: More choices starts closed with a summary, the name takes the focus only on Add, Remove stands alone', async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  // With no drafts the New draft form is the screen. "More choices" starts closed and says what the draft will be.
  const more = page.getByRole('button', { name: 'More choices' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Legal (F.S.) · English')).toBeVisible();
  // Create stands on the first screen while the fold is closed.
  const create = page.getByRole('button', { name: 'Create and open draft' });
  const createBox = await create.boundingBox();
  expect(createBox).not.toBeNull();
  expect(createBox!.y + createBox!.height, 'Create is on the screen with More choices closed').toBeLessThanOrEqual(HEIGHT);
  // Opened, the picks are there and the summary follows them.
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('radio', { name: 'A4' }).check();
  await page.getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.getByText('A4 · हिन्दी')).toBeVisible();

  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented phone F writ');
  await create.click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  // On Add the sheet opens with the focus in the name, ready to type.
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const addSheet = page.getByRole('dialog');
  await expect(addSheet).toBeVisible();
  const nameBox = addSheet.getByLabel('Name', { exact: true });
  await expect(nameBox).toBeFocused();
  await nameBox.fill(NAME_A);
  await addSheet.getByLabel('Choose the role').selectOption({ label: 'Petitioner' });
  await addSheet.getByRole('button', { name: 'Close' }).click();
  await expect(addSheet).toBeHidden();

  // A second party, so Move down and Remove both show on the first party's sheet.
  await addParty(page, NAME_B);
  await page.locator('li.party-row').filter({ hasText: NAME_A }).getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  // On Edit the name does not take the focus: the keyboard stays down over the sheet.
  await expect(sheet.getByLabel('Name', { exact: true })).not.toBeFocused();
  await expect(sheet.getByRole('heading', { name: NAME_A })).toBeFocused();
  // Remove sits on its own line under Move up and Move down.
  const moveUp = await sheet.getByRole('button', { name: 'Move up' }).boundingBox();
  const moveDown = await sheet.getByRole('button', { name: 'Move down' }).boundingBox();
  const remove = await sheet.getByRole('button', { name: 'Remove' }).boundingBox();
  expect(moveUp).not.toBeNull();
  expect(moveDown).not.toBeNull();
  expect(remove).not.toBeNull();
  expect(remove!.y, 'Remove starts below the Move buttons').toBeGreaterThanOrEqual(moveDown!.y + moveDown!.height - 1);
  expect(remove!.y).toBeGreaterThanOrEqual(moveUp!.y + moveUp!.height - 1);
});

test('item 13: the touch and type floor on the sign-in screen, the settings radios and this piece\'s forms', async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();

  // "this device" in place of "this computer".
  await expect(page.getByText('The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.')).toBeVisible();
  await expect(page.getByText('Arzi drafts court papers from your order and facts. You check every line, then download the Word file.')).toBeVisible();

  // About and Privacy are 48 px targets and stand 12 px under the sign-in button.
  const about = page.getByRole('link', { name: 'About Arzi' });
  const privacy = page.getByRole('link', { name: 'Privacy policy' });
  for (const link of [about, privacy]) {
    const box = await link.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height, 'a 48 px tap area').toBeGreaterThanOrEqual(48);
    expect(box!.width, 'a 48 px tap area').toBeGreaterThanOrEqual(48);
  }
  const button = await page.getByRole('button', { name: 'Sign in with Google (test)' }).boundingBox();
  const pages = await page.locator('.sign-in__pages').boundingBox();
  expect(button).not.toBeNull();
  expect(pages).not.toBeNull();
  expect(pages!.y - (button!.y + button!.height), '12 px under the sign-in button').toBeGreaterThanOrEqual(12);
  expect(await smallestText(page, 'main.sign-in'), 'no text under 14 px on the sign-in card').toEqual([]);

  await signIn(page);
  // Settings: each labelled radio's row is 48 px tall, and every field reads at 16 px or more.
  await openSettings(page);
  const radios = await radioTargetHeights(page);
  expect(radios.length, 'the language radios are on the Settings screen').toBeGreaterThanOrEqual(4);
  for (const radio of radios) expect(radio.height, `${radio.name || 'radio'} row height`).toBeGreaterThanOrEqual(48);
  for (const field of await fieldFontSizes(page)) expect(field.size, `${field.kind} font size`).toBeGreaterThanOrEqual(16);

  // New draft: the paper and draft language radios behind "More choices" are 48 px rows, the text 14 px or more,
  // and the fields 16 px or more.
  await showDrafts(page);
  await page.getByRole('button', { name: 'More choices' }).click();
  const form = 'form.new-draft-sheet__form';
  for (const radio of await radioTargetHeights(page)) {
    if (['A4', 'Legal (F.S.)', 'English', 'हिन्दी'].includes(radio.name)) {
      expect(radio.height, `${radio.name} row height`).toBeGreaterThanOrEqual(48);
    }
  }
  expect(await smallestText(page, form), 'no text under 14 px in the new draft form').toEqual([]);
  for (const field of await fieldFontSizes(page, form)) expect(field.size, `${field.kind} font size`).toBeGreaterThanOrEqual(16);

  // The party sheet: its labels read at 14 px or more and its fields at 16 px or more.
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented phone F floor');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  expect(await smallestText(page, '[role="dialog"]', '.ik-credit-mark'), 'no text under 14 px in the party sheet').toEqual([]);
  for (const field of await fieldFontSizes(page, '[role="dialog"]')) {
    expect(field.size, `${field.kind} font size`).toBeGreaterThanOrEqual(16);
  }
});

test('item 13: no text under 14 px on the reading view and the check-and-download screen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented phone floor writ');
  await addParty(page, NAME_A);

  // The reading view: the sheet's labels, the dates table head, the paragraph labels and the outline's status words.
  await openTab(page, 'Draft');
  const reading = page.getByRole('button', { name: 'Reading view' });
  if (await reading.isVisible()) await reading.click();
  await expect(page.locator('article.paper-sheet')).toBeVisible();
  expect(await smallestText(page, '.paper-sheet-layout', '.ik-credit-mark'), 'no text under 14 px on the reading view')
    .toEqual([]);

  // Check and download: the verdict, the labels and the file name under the download button.
  await openTab(page, 'Check and download');
  await expect(page.getByRole('button', { name: 'Download Word file' })).toBeVisible();
  expect(await smallestText(page, '[role="tabpanel"]:not([hidden])', '.ik-credit-mark'),
    'no text under 14 px on the check-and-download screen').toEqual([]);
});

test('item 14: the keyboard closes and Search results comes to the top; a long extract is three lines with More', async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const world = await fakeWorld(page);
  // A long extract, so the phone folds it to three lines, and a short extract (under 120 characters) that the narrow
  // panel still wraps to four lines: both must fold with More, never cut with no way to open. The same invented
  // judgment and attribution as the fixture.
  const longSnippet = Array.from({ length: 40 }, (_, i) => `invented word ${i}`).join(' ');
  const shortSnippet = 'Short extract under the old length test: this invented text still wraps onto a fourth line on a narrow phone panel.';
  expect(shortSnippet.length).toBeLessThanOrEqual(120);
  await page.route('**/v1/ik/search', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    const origin = (await route.request().headerValue('origin')) ?? new URL(page.url()).origin;
    await route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': origin, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({
        attribution: { text: 'Source attribution', url: 'https://example.com/source' },
        costMicroUsd: 1,
        permissions: { allowModelTransfer: true, allowSessionCache: true },
        hits: [{ docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
          date: '2001-01-01', citation: null, snippet: longSnippet },
          { docId: '4243', title: 'Invented Phone Wrap v. Invented State', court: 'Invented High Court',
            date: '2002-02-02', citation: null, snippet: shortSnippet }],
      }),
    });
  });
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented phone F authorities');
  await addParty(page, NAME_A);
  await openTab(page, 'Authorities');

  const searchBox = page.getByLabel('Search Indian Kanoon');
  await searchBox.fill('dismissal without notice');
  // The phone's Go key: the field keeps the focus while the search runs, so the keyboard is up when the answer lands.
  await searchBox.focus();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText('Invented Board v. Invented Clerk');

  // The keyboard is closed: the search field no longer has the focus.
  await expect(searchBox).not.toBeFocused();
  // "Search results" has come to the top of the screen, where the first authority can be read.
  const heading = page.getByRole('heading', { name: 'Search results' });
  const headingBox = await heading.boundingBox();
  expect(headingBox).not.toBeNull();
  expect(headingBox!.y, 'Search results stands at the top').toBeGreaterThanOrEqual(0);
  expect(headingBox!.y, 'Search results stands at the top').toBeLessThanOrEqual(120);
  const firstTitle = await results.getByText('Invented Board v. Invented Clerk').boundingBox();
  expect(firstTitle).not.toBeNull();
  expect(firstTitle!.y, 'the first authority is on the screen').toBeLessThanOrEqual(HEIGHT);

  // The extract is three lines and "More" opens it; "Less" folds it back.
  const longItem = results.getByRole('listitem').filter({ hasText: 'Invented Board v. Invented Clerk' });
  const wrapItem = results.getByRole('listitem').filter({ hasText: 'Invented Phone Wrap v. Invented State' });
  // How many text lines the extract of one result currently shows, from its rendered height.
  const linesOf = (title: string): Promise<number> => page.evaluate(`((title) => {
    const items = Array.from(document.querySelectorAll('ul[aria-label="Search results"] li'));
    const item = items.find((li) => (li.textContent || '').includes(title));
    const el = item === undefined ? null : item.querySelector('p');
    return el === null ? 0 : Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
  })(${JSON.stringify(title)})`) as Promise<number>;
  const extract = longItem.getByText(longSnippet);
  await expect(extract).toHaveClass(/authorities-snippet--clamped/);
  const lines = await linesOf('Invented Board v. Invented Clerk');
  expect(lines).toBeGreaterThan(0);
  expect(lines, 'the extract shows three lines').toBeLessThanOrEqual(3);
  const more = longItem.getByRole('button', { name: 'More' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(extract).not.toHaveClass(/authorities-snippet--clamped/);
  await expect(longItem.getByRole('button', { name: 'Less' })).toHaveAttribute('aria-expanded', 'true');

  // The short extract wraps to four lines on a narrow phone: at 360 px the panel is narrower and the fold is
  // re-checked on resize, so it is folded too and More opens it; nothing is cut with no way to open (review 15).
  await page.setViewportSize({ width: 360, height: 740 });
  const shortExtract = wrapItem.getByText(shortSnippet);
  await expect(shortExtract).toHaveClass(/authorities-snippet--clamped/);
  const shortMore = wrapItem.getByRole('button', { name: 'More' });
  await expect(shortMore).toHaveAttribute('aria-expanded', 'false');
  expect(await linesOf('Invented Phone Wrap v. Invented State'), 'the short extract is held to three lines').toBeLessThanOrEqual(3);
  await shortMore.click();
  await expect(shortExtract).not.toHaveClass(/authorities-snippet--clamped/);
  await expect(wrapItem.getByRole('button', { name: 'Less' })).toHaveAttribute('aria-expanded', 'true');
  expect(await linesOf('Invented Phone Wrap v. Invented State'), 'the short extract really wraps to four lines').toBeGreaterThanOrEqual(4);

  // The logo and the "Source attribution" link stand above the results, exactly as they were.
  const mark = page.locator('.ik-credit-mark__ground img:visible');
  await expect(mark).toHaveCount(1);
  const attribution = page.getByRole('link', { name: 'Source attribution' }).first();
  await expect(attribution).toHaveAttribute('href', 'https://example.com/source');
  const order = await page.evaluate(`(() => {
    const link = document.querySelector('a[href="https://example.com/source"]');
    const list = document.querySelector('ul[aria-label="Search results"]');
    if (link === null || list === null) return 'missing';
    const before = (link.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    return list.contains(link) ? 'inside the list' : before ? 'before' : 'after';
  })()`);
  expect(order).toBe('before');
  // The search sent no party name, as before.
  for (const sent of world.sent) {
    expect(sent.body).not.toContain(NAME_A);
    expect(sent.body).not.toContain(NAME_B);
  }
});

// Review 17 major 4: the same 14 px floor on the states the first pass did not measure: the open paragraph editor,
// the expanded "One PDF for e-filing" panel, the send sheet and the Due view.
test('item 13 (review 17): no text under 14 px in the open paragraph editor, the PDF panel, the send sheet and Due', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented phone floor states');
  await addParty(page, NAME_A);

  // The send sheet: the preview's own quiet words take --small-text (the Indian Kanoon credit keeps its size).
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sendSheet = page.getByRole('dialog');
  await expect(sendSheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  expect(await smallestText(page, '[role="dialog"]', '.ik-credit-mark'), 'no text under 14 px in the send sheet')
    .toEqual([]);
  await sendSheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sendSheet).toBeHidden();
  await expect.poll(() => world.sent.filter((x) => x.path === '/v1/model' && x.body.includes('"task":"extract"')).length)
    .toBe(1);

  // Check and download: the shorter screen keeps its joined-PDF panel under the one fold; open it, then expand
  // "One PDF for e-filing" and measure the panel it opens.
  await openTab(page, 'Check and download');
  await openMore(page);
  const pdfHead = page.getByRole('button', { name: 'One PDF for e-filing' });
  await pdfHead.click();
  await expect(pdfHead).toHaveAttribute('aria-expanded', 'true');
  expect(await smallestText(page, '[role="tabpanel"]:not([hidden])', '.ik-credit-mark'),
    'no text under 14 px with One PDF for e-filing open').toEqual([]);

  // Draft Facts so the reading view has a paragraph, then open its editor and measure the row label and its words.
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await openTab(page, 'Sections');
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => world.sent.filter((x) => x.path === '/v1/model' && x.body.includes('"task":"draft_section"')).length)
    .toBe(1);
  await expect(card).toContainText(NAME_A);
  await page.getByRole('button', { name: 'Reading view' }).click();
  const sheet = page.getByRole('article', { name: 'Reading view' });
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(sheet.locator('textarea')).toBeVisible();
  expect(await smallestText(page, '.paper-sheet-layout', '.ik-credit-mark'),
    'no text under 14 px with the paragraph editor open').toEqual([]);
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // Due: the first view, with the draft's row and the continue card.
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Dates due', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dates due' })).toBeVisible();
  expect(await smallestText(page, 'section[aria-labelledby="due-heading"]'),
    'no text under 14 px on Due').toEqual([]);
});
