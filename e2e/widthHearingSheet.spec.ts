// The hearing sheet at a desktop width (1280 x 800) and at a phone width (375 x 812), with its switch on. The sheet is
// opened from the More menu of an open draft, as hearingSheet.spec.ts does; that spec already checks the mouse and the
// keyboard path at 1280 and the Hindi and forty-fact screens at 375, so this one checks the same screen at both widths
// for these rules: it opens from More, the page never scrolls sideways, every button and tick box is in view and not
// covered by another element, nothing is cut off, Print works by a click and by the keyboard, Close gives the focus back
// to More, and the sheet holds the same information at both widths. Three states are covered at both widths: an empty
// draft, a draft with long invented names, and the sheet in Hindi. Only the outside world is faked (fixtures/flow.ts).
// All names and facts are invented. The spec skips itself unless VITE_HEARING_SHEET is 'on'.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { hearingSheetWords } from '../packages/core/src/i18n-areas/hearing_sheet';
import { addParty, fakeWorld, openNewDraft, openSettings, openStep, openTab, signIn } from './fixtures/flow';
import { checkPanel, panelOf } from './fixtures/panelAudit';

const SIZES = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const TITLE = 'Invented width hearing sheet draft';
const NAME_A = 'Invented Petitioner Vaidehi';
const NAME_B = 'Invented Respondent Bhoomi';
const LONG_A = 'Invented Petitioner Vaidehi Sundaram-Ravikumar of the Eastern Market Cooperative Housing Society Limited';
const LONG_B = 'Invented Respondent Bhoomi Chandrasekhar-Ademola of the Tollygunge Workers Welfare Federation Private Limited';

interface DatedFact { asWritten: string; iso: string; event: string }

const DATES: DatedFact[] = [
  { asWritten: '3 March 2026', iso: '2026-03-03', event: 'The respondent dismissed the petitioner without notice.' },
  { asWritten: '12 March 2026', iso: '2026-03-12', event: 'The petitioner replied to the dismissal letter.' },
  { asWritten: '2 April 2026', iso: '2026-04-02', event: 'The respondent refused to take back the petitioner.' },
  { asWritten: '20 April 2026', iso: '2026-04-20', event: 'The labour office recorded the complaint.' },
  { asWritten: '6 May 2026', iso: '2026-05-06', event: 'The petitioner was not paid for the last month.' },
];

const NEWEST = DATES[4]!;

const hi = (key: string): string => translate('hi', key);

/** The draft's own words: the main view's text, read with the panel closed and without the autosave line. */
const draftText = async (page: Page): Promise<string> => {
  await expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
  const text = await page.locator('main').innerText();
  return text.split('\n').filter((line) => !/^Sav(ing|ed)\b/.test(line)).join('\n');
};

const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(more).toBeVisible();
  await more.scrollIntoViewIfNeeded();
  await expect(more, 'More can be scrolled to and is in view').toBeInViewport();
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
const setUp = async (page: Page, width: number, height: number, facts: DatedFact[] = DATES, names: [string, string] = [NAME_A, NAME_B]) => {
  await page.setViewportSize({ width, height });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  await addParty(page, names[0], 'Petitioner');
  await addParty(page, names[1], 'Respondent');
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

/** What the sheet says, read the same way at each width: the tick boxes' words and the sheet's text. */
const sheetFacts = (page: Page): Promise<{ boxes: string[]; sheet: string }> => page.evaluate<{ boxes: string[]; sheet: string }>(`(() => {
  const boxes = Array.from(document.querySelectorAll('[data-testid="draft-tool"] input[type=checkbox]'))
    .map((el) => ((el.closest('label') || el).textContent || '').trim().replace(/\\s+/g, ' '));
  const sheet = (document.querySelector('article.hearing-sheet') || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim();
  return { boxes, sheet };
})()`);

/** Closes the sheet from its own Close button, by a click or by the keyboard, and checks that the focus is back on More. */
const closeByKeyboard = async (page: Page, more: Locator): Promise<void> => {
  const close = panelOf(page).getByRole('button', { name: 'Close', exact: true });
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeHidden();
  await expect(more, 'the focus goes back to More after Close').toBeFocused();
};

test.describe('the hearing sheet at 375 px and 1280 px', () => {
  test.skip(process.env.VITE_HEARING_SHEET !== 'on', 'the hearing sheet is switched off unless VITE_HEARING_SHEET is on');

  for (const size of SIZES) {
    test(`${size.width} px: the sheet opens from More and every control is in view and uncovered`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, size.width, size.height);
      await openHearing(page);
      await expect(page.locator('article.hearing-sheet')).toContainText(NAME_A);
      await expect(page.locator('article.hearing-sheet')).toContainText(NEWEST.event);
      await checkPanel(page, size.width, 'the sheet');
    });

    test(`${size.width} px: Print works by a click and by the keyboard, and Close gives the focus back`, async ({ page }) => {
      test.setTimeout(240_000);
      const world = await setUp(page, size.width, size.height);
      const before = await draftText(page);
      const sentBefore = world.sent.length;
      await openHearing(page);
      const more = page.getByRole('button', { name: 'More', exact: true });
      const print = panelOf(page).getByRole('button', { name: 'Print', exact: true });
      await page.evaluate("window.__printed = []; window.print = () => { window.__printed.push((document.querySelector('body > .hearing-sheet-print') || { textContent: '' }).textContent); };");

      // A click prints the sheet once, with the sheet's words in the copy.
      await expect(print).toBeInViewport();
      await print.click();
      await expect.poll(() => page.evaluate<number>('window.__printed.length')).toBe(1);
      expect(await page.evaluate<string[]>('window.__printed')).toEqual([expect.stringContaining(NAME_B)]);
      await page.evaluate("window.dispatchEvent(new Event('afterprint'))");

      // The same button, reached from the keyboard and pressed with Enter, prints once more.
      await print.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate<number>('window.__printed.length')).toBe(2);
      await page.evaluate("window.dispatchEvent(new Event('afterprint'))");

      await closeByKeyboard(page, more);
      expect(await draftText(page), 'the draft is unchanged').toBe(before);
      expect(world.sent.length, 'nothing left the browser').toBe(sentBefore);
    });
  }

  test('the same information is on the sheet at 375 px and at 1280 px', async ({ page }) => {
    test.setTimeout(240_000);
    await setUp(page, SIZES[0].width, SIZES[0].height);
    await openHearing(page);
    const small = await sheetFacts(page);
    expect(small.boxes, 'the dated facts are listed').toHaveLength(DATES.length);
    await panelOf(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hearing sheet', exact: true })).toBeHidden();

    await page.setViewportSize({ width: SIZES[1].width, height: SIZES[1].height });
    await openHearing(page);
    const wide = await sheetFacts(page);
    expect(wide, 'the sheet holds the same words at both widths').toEqual(small);
  });

  for (const size of SIZES) {
    test(`${size.width} px: an empty draft says what is missing, and its controls are in view`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, TITLE);
      await openHearing(page);
      const panel = panelOf(page);
      await expect(panel.getByRole('checkbox')).toHaveCount(0);
      await expect(panel).toContainText(translate('en', 'hearing_sheet.intro'));
      await expect(panel.locator('article.hearing-sheet')).toContainText('Not in this draft:');
      await checkPanel(page, size.width, 'the empty draft');
      await closeByKeyboard(page, page.getByRole('button', { name: 'More', exact: true }));
    });

    test(`${size.width} px: long invented names fit the sheet and nothing is cut off`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, size.width, size.height, DATES, [LONG_A, LONG_B]);
      await openHearing(page);
      const paper = page.locator('article.hearing-sheet');
      await expect(paper).toContainText(LONG_A);
      await expect(paper).toContainText(LONG_B);
      const fits = await page.evaluate<boolean>(`(() => {
        const paper = document.querySelector('article.hearing-sheet');
        return paper !== null && paper.scrollWidth <= paper.clientWidth + 1;
      })()`);
      expect(fits, 'the sheet does not run wider than its own box').toBe(true);
      await checkPanel(page, size.width, 'the sheet with long names');
      await closeByKeyboard(page, page.getByRole('button', { name: 'More', exact: true }));
    });

    test(`${size.width} px: the sheet in Hindi has no English left and its controls are in view`, async ({ page }) => {
      test.setTimeout(240_000);
      await setUp(page, size.width, size.height);
      await switchToHindi(page);
      await openMoreHi(page);
      const open = page.getByRole('button', { name: hi('hearing_sheet.open'), exact: true });
      await open.click();
      await expect(page.getByRole('heading', { name: hi('hearing_sheet.open'), exact: true })).toBeVisible();
      await checkPanel(page, size.width, 'the sheet in Hindi');
      const left = await page.evaluate<string[]>(`(() => {
        const root = document.querySelector('[data-testid="draft-tool"]');
        // The Court value is the draft's own court name (filled from the profile: 'Allahabad High Court'), the
        // advocate's data shown as it stands in Hindi too; the sheet's own label for it is Hindi.
        const text = (root ? root.innerText : '').split('Allahabad High Court').join('');
        return ${JSON.stringify(englishPieces())}.filter((piece) => text.includes(piece));
      })()`);
      expect(left, 'English words left on the panel').toEqual([]);

      const close = panelOf(page).getByRole('button', { name: hi('hearing_sheet.close'), exact: true });
      await close.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: hi('hearing_sheet.open'), exact: true })).toBeHidden();
      await expect(page.getByRole('button', { name: hi('polish_shell.more'), exact: true }), 'the focus goes back to More').toBeFocused();
    });
  }
});
