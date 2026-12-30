// The hearing sheet, opened from the More menu of an open draft. Checked in the real app with only the outside world
// faked (fixtures/flow.ts): at 1280 x 800 with the mouse and with the keyboard only, at 375 x 812 and in Hindi at both
// sizes, for an empty draft and for a draft with 40 dated facts. The sheet only reads the draft: the spec proves that the
// draft reads the same afterwards and that nothing left the browser. All names, dates and facts are invented. The switch
// is off in the normal build, so the spec skips itself unless VITE_HEARING_SHEET is 'on'. Screenshots go to
// HEARING_SHOT_DIR (default /tmp/hearing-sheet).
import { mkdir } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { hearingSheetWords } from '../packages/core/src/i18n-areas/hearing_sheet';
import { addParty, fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn } from './fixtures/flow';

const SHOTS = process.env.HEARING_SHOT_DIR ?? '/tmp/hearing-sheet';
const TITLE = 'Invented hearing sheet draft';
const NAME_A = 'Invented Petitioner Vaidehi';
const NAME_B = 'Invented Respondent Bhoomi';
const LONG_EVENT = 'The invented notice was served on a Tuesday afternoon at the rented office in the eastern market and it named no date, no court and no witness, which is the point on which the whole petition turns.';

interface DatedFact { asWritten: string; iso: string; event: string }

const DATES: DatedFact[] = [
  { asWritten: '3 March 2026', iso: '2026-03-03', event: 'The respondent dismissed the petitioner without notice.' },
  { asWritten: '12 March 2026', iso: '2026-03-12', event: 'The petitioner replied to the dismissal letter.' },
  { asWritten: '2 April 2026', iso: '2026-04-02', event: 'The respondent refused to take back the petitioner.' },
  { asWritten: '20 April 2026', iso: '2026-04-20', event: 'The labour office recorded the complaint.' },
  { asWritten: '6 May 2026', iso: '2026-05-06', event: 'The petitioner was not paid for the last month.' },
];

// Forty facts, all long, for the overflow check.
const FORTY: DatedFact[] = Array.from({ length: 40 }, (_, i) => ({
  asWritten: `${(i % 28) + 1} ${i < 28 ? 'March' : 'April'} 2026`,
  iso: `2026-${i < 28 ? '03' : '04'}-${String((i % 28) + 1).padStart(2, '0')}`,
  event: `Invented fact ${i + 1}: ${LONG_EVENT}`,
}));

// The rows of the list the tests name, held once so every size reads the same date.
const FIRST = DATES[0]!;
const THIRD = DATES[2]!;
const NEWEST = DATES[4]!;
const LAST_OF_FORTY = FORTY[39]!;

const hi = (key: string): string => translate('hi', key);

// The page is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json), as in the
// other specs. It returns a list of faults; an empty list is a pass. The audit looks at the panel only.
const auditScript = `(() => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const labelOf = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return l;
    }
    return el.closest('label');
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
  const root = document.querySelector('[data-testid="draft-tool"]') || document.body;

  // Tap targets: 44 px high.
  const targets = root.querySelectorAll('button, select, input[type=radio], input[type=checkbox], [role=button], [role=radio], [role=checkbox]');
  for (const el of targets) {
    let box = null;
    let label = null;
    if (el.tagName === 'INPUT') {
      const lab = labelOf(el);
      if (lab && shown(lab)) { box = lab.getBoundingClientRect(); label = lab; }
      else if (shown(el)) box = el.getBoundingClientRect();
    } else if (shown(el)) {
      box = el.getBoundingClientRect();
    }
    if (box !== null && box.height < 43.5) out.push('tap target ' + Math.round(box.height) + ' px: ' + nameOf(label ?? el));
  }

  // Off the screen, cut off, wider than its box, or touching the edge of the screen (the panel has no card of its own).
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (r.left < 8 || r.right > vw - 8) out.push('touches the edge: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  // Lying over another: two text or control boxes that cross, neither inside the other.
  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, [role=tab], [role=radio], [role=checkbox], p, h1, h2, h3, h4, li, span, legend, strong, dt, dd')) {
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')) continue;
    if (!shown(el)) continue;
    if (!(el.matches('button, select, textarea, input, label, [role=tab]') || ownText(el))) continue;
    cands.push(el);
  }
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const ra = a.getBoundingClientRect();
    for (let j = i + 1; j < cands.length; j += 1) {
      const b = cands[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;

// What the keyboard can see: the label of the focused control, whether it is in the panel, whether it is on screen
// with a visible focus mark, and whether the focus is on a checkbox that is ticked.
const FOCUS_LABEL = `(() => {
  const el = document.activeElement;
  if (!el) return '';
  const host = el.closest('label') || el;
  return (host.textContent || '').trim().replace(/ +/g, ' ');
})()`;
const FOCUS_IN_PANEL = `(() => {
  const el = document.activeElement;
  return !!el && el.closest('[data-testid="draft-tool"]') !== null;
})()`;
const FOCUS_ON_SCREEN = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
})()`;
const FOCUS_MARKED = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  const cs = getComputedStyle(el);
  return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
})()`;

const audit = (page: Page): Promise<string[]> => page.evaluate<string[]>(auditScript);

/** The panel, the sheet's page width and the audit. Each view that is checked gets a screenshot when it is named. */
const check = async (page: Page, width: number, view: string, shot?: string): Promise<void> => {
  if (shot !== undefined) await panelOf(page).screenshot({ path: `${SHOTS}/${shot}.png` });
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px`).toBeLessThanOrEqual(width);
  expect.soft(await audit(page), `${view} at ${width}px`).toEqual([]);
};

const panelOf = (page: Page): Locator => page.getByTestId('draft-tool');

/** The draft's own words: the main view's text, read with the panel closed and without the autosave line. */
const draftText = async (page: Page): Promise<string> => {
  await expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
  const text = await page.locator('main').innerText();
  return text.split('\n').filter((line) => !/^Sav(ing|ed)\b/.test(line)).join('\n');
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

const openMoreHi = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: hi('polish_shell.more'), exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
};

const openHearing = async (page: Page): Promise<void> => {
  await openMore(page);
  await page.getByRole('button', { name: 'Hearing sheet', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeVisible();
};

// A new date is a row at the end of the list; its own Confirm makes it a fact.
const addDate = async (page: Page, one: DatedFact): Promise<void> => {
  await page.locator('#chronology-list').getByRole('button', { name: 'Add date', exact: true }).click();
  const row = page.locator('#chronology-list li').last();
  await row.getByLabel('Date as written', { exact: true }).fill(one.asWritten);
  await row.getByLabel('Date', { exact: true }).fill(one.iso);
  await row.getByLabel('Event', { exact: true }).fill(one.event);
  await row.getByRole('button', { name: 'Confirm', exact: true }).click();
};

/** Signs in, makes a draft with two parties and the given dated facts, and returns the fake world. */
const setUp = async (page: Page, width: number, height: number, facts: DatedFact[] = DATES) => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, NAME_B, 'Respondent');
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  for (const one of facts) await addDate(page, one);
  return world;
};

/** Switches the app to Hindi, then opens the draft again from Drafts. */
const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
  await expect(page.locator('html'), 'the page says it is in Hindi').toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: hi('workspace.nav.main') })
    .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: TITLE }).click();
};

/** The English words of the panel's own catalogue (placeholders cut out), which a Hindi panel must not show. */
const englishPieces = (): string[] => {
  const pieces: string[] = [];
  for (const entry of Object.values(hearingSheetWords)) {
    for (const part of entry.en.split(/\{\w+\}/)) {
      const words = part.replace(/[:.,]/g, ' ').trim();
      if (words.length >= 4) pieces.push(words);
    }
  }
  return pieces;
};

test.describe('the hearing sheet', () => {
  test.skip(process.env.VITE_HEARING_SHEET !== 'on', 'the hearing sheet is switched off unless VITE_HEARING_SHEET is on');
  test.use({ deviceScaleFactor: 2 });

  test.beforeAll(async () => {
    await mkdir(SHOTS, { recursive: true });
  });

  test('mouse, English, 1280 x 800: every control does its job and the draft is unchanged', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page, 1280, 800);
    const before = await draftText(page);
    const sentBefore = world.sent.length;
    await openHearing(page);
    const paper = page.locator('article.hearing-sheet');
    await expect(paper).toContainText(NAME_A);
    await expect(paper).toContainText(NAME_B);
    await expect(paper).toContainText(NEWEST.event);
    await check(page, 1280, 'the panel opens', 'hearing-sheet-en-1280');

    // Untick the newest date: it leaves the sheet and the others stay; tick it again to put it back.
    const newest = panelOf(page).getByRole('checkbox', { name: `${NEWEST.asWritten}: ${NEWEST.event}`, exact: true });
    await newest.click();
    await expect(newest).not.toBeChecked();
    await expect(paper).not.toContainText(NEWEST.event);
    await expect(paper).toContainText(FIRST.event);
    await newest.click();
    await expect(newest).toBeChecked();
    await expect(paper).toContainText(NEWEST.event);

    // Print: the sheet is copied beside the app once, with only the ticked dates in it.
    await page.evaluate("window.__printed = []; window.print = () => { window.__printed.push({ copies: document.querySelectorAll('body > .hearing-sheet-print').length, text: (document.querySelector('body > .hearing-sheet-print') || { textContent: '' }).textContent }); };");
    await panelOf(page).getByRole('button', { name: 'Print', exact: true }).click();
    const printed = await page.evaluate<{ copies: number; text: string }[]>('window.__printed');
    expect(printed, 'Print calls the printer once').toHaveLength(1);
    expect(printed[0]?.copies, 'one copy of the sheet stands beside the app').toBe(1);
    expect(printed[0]?.text).toContain(NAME_A);
    expect(printed[0]?.text).toContain(FIRST.event);
    // After printing the copy is taken away again.
    await page.evaluate("window.dispatchEvent(new Event('afterprint'))");
    expect(await page.evaluate<number>("document.querySelectorAll('body > .hearing-sheet-print').length")).toBe(0);

    // Copy as text: the clipboard holds the sheet's words and the panel says so.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await panelOf(page).getByRole('button', { name: 'Copy as text', exact: true }).click();
    await expect(panelOf(page).getByRole('status')).toHaveText(translate('en', 'hearing_sheet.copied'));
    const clip = await page.evaluate<string>('navigator.clipboard.readText()');
    expect(clip).toContain(NAME_B);
    expect(clip).toContain(THIRD.event);

    // Close: the panel goes, and the draft reads the same as before. Nothing was sent.
    await panelOf(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeHidden();
    expect(await draftText(page), 'the draft is unchanged').toBe(before);
    expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
  });

  test('keyboard only, English, 1280 x 800: focus goes in, is seen, is never trapped and comes back', async ({ page }) => {
    test.setTimeout(240_000);
    const world = await setUp(page, 1280, 800);
    const before = await draftText(page);
    const sentBefore = world.sent.length;
    await page.evaluate("window.__printed = []; window.print = () => { window.__printed.push(1); };");

    // Open More and the Hearing sheet from the keyboard.
    const more = page.getByRole('button', { name: 'More', exact: true });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    for (let i = 0; i < 40; i += 1) {
      if ((await page.evaluate<string>(FOCUS_LABEL)) === 'Hearing sheet') break;
      await page.keyboard.press('Tab');
    }
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe('Hearing sheet');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeVisible();

    // Focus goes into the panel when it opens, and is on screen with a visible mark.
    expect(await page.evaluate<boolean>(FOCUS_IN_PANEL), 'focus goes into the panel when it opens').toBe(true);

    // Tab through the panel to Close. Every stop is in the panel, on screen and marked.
    const stops: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('Tab');
      if (!(await page.evaluate<boolean>(FOCUS_IN_PANEL))) break;
      const label = await page.evaluate<string>(FOCUS_LABEL);
      stops.push(label);
      expect.soft(await page.evaluate<boolean>(FOCUS_ON_SCREEN), `focus on "${label}" is on screen`).toBe(true);
      expect.soft(await page.evaluate<boolean>(FOCUS_MARKED), `focus on "${label}" is marked`).toBe(true);
      if (label === 'Close') break;
      // Space ticks the first date and unticks it again.
      if (label.startsWith(FIRST.asWritten)) {
        const was = await page.evaluate<boolean>('document.activeElement.checked');
        await page.keyboard.press('Space');
        expect(await page.evaluate<boolean>('document.activeElement.checked')).toBe(!was);
        await page.keyboard.press('Space');
        expect(await page.evaluate<boolean>('document.activeElement.checked')).toBe(was);
      }
    }
    expect(stops, 'the stops in the panel').toContain(`${FIRST.asWritten}: ${FIRST.event}`);
    expect(stops).toContain('Print');
    expect(stops).toContain('Copy as text');
    expect(stops[stops.length - 1]).toBe('Close');

    // Never trapped: one more Tab leaves the panel, and Shift+Tab brings the focus back to Close.
    await page.keyboard.press('Tab');
    expect(await page.evaluate<boolean>(FOCUS_IN_PANEL), 'one more Tab leaves the panel').toBe(false);
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe('Close');

    // Shift+Tab back to Copy and Print, then Enter on each.
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe('Copy as text');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.keyboard.press('Enter');
    await expect(panelOf(page).getByRole('status')).toHaveText(translate('en', 'hearing_sheet.copied'));
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe('Print');
    await page.keyboard.press('Enter');
    expect(await page.evaluate<number>('window.__printed.length'), 'Enter on Print prints once').toBe(1);

    // Tab on to Close and press Enter: the panel goes.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await page.evaluate<string>(FOCUS_LABEL)).toBe('Close');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeHidden();

    // Coming back: the focus should land on the More button that opened the sheet, not be lost.
    expect(await page.evaluate<string>(FOCUS_LABEL), 'focus comes back to More after closing').toBe('More');
    expect(await draftText(page), 'the draft is unchanged').toBe(before);
    expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
  });

  test('English, 375 x 812: the audit finds nothing', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 375, 812);
    await openHearing(page);
    await expect(page.locator('article.hearing-sheet')).toContainText(NAME_A);
    await check(page, 375, 'the panel in English', 'hearing-sheet-en-375');
  });

  test('Hindi, 375 x 812: the audit finds nothing and no English words are left', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 375, 812);
    await switchToHindi(page);
    await openMoreHi(page);
    await page.getByRole('button', { name: hi('hearing_sheet.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: hi('hearing_sheet.open'), exact: true })).toBeVisible();
    await check(page, 375, 'the panel in Hindi');
    const left = await page.evaluate<string[]>(`(() => {
      const root = document.querySelector('[data-testid="draft-tool"]');
      // The Court value is the draft's own court name (filled from the profile: 'Allahabad High Court'), the
      // advocate's data shown as it stands in Hindi too; the sheet's own label for it is Hindi.
      const text = (root ? root.innerText : '').split('Allahabad High Court').join('');
      return ${JSON.stringify(englishPieces())}.filter((piece) => text.includes(piece));
    })()`);
    expect(left, 'English words left on the panel').toEqual([]);
  });

  test('Hindi, 1280 x 800: the audit finds nothing and no English words are left', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, 1280, 800);
    await switchToHindi(page);
    await openMoreHi(page);
    await page.getByRole('button', { name: hi('hearing_sheet.open'), exact: true }).click();
    await expect(page.getByRole('heading', { name: hi('hearing_sheet.open'), exact: true })).toBeVisible();
    await check(page, 1280, 'the panel in Hindi', 'hearing-sheet-hi-1280');
    const left = await page.evaluate<string[]>(`(() => {
      const root = document.querySelector('[data-testid="draft-tool"]');
      // The Court value is the draft's own court name (filled from the profile: 'Allahabad High Court'), the
      // advocate's data shown as it stands in Hindi too; the sheet's own label for it is Hindi.
      const text = (root ? root.innerText : '').split('Allahabad High Court').join('');
      return ${JSON.stringify(englishPieces())}.filter((piece) => text.includes(piece));
    })()`);
    expect(left, 'English words left on the panel').toEqual([]);
  });

  test('an empty draft: the panel says what is missing and nothing overflows', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 375, height: 812 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await openHearing(page);
    const panel = panelOf(page);
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await expect(panel).toContainText(translate('en', 'hearing_sheet.intro'));
    await expect(panel.locator('article.hearing-sheet')).toContainText('Not in this draft:');
    await check(page, 375, 'the empty draft');
  });

  test('a draft with 40 long dated facts: five stand, the rest wait, and nothing overflows', async ({ page }) => {
    test.setTimeout(420_000);
    await setUp(page, 375, 812, FORTY);
    await openHearing(page);
    const panel = panelOf(page);
    await expect(panel.getByRole('checkbox')).toHaveCount(40);
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(5);
    // Five are ticked, so the others cannot be ticked too.
    await expect(panel.getByRole('checkbox', { checked: false }).first()).toBeDisabled();
    await expect(panel.locator('article.hearing-sheet')).toContainText(LAST_OF_FORTY.event);
    await check(page, 375, 'forty long facts');
  });
});
