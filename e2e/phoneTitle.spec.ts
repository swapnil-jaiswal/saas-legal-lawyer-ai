// The case header's title on a phone held upright (390 x 844 and 360 x 780, English and Hindi). The title once got
// only the room the save words and More left it, so "Fictive v State of Nowhere" broke letter by letter
// ("Fictive / v State / of / Nowher / e"). Now the save status sits on its own line under the title and More is
// compact: the title takes at least 55% of the header and wraps only between words; the sample title fits in two
// lines and a longer one takes the lines it needs, never cut (e2e/phone.spec.ts fails any clip box that hides text).
// The heading carries the whole title. Only the outside world is faked (fixtures/flow.ts); the app, its store and its
// screens are the real ones.
import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalScroll, fakeWorld, openNewDraft, openSettings, signIn } from './fixtures/flow';

const TITLE = 'Fictive v State of Nowhere';
const LONG_TITLE = 'Fictive Petitioners Association v State of Nowhere and the Invented Board of Revenue of Elsewhere';

interface TitleLayout {
  header: { left: number; right: number; width: number };
  title: { top: number; bottom: number; left: number; right: number; width: number; clientHeight: number;
    scrollHeight: number; lineHeight: number; lines: number; splitWords: string[] };
  back: { top: number; bottom: number };
  more: { top: number; bottom: number; left: number; right: number; height: number; width: number };
  saved: { top: number; left: number; right: number; text: string };
}

// Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs. The title's
// lines are the distinct tops of its text's line boxes; a word split across two lines has two boxes of its own.
const titleLayout = (page: Page): Promise<TitleLayout> => page.evaluate<TitleLayout>(`(() => {
  const box = (el) => el.getBoundingClientRect();
  const header = box(document.querySelector('.draft-header'));
  const titleEl = document.querySelector('.draft-header__title');
  const title = box(titleEl);
  const style = getComputedStyle(titleEl);
  const text = titleEl.firstChild;
  const lineTops = (range) => {
    const tops = [];
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 1 || rect.bottom > title.bottom + 1) continue;
      if (!tops.some((top) => Math.abs(top - rect.top) < 4)) tops.push(rect.top);
    }
    return tops.length;
  };
  const whole = document.createRange();
  whole.selectNodeContents(text);
  const splitWords = [];
  const words = /\\S+/g;
  let found;
  while ((found = words.exec(text.data)) !== null) {
    const range = document.createRange();
    range.setStart(text, found.index);
    range.setEnd(text, found.index + found[0].length);
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width >= 1 && rect.bottom <= title.bottom + 1);
    if (rects.length > 0 && lineTops(range) > 1) splitWords.push(found[0]);
  }
  const back = box(document.querySelector('.draft-header__back'));
  const more = box(document.querySelector('.draft-header__more > button'));
  const savedEl = document.querySelector('.draft-header__saved');
  const saved = box(savedEl.firstElementChild ?? savedEl);
  return {
    header: { left: header.left, right: header.right, width: header.width },
    title: { top: title.top, bottom: title.bottom, left: title.left, right: title.right, width: title.width,
      clientHeight: titleEl.clientHeight, scrollHeight: titleEl.scrollHeight, lineHeight: parseFloat(style.lineHeight),
      lines: lineTops(whole), splitWords },
    back: { top: back.top, bottom: back.bottom },
    more: { top: more.top, bottom: more.bottom, left: more.left, right: more.right, height: more.height, width: more.width },
    saved: { top: saved.top, left: saved.left, right: saved.right, text: savedEl.textContent },
  };
})()`);

/** Switches the interface to Hindi from Settings (the open draft stays mounted) and opens the draft again. */
const toHindi = async (page: Page, title: string): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: 'मेन्यू' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  await page.getByRole('main').getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
};

const SIZES = [{ width: 390, height: 844 }, { width: 360, height: 780 }] as const;

for (const size of SIZES) {
  for (const lang of ['en', 'hi'] as const) {
    test(`the case title gets the header's width and breaks only between words at ${size.width}x${size.height} (${lang})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, TITLE);
      if (lang === 'hi') await toHindi(page, TITLE);

      const at = `${size.width}x${size.height} ${lang}`;
      const layout = await titleLayout(page);
      // The title has the width: at least 55% of the header.
      expect(layout.title.width / layout.header.width, `title share of the header (${at})`).toBeGreaterThanOrEqual(0.55);
      // Only between words: no word of the sample title is split, and it takes at most two lines, all of it shown.
      expect(layout.title.splitWords, `words split mid-word (${at})`).toEqual([]);
      expect(layout.title.lines, `title lines (${at})`).toBeGreaterThanOrEqual(1);
      expect(layout.title.lines, `title lines (${at})`).toBeLessThanOrEqual(2);
      expect(layout.title.scrollHeight, `the sample title is not cut (${at})`).toBeLessThanOrEqual(layout.title.clientHeight + 1);
      // The heading's name is the whole title.
      await expect(page.getByRole('heading', { level: 1, name: TITLE, exact: true })).toBeVisible();
      // Back, the title and More share the first row; More keeps its 44 px target inside the screen.
      expect(layout.title.top).toBeLessThan(layout.back.bottom);
      expect(layout.more.top).toBeLessThan(layout.back.bottom);
      expect(layout.more.left).toBeGreaterThanOrEqual(layout.title.right - 0.5);
      expect(layout.more.right).toBeLessThanOrEqual(size.width);
      expect(layout.more.height).toBeGreaterThanOrEqual(44);
      expect(layout.more.width).toBeGreaterThanOrEqual(44);
      await expect(page.getByRole('button', { name: lang === 'hi' ? 'अधिक' : 'More', exact: true })).toBeVisible();
      // The save status is on its own line under the title, starting at the title's left edge, inside the screen.
      expect(layout.saved.text.trim(), `save words shown (${at})`).not.toBe('');
      expect(layout.saved.top, `save status under the title (${at})`).toBeGreaterThanOrEqual(layout.title.bottom - 1);
      expect(Math.abs(layout.saved.left - layout.title.left), `save status starts under the title (${at})`).toBeLessThan(2);
      expect(layout.saved.right).toBeLessThanOrEqual(size.width);
      await expectNoHorizontalScroll(page, size.width, `draft header ${at}`);
    });
  }
}

test('a title longer than two lines wraps between words in full on a phone and is never cut', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, LONG_TITLE);

  const layout = await titleLayout(page);
  expect(layout.title.width / layout.header.width).toBeGreaterThanOrEqual(0.55);
  expect(layout.title.lines).toBeGreaterThan(2);
  expect(layout.title.splitWords).toEqual([]);
  expect(layout.title.scrollHeight).toBeLessThanOrEqual(layout.title.clientHeight + 1);
  // The save status is still under the whole title, not over its last lines.
  expect(layout.saved.top).toBeGreaterThanOrEqual(layout.title.bottom - 1);
  await expect(page.getByRole('heading', { level: 1, name: LONG_TITLE, exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page, 360, 'draft header with a long title');
});

test('on a laptop the save status stays beside More, to the right of the title', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);

  const layout = await titleLayout(page);
  expect(layout.title.lines).toBe(1);
  expect(layout.title.scrollHeight).toBeLessThanOrEqual(layout.title.clientHeight + 1);
  // The saved words and More share one row at the right of the header, beside the title.
  expect(layout.saved.top).toBeLessThan(layout.more.bottom);
  expect(layout.saved.right).toBeLessThanOrEqual(layout.more.left);
  expect(layout.saved.left).toBeGreaterThan(layout.title.left);
  expect(layout.more.top).toBeLessThan(layout.title.bottom);
});
