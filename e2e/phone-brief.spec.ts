// Phone rules for the Brief (items 7 and 11 of the mobile review), at 390 x 844.
//
// Item 7: below 640 px only Overview and the first step still needed open at first; closed folds keep their text;
// each open step ends with "Next: <step>"; "Next: Draft" stands after the last needed step (Check facts and dates),
// never after the optional Hearing diary; a repair link still opens its fold and focuses its field.
//
// Item 11: on the order and facts steps the inner card is dropped so the boxes gain width; the order box starts at
// three lines and grows with its text; "Upload the order" opens the file chooser directly with no second paste box;
// the Hindi sound key opens in a sheet.
//
// Every name is made up; only the world outside the browser is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import { addParty, fakeWorld, NAME_A, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

const PHONE = { width: 390, height: 844 } as const;

/** The fold head button of a Brief step: a button that carries aria-expanded, matched by its starting words. */
const foldOf = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^\\s*${name}`) }).and(page.locator('button[aria-expanded]')).first();

const openPhone = async (page: Page, title: string): Promise<void> => {
  await page.setViewportSize(PHONE);
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, title);
};

test('phone Brief: only Overview and the first step still needed open; Next ends each step; Draft follows the last needed step (item 7)', async ({ page }) => {
  test.setTimeout(120_000);
  await openPhone(page, 'Invented phone brief writ');

  // Overview and the parties step (the first step still to be done, as the step order now puts parties first) are
  // open; every other step starts closed.
  const expected: readonly (readonly [string, boolean])[] = [
    ['Overview', true],
    ['Parties', true],
    ['The order and the facts', false],
    ['Questions about the case', false],
    ['Court and counsel', false],
    ['Annexures', false],
    ['Check facts and dates', false],
    ['Hearing diary', false],
  ];
  for (const [name, open] of expected) {
    await expect(foldOf(page, name), name).toHaveAttribute('aria-expanded', open ? 'true' : 'false');
  }
  // The open parties step shows its register; the closed folds are mounted with their content hidden.
  await expect(page.locator('#step-parties')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Impugned order' })).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Bare facts' })).toBeHidden();
  await expect(page.locator('#step-diary')).toBeHidden();

  // Every step's foot: "Next: <step>" for the step after it, "Next: Draft" once at Check facts and dates, and
  // nothing at the optional Hearing diary (or Overview, which has its own button).
  const feet = await page.evaluate<Record<string, string>>(`(() => {
    const out = {};
    for (const body of document.querySelectorAll('.entry-steps__body')) {
      const button = body.querySelector(':scope > .entry-steps__foot button');
      if (button !== null) out[body.id] = button.textContent.replace(/\\s+/g, ' ').trim();
    }
    return out;
  })()`);
  expect(feet).toEqual({
    'step-parties': 'Next: The order and the facts',
    'step-order': 'Next: Questions about the case',
    'step-questions': 'Next: Court and counsel',
    'step-court': 'Next: Annexures',
    'step-annexures': 'Next: Check facts and dates',
    'step-facts': 'Next: Draft',
  });
  expect(Object.keys(feet).filter((id) => feet[id] === 'Next: Draft')).toEqual(['step-facts']);
  expect(feet['step-diary']).toBeUndefined();
  // On the order step the filled button is Check what will be sent; Next: Questions about the case is outlined.
  await expect(page.locator('#step-order .entry-steps__foot button', { hasText: 'Next: Questions about the case' }))
    .not.toHaveClass(/btn-primary/);

  // Pressing Next: The order and the facts opens the order fold and puts the focus on its fold head, not in a field
  // (the keyboard stays down). The opened order step shows its two boxes.
  await page.locator('#step-parties').getByRole('button', { name: 'Next: The order and the facts' }).click();
  await expect(foldOf(page, 'The order and the facts')).toHaveAttribute('aria-expanded', 'true');
  await expect(foldOf(page, 'The order and the facts')).toBeFocused();
  expect(await page.evaluate<string>('document.activeElement ? document.activeElement.tagName : ""')).toBe('BUTTON');
  await expect(page.getByRole('textbox', { name: 'Impugned order' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Bare facts' })).toBeVisible();

  // Close and repeat: the order fold closed by its own head, then Next: The order and the facts again opens it and
  // puts the focus back on its head, every time it is pressed.
  for (let round = 0; round < 2; round += 1) {
    await foldOf(page, 'The order and the facts').click();
    await expect(foldOf(page, 'The order and the facts')).toHaveAttribute('aria-expanded', 'false');
    const nextOrder = page.locator('#step-parties').getByRole('button', { name: 'Next: The order and the facts' });
    await nextOrder.click();
    await expect(foldOf(page, 'The order and the facts'), `round ${round + 1}: order opens again`)
      .toHaveAttribute('aria-expanded', 'true');
    await expect(foldOf(page, 'The order and the facts'), `round ${round + 1}: its head takes the focus`).toBeFocused();
  }

  // A closed fold keeps its text: add a fact, close the facts fold, open it again and the words are still there.
  await foldOf(page, 'Check facts and dates').click();
  await expect(foldOf(page, 'Check facts and dates')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Add fact' }).click();
  const factBox = page.getByRole('textbox', { name: 'Fact', exact: true });
  await factBox.fill('An invented fact kept while its fold is closed.');
  await foldOf(page, 'Check facts and dates').click();
  await expect(foldOf(page, 'Check facts and dates')).toHaveAttribute('aria-expanded', 'false');
  await expect(factBox).toBeHidden();
  await foldOf(page, 'Check facts and dates').click();
  await expect(factBox).toBeVisible();
  await expect(factBox).toHaveValue('An invented fact kept while its fold is closed.');

  // A repair link still opens its closed fold and puts the focus inside it: a party with no chosen role blocks
  // the download, and its repair goes to the Parties step.
  await page.getByRole('button', { name: 'Add party' }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await partySheet.getByLabel('Name', { exact: true }).last().fill('Zorvan Quillfeather');
  await partySheet.getByRole('button', { name: 'Close' }).click();
  await expect(partySheet).toBeHidden();
  await foldOf(page, 'Parties').click();
  await expect(foldOf(page, 'Parties')).toHaveAttribute('aria-expanded', 'false');
  await openTab(page, 'Check and download');
  const roleRow = page.getByRole('list', { name: 'Export checks' }).getByRole('listitem')
    .filter({ hasText: 'Party roles' }).first();
  await roleRow.getByRole('button', { name: 'Fix this in Brief' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(foldOf(page, 'Parties')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#step-parties')).toBeVisible();
  expect(await page.evaluate<string>(
    'document.activeElement !== null && document.activeElement.closest("#step-parties") !== null ? "inside" : "outside"',
  )).toBe('inside');
  // A party role repair now opens that party's sheet at the role choice inside the opened step.
  const sheet = page.getByRole('dialog', { name: NAME_A });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Choose the role')).toBeFocused();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  // Next: Draft at Check facts and dates takes the advocate to the Draft stage.
  await page.locator('#step-facts').getByRole('button', { name: 'Next: Draft' }).click();
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('phone order and facts: no inner card, the order box is three lines and grows, Upload opens the file chooser, the sound key opens in a sheet (item 11)', async ({ page }) => {
  test.setTimeout(120_000);
  await openPhone(page, 'Invented phone order writ');
  // Parties is now the first step still needed, so the order fold starts closed at phone width; open it.
  await openStep(page, 'The order and the facts');

  // The order and facts steps drop the inner card so the boxes gain its 34 px (16 padding + 1 border a side).
  const orderCard = await page.evaluate<{ padding: string; border: string; shadow: string; width: number; x: number }>(`(() => {
    const card = document.querySelector('#step-order .entry-flush-phone');
    const box = document.getElementById(document.querySelector('#step-order textarea').id);
    const style = getComputedStyle(card);
    const rect = box.getBoundingClientRect();
    return {
      padding: style.paddingLeft + ' ' + style.paddingRight,
      border: style.borderTopWidth + ' ' + style.borderLeftWidth,
      shadow: style.boxShadow,
      width: Math.round(rect.width),
      x: Math.round(rect.left),
    };
  })()`);
  expect(orderCard.padding).toBe('0px 0px');
  expect(orderCard.border).toBe('0px 0px');
  expect(orderCard.shadow).toBe('none');
  // The page padding (16) and the fold's own body padding (16) plus its 1 px border remain: 324 px of box, not 290.
  expect(orderCard.x).toBeLessThanOrEqual(34);
  expect(orderCard.width).toBeGreaterThanOrEqual(320);

  // The order box starts at three lines and grows with its text.
  const orderBox = page.getByRole('textbox', { name: 'Impugned order' });
  const emptyHeight = (await orderBox.boundingBox())!.height;
  expect(emptyHeight).toBeGreaterThan(70);
  expect(emptyHeight).toBeLessThan(120);
  expect(await orderBox.getAttribute('rows')).toBe('3');
  const sixLines = Array.from({ length: 6 }, (_, index) => `line ${index + 1} of an invented order`).join('\n');
  await orderBox.fill(sixLines);
  await expect.poll(async () => (await orderBox.boundingBox())?.height ?? 0,
    { message: 'the order box grows with its text' }).toBeGreaterThan(emptyHeight + 60);

  // Review 24, Sol 3 and DeepSeek m1: the one-line Hindi switch is the next block under the order field, before the
  // bare facts and both buttons, and "Check what will be sent" and "Summarise a document" stand together in one column.
  const placed = await page.evaluate<Record<string, boolean>>(`(() => {
    const order = document.querySelector('#step-order .paste-entry__order-box');
    const toggle = Array.from(document.querySelectorAll('#step-order button'))
      .find((b) => b.textContent.trim() === 'Typing in Hindi');
    const group = toggle.closest('section');
    const factsLabel = Array.from(document.querySelectorAll('#step-order label'))
      .find((label) => label.textContent.trim() === 'Bare facts');
    const facts = factsLabel ? document.getElementById(factsLabel.htmlFor) : null;
    const buttons = Array.from(document.querySelectorAll('#step-order button'));
    const check = buttons.find((b) => b.textContent.trim() === 'Check what will be sent');
    const read = buttons.find((b) => b.textContent.trim() === 'Summarise a document');
    const rect = (el) => el.getBoundingClientRect();
    return {
      afterOrder: rect(toggle).top >= rect(order).bottom - 1,
      directUnderOrder: group.parentElement.previousElementSibling.contains(order),
      factsUnderToggle: group.parentElement.nextElementSibling.contains(facts),
      beforeFacts: rect(toggle).bottom <= rect(facts).top + 1,
      beforeCheck: rect(toggle).bottom <= rect(check).top + 1,
      beforeRead: rect(toggle).bottom <= rect(read).top + 1,
      buttonsTogether: check.parentElement === read.parentElement && rect(read).top >= rect(check).bottom - 1,
    };
  })()`);
  expect(placed).toEqual({ afterOrder: true, directUnderOrder: true, factsUnderToggle: true, beforeFacts: true,
    beforeCheck: true, beforeRead: true, buttonsTogether: true });

  // Upload the order opens the file chooser directly, with no second paste box or choose-file button in sight.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Upload the order' }).click(),
  ]);
  await expect(page.getByLabel('Paste text')).toBeHidden();
  await expect(page.getByLabel('Choose a file')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Import pasted text' })).toBeHidden();
  // The chosen file is read and asks its Keep question in the step, still with no paste box.
  await chooser.setFiles({ name: 'invented-order.txt', mimeType: 'text/plain',
    buffer: Buffer.from('An invented order read from a file.') });
  await expect(page.getByRole('button', { name: 'Keep imported text' })).toBeVisible();
  await expect(page.getByLabel('Paste text')).toBeHidden();
  await page.getByRole('button', { name: 'Discard imported text' }).click();
  await expect(page.getByRole('button', { name: 'Keep imported text' })).toHaveCount(0);

  // The Hindi sound key opens in a sheet (a dialog) on a phone, the table inside it rather than in the step.
  // Final design check, item 6: in the Brief the help folds behind "How it works".
  // The Hindi switches sit behind "Typing in Hindi", closed at first for an English draft.
  await page.getByRole('button', { name: 'Typing in Hindi' }).click();
  await expect(page.getByRole('button', { name: 'Typing in Hindi' })).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'How it works' }).click();
  await page.getByRole('button', { name: 'Sound key' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sound key' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('table')).toContainText('nyayalaya');
  await expect(sheet.getByRole('table')).toContainText('न्यायालय');
  // The order step holds no table of its own while the sheet is open: its one table is the sheet's.
  await expect(page.locator('#step-order table')).toHaveCount(1);
  await expect(sheet.locator('table')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Close the sound key' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('table')).toHaveCount(0);

  // The facts step drops its inner card too: its card runs the full width of the fold like the order step's.
  await foldOf(page, 'Check facts and dates').click();
  await page.getByRole('button', { name: 'Add fact' }).click();
  const factsCard = await page.evaluate<{ padding: string; border: string; cardX: number; cardWidth: number; boxWidth: number }>(`(() => {
    const card = document.querySelector('#step-facts .entry-flush-phone');
    const boxes = document.querySelectorAll('#step-facts textarea');
    const box = boxes[boxes.length - 1];
    const style = getComputedStyle(card);
    const cardRect = card.getBoundingClientRect();
    return {
      padding: style.paddingLeft + ' ' + style.paddingRight,
      border: style.borderTopWidth + ' ' + style.borderLeftWidth,
      cardX: Math.round(cardRect.left),
      cardWidth: Math.round(cardRect.width),
      boxWidth: Math.round(box.getBoundingClientRect().width),
    };
  })()`);
  expect(factsCard.padding).toBe('0px 0px');
  expect(factsCard.border).toBe('0px 0px');
  expect(factsCard.cardX).toBeLessThanOrEqual(34);
  expect(factsCard.cardWidth).toBeGreaterThanOrEqual(320);
  // A new fact carries the brass rule of the focused fact row (4 px + 8 px), so its box is that much narrower.
  expect(factsCard.boxWidth).toBeGreaterThanOrEqual(factsCard.cardWidth - 26);
});

// Item 10 of the final design check: the party register shows masking as a small brass chip with the crossed-eye icon
// and the word "Masked"; Edit sits on the name row at the right; on a phone the inner card around the register is
// dropped so the rows gain its width. The masking itself is unchanged.
const registerInfo = (page: Page) => page.evaluate(`(() => {
  const register = document.querySelector('#party-register');
  const row = register.querySelector('li.party-row');
  const chip = row.querySelector('.party-row__masked');
  const name = row.querySelector('.party-row__name');
  const edit = row.querySelector('button');
  const rs = getComputedStyle(register);
  const cs = getComputedStyle(chip);
  const rr = register.getBoundingClientRect();
  const cr = chip.getBoundingClientRect();
  const nr = name.getBoundingClientRect();
  const er = edit.getBoundingClientRect();
  return {
    className: register.className,
    padding: rs.paddingLeft + ' ' + rs.paddingRight,
    border: rs.borderTopWidth + ' ' + rs.borderLeftWidth,
    shadow: rs.boxShadow,
    chipText: (chip.textContent || '').trim(),
    chipHasIcon: chip.querySelector('svg') !== null,
    chipColor: cs.color,
    chipBorder: cs.borderTopWidth + ' ' + cs.borderTopColor,
    chipOnNameLine: cr.top < nr.bottom && cr.bottom > nr.top,
    editOnNameLine: er.top < nr.bottom && er.bottom > nr.top,
    editRight: Math.round(rr.right - er.right),
    editHeight: Math.round(er.height),
    noSideScroll: document.documentElement.scrollWidth <= window.innerWidth,
  };
})()`) as Promise<Record<string, unknown>>;

test('item 10 on a phone: the party register drops its inner card, shows the brass Masked chip and puts Edit on the name row at the right', async ({ page }) => {
  test.setTimeout(90_000);
  await openPhone(page, 'Invented phone parties writ');
  await addParty(page, NAME_A, 'Petitioner');
  await openStep(page, 'Parties');

  const info = await registerInfo(page);
  expect(info.className).toContain('card');
  expect(info.className).toContain('party-register');
  // No inner card on a phone: no padding, border or shadow (the fold's own card is the one around it).
  expect(info.padding).toBe('0px 0px');
  expect(info.border).toBe('0px 0px');
  expect(info.shadow).toBe('none');
  // Masking is a small brass chip carrying the crossed-eye icon and its word, never colour alone.
  expect(info.chipText).toBe('Masked');
  expect(info.chipHasIcon).toBe(true);
  expect(info.chipColor).toBe('rgb(138, 90, 0)');
  expect(info.chipBorder).toBe('1px rgb(138, 90, 0)');
  // Edit is on the name's row at the right, with a 44 px target, and the page still has no sideways scroll.
  expect(info.editOnNameLine).toBe(true);
  expect(info.chipOnNameLine).toBe(true);
  expect(info.editRight).toBeLessThanOrEqual(1);
  expect(info.editHeight).toBeGreaterThanOrEqual(44);
  expect(info.noSideScroll).toBe(true);
});

test('item 10 on a laptop: the party register keeps its inner card and shows the same brass chip with Edit on the name row', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented laptop parties writ');
  await addParty(page, NAME_A, 'Petitioner');
  await openStep(page, 'Parties');

  const info = await registerInfo(page);
  expect(info.className).toContain('card');
  expect(info.padding).toBe('16px 16px');
  expect(info.border).toBe('1px 1px');
  expect(info.chipText).toBe('Masked');
  expect(info.chipHasIcon).toBe(true);
  expect(info.chipColor).toBe('rgb(138, 90, 0)');
  expect(info.editOnNameLine).toBe(true);
  expect(info.chipOnNameLine).toBe(true);
  expect(info.editRight).toBeLessThanOrEqual(17);
  expect(info.editHeight).toBeGreaterThanOrEqual(44);
  expect(info.noSideScroll).toBe(true);
});

/** Doubles every element's computed text size (text-only zoom, not page zoom), measured before any change. */
const doubleText = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('html, body, body *'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
};

const widthOf = (page: Page, selector: string): Promise<number> =>
  page.evaluate<number>(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().width`);

test('in Hindi on a 360px phone a word of a party name is not broken to make room for the chip and Edit', async ({ page }) => {
  test.setTimeout(90_000);
  await openPhone(page, 'Invented Hindi phone parties writ');
  await page.setViewportSize({ width: 360, height: 640 });
  await addParty(page, NAME_A, 'Petitioner');
  await page.evaluate("localStorage.setItem('arzi.uiLang','hi')");
  await page.reload();
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  const fold = page.locator('button[aria-expanded]', { hasText: /^\s*पक्षकार/ }).first();
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(page.locator('.party-row__name')).toBeVisible();
  // One line box for each word: a word cut in two has two.
  const lines = await page.evaluate<number[]>(`(() => {
    const text = document.querySelector('.party-row__name').firstChild;
    let at = 0;
    return text.textContent.split(' ').map((word) => {
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + word.length);
      at += word.length + 1;
      return range.getClientRects().length;
    });
  })()`);
  expect(lines).toEqual([1, 1]);
  const edit = await page.locator('li.party-row button').boundingBox();
  // The browser gives a height as bottom less top, so a button of 44 can come as 43.99997 where its row stands between
  // two pixels: a hundredth of a pixel is as fine as this reads.
  expect(Math.round((edit?.height ?? 0) * 100) / 100).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(360);
});

test('at 200% text on a 360px phone a party name keeps a readable width, not a column of letters', async ({ page }) => {
  test.setTimeout(90_000);
  await openPhone(page, 'Invented large text parties writ');
  await page.setViewportSize({ width: 360, height: 740 });
  await addParty(page, 'विद्योत्तमाकुमारी त्रिपाठीद्विवेदीचतुर्वेदी', 'Petitioner');
  await openStep(page, 'Parties');
  await doubleText(page);
  expect(await widthOf(page, '.party-row__name')).toBeGreaterThanOrEqual(110);
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(360);
});

test('at 200% text on a 360px phone the sound key sheet keeps its title readable', async ({ page }) => {
  test.setTimeout(90_000);
  await openPhone(page, 'Invented large text sound key writ');
  await page.setViewportSize({ width: 360, height: 740 });
  // The order fold starts closed at phone width (parties is the first needed step); the Hindi switch sits in it.
  await openStep(page, 'The order and the facts');
  // The Hindi switches sit behind "Typing in Hindi", closed at first for an English draft.
  await page.getByRole('button', { name: 'Typing in Hindi' }).click();
  await page.getByRole('button', { name: 'How it works' }).click();
  await page.getByRole('button', { name: 'Sound key' }).click();
  await expect(page.getByRole('dialog', { name: 'Sound key' })).toBeVisible();
  await doubleText(page);
  // Both words of the title stand whole on their lines.
  expect(await widthOf(page, '.side-sheet__title')).toBeGreaterThanOrEqual(110);
});
